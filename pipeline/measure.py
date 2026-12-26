"""Figures given in the README, docs/how-it-is-made.md and docs/flaws.md, measured. Run it after pack.py.

    uv run python measure.py
"""
import json
from pathlib import Path

import numpy as np

from pack import TIERS

WORK = Path(__file__).parent / "work"
SAMPLE, SEEN = 4000, 50


def main():
    X = np.load(WORK / "vectors.npy", mmap_mode="r")
    xy = np.load(WORK / "map_xy.npy").astype(np.float32)
    near = np.load(WORK / "near.npy")
    n = len(X)
    pick = np.sort(np.random.default_rng(1).choice(n, SAMPLE, replace=False))
    true16 = card = close = 0.0
    listed = 0
    for part in np.array_split(pick, 40):
        cos = np.zeros((len(part), n), np.float32)
        V = np.asarray(X[part], np.float32).T
        for s in range(0, n, 40000):
            cos[:, s:s + 40000] = (np.asarray(X[s:s + 40000], np.float32) @ V).T
        cos[np.arange(len(part)), part] = -2
        best = np.argpartition(-cos, SEEN, axis=1)[:, :SEEN]
        for k, i in enumerate(part):
            d = ((xy - xy[i]) ** 2).sum(1)
            d[i] = 9
            around = np.argpartition(d, SEEN)[:SEEN]
            top = best[k][np.argsort(-cos[k][best[k]])]
            mine = near[i][near[i] >= 0]
            true16 += np.isin(top[:16], around).mean()
            card += np.isin(mine, around).mean()
            close += np.isin(mine, top).mean()
            listed += len(mine)
    print(f"words on the map: {n:,}")
    print(f"of a word's 16 nearest in 300 dimensions, the share among its {SEEN} nearest on the map: {true16 / SAMPLE:.2f}")
    print(f"of the words on its card ({' + '.join(str(b - a) for a, b in TIERS)}, {listed / SAMPLE:.1f} on average), the share among its {SEEN} nearest on the map: {card / SAMPLE:.2f}")
    print(f"of the words on its card, the share among its {SEEN} nearest in 300 dimensions: {close / SAMPLE:.2f}")
    print(f"words in Google Books, 1900 to 2019: {np.load(WORK / 'books.npz')['totals'][-12:].sum():,.0f}")
    for name, count in json.loads((WORK / "chosen.json").read_text()).items():
        print(f"{count:>9,}  {name}")
    meta = json.loads((WORK.parent.parent / "public" / "data" / "meta.json").read_text())
    print("regions:", [sum(r["level"] == k for r in meta["regions"]) for k in range(3)], "facts:", meta["facts"])


if __name__ == "__main__":
    main()
