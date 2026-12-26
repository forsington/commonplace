"""Step 6. The nearest words shown on a word's card.

A plain nearest list is full of rare words, and of one family (crepuscular:
crepuscularity, crepusculum, crepuscule...). So the list has three parts, the
nearest among common, uncommon and rare words, and only the nearest member of
each family is kept. The rarity dial moves the card from one part to the next.
Writes work/near.npy, int32[n, 24]: 10 common, 7 uncommon, 7 rare, -1 for none
"""
import re
from pathlib import Path

import numpy as np
import orjson

from text import read_lists

WORK = Path(__file__).parent / "work"
KEEP = (10, 7, 7)
PREFIX = re.compile(r"^(un|non|over|under|semi|self-|e-|pre|re|out|be|fore|mis|dis|anti|sub|super)(?=.{4})")


def stem(w):
    w = re.sub(r"[^a-z]", "", PREFIX.sub("", w.lower()))
    return w[: max(4, min(6, len(w) - 2))]


def same_family(a, b, sa, sb):
    return sa == sb or a.startswith(sb) or b.startswith(sa) or (len(sa) > 4 and sa in b) or (len(sb) > 4 and sb in a)


def diverse(word, candidates, names, stems, keep, taken=()):
    out = []
    for j in candidates:
        w = names[j]
        if j < 0 or same_family(word[0], w, word[1], stems[j]):
            continue
        if any(same_family(names[k], w, stems[k], stems[j]) for k in (*taken, *out)):
            continue
        out.append(j)
        if len(out) == keep:
            break
    return out


def main():
    words = [orjson.loads(line)["w"] for line in open(WORK / "words.jsonl", "rb")]
    names = [w.lower() for w in words]
    # Extremist is no word to set beside Salafi, nor heathen beside Mandaean, whatever the vectors say.
    unkind = {w.lower() for w in read_lists()["not beside people"]}
    people = {w.lower() for part in read_lists("peoples.txt").values() for w in part} | {w.lower() for part in ("disabled", "guarded") for w in read_lists()[part]}
    stems = [stem(w) for w in names]
    tiers = np.load(WORK / "knn_tiers.npy")
    near = np.full((len(names), sum(KEEP)), -1, np.int32)
    for i in range(len(names)):
        taken = []
        guarded = names[i] in people
        for k, keep in enumerate(KEEP):
            pick = diverse((names[i], stems[i]), [j for j in tiers[k, i].tolist() if j != i and not (guarded and names[j] in unkind)], names, stems, keep, taken)
            at = sum(KEEP[:k])
            near[i, at:at + len(pick)] = pick
            taken += pick
    np.save(WORK / "near.npy", near)
    print("words per list:", [round(float((near[:, a:a + k] >= 0).sum(1).mean()), 1) for a, k in ((0, 10), (10, 7), (17, 7))])


if __name__ == "__main__":
    main()
