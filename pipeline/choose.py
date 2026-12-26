"""Step 3. Choose the words for the map, and the senses that a card shows.

Nothing in Wiktionary says which sense of a word is the usual one, so two
measures of use decide. Google Books tells how often a spelling is printed as a
noun, a verb and so on, and in small or capital letters. The number of
translations of a sense tells how central it is within its part of speech.

A word is on the map only if it has been in print: Google Books holds the
spelling at least PRINTED times since 1900, or wordfreq knows it. Neither source
counts a hyphenated word as one, so such a word needs translations into other
languages instead.

A sense is dropped when it is tagged vulgar, offensive or a slur, when
text.harmful() objects to what it says, when it is slang for a part of the body
or for sex, and when it is no definition (a heading, a quotation, a pointer to
another entry). A word goes when no sense is left, and also when the dropped
sense is the one people mean. The tags "derogatory" and "pejorative" do not drop
a sense, unless its contempt is for a group of people: idiot and moron are
ordinary words. Where a word has a plain sense too, the card keeps to that.

One word is one point, whatever its spellings: see spellings.py.

A word is left out as well when it is
  - mostly an inflected form or a short form of another word (went, mice, min),
    unless it is far more common than that word (jeans, bonkers) or listed under
    [short] in left_out.txt (bike, exam);
  - a name of a person, a place or a make; peoples, languages, faiths, days,
    months and feasts stay, and so do adjectives such as Gothic;
  - the rarer twin of a spelling that differs only in its first letter (jew),
    unless listed under [upper] (May, March);
  - listed in left_out.txt;
  - without a vector and little used.

loved.txt lists rare words that are kept though they are under the bar of PRINTED.
peoples.txt lists peoples, languages and faiths that are kept whatever these
rules say, as long as the dictionary has a sense for them. The people come first
on the card, then the language.

Writes work/chosen.jsonl, one word per line:
  w word, p main part of speech, s senses to show, o origin,
  d every sense in order of use (for the vectors), l linked words,
  v other spellings in use, r the spelling that Wiktionary defines, if another,
  z frequency as a Zipf value, f 0 counted, 1 estimated, 2 not seen in Books

Zipf value = log10 of occurrences per billion words. It is the mean of wordfreq
(many kinds of modern text) and Google Books, 1900 to 2019, where both know the
word, else the one that does. wordfreq does not tell china from China, nor the
verb found from the past of find, so both are scaled to the share of use that is
the word's own. Hyphenated words are not counted by either source as one word;
wordfreq works them out from the parts, which is far too high, so the value is
lowered and marked as an estimate.

Also writes work/forms.json, the forms that lead a search to their dictionary word.
"""
import collections
import gzip
import json
import re
import sys
from pathlib import Path

import numpy as np
import orjson
import wordfreq

import spellings
from text import BAD_TAGS, BODY_ONLY, HARSH_TAGS, SCIENCE, SEX_READING, LeftOut, clean, harmful, read_lists, squash

HERE = Path(__file__).parent
WORK = HERE / "work"
TAGS = ["NOUN", "VERB", "ADJ", "ADV", "PRON", "DET", "ADP", "NUM", "CONJ", "PRT", "X"]
# The tagger and the dictionary draw some lines differently (if, his, out), so those classes are counted as one.
FOLD = {"DET": "PRON", "CONJ": "ADP", "PRT": "ADV"}
TAG_OF = {"noun": "NOUN", "name": "NOUN", "verb": "VERB", "adj": "ADJ", "adv": "ADV", "pron": "PRON", "prep": "ADP",
          "conj": "ADP", "det": "PRON", "num": "NUM", "particle": "ADV", "intj": "X", "prefix": "X", "suffix": "X"}
HYPHEN_PENALTY = 2.0
CLOSED = {"PRON", "ADP", "NUM", "X"}
PRINTED = 1000  # printed occurrences since 1900 that a word needs, unless wordfreq knows it
HYPHEN_TRANSLATIONS = 2  # what a hyphenated word needs instead
BOOKS_FLOOR = 6000  # printed occurrences that let in a word without a vector
OLD = {"obsolete", "archaic", "dialectal", "poetic", "literary", "historical", "Scotland", "nonce-word"}
# A sense with one of these tags is not the first thing a card should say.
SIDE = {"obsolete", "archaic", "dated", "rare", "uncommon", "slang", "dialectal", "regional", "nonstandard", "proscribed",
        "euphemistic", "childish", "humorous", "ironic", "Internet", "nonce-word", "neologism", "poetic", "historical",
        "Scotland", "Ireland", "Australia", "New-Zealand", "India", "South-Africa", "Northern-England", "Multicultural-London-English",
        "African-American-Vernacular-English", "Philippines", "Singapore", "broadly", "informal", "colloquial", "UK", "US", "Canada", "attributive", "in-plural", "metonymically"}
SHOW = ["derogatory", "obsolete", "archaic", "dated", "historical", "rare", "uncommon", "nonce-word", "neologism", "poetic", "literary", "dialectal", "regional",
        "slang", "colloquial", "informal", "humorous", "euphemistic", "childish", "nonstandard", "Scotland", "Ireland", "UK", "US",
        "Australia", "Canada", "New-Zealand", "India", "South-Africa", "Northern-England"]
HEADER = re.compile(r":$|^(terms|senses|uses|usages|in senses) (relating|related|of|with|involving)|^(other|various|specific|heraldic|physical|literal|figurative|general)[a-z ]* (senses|uses|meanings)|^as an? [a-z ]+$|^to do with|senses? (of|relating|related)|^any of various", re.I)
PEOPLE = re.compile(r"^(an? |the |any |one |of |some)*(\w+ ){0,3}?(member|person|people|peoples|native|inhabitant|citizen|resident|adherent|follower|believer|descendant|speaker|woman|man|practitioner|supporter|nun|monk|christian|muslim|jew|jewish|worshipper|worshiper|tribe|disciple)s?\b|ethnic group|indigenous people", re.I)
LANGUAGE = re.compile(r"\blanguages?\b|\bdialects?\b|\bcreole\b", re.I)
FAITH = re.compile(r"\breligions?\b|\bfaith\b|\bscripture|\bdoctrine|denomination|\bphilosophy\b|\bmovement\b|\bbelief", re.I)
CALENDAR = re.compile(r"day of the week|\bmonth\b.{0,40}\bcalendar|\bmonth (of|in)\b|\bfestival\b|\beve of\b|\bholiday\b|\bfeast\b|zodiac|\bday (of|on|when|before|after)\b|period of|season of|\bera\b", re.I)
PERSON_NAME = re.compile(r"given name|surname|nickname|diminutive|patronymic|family name|matronymic", re.I)
MAKE = re.compile(r"\bbrand|trademark|\bmodel of|\b(made|manufactured|produced|sold|built|developed) by\b|\b(car|vehicle|aircraft|airplane|console|rifle|pistol|gun|smartphone|motorcycle|company|corporation|software|website|newspaper|magazine)\b", re.I)
PLANET = re.compile(r"\bplanet (in|of) (the|our) solar system|in our solar system|main relig", re.I)
BEARER = re.compile(r"prophet|\bfigure in|\bmother of|\bfather of|\bemperor\b|\bking\b|philosopher|\([^)]*\d{3,4}|\bcity\b|\btown\b|\bcounty\b|\bvillage\b|\bmunicipality", re.I)
TEAM = re.compile(r"(someone|somebody|person) (connected|associated) with|\bplayer (for|of|on)\b|supporter of (the )?[A-Z]\w+ (Assoc|Foot|Uni|Town|City)|member of the .*(team|franchise|club|sports|league)|student .*(at|of) |radiotelephony|native or resident of the American state|Tarot", re.I)
PEOPLE_FIRST = re.compile(r"^(an? |the |any |one |some |of )*([\w'-]+ ){0,5}?(member|person|people|peoples|native|inhabitant|citizen|resident|descendant|adherent|follower|believer|practitioner|group|tribe|speaker|someone|woman|man)s?\b|ethnic group|indigenous people", re.I)


def usual(sense):
    return PEOPLE_FIRST.search(sense[0]) and not TEAM.search(sense[0]) and not re.search(r"language|dialect|^of |pertaining", sense[0][:25], re.I)


def vector_words():
    """The words that Numberbatch has a vector for."""
    with gzip.open(HERE / "raw" / "numberbatch-en-19.08.txt.gz", "rb") as f:
        next(f)
        return {line[: line.find(b" ")].decode() for line in f}


def vector_key(word, have):
    w = word.lower().replace("’", "'")
    for k in (w, w.replace("-", "_"), w.replace("-", "")):
        if k in have:
            return k
    return None


def side(tags):
    return bool(SIDE & set(tags))


CITED = re.compile(r"^\W*(c\. ?)?(1[0-9]|20)\d\d\b")


class Entry:
    """One entry of a word: its own senses with nested ones gathered under their parent."""

    def __init__(self, raw, word, spared, unwanted=()):
        self.pos, senses, self.origin, self.links, self.loose = raw
        self.dropped = collections.Counter()
        for s in senses:
            if s[5] == "alt" and "ellipsis" in s[2] and re.match(r"Ellipsis of [^,;]+[,;:] .{25}", s[0]):
                # "Ellipsis of punk rock, a genre known for ..." says what the word means.
                text = s[0][len("Ellipsis of "):]
                s[0], s[5] = text[0].upper() + text[1:], ""
        self.forms = [s for s in senses if s[5] == "form"]
        self.short = [s for s in senses if s[5] in ("alt", "letter")]
        self.coarse = [s for s in senses if s[5] in ("slur", "coarse") or s[5] == "harsh" and harmful(s[0], s[2], s[3])]
        self.first = senses[0][5] if senses else ""
        self.kids = []
        groups = collections.OrderedDict()
        # Contempt is shown only where it is what the word means first of all.
        plain = [s[4] for s in senses if s[5] == "" and not side(s[2]) and clean(s[0], word)]
        harsh = not plain or max(plain) < max((s[4] for s in senses if s[5] == "harsh"), default=0)
        for gloss, parent, tags, topics, trans, mark, base in senses:
            if mark == "" or mark == "harsh" and harsh and not harmful(gloss, tags, topics):
                why = None if spared else harmful(gloss, tags, topics) or harmful(parent, tags, topics)
                if any(text and gloss.startswith(text) for text in unwanted):
                    why = "hand"
                if not why and BAD_TAGS & set(tags):
                    why = "tag"
                text = clean(gloss, word)
                if why or not text or parent and CITED.search(parent):
                    self.dropped[why or "text"] += trans + 1
                    if why:
                        self.coarse.append([gloss, parent, tags, topics, trans, "coarse", ""])
                    continue
                self.kids.append([text, tags, topics, trans])
                parent = clean(parent, word) if parent else ""
                groups.setdefault(parent or text, []).append((text, tags, topics, trans))
        self.own = []
        for parent, kids in groups.items():
            if HEADER.search(parent) or kids[0][0] != parent and (len(kids) == 1 or len(parent) < 26):
                # The parent is a heading, or says less than its child.
                self.own += [[g, t, o, n] for g, t, o, n in kids]
            else:
                shared = set.intersection(*(set(k[1]) for k in kids))
                self.own.append([parent, [t for t in kids[0][1] if t in shared], kids[0][2], sum(k[3] for k in kids)])
        others = [s for k, s in enumerate(self.own) if not BODY_ONLY.search(s[0]) and not (k and SEX_READING.search(s[0]) and not SCIENCE & set(s[2]))]
        if others and not spared:
            self.own = others
        self.living = [s for s in self.own if not side(s[1])]
        self.matched = sum(s[3] for s in self.own)
        if self.own and self.loose:
            # Translations that name no sense we know belong to the main one.
            (self.living or self.own)[0][3] += self.loose
        self.trans = self.matched + (self.loose if self.own else 0)

    def score(self):
        plain = sum(s[3] for s in self.living)
        return plain + 0.3 * (self.trans - plain) + 3 * len(self.living) + 0.5 * (len(self.own) - len(self.living))

    def ordered(self):
        """Own senses, the most used first. The dictionary's order stands unless a sense is marked or little translated."""
        if not self.own:
            return []
        most = max(s[3] for s in self.own)
        little = 0 if TAG_OF.get(self.pos) in CLOSED else 0.3  # grammar words: keep the dictionary's order
        return [s for _, s in sorted(enumerate(self.own), key=lambda x: (side(x[1][1]), x[1][3] < little * most, x[0]))]


def eligible_name(sense):
    g = sense[0]
    return bool(PLANET.search(g)) or not PERSON_NAME.search(g) and not BEARER.search(g) and bool(LANGUAGE.search(g) or FAITH.search(g) or CALENDAR.search(g))


def judge(word, entries, tags):
    """Share of the word's use that is its own (not a form, short form or name), and its parts of speech by use."""
    capital = word[0].isupper()
    by_pos = collections.defaultdict(list)
    for e in entries:
        by_pos[TAG_OF.get(e.pos)].append(e)
    by_pos.pop(None, None)
    total = sum(tags[TAGS.index(p)] for p in by_pos) if tags is not None else 0
    share = {}
    for p, es in by_pos.items():
        if total >= 200:
            share[p] = tags[TAGS.index(p)] / total
        else:
            share[p] = sum(e.score() + (12 if e.first == "form" else 3) * bool(e.forms) + 2 * len(e.short) + 3 * len(e.coarse) for e in es) + 0.01
    if total >= 200:
        # The tagger files most pronouns and calls (everything, thanks) as nouns or verbs, so here translations count too.
        every = sum(e.trans for e in entries) or 1
        for p in CLOSED & set(share):
            share[p] = max(share[p], 0.6 * sum(e.trans for e in by_pos[p]) / every)
    s = sum(share.values())
    share = {p: v / s for p, v in share.items()}
    own = {}
    for p, es in by_pos.items():
        mine = other = 0.0
        for e in es:
            if e.pos == "name":
                good = [s for s in e.own if eligible_name(s)]
                mine += sum(s[3] + 3 for s in good)
                other += sum(s[3] + 3 for s in e.own if s not in good)
                continue
            mine += e.trans + 3 * len(e.living) + 0.5 * (len(e.own) - len(e.living))
            if capital and not e.pos == "adj" and e.own and not any(PEOPLE.search(s[0]) or LANGUAGE.search(s[0]) or FAITH.search(s[0]) or CALENDAR.search(s[0]) for s in e.own[:3]):
                if MAKE.search(e.own[0][0]):
                    other += 1000
            for s in e.short:
                if "ellipsis" in s[2]:
                    mine += s[4]
                else:
                    other += 2 + s[4]
            mine += sum(s[4] + 3 for s in e.coarse)
        if any(e.forms for e in es):
            # An inflected form is nearly always the usual reading; many translations say otherwise (glasses, left).
            other += 60 if es[0].first == "form" or any(e.first == "form" for e in es) else 20
        own[p] = share[p] * (mine / (mine + other) if mine else 0)
    return sum(own.values()), own, share


def people_first(entries):
    """The people, then their language, then the adjective."""
    out, seen = [], set()
    rows = [(e, s) for e in entries for s in e.own if not TEAM.search(s[0]) and not (e.pos == "name" and not eligible_name(s) and not usual(s))]
    for test in (lambda e, s: e.pos in ("noun", "name") and usual(s), lambda e, s: e.pos != "adj" and LANGUAGE.search(s[0]),
                 lambda e, s: e.pos != "adj" and FAITH.search(s[0]), lambda e, s: e.pos == "adj"):
        for old in (False, True):
            hit = next(((e, s) for e, s in rows if test(e, s) and side(s[1]) == old and s[0] not in seen), None)
            if hit:
                out.append(hit)
                seen.add(hit[1][0])
                break
    return out[:3]


def senses_to_show(entries, own):
    """Up to three senses: two of the main part of speech, then one of the next."""
    order = []
    for p in sorted(own, key=lambda p: -own[p]):
        es = [e for e in entries if TAG_OF.get(e.pos) == p and e.own]
        for e in sorted(es, key=lambda e: -e.score()):
            senses = e.ordered()
            if e.pos == "name":
                senses = [s for s in senses if eligible_name(s)]
            order.append((p, e, senses))
    order = [x for x in order if x[2]]
    if not order:
        return None, [], [], None
    main_pos = order[0][0]
    main = order[0]
    top_score = main[1].score()
    pick = [(main[1], s) for s in main[2][:2]]
    # A second origin of the same part of speech, when it is about as much used (date the fruit).
    for p, e, senses in order[1:]:
        if p == main_pos and e.score() > 0.25 * top_score and not side(senses[0][1]):
            pick = pick[:1] + [(e, senses[0])]
            break
    for p, e, senses in order[1:]:
        if p != main_pos and own[p] > 0.04 and not (side(senses[0][1]) and own[p] < 0.2):
            pick.append((e, senses[0]))
            break
    if len(pick) < 3:
        # A third sense that nobody translates, beside senses that everyone does, is an oddity: a butterfly called sister.
        most = max(s[3] for s in main[2])
        pick += [(main[1], s) for s in main[2][2:3] if s[3] > 0 or most < 20]
    everything = [(e, s) for _, e, senses in order for s in senses]
    return main_pos, pick[:3], everything, main[1]


def own_words(entries, start):
    """A nested sense that the card would show under its parent, or one written by hand in senses.json: "= noun: A female servant." """
    text = re.sub(r"^= \w+: ", "", start)
    return next(((e, s) for e in entries for s in e.kids if s[0].startswith(text)), start)


POINTS = re.compile(r"^(?:Synonym|Alternative form|Alternative spelling|Archaic form|Obsolete form|Dated form|Abbreviation|Clipping) of ([\w'’ -]+?)(?: \(.*|[.,;:].*)?$")
GLOSSED = re.compile(r"^Synonym of ([^(:,;“]+?)(?: \(“([^“”]+)”\)|: ([^:;]+))\.?$")


def first_text(word, dictionary):
    """The first sense of a word or phrase that is fit to show, with its part of speech."""
    for e in dictionary(word):
        if not e[1]:
            continue
        entry = Entry(e, word, False)
        for s in entry.ordered():
            if not POINTS.match(s[0]):
                return s, entry
    return None, None


def shorten(entries, base, dictionary):
    """A short form that lives as a word (bike) says what it is short for and what that means."""
    s, entry = first_text(base, dictionary)
    if not s:
        sys.exit(f"[short] names {base}, which has no text")
    text = s[0] if re.match(r"[A-Z][a-z]+ [A-Z]|[A-Z]{2}", s[0]) else s[0][0].lower() + s[0][1:]
    home = next((e for e in entries if e.pos == entry.pos), entries[0])
    home.own.insert(sum(s[0].startswith("Short for") for s in home.own), [f"Short for {base}: {text}", s[1], s[2], 40])
    home.kids.append(home.own[0])
    home.living = [s for s in home.own if not side(s[1])]
    home.trans += 40
    home.forms, home.short = [], []


def fill(chosen, pointed, dictionary, middle):
    """The last touches that need the whole list: "Synonym of X" becomes the text of X when X is not on the map."""
    with open(WORK / "chosen.part", "rb") as f, open(WORK / "chosen.jsonl", "wb") as out:
        for line in f:
            row = orjson.loads(line)
            if row["z"] is None:
                row["z"] = middle
            to = pointed.get(row["w"])
            if to and to not in chosen:
                s, _ = first_text(to, dictionary)
                if s and row["s"][0][1] != s[0] and s[0] not in [x[1] for x in row["s"]]:
                    row["s"][0][1] = s[0]
                    row["d"].insert(0, [s[0], s[2][:2]])
            elif (m := GLOSSED.match(row["s"][0][1])) and m[1] not in chosen:
                # Synonym of cheongsam (“robe worn by Asian men”).
                said = (m[2] or m[3]).strip(" .")
                if len(said) > 6 and said[0].upper() + said[1:] + "." not in [x[1] for x in row["s"]]:
                    row["s"][0][1] = said[0].upper() + said[1:] + "."
            out.write(orjson.dumps(row) + b"\n")
    (WORK / "chosen.part").unlink()


# A country's tag on a sense belongs to the spelling it stands under, when the word is spelled another way elsewhere.
REGION = {"UK", "US", "Ireland", "Canada", "Australia", "New-Zealand", "India", "South-Africa"}


def spelled_by_country(word, root, others, pairs, dictionary):
    """Whether a word has a British and an American spelling, so that no country's tag says anything of its sense."""
    all_of = [word, root, *others]
    if any(s[5] == "alt" and (REGION | spellings.STANDARD) & set(s[2]) for x in all_of for e in dictionary(x) for s in e[1]):
        return True  # artefact is the British form of artifact
    return any(spellings.turned(a) == b or a.replace("oeuvr", "euver") == b + "e" or a in pairs and pairs[a] == b for a in all_of for b in all_of if a != b)


# Another spelling with one of these tags leads to its word even when it has no point of its own: lookin, thru.
SPOKEN = {"pronunciation-spelling", "eye-dialect", "contraction", "alternative", "informal", "nonstandard", "misspelling"}
# An inflected form with one of these tags gives way to the plain form of another word: noodles for nudes, flown for flowed.
WEAK = {"obsolete", "archaic", "dated", "rare", "uncommon", "dialectal", "nonstandard", "proscribed", "misspelling", "humorous", "slang", "euphemistic", "Internet", "childish",
        "Scotland", "Northern-England", "pronunciation-spelling", "historical", "regional"}


def is_name(form, base, printed):
    """Whether a form in small letters is printed far more often with a capital, unlike the word it would lead to."""
    named = printed(form.capitalize()) if form.isalpha() and form.islower() and base.islower() else 0
    return named > 20000 and named > 15 * printed(form)


def leads(chosen, shows, groups, wrong, forms, spoken, named, printed, left):
    """Where a search for a word that is not on the map goes: {form: word}, and which of the forms are spellings; also the names.

    In this order: what left_out.txt says; the word that the form is an inflected form of, by the dictionary; another
    spelling of the word; a marked form; what the form is a misspelling or a way of saying of. Of several words of which it
    is a form, the commonest goes first whose card shows that part of speech: noses is the plural of nose and of no. A rare verb does not count: longed is a form of long, not of longe."""
    where = {x: spelling for spelling, _, rest in groups.values() for x in rest}
    others = {spelling: rest for spelling, _, rest in groups.values() if spelling not in chosen}
    z = lambda w: shows[w][0] if shows[w][0] is not None else 0.0
    tables = collections.defaultdict(list)
    for line in open(WORK / "inflections.jsonl", "rb"):
        w, pos, usual, marked = orjson.loads(line)
        if w in chosen or w in where:
            for f in usual:
                tables[f].append((w, pos, False))
            for f in marked:
                tables[f].append((w, pos, True))

    def home(b, pos, steps=0):
        """(how far off, word on the map) for the word that a form is a form of, by way of another form if need be: recruiters, recruiter."""
        if b in chosen:
            return [(steps, b)]
        if where.get(b) in chosen:
            return [(steps + 0.5, where[b])]
        if steps == 2:
            return []
        return [x for base, p, weak in forms.get(b, ()) if not weak for x in home(base, p, steps + 1)]

    def base_of(f, weak):
        found = [(far, pos not in shows[w][1] or z(w) < 2, -z(w), w) for b, pos, marked in [*forms.get(f, ()), *tables.get(f, ())] if marked == weak and b != f for far, w in home(b, pos)]
        return min(found)[3] if found else None

    by_list = dict(x.split(": ") for x in read_lists()["lead"])
    never = set(read_lists()["no lead"])
    lead, spelled = {}, set()
    for f in {*forms, *tables, *where, *wrong, *spoken, *by_list}:
        if f in chosen or f.lower() in never or left("abuse", f):
            continue
        to = by_list.get(f)
        if to is not None:
            to = to if to in chosen else base_of(to, False)
            spelled.add(f)
        if to is None:
            to = base_of(f, False)
        if to is None and len(f) < 4 and f.isascii():
            continue  # ny for nigh, cia for cha: letters that stand for something else
        if to is None and where.get(f) in chosen:
            to = where[f]
            spelled.add(f)
        if to is None:
            # endeavoured stands for endeavored, a form of endeavor.
            to = next(filter(None, (base_of(w, False) for w in others.get(f, ()))), None)
        if to is None:
            to = base_of(f, True)
        if to is None and f not in named and f.capitalize() not in named:
            near = [x for b in [wrong.get(f), *spoken.get(f, ())] if b for x in [b if b in chosen else where.get(b) if where.get(b) in chosen else base_of(b, False)] if x]
            if near:
                to = near[0] if f in wrong else max(near, key=z)
                spelled.add(f)
        if to is not None:
            lead[f] = to
    # A name in small letters is a name, though it may be an old spelling or a form of some word: nobel is no way to write noble.
    listed = set(read_lists()["name"])
    called = {f for f, b in lead.items() if f not in by_list and (f in listed or is_name(f, b, printed))} | (listed - set(chosen))
    low = {w.lower() for w in chosen}
    # Every name that people may type, with the word that the same letters are a form of, if any: Gibbons and gibbon. pack.py settles which goes first.
    # A likeness is not shown: Payne is an old spelling of pain, and nobody means it.
    kin = lambda f: lead.get(f) if f in wrong or f in by_list or lead.get(f) is not None and lead[f] == base_of(f, False) else None
    names = {f.capitalize(): kin(f) for f in called}
    for w in named:
        if w.isalpha() and w.lower() not in low and wordfreq.zipf_frequency(w, "en") >= 2.5 and not left("abuse", w):
            names.setdefault(w, kin(w.lower()) or kin(w))
    lead = {f: b for f, b in lead.items() if f not in called}
    known = lambda f: printed(f) >= 1000 or wordfreq.zipf_frequency(f, "en") > 0 or f in by_list
    return lead, sorted(f for f in spelled if f in lead and known(f)), names


def main():
    left = LeftOut()
    pairs = dict(x.split(": ") for x in read_lists()["same"])
    unwanted = collections.defaultdict(list)
    for x in read_lists()["sense"]:
        w, start = x.split(": ", 1)
        unwanted[w].append(start)
    peoples = read_lists("peoples.txt")
    listed = set(peoples["keep"])
    loved = set(read_lists("loved.txt")["keep"])
    short = {w: bases.split(", ") for w, bases in (x.split(": ") for x in read_lists()["short"])}
    by_text = set(read_lists()["by definition"])
    by_hand = json.loads((HERE / "senses.json").read_text())
    if odd := [w for w, texts in by_hand.items() for t in texts if (m := re.match(r"= (\w+):", t)) and m[1] not in TAG_OF]:
        sys.exit(f"senses.json gives a part of speech that is not known: {odd}")
    missed = set()
    have = vector_words()
    z = np.load(WORK / "books.npz")
    at = {w: i for i, w in enumerate(z["words"].tolist())}
    printed = z["counts"][:, 10:].sum(1)
    ever = z["counts"].sum(1)
    total = z["totals"][10:].sum()
    once = np.log10(1e9 / total)
    tags = z["tags"].copy()
    for a, b in FOLD.items():
        tags[:, TAGS.index(b)] += tags[:, TAGS.index(a)]
    count = collections.Counter()
    dictionary = spellings.Dictionary(WORK)
    printed_of = lambda w: int(printed[at[w]]) if w in at else 0
    groups, wrong = spellings.group(dictionary, printed_of, left, pairs, listed, lambda w: wordfreq.zipf_frequency(w, "en"))
    member = {w: root for root, (_, _, rest) in groups.items() for w in [root, groups[root][0], *rest]}
    pointed = {}  # words whose text only names another word, and that word
    forms, spoken, chosen, report, lower, middle, gone = {}, {}, set(), [], set(), [], set()
    called = set()  # spellings that the dictionary has as the name of a person, a place or a make
    shows = {}  # word on the map: (frequency, parts of speech on its card)

    def words():
        """Every word, then those whose commonest spelling was dropped, as a name most often: Nereid, so nereid."""
        yield from dictionary.at
        yield from (root for root in groups if root not in dictionary.at)
        yield from (w for w in by_hand if w not in dictionary.at and w not in groups)
        for root, (spelling, shown, rest) in list(groups.items()):
            if spelling in chosen or " " in root or left("abuse", spelling) or left("junk", spelling):
                continue
            others = [x for x in dict.fromkeys([root, *rest]) if x != spelling and (x == root or x == spelling.lower()) and x[0].islower() and x.isalpha() and printed_of(x) >= PRINTED and x in dictionary.at and ("-" not in root or wordfreq.zipf_frequency(x, "en") >= 2.2)]
            if others:
                best = max(others, key=printed_of)
                groups[root] = (best, [x for x in [spelling, *shown] if x != best and x.lower() != best.lower()][:3], [spelling, *(x for x in [root, *rest] if x != best)])
                yield root

    with open(WORK / "chosen.part", "wb") as out:
        for w in words():
            root = w
            d = {"w": w, "e": [e for e in dictionary(w) if e[1]]}
            for e in d["e"]:
                for s in e[1]:
                    if s[5] == "form" and s[6] and " " not in s[6]:
                        forms.setdefault(w, []).append((s[6], e[0], bool(WEAK & set(s[2]))))
                    elif s[5] == "alt" and SPOKEN & set(s[2]) and s[6] and " " not in s[6]:
                        spoken.setdefault(w, []).append(s[6])
            if w[0].isupper() and any(e[0] == "name" for e in d["e"]):
                called.add(w)
            if not d["e"] and w in by_hand:
                # A word that the dictionary has in capitals or as part of a phrase only (DVD, vivo): the hand-written text is all there is.
                d["e"] = [[m[1], [[m[2], "", [], [], 0, "", ""]], "", [], 0] for m in (re.match(r"= (\w+): (.+)", x) for x in by_hand[w]) if m]
            if w in wrong:
                count["misspelling"] += 1
                report.append(("misspelling", w))
                continue
            if member.get(w, w) != w:
                count["another spelling"] += 1
                report.append(("another spelling", w))
                continue
            if left("abuse", w):
                gone.add(w)
            others = []
            if w in groups:
                w, others, _ = groups[w]
                d["w"] = w
            low = w.lower()
            if w[0].islower():
                lower.add(w)
            # wanna and gotta are words by now; their, there and your only look like a misspelt contraction.
            d["e"] = [["verb", *e[1:]] if e[0] == "contraction" else e for e in d["e"] if e[0] != "contraction" or w in by_hand]
            if not d["e"] or " " in w or re.search(r"['’](s|ve|ll|d|re|m|em|er|un|uns)$|n['’]t$|^(?!o'clock)[a-z]['’]", low):
                count["contractions"] += 1
                report.append(("contractions", w))
                continue
            entries = [Entry(e, w, left("spared", w), unwanted.get(w, ())) for e in d["e"]]
            people = any(x in listed for x in [w, root, *others])
            hand = next((by_hand[x] for x in [w, root, *others] if x in by_hand), ())
            for base in short.get(w, ()):
                shorten(entries, base, dictionary)
            for text in hand:
                if m := re.match(r"= (\w+): (.+)", text):
                    e = next((e for e in entries if e.pos == m[1]), None)
                    if e is None:
                        e = Entry([m[1], [], entries[0].origin, entries[0].links, 0], w, True)
                        entries.append(e)
                    e.own.append([m[2], [], [], 0])
                    e.kids.append(e.own[-1])
            if not any(e.own or e.coarse or e.dropped for e in entries):
                count["only an inflected or short form"] += 1
                report.append(("only an inflected or short form", w))
                continue
            if left("abuse", w) or left("abuse", root):
                count["abuse, listed"] += 1
                report.append(("abuse-listed", w))
                continue
            if not any(e.own for e in entries):
                bad = any(e.coarse for e in entries)
                count["abuse, no other sense" if bad else "no definition"] += 1
                report.append(("abuse-only" if bad else "no-text", w, int(printed[at[w]]) if w in at else 0))
                continue
            i = at.get(w)
            row = tags[i] if i is not None else None
            # The other spellings count for the word too, but not those that differ only by a capital.
            also = [at[x] for x in others if x in at]
            if also and row is not None:
                row = row + tags[also].sum(0)
            use, own, share = judge(w, entries, row)
            twin = at.get((w[0].lower() if w[0].isupper() else w[0].upper()) + w[1:])
            n, m = printed[i] if i is not None else 0, printed[twin] if twin is not None else 0
            case = n / (n + m) if n + m >= 200 else 1.0
            capital = w[0].isupper()
            if left("lower", w):
                # Mostly printed with a capital, in names, but one word: congress, internet.
                if capital:
                    count["rarer twin"] += 1
                    report.append(("rarer twin", w))
                    continue
                n, m, case = n + m, 0, 1.0
            upper = any(left("upper", x) for x in [w, root, *others] if x[0].isupper())
            if upper:
                case = 1.0
            n += int(printed[also].sum())
            zipf = wordfreq.zipf_frequency(w, "en")
            if zipf > 0 and others:
                zipf = float(np.log10(10 ** zipf + sum(10 ** wordfreq.zipf_frequency(x, "en") for x in others if x.isalpha() and wordfreq.zipf_frequency(x, "en") > 0)))
            if left("junk", w) and not people:
                count["name or scrap, listed"] += 1
                report.append(("name or scrap, listed", w))
                continue
            rows = [s for e in entries for s in e.own]
            coarse = [s for e in entries for s in e.coarse]
            if coarse and not hand and not left("keep", w) and not people:
                # A word goes with its bad sense when that is the one people mean: the first of its busiest entry, if it is
                # translated about as much as any, or most of the senses.
                key = lambda e: -(e.trans + sum(s[4] + 3 for s in e.coarse) + 3 * len(e.living)) * share.get(TAG_OF.get(e.pos), 0)
                best = min(range(len(entries)), key=lambda k: key(entries[k]))
                bad = {s[0] for s in entries[best].coarse}
                senses = [s for s in d["e"][best][1] if s[5] in ("", "harsh", "coarse", "slur")]
                most = max((s[4] for s in senses), default=0)
                main_sense = next((s for s in senses if s[4] >= 0.3 * most and (s[0] in bad or not side(s[2]))), senses[0] if senses else None)
                if senses and senses[0][0] not in bad and not side(senses[0][2]):
                    main_sense = senses[0]
                if len(coarse) > len(rows) and len(rows) < 3 or main_sense and main_sense[0] in bad:
                    count["abuse, main sense"] += 1
                    report.append(("abuse-main", w, zipf, (main_sense or coarse[0])[0][:80]))
                    continue
            if capital and "-" not in w and not people and not upper:
                # A name that also means something, or a capital form of an ordinary word, must be well translated in
                # its own sense: that keeps March, Polish and God and drops Conference, Maria (a language) and Tim.
                for e in entries:
                    e.own = [s for s in e.own if not TEAM.search(s[0])]
                    e.living = [s for s in e.living if not TEAM.search(s[0])]
                worth = max((sum(s[3] for s in e.own if e.pos != "name" or eligible_name(s)) for e in entries), default=0)
                named = any(PERSON_NAME.search(s[0]) for e in entries if e.pos == "name" for s in e.own)
                if worth < 12 and (w[1:].isalpha() and (w.lower() in at) or named or len(w) < 4):
                    count["name"] += 1
                    report.append(("name", w, zipf))
                    continue
            if capital and not people and not upper:
                if case < 0.375:
                    count["rarer twin"] += 1
                    report.append(("rarer twin", w))
                    continue
                kinds = [s for e in entries if e.pos not in ("adj",) for s in e.own if eligible_name(s) or (e.pos != "name" and PEOPLE.search(s[0]))]
                if not kinds and own.get("ADJ", 0) < 0.12 and any(e.pos == "name" for e in entries):
                    count["name"] += 1
                    report.append(("name", w, zipf))
                    continue
            elif not capital and case < (0.02 if all(e.pos == "intj" for e in entries) else 0.06) and (w[0].upper() + w[1:]) in at and not hand and not left("small", w) and not (
                # Smith, miller and jersey are mostly printed as names, but they are words that the world translates.
                n >= 3000 and max((e.trans for e in entries if e.own and e.pos != "name"), default=0) >= 10):
                count["rarer twin"] += 1
                report.append(("twin", w, zipf, case))
                continue
            # How much its own senses are translated: married and worried are words, though mostly tagged as verb forms.
            living = max((e.trans for e in entries if e.living and e.pos != "name"), default=0)
            if use < 0.2 and "--report" in sys.argv:
                report.append(("near", w, zipf, round(use, 3), living))
            # An inflected form that has left its word behind: jeans, bonkers, flabbergasted.
            bases = {s[6] for e in entries for s in e.forms if s[6]}
            apart = bases and n > 4 * max(map(printed_of, bases)) and any(e.living and (e.trans >= 6 or any("plural-only" in s[1] for s in e.living)) for e in entries)
            # A word that is no form of another is its own, however the tagger read it: adverb, scalene, sigma.
            alone = not any(e.forms for e in entries) and (living >= 5 or not any(s[5] == "alt" for e in entries for s in e.short))
            settled = people or hand or apart or alone or w in short or upper or w in loved
            if left("form", w) or use < 0.2 and not (settled or living >= 30 or living >= 15 and use >= 0.03):
                count["mostly a form of another word"] += 1
                report.append(("form", w, zipf, round(use, 3)))
                continue
            p, pick, everything, main_entry = senses_to_show(entries, own)
            first = people_first(entries) if capital else []
            if first and (people or usual(first[0][1]) and first[0][0].pos == "noun"):
                pick = first
                everything = pick + [x for x in everything if x[1] not in [y[1] for y in pick]]
                p, main_entry = TAG_OF[pick[0][0].pos], pick[0][0]
            if hand:
                # senses.json names or gives the senses of words where the rule picks odd ones; if all are given, no others follow.
                pick = [next(((e, s) for e in entries for s in e.own if s[0].startswith(start)), None) or own_words(entries, start) for start in hand]
                missed |= {(w, x) for x in pick if isinstance(x, str)}
                pick = [x for x in pick if not isinstance(x, str)]
                written = all(x.startswith("= ") for x in hand)
                everything = pick + [x for x in everything if x[1] not in [y[1] for y in pick] and not written]
                if pick:
                    p, main_entry = TAG_OF[pick[0][0].pos], pick[0][0]
            if not pick:
                count["nothing to show"] += 1
                report.append(("nothing to show", w))
                continue
            key = next(filter(None, (vector_key(x, have) for x in [w, root, *others])), None)
            if "-" in w:
                if max(e.trans for e in entries) < HYPHEN_TRANSLATIONS and w not in loved:
                    count["hyphenated and not translated"] += 1
                    report.append(("hyphen", w))
                    continue
            elif n < PRINTED and zipf == 0 and w not in loved and not people:
                count["hardly in print"] += 1
                report.append(("unprinted", w, int(n)))
                continue
            if key is None and not people and w not in loved:
                old = OLD & {t for s in rows for t in s[1]}
                if not (zipf > 0 or old or (ever[i] if i is not None else 0) >= BOOKS_FLOOR) or ("-" in w and not old):
                    count["no vector and little use"] += 1
                    report.append(("no vector and little use", w))
                    continue
            if capital and (key is None or zipf == 0) and not people and not (first and usual(first[0][1])):
                count["name"] += 1
                report.append(("name", w, zipf))
                continue
            shown, seen = [], set()
            two = bool(others) and any(REGION & set(s[1]) for _, s in pick) and spelled_by_country(w, root, others, pairs, dictionary)
            for e, s in pick:
                if s[0] not in seen:
                    seen.add(s[0])
                    shown.append([e.pos, s[0], [t for t in SHOW if t in s[1] and (not hand or t in OLD - {"dialectal"}) and not (two and t in REGION)][:3]])
            if not shown:
                count["nothing to show"] += 1
                report.append(("nothing to show", w))
                continue
            if m := POINTS.match(shown[0][1]):
                pointed[w] = m[1]
            links = [x for x in main_entry.links if not left("abuse", x)]
            if people or settled:
                use = max(use, 0.2)
            own_part = np.log10(max(use, 0.02)) + (np.log10(max(case, 0.02)) if case < 0.8 else 0)
            books = np.log10(n / total * 1e9) + np.log10(max(use, 0.02)) if n else None
            web = zipf + own_part if zipf > 0 else None
            if "-" in w:
                # wordfreq rates a compound by its parts, so one that few dictionaries translate is taken down further.
                known = key is not None and max(e.trans for e in entries) >= 10
                freq, flag = max(zipf - HYPHEN_PENALTY - (0 if known else 1.8) if zipf > 0 else once + 1, once), 1
            elif n:
                freq, flag = max((web + books) / 2 if web is not None else books, once), 0
            else:
                freq, flag = max(web - 1.5, once) if web is not None else once, 2
            if w not in at and w not in dictionary.at and hand:
                freq, flag = max(web - 1, once), 1  # DVD: not looked up in Books, as its capitals make it an abbreviation
            if capital and left("named", w):
                freq, flag = max(freq - 1.5, once), 1
            if w in peoples["shared"]:
                # San Francisco, Karen, a creek: the counts are of other things. The middle of the listed peoples stands in.
                freq, flag = None, 1
            elif people:
                middle.append(freq)
                if freq < 1:
                    # Yanomami: a people hardly in the counts, because of its many spellings, is not a word that nobody uses.
                    freq, flag = 1.0, 1
            row = {"w": w, "v": others, "r": root, "z": freq if freq is None else round(float(freq), 4), "f": flag, "p": p, "s": shown, "o": main_entry.origin, "k": None if w in by_text else key, "use": round(float(use), 4), "case": round(float(case), 4),
                   "d": [[s[0], s[2][:2]] for _, s in everything[:6]], "l": links}
            out.write(orjson.dumps(row) + b"\n")
            chosen.add(w)
            shows[w] = (freq, {e.pos for e, _ in pick})
            report.append(("kept", w, round(float(freq or 0), 3), round(float(use), 3), round(float(case), 3), p, shown))
    if absent := sorted(loved - chosen):
        sys.exit(f"loved.txt names words that are not there: {absent}")
    if missed:
        sys.exit(f"senses.json names a sense that is not there: {sorted(missed)}")
    gone |= {r[1] for r in report if r[0].startswith("abuse")}
    lead, spelled, names = leads(chosen, shows, groups, wrong, forms, spoken, called, printed_of, left)
    (WORK / "spelled.json").write_bytes(orjson.dumps(spelled))
    # Words left out as abuse that people may type. Only hashes of them are shipped. A name is no abuse: Peter, Nancy.
    (WORK / "left.json").write_bytes(orjson.dumps(sorted(w for w in gone if w not in chosen and w not in lead and (printed_of(w) >= 1000 or wordfreq.zipf_frequency(w, "en") > 0))))
    fill(chosen, pointed, dictionary, float(np.median(middle)))
    (WORK / "forms.json").write_bytes(orjson.dumps(lead))
    (WORK / "names.json").write_bytes(orjson.dumps(names))
    absent = sorted(w for w in listed if w not in chosen and w not in lead and w.lower() not in lead)
    if absent:
        print("listed in peoples.txt but not on the map:", " ".join(absent))
    count["words chosen"] = len(chosen)
    (WORK / "chosen.json").write_bytes(orjson.dumps(count, option=orjson.OPT_INDENT_2))
    if "--report" in sys.argv:
        with open(WORK / "choose_report.jsonl", "w") as r:
            for x in report:
                r.write(json.dumps(x, ensure_ascii=False, default=float) + "\n")
    for k, v in count.items():
        print(f"{v:>9,}  {k}")


if __name__ == "__main__":
    main()
