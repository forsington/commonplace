"""Step 7. Lay the words out on a plane with UMAP, from a fixed seed.

Writes work/xy.npy. Near means related in the original 300 dimensions; the
plane keeps neighbourhoods and bends the long distances.
"""
import os
import time
from pathlib import Path

# One thread for linear algebra: with more, sums are added in a different order
# on each run, and UMAP turns that into a different map.
for name in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ[name] = "1"
import numpy as np
from sklearn.decomposition import PCA
from umap.umap_ import find_ab_params, fuzzy_simplicial_set, simplicial_set_embedding

WORK = Path(__file__).parent / "work"
SEED = 1755  # the year of Johnson's Dictionary
NEIGHBOURS = 30
MIN_DIST, SPREAD, EPOCHS = 0.15, 1.3, 400


def graph_of(ids, dist):
    """UMAP's weighted graph from the lists of nearest words. The words' vectors are not needed for it."""
    ids, dist = ids[:, :NEIGHBOURS].astype(np.int32), dist[:, :NEIGHBOURS].astype(np.float32)
    # Only the number of rows of the first argument is read when the lists are given.
    return fuzzy_simplicial_set(np.empty((len(ids), 1), np.float32), NEIGHBOURS, np.random.RandomState(SEED), "cosine",
                                knn_indices=ids, knn_dists=dist)[0]


def start(X):
    """The two widest directions of the vectors, small and centred."""
    p = PCA(2, svd_solver="covariance_eigh").fit_transform(X)
    return (10 * p / np.abs(p).max()).astype(np.float32)


def layout(graph, first):
    # A fixed random state makes UMAP run its optimiser on one thread, and the
    # nearest words come from knn.py, so nothing in here depends on timing.
    a, b = find_ab_params(SPREAD, MIN_DIST)
    return simplicial_set_embedding(first, graph, 2, 1.0, a, b, 1.0, 5, EPOCHS, first.copy(), np.random.RandomState(SEED),
                                    "euclidean", {}, False, {}, False, parallel=False)[0]


if __name__ == "__main__":
    t = time.time()
    first = start(np.load(WORK / "vectors.npy"))
    graph = graph_of(np.load(WORK / "knn_ids.npy"), np.load(WORK / "knn_dist.npy"))
    xy = layout(graph, first)
    np.save(WORK / "xy.npy", xy)
    print(f"{len(xy):,} words laid out in {time.time() - t:.0f} s, extent {xy.min(0)} to {xy.max(0)}")
