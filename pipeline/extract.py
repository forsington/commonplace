"""Step 1. Stream the Wiktionary extract and keep what the later steps need.

Reads  raw/kaikki-en.jsonl.gz   (kaikki.org, extracted with wiktextract)
Writes work/extract.jsonl       one line per spelling, with every entry for it

Nothing is judged here: inflected forms, coarse senses and names are only
marked, and choose.py decides. A sense is
  [gloss, parent gloss or "", tags, topics, translations, mark, base word]
where mark is "" for a sense of its own, "form" for an inflected form, "alt"
for another spelling or an abbreviation, "slur" for one tagged as a slur or as
offensive, "coarse" for one tagged vulgar, "harsh" for one tagged derogatory or
pejorative, and "letter" for the name of a letter. The number of translations
says how central a sense is: people translate the main ones.

Also writes work/phrases.jsonl: the entries of phrases that a single word is
another spelling, a short form or a synonym of (health care for healthcare),
and work/inflections.jsonl: [word, part of speech, forms, forms that are marked
as old, rare or wrong], from the tables that the dictionary gives with a word.
"""
import collections
import gzip
import re
from pathlib import Path

import orjson

HERE = Path(__file__).parent
RAW = HERE / "raw" / "kaikki-en.jsonl.gz"
OUT = HERE / "work" / "extract.jsonl"

POS_KEEP = {
    "noun", "verb", "adj", "adv", "intj", "prep", "pron", "conj",
    "det", "num", "particle", "article", "name", "contraction", "postp",
}
POS_FOLD = {"article": "det", "postp": "prep"}
WORD_RE = re.compile(r"^[A-Za-zÀ-ÖØ-öø-ÿĀāĒēĪīŌōŪūŒœ]+(?:['’-][A-Za-zÀ-ÖØ-öø-ÿĀāĒēĪīŌōŪūŒœ]+)*$")
ALT = {
    "alt-of", "abbreviation", "initialism", "acronym", "misspelling", "clipping",
    "no-gloss", "empty-gloss", "translation-hub", "morpheme",
    "pronunciation-spelling", "eye-dialect", "misconstruction",
}
SLUR = {"offensive", "slur", "ethnic-slur"}
SAME = re.compile(r"Synonym of ([\w'’ -]+)")
SEX_TOPICS = {"sexuality", "sex", "BDSM", "pornography"}
HARSH = {"derogatory", "pejorative"}
SLUR_CATEGORY = re.compile(r"\bslurs?\b|English swear", re.I)
PERSON = re.compile(r"\b(person|persons|people|someone|somebody|one who|man|men|woman|women|girl|boy|child|member|descent|race|ethnic\w*|homosexual\w*|gay|lesbian|transgender|jews?|jewish|muslims?|blacks?|white|chinese|asian|african|mexican|indian|irish\w*|german|italian)\b", re.I)
LETTER = re.compile(r"^(the )?name of the .*(letter|kana|rune)|^the .*letter of the .*alphabet", re.I)


def coarse(sense, siblings):
    """How a sense is tagged as abuse, if it is. When a whole entry of many senses carries "derogatory" the tag is a slip in the extract."""
    tags = set(sense.get("tags", ()))
    names = [c.get("name", "") if isinstance(c, dict) else str(c) for c in sense.get("categories", ())]
    if SLUR & tags or any(SLUR_CATEGORY.search(n) for n in names) and PERSON.search(" ".join(sense.get("glosses", ())[-1:])):
        return "slur"  # the category often hangs on every sense of a word
    if "vulgar" in tags:
        return "coarse"
    if HARSH & tags and (len(siblings) < 4 or not all(HARSH & set(s.get("tags", ())) for s in siblings)):
        return "harsh"
    return ""


def clean_etymology(text, word):
    """The prose of an origin, without the trees that newer entries put before it."""
    lines = [line.strip() for line in (text or "").split("\n")]
    if lines[0] == "PIE word":
        lines = lines[2:]
    if lines and lines[0] == "Etymology tree":
        ends = [i for i, line in enumerate(lines) if line in (f"English {word}", f"English {word}.")]
        lines = lines[ends[-1] + 1:] if ends else []
    return next((re.sub(r"\s+", " ", line) for line in lines if len(line) > 3), "")

SAYS = re.compile(r"^(?:Agent noun|Verbal noun|Possessive form|Female equivalent) of (?:the verb to )?[\w'-]+[;:,] (.{6,})$", re.I)

# "Commonwealth and Ireland standard spelling of color." comes without the tag that marks another spelling.
SPELLED = re.compile(r"^((?:(?:the|a|an|and|or|in|usual|chiefly|mostly|now|standard|British|UK|US|U\.S\.|American?|North|Commonwealth|Canad(?:a|ian)|Australian?|Irish|Ireland|New|Zealand|South|Africa|India|English|Oxford|Philippines|Hong|Kong|Malaysia|Singapore|Caribbean|sometimes|modern|alternate"
                     r"|Non-Oxford|dated|former|old|older|alternative|variant|archaic|obsolete|non-?standard|less common|common|rare|uncommon|informal|simplified|anglicised|anglicized)[ ,/]+)+)"
                     r"(?:spelling|(?<=American )form|(?<=British )form) of ([\w'-]+)(?: \([^)]*\))?(?:[.,:;]|$)", re.I)
OLDER = re.compile(r"\b(dated|former|old|older|archaic|obsolete|non-?standard|rare|uncommon|less common|informal)\b", re.I)
FORM_TEXT = re.compile(r"^\([^)]*spelling[^)]*\) (?:present participle|simple past|past participle|plural|third-person)[^,;]* of ([\w'-]+)", re.I)


def read_entry(d):
    """An entry in the short form that the later steps read: part of speech, senses, origin, linked words, loose translations."""
    senses = []
    for s in d.get("senses", ()):
        glosses = s.get("glosses")
        tags = s.get("tags", [])
        if not glosses:
            continue
        gloss, parent = glosses[-1], glosses[0] if len(glosses) > 1 else ""
        base = ""
        if "form_of" in s or "form-of" in tags:
            mark, base = "form", (s.get("form_of") or [{}])[0].get("word", "")
            if m := SAYS.match(gloss):
                # "Agent noun of recruit; one who recruits, ..." says what the word means.
                gloss, mark, base = m[1][0].upper() + m[1][1:], "", ""
        elif m := FORM_TEXT.match(gloss):
            mark, base = "form", m[1]
        elif rough := coarse(s, d["senses"]):
            mark, base = rough, (s.get("alt_of") or [{}])[0].get("word", "")
        elif "alt_of" in s or ALT & set(tags) and len(gloss) < 25:
            mark, base = "alt", (s.get("alt_of") or [{}])[0].get("word", "")
        elif m := SPELLED.match(gloss):
            mark, base, tags = "alt", m[2], [*tags, "dated" if OLDER.search(m[1]) else "standard"]
        elif LETTER.search(gloss):
            mark = "letter"
        else:
            mark = ""
        senses.append([gloss, parent, tags, sorted(s.get("topics", []), key=lambda t: t not in SEX_TOPICS)[:4], len(s.get("translations", ())), mark, base])
    links = []
    for key in ("synonyms", "antonyms", "coordinate_terms", "hypernyms", "hyponyms", "related"):
        links += [x["word"] for x in d.get(key, ()) if "word" in x][:12]
    for s in d.get("senses", ()):
        if not coarse(s, d["senses"]):
            links += [x["word"] for key in ("synonyms", "antonyms") for x in s.get(key, ()) if "word" in x][:6]
    loose = len(d.get("translations", ()))
    return [POS_FOLD.get(d["pos"], d["pos"]), senses, clean_etymology(d.get("etymology_text"), d["word"]), links[:16], loose]


INFLECTED = {"plural", "past", "participle", "present", "gerund", "third-person", "comparative", "superlative"}
NO_FORM = {"table-tags", "inflection-template", "class", "canonical", "romanization", "alternative", "abbreviation", "error-unknown-tag", "possessive", "second-person"}
# A form with one of these tags does not stand in the way of another word's plain form.
WEAK = {"obsolete", "archaic", "dated", "rare", "uncommon", "dialectal", "nonstandard", "proscribed", "misspelling", "humorous", "slang", "euphemistic", "Internet", "childish", "Scotland",
        "Northern-England", "pronunciation-spelling", "historical", "regional", "hypercorrect", "informal", "poetic"}


def inflections(d):
    """The inflected forms that the dictionary's tables give for an entry: the usual ones, and the marked ones."""
    usual, marked = {}, {}
    for f in d.get("forms", ()):
        tags, form = set(f.get("tags", ())), f.get("form", "")
        if INFLECTED & tags and not NO_FORM & tags and form != d["word"] and WORD_RE.match(form) and len(form) > 1:
            (marked if WEAK & tags else usual)[form] = None
    return list(usual), [f for f in marked if f not in usual]


def main():
    OUT.parent.mkdir(exist_ok=True)
    # Entries go to a spool file and only their places stay in memory, which keeps this step small.
    spool = OUT.with_suffix(".spool")
    words = collections.defaultdict(list)
    count, phrases = collections.Counter(), set()
    with gzip.open(RAW, "rb") as f, open(spool, "wb") as tmp, open(OUT.with_name("inflections.jsonl"), "wb") as tables:
        for line in f:
            d = orjson.loads(line)
            count["entries read"] += 1
            w = d["word"]
            if d.get("lang_code") != "en" or d["pos"] not in POS_KEEP or len(w) > 30 or not WORD_RE.match(w):
                continue
            if len(w) == 1 and w not in ("a", "I", "O"):
                continue
            # A capital first letter is allowed (Gothic, Kafkaesque); more is an abbreviation.
            if any(c.isupper() for c in w[1:]) and "-" not in w:
                continue
            entry = read_entry(d)
            if not entry[1]:
                continue
            # A solid word may be another spelling of a phrase, which is an entry of its own that this file leaves out.
            for sense in entry[1]:
                if sense[5] == "alt" and " " in sense[6] and "-" not in w and "misspelling" not in sense[2]:
                    phrases.add(sense[6])
                elif sense[5] == "" and (m := SAME.match(sense[0])) and " " in m[1]:
                    phrases.add(m[1])
            usual, marked = inflections(d)
            if usual or marked:
                tables.write(orjson.dumps([w, entry[0], usual, marked]) + b"\n")
            data = orjson.dumps(entry)
            words[w].append((tmp.tell(), len(data)))
            tmp.write(data)
            count["entries kept"] += 1
    with open(OUT, "wb") as f, open(spool, "rb") as tmp:
        for w in sorted(words):
            parts = []
            for at, size in words[w]:
                tmp.seek(at)
                parts.append(tmp.read(size))
            f.write(b'{"w":' + orjson.dumps(w) + b',"e":[' + b",".join(parts) + b"]}\n")
    spool.unlink()
    count["spellings"] = len(words)
    found = collections.defaultdict(list)
    with gzip.open(RAW, "rb") as f:
        for line in f:
            d = orjson.loads(line)
            if d["word"] in phrases and d.get("lang_code") == "en" and d["pos"] in POS_KEEP:
                found[d["word"]].append(read_entry(d))
    with open(OUT.with_name("phrases.jsonl"), "wb") as f:
        for w in sorted(found):
            f.write(orjson.dumps({"w": w, "e": found[w]}) + b"\n")
    count["phrases that a word spells"] = len(found)
    (HERE / "work" / "extract.json").write_bytes(orjson.dumps(count, option=orjson.OPT_INDENT_2))
    for k, v in count.items():
        print(f"{v:>9,}  {k}")


if __name__ == "__main__":
    main()
