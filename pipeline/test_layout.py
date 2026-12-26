"""The layout must come out the same every time from the same seed.

Runs the real layout function on made-up vectors, so it needs no downloads.
"""
from layout import layout  # first, because it limits the threads

import numpy as np

from layout import NEIGHBOURS, graph_of, start


def sample(n=900):
    rng = np.random.default_rng(1)
    centres = rng.normal(size=(6, 40))
    X = (centres[np.arange(n) % 6] + rng.normal(scale=0.4, size=(n, 40))).astype(np.float32)
    X /= np.linalg.norm(X, axis=1, keepdims=True)
    d = 1 - X @ X.T
    np.fill_diagonal(d, 0)
    ids = np.argsort(d, axis=1, kind="stable")[:, :NEIGHBOURS]
    return X, ids, np.take_along_axis(d, ids, axis=1).clip(0)


def lay_out(X, ids, dist):
    return layout(graph_of(ids, dist), start(X))


def test_same_seed_same_map():
    X, ids, dist = sample()
    a, b = lay_out(X, ids, dist), lay_out(X, ids, dist)
    assert np.array_equal(a, b)


def test_groups_stay_together():
    X, ids, dist = sample()
    xy = lay_out(X, ids, dist)
    d = np.linalg.norm(xy[:, None] - xy[None], axis=2)
    np.fill_diagonal(d, np.inf)
    group = np.arange(len(X)) % 6
    assert (group[d.argmin(1)] == group).mean() > 0.95
