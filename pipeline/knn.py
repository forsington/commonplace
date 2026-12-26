"""Step 5. The nearest words of every word, by cosine, worked out in full.

Not approximated, so that a second run gives the same map. Four lists come out
of one pass: the 30 nearest of all, which the layout uses, and the 40 nearest
among the common, the uncommon and the rare words, which the word card uses.

Writes work/knn_ids.npy, work/knn_dist.npy (1 - cosine) and work/knn_tiers.npy
"""
import os
import time
from pathlib import Path

os.environ.setdefault("NUMBA_NUM_THREADS", "8")
import numba
import numpy as np
import orjson

WORK = Path(__file__).parent / "work"
K = 30
TIER_K = 40
TIERS = [3.0, 1.0]  # zipf: 3 is once in a million words, 1 once in a hundred million
STEP = 400


@numba.njit(parallel=True, cache=False)
def nearest(d, first, a, b, ids, dist):
    """For each row keep the smallest distances in columns a to b, in order; a tie goes to the lower column."""
    k = ids.shape[1]
    for r in numba.prange(d.shape[0]):
        best = np.full(k, np.float32(9), np.float32)
        who = np.full(k, -1, np.int32)
        d[r, first + r] = -1  # a word is its own nearest
        for j in range(a, b):
            v = np.float32(np.round(d[r, j] * 1e5)) / np.float32(1e5)  # rounding noise must not decide an order
            if v < best[k - 1]:
                p = k - 1
                while p > 0 and best[p - 1] > v:
                    best[p] = best[p - 1]
                    who[p] = who[p - 1]
                    p -= 1
                best[p] = v
                who[p] = j
        ids[r] = who
        dist[r] = np.maximum(best, np.float32(0))


def main():
    X = np.load(WORK / "vectors.npy")
    z = np.array([orjson.loads(line)["z"] for line in open(WORK / "words.jsonl", "rb")])
    n = len(X)
    edges = [0, *(int((z >= t).sum()) for t in TIERS), n]
    ids, dist = np.empty((n, K), np.int32), np.empty((n, K), np.float32)
    tiers = np.empty((3, n, TIER_K), np.int32)
    spare = np.empty((STEP, TIER_K), np.float32)
    t = time.time()
    for a in range(0, n, STEP):
        d = 1 - X[a:a + STEP] @ X.T
        m = len(d)
        nearest(d, a, 0, n, ids[a:a + m], dist[a:a + m])
        for k in range(3):
            nearest(d, a, edges[k], edges[k + 1], tiers[k, a:a + m], spare[:m])
    np.save(WORK / "knn_ids.npy", ids)
    np.save(WORK / "knn_dist.npy", dist)
    np.save(WORK / "knn_tiers.npy", tiers)
    print(f"{n:,} words, tiers start at {edges[:3]}, {time.time() - t:.0f} s")


if __name__ == "__main__":
    main()
