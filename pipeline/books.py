"""Step 2. Count the words in Google Books, by decade and by part of speech.

Streams the 24 files of the English 1-gram export (version 20200217, about
12 GB compressed) and keeps only the counts of our own spellings, so nothing
large is written to disk. Licence of the ngram data: CC BY 3.0.

Both the small and the capital spelling of a word are counted (english and
English), because choose.py keeps the one that people use.

Writes work/books/NN.npz per file, then work/books.npz with
  words[n]               the spellings, sorted
  counts[n, decade]      occurrences, 1800s to 2010s (22 decades)
  tags[n, tag]           occurrences 1900 to 2019 with each tag in TAGS
  totals[decade]         all 1-grams printed in that decade
A finished part is not fetched again.
"""
import subprocess
import sys
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
import orjson

HERE = Path(__file__).parent
PARTS = HERE / "work" / "books"
BASE = "https://storage.googleapis.com/books/ngrams/books/20200217/eng/"
FILES = 24
DECADES = 22
TAGS = ["NOUN", "VERB", "ADJ", "ADV", "PRON", "DET", "ADP", "NUM", "CONJ", "PRT", "X"]


def load_words():
    """Every spelling that is more than an inflected form, and its twin in the other case."""
    out = set()
    with open(HERE / "work" / "extract.jsonl", "rb") as f:
        for line in f:
            d = orjson.loads(line)
            if any(s[5] != "form" for e in d["e"] for s in e[1]):
                w = d["w"]
                out |= {w, w[0].lower() + w[1:], w[0].upper() + w[1:]}
    return sorted(out)


def one(part):
    out = PARTS / f"{part:02}.npz"
    if out.exists():
        return part, "kept"
    index = {w.encode(): i for i, w in enumerate(load_words())}
    which = {t.encode(): i for i, t in enumerate(TAGS)}
    counts, tags = {}, {}
    url = f"{BASE}1-{part:05}-of-{FILES:05}.gz"
    p = subprocess.Popen(["/bin/sh", "-c", 'curl -sf --retry 5 "$1" | gzip -dc', "sh", url], stdout=subprocess.PIPE, bufsize=1 << 22)
    for line in p.stdout:
        tab = line.find(b"\t")
        name = line[:tab]
        i, tag = index.get(name), None
        if i is None:
            cut = name.rfind(b"_")
            if cut < 1:
                continue
            i, tag = index.get(name[:cut]), which.get(name[cut + 1:])
            if i is None or tag is None:
                continue
        row = np.zeros(DECADES, np.int64)
        for cell in line[tab + 1:].split(b"\t"):
            y, n, _ = cell.split(b",")
            y = int(y)
            if 1800 <= y < 2020:
                row[(y - 1800) // 10] += int(n)
        if tag is None:
            counts[i] = row
        else:
            tags.setdefault(i, np.zeros(len(TAGS), np.int64))[tag] = row[10:].sum()
    if p.wait() != 0:
        raise RuntimeError(f"part {part} failed")
    np.savez(out, at=np.array(list(counts), np.int32), counts=np.array(list(counts.values()), np.int64).reshape(-1, DECADES),
             tag_at=np.array(list(tags), np.int32), tags=np.array(list(tags.values()), np.int64).reshape(-1, len(TAGS)))
    return part, f"{len(counts):,} words"


def main():
    PARTS.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(3, max_tasks_per_child=1) as pool:
        for part, note in pool.map(one, range(FILES)):
            print(part, note, flush=True)
    words = load_words()
    counts = np.zeros((len(words), DECADES), np.int64)
    tags = np.zeros((len(words), len(TAGS)), np.int64)
    for part in range(FILES):
        z = np.load(PARTS / f"{part:02}.npz")
        counts[z["at"]] += z["counts"]
        tags[z["tag_at"]] += z["tags"]
    totals = np.zeros(DECADES, np.int64)
    text = urllib.request.urlopen(BASE + "totalcounts-1").read().decode()
    for cell in text.split("\t"):
        f = cell.strip().split(",")
        if len(f) == 4 and 1800 <= int(f[0]) < 2020:
            totals[(int(f[0]) - 1800) // 10] += int(f[1])
    np.savez(HERE / "work" / "books.npz", words=np.array(words), counts=counts, tags=tags, totals=totals)
    print("spellings seen in Books:", int((counts.sum(1) > 0).sum()), "of", len(counts))


if __name__ == "__main__":
    sys.exit(main())
