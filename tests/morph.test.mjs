import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/count/morph.js';

const W = 9, H = 7;
const dot = (x, y) => { const a = new Uint8Array(W * H); a[y * W + x] = 1; return a; };

test('distanceTransform gives Euclidean distance to the nearest zero', () => {
  const a = new Uint8Array(W * H).fill(1); a[3 * W + 4] = 0;
  const d = m.distanceTransform(a, W, H);
  assert.ok(Math.abs(d[0] - 5) < 1e-4);
  assert.equal(d[3 * W + 4], 0);
});

test('dilate grows a pixel into a disc and erode undoes it', () => {
  const grown = m.dilate(dot(4, 3), W, H, 5);
  assert.equal(grown.reduce((s, v) => s + v, 0), 21);
  assert.equal(m.erode(grown, W, H, 5).reduce((s, v) => s + v, 0), 1);
});

test('label counts components and reports their boxes', () => {
  const a = dot(1, 1); a[5 * W + 7] = 1; a[5 * W + 8] = 1;
  const c = m.label(a, W, H);
  assert.equal(c.n, 2);
  assert.deepEqual([c.area[2], c.minX[2], c.maxX[2]], [2, 7, 8]);
});

test('fillEnclosed fills a small hole but not one that is mostly "keep"', () => {
  const ring = () => { const a = new Uint8Array(W * H); for (let y = 1; y <= 5; y++) for (let x = 2; x <= 6; x++) a[y * W + x] = 1; a[3 * W + 4] = 0; return a; };
  assert.equal(m.fillEnclosed(ring(), W, H, 5)[3 * W + 4], 1);
  const keep = dot(4, 3);
  assert.equal(m.fillEnclosed(ring(), W, H, 5, keep)[3 * W + 4], 0);
});

test('convexHull and minAreaRect measure a rotated rectangle', () => {
  const pts = [[0, 0], [4, 4], [3, 5], [-1, 1], [1.5, 2.5]];
  const [long, short] = m.minAreaRect(m.convexHull(pts));
  assert.ok(Math.abs(long - Math.hypot(4, 4)) < 1e-6 && Math.abs(short - Math.hypot(1, 1)) < 1e-6);
});

test('grayOpen removes a bright spike, grayClose removes a dark one', () => {
  const flat = new Float32Array(W * H).fill(10); flat[3 * W + 4] = 99;
  assert.equal(m.grayOpen(flat, W, H, 3)[3 * W + 4], 10);
  flat[3 * W + 4] = 1;
  assert.equal(m.grayClose(flat, W, H, 3)[3 * W + 4], 10);
});

test('otsu splits two clusters and kmeans finds their centres', () => {
  const t = m.otsu([0, 0.05, 0.1, 0.9, 1, 0.95]);
  assert.ok(t > 0.1 && t < 0.9);
  const data = Float32Array.from([0, 0, 1, 0, 0, 1, 10, 10, 11, 10, 10, 11]);
  const { centers } = m.kmeans(data, 6, 2, 2);
  const xs = [centers[0], centers[2]].sort((a, b) => a - b);
  assert.ok(Math.abs(xs[0] - 1 / 3) < 1e-4 && Math.abs(xs[1] - 31 / 3) < 1e-4);
});
