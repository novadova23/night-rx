// Greedy one-to-one matching of detections to truth dots.
export function medianNearestNeighbor(points) {
  const d = points.map((p, i) => {
    let best = Infinity;
    points.forEach((q, j) => { if (i !== j) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1])); });
    return best;
  }).sort((a, b) => a - b);
  return d[Math.floor(d.length / 2)];
}

export function matchPoints(detections, truth, maxDist) {
  const pairs = [];
  detections.forEach((p, i) => truth.forEach((t, j) => {
    const d = Math.hypot(p[0] - t[0], p[1] - t[1]);
    if (d <= maxDist) pairs.push([d, i, j]);
  }));
  pairs.sort((a, b) => a[0] - b[0]);
  const usedD = new Set(), usedT = new Set();
  let matched = 0;
  for (const [, i, j] of pairs) {
    if (usedD.has(i) || usedT.has(j)) continue;
    usedD.add(i); usedT.add(j); matched++;
  }
  return { matched, recall: matched / truth.length, precision: detections.length ? matched / detections.length : 0 };
}
