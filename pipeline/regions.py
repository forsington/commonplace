"""Step 8. Find the regions of the map and name them.

The density of words on the plane is blurred a little, and every peak becomes a
cell: a visible gathering of points. Cells that lie side by side and mean alike
are then joined, step by step, into 300, 100 and 18 regions.

The names were given by reading each region's own words, and live in
region_names.json, keyed by level and by the region's five most typical words,
so they are found again as long as the layout is the same. A region without a
clear theme has an empty name there and gets no lettering. A region that is not
in the file stops the script, and so does a name used twice.

    uv run python regions.py            write work/regions.json
    uv run python regions.py --review   print the regions for reading
"""
import json
import sys
from pathlib import Path

import numpy as np
import orjson
from scipy import ndimage
from scipy.spatial import cKDTree
from sklearn.cluster import AgglomerativeClustering
from sklearn.neighbors import kneighbors_graph

HERE = Path(__file__).parent
WORK = HERE / "work"
GRID = 1200
LEVELS = [18, 100, 300]  # how many regions at each scale
CELL_BLUR = 0.0030  # width of the blur that finds the smallest gatherings, in map units


def frame(xy):
    """Fit the layout in the unit square, and draw far outliers in to the edge."""
    c = np.median(xy, 0)
    p = xy - c
    # Turn the map so that its long side lies flat, like a printed map sheet.
    core = p[np.linalg.norm(p, axis=1) < np.quantile(np.linalg.norm(p, axis=1), 0.95)]
    long = np.linalg.eigh(np.cov(core.T))[1][:, 1]
    p = p @ np.array([[long[0], -long[1]], [long[1], long[0]]])
    r = np.linalg.norm(p, axis=1)
    limit = np.quantile(r, 0.985)
    far = r > limit
    squeezed = limit * (1 + 0.12 * np.tanh((r[far] - limit) / (limit * 0.6)))
    p[far] *= (squeezed / r[far])[:, None]
    lo, hi = p.min(0), p.max(0)
    side = (hi - lo).max() * 1.01
    out = (p - (lo + hi) / 2) / side + 0.5
    return np.clip(out, 0, 1).astype(np.float32)


def cells(xy):
    """Share the words out among the small density peaks they climb to."""
    ij = np.minimum((xy * GRID).astype(int), GRID - 1)
    grid = np.zeros((GRID, GRID))
    np.add.at(grid, (ij[:, 1], ij[:, 0]), 1)
    # Damp very dense knots, so that one tight cluster does not hide its surroundings.
    d = ndimage.gaussian_filter(np.sqrt(grid), CELL_BLUR * GRID)
    # Every square points at its highest neighbour; following the pointers ends on a peak.
    square = np.arange(GRID * GRID).reshape(GRID, GRID)
    up, best = square.copy(), d.copy()
    for dy, dx in [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]:
        y0, y1, x0, x1 = max(0, -dy), GRID - max(0, dy), max(0, -dx), GRID - max(0, dx)
        here, there = (slice(y0, y1), slice(x0, x1)), (slice(y0 + dy, y1 + dy), slice(x0 + dx, x1 + dx))
        higher = d[there] > best[here]
        best[here][higher] = d[there][higher]
        up[here][higher] = square[there][higher]
    up = up.ravel()
    while not np.array_equal(up, up[up]):
        up = up[up]
    of = np.unique(up[ij[:, 1] * GRID + ij[:, 0]], return_inverse=True)[1]
    # Very small gatherings join the nearest larger one.
    n = np.bincount(of)
    mid = np.stack([np.bincount(of, xy[:, a]) / n for a in (0, 1)], 1)
    big = np.flatnonzero(n >= 25)
    to = big[cKDTree(mid[big]).query(mid)[1]]
    return np.unique(to[of], return_inverse=True)[1]


def merge(of, xy, X, levels):
    """Join cells that touch and mean alike (Ward), and cut the tree at each level."""
    n = np.bincount(of)
    mid = np.stack([np.bincount(of, xy[:, a]) / n for a in (0, 1)], 1)
    mean = np.zeros((len(n), X.shape[1]))
    np.add.at(mean, of, X)
    mean /= n[:, None]
    mean -= X.mean(0)
    mean /= np.linalg.norm(mean, axis=1, keepdims=True)
    touch = kneighbors_graph(mid, 7)
    touch = touch.maximum(touch.T)
    features = np.hstack([mean, mid * 9.0])
    return [AgglomerativeClustering(k, connectivity=touch, linkage="ward").fit_predict(features)[of] for k in levels]


def lettering(p):
    """Centre, direction, bend and half length of a name laid through the points."""
    # Start from the thickest part, so that far islets do not pull the name into empty sea.
    reach = np.median(np.linalg.norm(p - np.median(p, 0), axis=1))
    sample = p[:: max(1, len(p) // 3000)]
    near = cKDTree(sample).query_ball_point(sample, 0.6 * reach, return_length=True)
    c = sample[np.argmax(near)]
    for _ in range(3):
        d = np.linalg.norm(p - c, axis=1)
        core = d <= np.quantile(d, 0.62)
        c = p[core].mean(0)
    q = p[core] - c
    vals, vecs = np.linalg.eigh(np.cov(q.T))
    axis = vecs[:, 1] if vecs[0, 1] >= 0 else -vecs[:, 1]
    stretch = 1 - vals[0] / vals[1]
    angle = float(np.arctan2(axis[1], axis[0]))
    # Steep names are hard to read: turn them down, and follow only long regions.
    angle = float(np.clip(angle, -0.75, 0.75)) * min(1.0, 1.3 * stretch)
    u = q @ [np.cos(angle), np.sin(angle)]
    v = q @ [-np.sin(angle), np.cos(angle)]
    half = float(np.quantile(np.abs(u), 0.9)) * 1.15
    a = np.polyfit(u, v, 2)[0]
    bend = float(np.clip(a * half, -0.22, 0.22))
    return c, angle, bend, half


def main():
    words = [orjson.loads(line) for line in open(WORK / "words.jsonl", "rb")]
    names = [e["w"] for e in words]
    noun = np.array([e["s"][0][0] == "noun" for e in words])
    X = np.load(WORK / "vectors.npy")
    zipf = np.array([e["z"] for e in words])
    review = "--review" in sys.argv
    xy = frame(np.load(WORK / "xy.npy"))
    np.save(WORK / "map_xy.npy", xy)
    edited_path = HERE / "region_names.json"
    edited = json.loads(edited_path.read_text()) if edited_path.exists() else {}
    out, missing = [], []
    base = cells(xy)
    print("cells:", base.max() + 1)
    for level, of in enumerate(merge(base, xy, X, LEVELS)):
        ids = list(np.unique(of))
        ids.sort(key=lambda i: -(of == i).sum())
        for i in ids:
            m = np.flatnonzero(of == i)
            centre = X[m].mean(0)
            centre /= np.linalg.norm(centre)
            cos = X[m] @ centre
            score = cos + 0.055 * np.minimum(zipf[m], 5) + 0.03 * noun[m] - 0.02 * np.array([max(0, len(names[j]) - 10) for j in m])
            top = [names[j] for j in m[np.argsort(-score, kind="stable")]]
            key = f"{level}:" + " ".join(top[:5])
            if review:
                common = [names[j] for j in m[:10]]
                print(f"{level}.{ids.index(i)} n={len(m)} {xy[m].mean(0).round(2)} {', '.join(top[:12 if level else 22])} | {', '.join(common)}")
            if key not in edited:
                missing.append(key)
                continue
            if not edited[key]:
                continue
            c, angle, bend, half = lettering(xy[m])
            out.append(dict(key=key, name=edited[key], level=level, x=float(c[0]), y=float(c[1]), angle=angle, bend=bend, half=half,
                            n=int(len(m)), typical=top[:14]))
    if review:
        (WORK / "region_keys.json").write_text(json.dumps(missing, ensure_ascii=False))
        return
    seen = [r["name"].lower() for r in out]
    twice = sorted({v for v in seen if seen.count(v) > 1})
    if missing or twice:
        raise SystemExit(f"{len(missing)} regions are not in region_names.json: {missing[:5]}; names used twice: {twice}")
    (WORK / "regions.json").write_bytes(orjson.dumps(out, option=orjson.OPT_SERIALIZE_NUMPY))
    print("regions per level:", [sum(r["level"] == k for r in out) for k in range(3)], "of", LEVELS)


if __name__ == "__main__":
    main()
