"""Step 4. Put the chosen words in order and give each one a meaning vector.

Words are numbered from the commonest to the rarest. Words of equal frequency
(most of those that no book in the count ever printed) are ordered by a hash of
their spelling, so that the rare end is not a run through the alphabet.

Vectors: ConceptNet Numberbatch 19.08, English (CC BY-SA 4.0), blended with a
vector built from the word's own definitions: the weighted average of the
Numberbatch vectors of the words used in them. Numberbatch knows common words
well, so the definitions weigh little there. For a rare word it often rests on
one or two links, so they weigh more. A word that Numberbatch lacks is placed
by its definitions alone.

Writes work/words.jsonl and work/vectors.npy (float32, unit length)
"""
import collections
import gzip
import hashlib
import re
from pathlib import Path

import numpy as np
import orjson

HERE = Path(__file__).parent
WORK = HERE / "work"
DIMS = 300
TOKEN = re.compile(r"[a-zà-ÿœæ]+(?:'[a-z]+)?")
STOP = set("""a an the of or and to in on for with by as from that which is are be being been was were it its this these those
at into upon especially etc one ones someone something somebody any some such other another used use using also not having have has
usually often sometimes who whom whose when where while than more most very may can made make making relating pertaining related
certain particular type kind sort form manner way state quality act action person people thing things various several e g i
characterized characterised resembling like capable condition process member following""".split())


def tie(word):
    return hashlib.blake2b(word.encode(), digest_size=8).digest()


def definition_weight(z):
    return float(np.interp(z, [0.5, 4.5], [0.45, 0.12]))


def bag(row):
    """Words of the definitions with a falling weight: the first senses count most."""
    out = collections.Counter()
    for k, (gloss, topics) in enumerate(row["d"]):
        for t in TOKEN.findall(gloss.lower())[:30]:
            if t not in STOP:
                out[t] += 1 / (1 + k)
        for t in topics[:2]:
            out[t] += 0.5 / (1 + k)
    for link in row["l"][:6]:
        if " " not in link:
            out[link.lower()] += 0.8
    out.pop(row["w"].lower(), None)
    return out


def numberbatch():
    """All English vectors at unit length, and the row of each word."""
    row = {}
    with gzip.open(HERE / "raw" / "numberbatch-en-19.08.txt.gz", "rb") as f:
        count = int(next(f).split()[0])
        V = np.empty((count, DIMS), np.float32)
        for i, line in enumerate(f):
            key, rest = line.split(b" ", 1)
            row[key.decode()] = i
            V[i] = np.fromstring(rest, dtype=np.float32, sep=" ")
    V /= np.maximum(np.linalg.norm(V, axis=1, keepdims=True), 1e-9)
    return row, V


def main():
    lines = open(WORK / "chosen.jsonl", "rb").read().splitlines()
    order = sorted(range(len(lines)), key=lambda i: (lambda r: (-r["z"], tie(r["w"])))(orjson.loads(lines[i])))
    lines = [lines[i] for i in order]
    n = len(lines)
    seen = collections.Counter()
    for line in lines:
        seen.update(bag(orjson.loads(line)).keys())
    row, V = numberbatch()
    X = np.zeros((n, DIMS), np.float32)
    how = collections.Counter()
    for i, line in enumerate(lines):
        r = orjson.loads(line)
        parts = [(row[t], c * np.log(n / seen[t])) for t, c in bag(r).items() if t in row]
        d = np.zeros(DIMS, np.float32)
        if parts:
            at, weight = zip(*parts)
            d = np.asarray(weight, np.float32) @ V[list(at)]
            d /= max(float(np.linalg.norm(d)), 1e-9)
        if r["k"] is None:
            x = d
            how["placed by definition alone"] += 1
        elif not parts:
            x = V[row[r["k"]]]
            how["vector alone"] += 1
        else:
            w = definition_weight(r["z"])
            x = (1 - w) * V[row[r["k"]]] + w * d
            how["vector and definition"] += 1
        X[i] = x / max(float(np.linalg.norm(x)), 1e-9)
    # A definition with no known word in it gives no direction, and so no place on the map.
    good = np.linalg.norm(X, axis=1) > 0.5
    how["left out, no direction"] = int((~good).sum())
    np.save(WORK / "vectors.npy", X[good])
    (WORK / "words.jsonl").write_bytes(b"".join(line + b"\n" for line, ok in zip(lines, good) if ok))
    for k, v in how.items():
        print(f"{v:>9,}  {k}")


if __name__ == "__main__":
    main()
