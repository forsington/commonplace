"""One word, several spellings. Used by choose.py.

Wiktionary keeps the definition of a word under one spelling and lets the others
point to it: colour to color, but favorite to favourite. On the map a word is
one point, under its commonest spelling. The other spellings lead a search to it,
and its card shows those that are in use today.

A misspelling (villian, specificly) is no spelling of its own: it leads to the
right one, and no card shows it.
"""
import functools
import re

import orjson

SHORT = {"abbreviation", "initialism", "acronym", "clipping", "ellipsis"}
# A spelling with one of these tags still leads to its word, but the card does not offer it.
FADED = {"obsolete", "archaic", "dated", "pronunciation-spelling", "eye-dialect", "misspelling", "misconstruction", "deliberate", "nonstandard",
         "rare", "uncommon", "dialectal", "slang", "Internet", "hypercorrect", "poetic", "humorous", "Scotland", "Northern-England", "historical", "proscribed", "childish"}
WRONG = {"misspelling", "misconstruction"}
WRONG_TEXT = re.compile(r"^(?:common |frequent |deliberate |rare |nonstandard |archaic |spelling |or |form )*(?:misspelling|misspelled form|misconstruction|mispronunciation|elongated form|typo|typographical error) (?:of|for) ([\w'-]+)", re.I)

# Some spellings that are the rule in one country are marked rare or nonstandard for another: recognise, dialog.
STANDARD = {"UK", "US", "British", "Commonwealth", "Canada", "Australia", "Ireland", "Non-Oxford", "standard", "American"}
WRONG_TEXT_IN = re.compile(rb"misspelled form of|longated form of|misspelling of")


class Dictionary:
    """The entries of any word or phrase, read from disk when asked for."""

    def __init__(self, work):
        self.file = open(work / "extract.jsonl", "rb")
        self.at = {}
        self.varied = []  # lines that hold another spelling
        while True:
            start = self.file.tell()
            line = self.file.readline()
            if not line:
                break
            w = orjson.loads(line[5:line.index(b',"e":[')])
            self.at[w] = start
            if b'"alt"' in line or WRONG_TEXT_IN.search(line):
                self.varied.append(w)
        self.phrases = {d["w"]: d["e"] for d in map(orjson.loads, open(work / "phrases.jsonl", "rb"))}

    @functools.lru_cache(4096)
    def raw(self, word):
        self.file.seek(self.at[word])
        return self.file.readline()

    def __call__(self, word):
        if word in self.at:
            return orjson.loads(self.raw(word))["e"]
        return self.phrases.get(word, [])


def common_error(entries, word, printed):
    """The right spelling, when a word is mainly a misspelling of another, whatever else the dictionary has for it (villian)."""
    own = [s for e in entries for s in e[1] if s[5] in ("", "harsh")]
    said = [m[1] for s in own if (m := WRONG_TEXT.match(s[0]))]
    if own and len(said) == len(own):
        return said[0]
    for e in entries:
        for s in e[1]:
            if s[5] == "alt" and WRONG & set(s[2]) and s[6] and " " not in s[6] and sum(x[4] for x in own) <= 2 and printed(s[6]) > 20 * printed(word):
                return s[6]
    return None


# How British and American spellings differ, as a rule.
TURNS = [(re.compile(a), b) for a, b in (
    (r"(?<=[aeiouy][a-z])our|(?<=[aeiouy][a-z][a-z])our|(?<=[aeiouy][a-z][a-z][a-z])our", "or"), (r"ould", "old"), (r"is(?=e$|ed$|es$|er$|ers$|ing$|ings$|able$|ation$|ations$|ational$)", "iz"), (r"ys(?=e$|ed$|er$|ing$)", "yz"),
    (r"ll(?=ed$|ing$|ings$|er$|ers$|or$|ist$|ee$|able$)", "l"), (r"ae(?!ne$|noi|noate)", "e"), (r"(?<![pn])oe(?!r$|like|ver|d$)", "e"), (r"([tb])re$", r"\1er"), (r"sulph", "sulf"), (r"ogue$", "og"), (r"ence$", "ense"),
    (r"(?<=ski)l(?=ful)|(?<=fulfi)l(?=ment|$)", "ll"), (r"ss(?=ed$|ing$|es$)", "s"), (r"(?<=[dt]o)troph(?=in$|ic$)", "trop"), (r"mm(?=olog)", "m"), (r"yre$", "ire"),
)]
EMPTY = set("a an the of to or in is that which something someone somebody any one who by for with as be used from on and other it its s etc being having esp especially".split())


def turned(word):
    """The American spelling of a British word, by the rules above, and None if they change nothing."""
    out = word
    for pattern, new in TURNS:
        out = pattern.sub(new, out)
    return out if out != word else None


def meaning(entries):
    """The words of each of the first senses, in American spelling and without endings."""
    out = []
    for e in entries:
        for s in [s for s in e[1] if s[5] == ""][:4]:
            words = [turned(w) or w for w in re.findall(r"[a-z]+", s[0].lower())]
            out.append({re.sub(r"(?:ation|ing|ed|es|e|s)$", "", w) for w in words if w not in EMPTY})
    return [x for x in out if x]


def alike(a, b):
    """Whether two words say the same: one sense of each shares most of its words."""
    return any(len(x & y) >= min(2, len(x), len(y)) and len(x & y) >= 0.5 * min(len(x), len(y)) for x in meaning(a)[:6] for y in meaning(b)[:6])


def same(a, b):
    return a.lower() == b.lower()


def group(dictionary, printed, left, pairs, listed=(), spoken=lambda w: 9):
    """{root: (spelling to show on the map, other spellings in use, all other spellings)} and {misspelling: right spelling}."""
    to, faded, wrong, twins = {}, {}, {}, []
    inflected, standard = set(), set()
    for w in dictionary.varied:
        entries = [e for e in dictionary(w) if e[0] != "contraction"]
        spelled, own, first = [], [], None
        for e in entries:
            for s in e[1]:
                gloss, _, tags, _, trans, mark, base = s
                if mark == "alt" and base and base != w and not SHORT & set(tags) and (" " not in base or "-" not in w):
                    spelled.append((base, set(tags) | ({"misspelling"} if WRONG_TEXT.search(gloss) else set())))
                    first = first or "alt"
                elif mark != "form" and "ellipsis" not in tags:
                    own.append(trans if mark == "" else 99)
                    first = first or "own"
        if any(s[5] == "form" for e in entries for s in e[1]):
            inflected.add(w)
        if left("apart", w):
            continue
        if right := common_error(entries, w, printed):
            wrong[w] = right
            continue
        if not spelled:
            continue
        base, tags = spelled[0]
        if base not in dictionary.at and base not in dictionary.phrases:
            continue
        if own and w not in pairs:
            # A word that also has senses of its own stays apart, unless they are hardly more than a note.
            if first == "own" or sum(own) > 0 or len(own) > 2 and not STANDARD & tags or FADED & tags and not STANDARD & tags:
                continue
        if WRONG & tags:
            if w not in inflected or printed(w) <= printed(base):  # taught is a form of teach first, and only then a slip for taut
                wrong[w] = base
            continue
        to[w] = base
        if STANDARD & tags:
            standard.add(w)
        faded[w] = bool(FADED & tags) and not STANDARD & tags
    # Pairs that Wiktionary defines twice, once in each spelling: marvellous and marvelous.
    for w in dictionary.at:
        v = turned(w) if w.isalpha() and w.islower() and len(w) > 3 else None
        if v and v in dictionary.at and w not in to and v not in to and w not in wrong and v not in wrong and printed(w) and printed(v) and not left("apart", w):
            a, b = dictionary(w), dictionary(v)
            if alike(a, b):
                weight = lambda es: sum(s[4] for e in es for s in e[1])
                short, full = (w, v) if weight(a) <= weight(b) else (v, w)
                to[short], faded[short] = full, False
                twins.append((w, v))
    for w, base in pairs.items():
        to.pop(base, None)
        to[w], faded[w] = base, False
    groups = {}
    for w in to:
        root, seen = w, {w}
        while root in to and to[root] not in seen:
            root = to[root]
            seen.add(root)
        if root != w and root not in to:
            groups.setdefault(root, []).append(w)
    out = {}
    for root, others in groups.items():
        rate = lambda w: printed(w) if "-" not in w and " " not in w else 0
        parted = "-" in root or " " in root

        def fit(w):
            """Whether a spelling may stand for the word. One printed far more often than its word is mostly something else
            (ur, mich, gentlemen for a men's room), and the counts of a closed form (selfcontrol, drawingroom) are mostly
            hyphens lost at the end of a line, so there the web has to know it."""
            if left("junk", w):
                return False
            if parted:
                return spoken(w) >= (3 if "-" in root else 2.2) or w in standard
            return (w not in inflected or root in (turned(w), w) or turned(root) == w) and (w in standard or w in pairs or rate(w) <= 20 * rate(root))

        able = [w for w in others if fit(w) and not faded[w] and w.isalpha() and rate(w) >= 1000 and (w[0].isupper() <= root[0].isupper()) and not (same(w, root) and left("lower", w))]
        lead = max(able, key=rate, default=None)
        if lead is None or rate(lead) <= rate(root) and " " not in root:
            lead = root
        if named := [w for w in [root, *others] if w in listed]:
            # A people goes by the name that peoples.txt gives it.
            lead = max(named, key=rate)

        def foreign(w):
            """Whether a spelling is in truth another word: a form that is commoner than the lead, as with grew, which is a
            form of grow and hardly ever the Scots verb grue, or a name in small letters, as with rio for the coin ryo."""
            if w in pairs or w in listed or parted or "-" in w or " " in w or w in standard or same(w, lead) or turned(w) == lead or turned(lead) == w or rate(w) < 1e5:
                return False
            return rate(w) > 3 * rate(lead) if w in inflected else rate(w) > 8 * rate(lead) and w.islower() and printed(w.capitalize()) > printed(w)

        rest = [w for w in dict.fromkeys([root] + others) if w != lead and (w == root or not foreign(w))]
        shown = sorted((w for w in rest if not faded.get(w) and not same(w, lead) and (not parted or not w.isalpha() or fit(w)) and (" " in w or "-" in w or rate(w) >= max(300, 0.002 * rate(lead)))), key=rate, reverse=True)
        out[root] = (lead, shown[:3], rest)
    group.twins = twins  # for a reader to check
    return out, wrong
