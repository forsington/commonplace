"""Step 9. Pack everything for the browser into ../public/data.

Words are numbered from the commonest to the rarest, as in work/words.jsonl.
  map.bin         x u16, y u16, rarity u8, flags u8 (each as one array), gzip
  words.bin       the words, one per line, gzip
  forms.bin       "went", a tab and "go" per line: contractions, other
                  spellings, misspellings, and every inflected form that
                  cutting off its ending would not lead to its word, gzip
  names.bin       names that are not on the map (London, Peter), so that the
                  search can say so, one per line, gzip. After a tab: 1, 2
                  or 3 for whether the name or the word goes first, see
                  name_answers(), and after another the word
  left.bin        words left out as abuse, as sorted u32 hashes, so that the
                  search can say so and offer nothing in their place, gzip
  meta.json       counts, the rarity scale, the regions, and the sets of words
                  that are lettered together
  entries/N.bin   256 words each: definitions, etymology, nearest words,
                  decades, other spellings
"""
import gzip
import json
import re
import shutil
import unicodedata
from pathlib import Path

import numpy as np
import orjson
import wordfreq

from text import DANGLING, EMAIL, MARKUP, URL, LeftOut, Quiet, clean_origin, harmful, read_lists, read_sets, settle, settle_origin, squash

HERE = Path(__file__).parent
CORRECTIONS = json.loads((HERE / "corrections.json").read_text())
WORK = HERE / "work"
OUT = HERE.parent / "public" / "data"
SHARD = 256
COMMON_BASE = 20000  # the forms of this many words from the commonest are all shipped, however rare the form
TIERS = ((0, 10), (10, 17), (17, 24))  # columns of near.npy: common, less common and rare
POS = {"noun": 0, "name": 0, "verb": 1, "adj": 2, "adv": 3}
POS_NAME = {"name": "noun", "adj": "adjective", "adv": "adverb", "intj": "interjection", "prep": "preposition", "conj": "conjunction",
            "pron": "pronoun", "det": "determiner", "num": "numeral"}
CONTRACTIONS = {"don't": "do", "doesn't": "do", "didn't": "do", "can't": "can", "won't": "will", "couldn't": "could", "wouldn't": "would",
                "shouldn't": "should", "isn't": "be", "aren't": "be", "wasn't": "be", "weren't": "be", "ain't": "be", "hasn't": "have",
                "haven't": "have", "hadn't": "have", "mustn't": "must", "mightn't": "might", "needn't": "need", "shan't": "shall",
                "i'm": "I", "i'll": "I", "i've": "I", "i'd": "I", "it's": "it", "it'll": "it", "he's": "he", "he'll": "he", "he'd": "he",
                "she's": "she", "she'll": "she", "she'd": "she", "we're": "we", "we'll": "we", "we've": "we", "we'd": "we", "you're": "you",
                "you'll": "you", "you've": "you", "you'd": "you", "they're": "they", "they'll": "they", "they've": "they", "they'd": "they",
                "that's": "that", "there's": "there", "here's": "here", "what's": "what", "who's": "who", "where's": "where", "how's": "how",
                "let's": "let", "could've": "could", "would've": "would", "should've": "should", "might've": "might", "must've": "must",
                "there'll": "there", "there'd": "there", "that'll": "that", "that'd": "that", "it'd": "it", "who'll": "who", "who'd": "who",
                "who've": "who", "how'd": "how", "why'd": "why", "why's": "why", "when's": "when", "where'd": "where", "what'd": "what",
                "y'all": "you", "c'mon": "come", "y'know": "know"}
# They are often typed without the apostrophe.
CONTRACTIONS |= {k.replace("'", ""): v for k, v in CONTRACTIONS.items() if k.replace("'", "") not in ("were", "well", "ill", "hell", "shell", "wed", "id", "its", "lets")}


def squeeze(data):
    return gzip.compress(data, 9, mtime=0)


def tidy(text):
    """Even spaces and no loose end. What a text may say is settled before, in text.py."""
    text = re.sub(r"\s+([,;]|\.(?!\w))", r"\1", re.sub(r"\s+", " ", text)).strip()
    end = text.rstrip(" ,;:")
    if end != text:
        # A colon led to a list that is left out; a comma or semicolon to the rest of a sentence.
        text = end + ("…" if end and end[-1] not in ".!?…" and text[len(end):].strip() != ":" else "" if end and end[-1] in ".!?…" else ".")
    return text


def shorten(text, limit):
    """Cut at the end of a sentence or clause, else at a word. Text goes in, text comes out: never nothing."""
    text = tidy(text)
    if len(text) <= limit:
        return text
    cut = text[:limit]
    for mark, end in ((". ", "."), ("; ", "…")):
        at = cut.rfind(mark)
        while at > 0 and re.search(r"\b(e\.g|i\.e|etc|cf|c|ca|esp|vs|[A-Z])$", cut[:at]):
            at = cut.rfind(mark, 0, at)
        if at > limit * 0.45:
            return whole(cut[:at], end)
    return whole(cut[: cut.rfind(" ")], "…")


def whole(text, end):
    """A cut text without the bracket or the "such as" that it broke off in."""
    if text.count("(") > text.count(")") and text.rfind("(") > 10:
        text = text[: text.rfind("(")]
    return DANGLING.sub("", text).rstrip(" ,;:(") + end


def corrected(row):
    """The senses of a word, with those set right by hand in corrections.json."""
    fixes = CORRECTIONS.get(row["w"]) or CORRECTIONS.get(row["r"], {})
    out = []
    for pos, gloss, tags in row["s"]:
        hand = next((new for old, new in fixes.items() if old != "first" and gloss.startswith(old)), None)
        out.append([pos, settle(gloss) if hand is None else hand, tags])
    if "first" in fixes:
        pos, text = fixes["first"].split(": ", 1)
        out.insert(0, [pos, text, []])
    kept = [s for s in out if s[1]][: max(3, len(row["s"]))]
    return kept or row["s"]


def senses_of(row):
    out = []
    for pos, gloss, tags in corrected(row):
        text = shorten(gloss, 240)
        if len(re.sub(r"\W", "", text)) < 2:
            continue
        if re.sub(r"\W", "", text).lower() in [re.sub(r"\W", "", x[1]).lower() for x in out]:
            continue  # two parts of speech, or two senses alike once their notes are off
        line = [POS_NAME.get(pos, pos), text]
        if tags:
            line.append([t.replace("nonce-word", "nonce word").replace("-", " ") for t in tags])
        out.append(line)
    return out


def origin_of(row):
    text = shorten(settle_origin(clean_origin(row["o"])), 330) if row["o"] else ""
    return "" if len(text) < 5 else text


def fold(s):
    """As fold() in src/search.ts: small letters, no accents, straight quotes."""
    s = unicodedata.normalize("NFD", s.lower().replace("æ", "ae").replace("œ", "oe").replace("’", "'"))
    return re.sub("[\u0300-\u036f]", "", s)


def stems(w):
    """As stems() in src/search.ts: the words that a regular form may come from."""
    out = []
    if w.endswith(("ies", "ied")):
        out.append(w[:-3] + "y")
    if w.endswith(("ier", "iest")):
        out.append(re.sub(r"ie(r|st)$", "y", w))
    if w.endswith("es"):
        out.append(w[:-2])
    if w.endswith("s"):
        out.append(w[:-1])
    for end in ("ed", "er", "est", "ing"):
        if w.endswith(end):
            s = w[: -len(end)]
            out += ([s[:-1]] if re.search(r"([bdfglmnprtz])\1$", s) else []) + [s + "e", s]
    return [s for s in dict.fromkeys(out) if len(s) > 1 and s != w]


def irregular_forms(forms, names, printed):
    """{form: word} for every form that the search would lead to another word, or to none, by cutting off its ending."""
    card = {}
    for i, w in enumerate(names):
        card.setdefault(fold(w), i)
    at = {w: i for i, w in enumerate(names)}
    spelled = set(json.loads((WORK / "spelled.json").read_text()))
    by_list = {x.split(": ")[0] for x in read_lists()["lead"]}
    known = lambda f: printed(f) >= 1000 or wordfreq.zipf_frequency(f, "en") >= 1.5
    out, settled = {}, set()
    for f, base in [*((f, b) for f, b in CONTRACTIONS.items() if b in at), *sorted(forms.items(), key=lambda x: (x[0] != fold(x[0]), x[0]))]:
        q = fold(f)
        if base not in at or q in out or q in settled or "\t" in f:
            continue
        if q in card:
            own = names[card[q]]
            # lent is a form of lend and copt hardly ever one of cop, so Lent gives way and Copt does not.
            if f != q or own[0].islower() or f in at or f not in by_list and printed(f) <= printed(own):
                continue
        else:
            cut = min((card[s] for s in stems(q) if s in card), default=None)
            settled.add(q)
            if cut is not None and names[cut] == base:
                continue
            if cut is None and f not in spelled and f not in CONTRACTIONS and at[base] >= COMMON_BASE and not known(f):
                continue
        out[q] = base
    return out


def write_inflected(names):
    """The inflected forms of the 20,000 commonest words by the dictionary's tables, so that a test can look all of them up."""
    common = set(names[:COMMON_BASE])
    of = {}
    for line in open(WORK / "inflections.jsonl", "rb"):
        w, _, usual, _ = orjson.loads(line)
        if w in common:
            of.setdefault(w, dict()).update(dict.fromkeys(f for f in usual if f != w and " " not in f))
    text = "\n".join(" ".join([w, *of[w]]) for w in names if of.get(w))
    (Path(__file__).parent / "checks" / "inflected.txt.gz").write_bytes(squeeze(text.encode()))


def read_words(name, part):
    """The words of one part of a list that holds several on a line."""
    return " ".join(read_lists(name)[part]).split()


def cited_names():
    """The names of checks/census_names.txt and checks/world_names.txt, with their capitals."""
    out = []
    for part, lines in read_lists("checks/world_names.txt").items():
        out += lines if part in ("countries", "cities") else " ".join(lines).split()
    for part in ("first", "last"):
        out += [w.capitalize() for w in read_words("checks/census_names.txt", part)]
    return out


def name_answers(found, leads, forms, names, printed):
    """{name: (which goes first, word shown with it or "")} for the names that are not words of the map letter by letter.

    1: the name goes first however it is typed. 2: it goes first when typed with its capital, and the word when typed small,
    as with Woods and woods. 3: the word goes first and the name is told below it. Which it is comes from the books: how
    often the capital form is printed, and how often the small one. found gives the word that each name is a form of, if any:
    Gibbons and gibbon. A word that only shares letters with the name is not shown: James is no jam."""
    card = {}
    for i, w in enumerate(names):
        card.setdefault(fold(w), i)
    here, exact = set(names), {w.lower() for w in names}
    lists = read_lists()
    by_list = dict(x.split(": ") for x in lists["lead"])
    listed = dict.fromkeys(cited_names())
    first = {w.capitalize() for w in lists["name"]}
    listed.update(dict.fromkeys([*first, *(w.capitalize() for w in read_words("checks/absent_common.txt", "names"))]))
    half, kept = set(lists["name with its capital"]), set(lists["no name"])
    listed.update(dict.fromkeys(w.capitalize() for w in half))
    scraps = {w for kind, lines in read_lists("checks/absent_common.txt").items() if kind != "names" for line in lines for w in line.split()}
    out = {}
    for w in {**listed, **found}:
        low, q = w.lower(), fold(w)
        if low in exact or low in out:
            continue
        shown = by_list.get(low) or found.get(w) or (forms.get(q) if w not in found else "") or ""
        if low in half and not shown:
            shown = next((names[card[s]] for s in stems(q) if s in card), "")
        shown = shown if shown in here else ""
        opens = shown or q in card or q in forms or any(s in card for s in stems(q))
        cap, small = printed(w), printed(low) + (printed(names[card[q]]) if q in card else 0)
        if w in listed:
            if low in half:
                rank = 2
            elif w in first or not opens or q != low or cap >= small:
                rank = 2 if low in by_list else 1
            else:
                rank = 2 if cap > 0.3 * small else 3
        elif low in scraps or low in kept or low in by_list:
            rank = 0
        elif w in leads or low in leads:
            rank = 0  # Koran is a spelling of Qur'an, and Greeks are more than one Greek
        elif opens:
            rank = 1 if cap > (4 if len(w) < 4 or q in card else 15) * small else 0
        else:
            rank = 1 if len(w) > 3 and w.isascii() else 0
        if rank == 1 and low[:3] != fold(shown)[:3]:
            shown = ""  # Under a name goes a word that it is seen to be a form of: Gibbons and gibbon, not Yeats and gate.
        if rank:
            out[low] = (w, rank, shown)
    return {w: (rank, shown) for w, rank, shown in out.values()}


def fnv(text):
    """The 32-bit FNV-1a hash, which src/search.ts computes as well."""
    h = 0x811C9DC5
    for b in text.encode():
        h = (h ^ b) * 0x01000193 & 0xFFFFFFFF
    return h


def typical(rows, xy, z):
    """Words that speak for the place they are in: close in meaning to the words around them on the map."""
    X = np.load(WORK / "vectors.npy", mmap_mode="r")
    side = 48
    square = np.minimum((xy * side).astype(int), side - 1)
    square = square[:, 0] * side + square[:, 1]
    order = np.argsort(square, kind="stable")
    cos = np.zeros(len(rows), np.float32)
    for ids in np.split(order, np.flatnonzero(np.diff(square[order])) + 1):
        V = np.asarray(X[np.sort(ids)], np.float32)
        centre = V.mean(0)
        cos[np.sort(ids)] = V @ (centre / max(np.linalg.norm(centre), 1e-9))
    # Compared with words about as common, since common words are close to everything.
    good = np.zeros(len(rows), bool)
    plain = np.array([r["s"][0][0] in ("noun", "adj", "verb") and len(r["w"]) <= 13 and "-" not in r["w"] for r in rows])
    for band in np.array_split(np.arange(len(rows)), 60):
        good[band] = cos[band] >= np.quantile(cos[band], 0.72)
    return good & plain


def main():
    rows = [orjson.loads(line) for line in open(WORK / "words.jsonl", "rb")]
    names = [r["w"] for r in rows]
    n = len(rows)
    xy = np.load(WORK / "map_xy.npy")
    near = np.load(WORK / "near.npy")
    books = np.load(WORK / "books.npz")
    at = {w: i for i, w in enumerate(books["words"].tolist())}
    here = np.array([at.get(w, -1) for w in names])
    printed = books["counts"]
    counts = printed[here] * (here >= 0)[:, None]
    for i, r in enumerate(rows):
        for x in r["v"]:
            if x in at:
                counts[i] += printed[at[x]]
    seen = printed[:, 10:].sum(1)
    printed_of = lambda w: int(seen[at[w]]) if w in at else 0
    del printed
    share = counts / books["totals"]
    top = np.maximum(share.max(1), 1e-30)

    # The rarity scale is half frequency, half rank, so that the dial has words along all of it.
    z = np.array([r["z"] for r in rows])
    linear = (z[0] - z) / (z[0] - z[-1])
    ranked = np.arange(n) / (n - 1)
    byte = np.round(255 * (linear + ranked) / 2).astype(np.uint8)
    zipf_at = [float(np.interp(b, byte, z)) for b in np.linspace(0, 255, 65)]

    senses = [senses_of(r) for r in rows]
    blank = [w for w, s in zip(names, senses) if not s]
    if blank:
        raise SystemExit(f"{len(blank)} words have no definition: {blank[:20]}")
    code = np.array([POS.get(corrected(r)[0][0], 4) for r in rows], np.uint8)
    own = np.array([r["k"] is not None for r in rows])
    flag = np.array([r["f"] for r in rows])
    flags = code | np.where(own, 0, 0x10).astype(np.uint8) | np.where(flag == 1, 0x20, 0).astype(np.uint8) | np.where(flag == 2, 0x40, 0).astype(np.uint8)

    flags |= np.where(typical(rows, xy, z), 0x08, 0).astype(np.uint8)

    quiet = Quiet()
    flags |= np.array([0x80 if quiet(w, [line[1] for line in s]) else 0 for w, s in zip(names, senses)], np.uint8)

    left = LeftOut()
    origins = [origin_of(r) for r in rows]
    bad = [w for w in names if left("abuse", w)]
    for r, lines, origin in zip(rows, senses, origins):
        texts = [line[1] for line in lines] + [origin]
        if not left("spared", r["w"]):
            bad += [(r["w"], t) for t in texts[:-1] if harmful(t)]
        bad += [(r["w"], t) for t in texts for p in (URL, EMAIL, MARKUP) if p.search(t)]
    if bad:
        raise SystemExit(f"{len(bad)} words or texts that must not be shipped: {bad[:20]}")

    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "entries").mkdir(parents=True)
    q = np.round(xy * 65535).astype("<u2")
    (OUT / "map.bin").write_bytes(squeeze(q[:, 0].tobytes() + q[:, 1].tobytes() + byte.tobytes() + flags.tobytes()))
    (OUT / "words.bin").write_bytes(squeeze("\n".join(names).encode()))
    at_name = set(names)
    leads = {f: w for f, w in json.loads((WORK / "forms.json").read_text()).items() if w in at_name}
    forms = irregular_forms(leads, names, printed_of)
    (OUT / "forms.bin").write_bytes(squeeze("\n".join(f"{f}\t{w}" for f, w in forms.items()).encode()))
    write_inflected(names)
    called = name_answers(json.loads((WORK / "names.json").read_text()), leads, forms, names, printed_of)
    (OUT / "names.bin").write_bytes(squeeze("\n".join("\t".join([w, *([str(rank), shown] if shown else [str(rank)] if rank > 1 else [])]) for w, (rank, shown) in sorted(called.items())).encode()))
    gone = {squash(w) for w in json.loads((WORK / "left.json").read_text())} - {squash(w) for w in [*names, *called]}
    (OUT / "left.bin").write_bytes(squeeze(np.array(sorted(map(fnv, gone)), "<u4").tobytes()))

    total = 0
    for s in range(0, n, SHARD):
        shard = []
        for i in range(s, min(n, s + SHARD)):
            decades = np.round(99 * share[i] / top[i]).astype(int).tolist() if counts[i].sum() >= 60 else []
            shard.append([senses[i], origins[i], [[int(j) for j in near[i, a:b] if j >= 0] for a, b in TIERS], decades, rows[i]["v"]])
        data = squeeze(orjson.dumps(shard))
        total += len(data)
        (OUT / "entries" / f"{s // SHARD}.bin").write_bytes(data)

    source = orjson.loads((WORK / "regions.json").read_bytes())
    regions = [{k: (round(r[k], 5) if isinstance(r[k], float) else r[k]) for k in ("name", "level", "x", "y", "angle", "bend", "half", "n")} for r in source]
    number = {w: i for i, w in enumerate(names)}
    sets = read_sets()
    if lost := [w for s in sets for w in s if w not in number]:
        raise SystemExit(f"sets.txt names words that are not on the map: {lost}")
    chosen = json.loads((WORK / "chosen.json").read_text())
    facts = {
        "leftOut": sum(v for k, v in chosen.items() if k.startswith("abuse")),
        "definitionOnly": int((~own).sum()),
        "inBooks": int((flag == 0).sum()),
        "loved": len(read_lists("loved.txt")["keep"]),
        "spellings": sum(bool(r["v"]) for r in rows),
        "unseen": int((flag == 2).sum()),
        "forms": len(forms),
    }
    meta = dict(count=n, shardSize=SHARD, zipfAt=[round(v, 3) for v in zipf_at],
                histogram=np.histogram(byte / 255, 128, (0, 1))[0].tolist(), regions=regions, sets=[[number[w] for w in s] for s in sets], facts=facts)
    (OUT / "meta.json").write_bytes(orjson.dumps(meta))
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"{n:,} words, {len(regions)} regions, {len(forms):,} forms; entries {total / 1e6:.1f} MB, all data {size / 1e6:.1f} MB; {facts}")


if __name__ == "__main__":
    main()
