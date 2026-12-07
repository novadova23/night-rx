"""Crop tray photos out of PillEye screenshots and extract PillEye's orange dot centers.

Usage: python3 tools/make-fixtures.py  (reads /mnt/user-data/uploads, writes tests/fixtures)
"""
import json
from pathlib import Path
import numpy as np
import cv2

UP = Path('/mnt/user-data/uploads')
OUT = Path(__file__).resolve().parent.parent / 'tests' / 'fixtures'
PAIRS = [
    ('yellow-cyl', '15dd4a26', 'a82f4eeb', 85),
    ('white-triangle', '56d32bc3', '8d9ae11b', 87),
    ('purple-cap', '79b24977', '0e69b5e4', 80),
    ('yellow-white-cap', 'e7b0c906', 'd39f2565', 77),
    ('peach-round', '73f1be24', 'ef95fcd0', 58),
    ('blue-cap', '31bbac2b', '1ff413dc', 54),
    ('white-oblong', 'adef5939', '50028f78', 80),
    ('white-round', '4f4287ec', 'd921ef72', 89),
    ('white-oval', 'c14485a1', '9c70016c', 46),
]


def photo_rows(img):
    """Rows between the white app header and the white footer (the photo area)."""
    white = (img.min(axis=2) > 245).mean(axis=1)
    rows = np.where(white < 0.5)[0]
    top = rows[0]
    # first long run of non-white rows
    end = top
    while end + 1 < len(white) and white[end + 1] < 0.5:
        end += 1
    return top, end + 1


def remove_eye_button(img):
    """PillEye draws a round eye/toggle button bottom-right of the photo; real camera
    photos won't have it, so inpaint it from its surroundings."""
    h, w = img.shape[:2]
    m = np.zeros((h, w), np.uint8)
    cv2.circle(m, (int(w * 0.923), int(h * 0.922)), int(w * 0.05), 255, -1)
    return cv2.inpaint(img, m, 9, cv2.INPAINT_TELEA)


def orange_dots(dotted):
    hsv = cv2.cvtColor(dotted, cv2.COLOR_RGB2HSV)
    h, s, v = hsv[..., 0].astype(int), hsv[..., 1].astype(int), hsv[..., 2].astype(int)
    # OpenCV hue is 0-180; PillEye dots are ~ hue 10-12, very saturated, bright
    m = ((h >= 4) & (h <= 16) & (s >= 150) & (v >= 170)).astype(np.uint8)
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, stats, cent = cv2.connectedComponentsWithStats(m)
    areas = stats[1:, cv2.CC_STAT_AREA]
    if len(areas) == 0:
        return []
    med = np.median(areas)
    dots = []
    for i in range(1, n):
        a = stats[i, cv2.CC_STAT_AREA]
        if a < 0.3 * med:
            continue
        k = max(1, int(round(a / med))) if a > 1.6 * med else 1
        if k == 1:
            dots.append([float(cent[i][0]), float(cent[i][1])])
        else:  # overlapping dots: split along the component's points with k-means
            ys, xs = np.where(lab == i)
            pts = np.float32(np.stack([xs, ys], 1))
            _, _, centers = cv2.kmeans(pts, k, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 50, 0.5), 5, cv2.KMEANS_PP_CENTERS)
            dots += [[float(c[0]), float(c[1])] for c in centers]
    return dots


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    truth = []
    for name, raw_id, dot_id, expected in PAIRS:
        raw = cv2.cvtColor(cv2.imread(str(UP / f'{raw_id}-image.png')), cv2.COLOR_BGR2RGB)
        dotted = cv2.cvtColor(cv2.imread(str(UP / f'{dot_id}-image.png')), cv2.COLOR_BGR2RGB)
        top, bot = photo_rows(raw)
        raw_c, dot_c = remove_eye_button(raw[top:bot]), dotted[top:bot]
        dots = orange_dots(dot_c)
        cv2.imwrite(str(OUT / f'{name}.png'), cv2.cvtColor(raw_c, cv2.COLOR_RGB2BGR))
        truth.append({'name': name, 'file': f'{name}.png', 'expected': expected,
                      'dots': [[round(x, 1), round(y, 1)] for x, y in dots]})
        print(f'{name:18s} rows {top}-{bot} dots {len(dots)} expected {expected}')
    (OUT / 'truth.json').write_text(json.dumps(truth, indent=1))


if __name__ == '__main__':
    main()
