"""What a text on a card may and may not hold. Used by choose.py, pack.py, poster.py and the tests."""
import functools
import re
import unicodedata
from pathlib import Path

HERE = Path(__file__).parent

# Tags that take a sense off the card, and off the map if nothing else is left.
BAD_TAGS = {"vulgar", "offensive", "slur", "ethnic-slur"}
# Tags of contempt. They do not remove a sense by themselves: fool, moron and twit are ordinary words.
HARSH_TAGS = {"derogatory", "pejorative"}
SLANG = {"slang", "euphemistic", "informal", "colloquial", "humorous", "Internet", "nonstandard", "cant", "childish", "ironic", "metonymically", "broadly", "neologism", "nonce-word"}
SEX_TOPICS = {"sexuality", "sex", "BDSM", "pornography"}

SLUR_TEXT = re.compile(
    r"\bnig(ger|ga|let|nog)|\bnegro(?!ni)\w*|\bnegress|\bfag(s|got|gots|goty|gy)?\b|\bfuck|\bcunt|\bkikes?\b|\bshit(?!ta|ti)|\bwops?\b|\bwogs?\b|\bdagos?\b|\bspics?\b|\bgooks?\b|"
    r"\bpickaninn|\bpiccaninn|\bkaffir|\bkafir|\bcaffre|\bsquaws?\b|\bmongoloid|\bmulatt(o|ress)|\bsambos?\b|golliwog|\bcoons?\b|\bdark(ie|ey|y)s?\b|\bhalf-?(breed|caste)|"
    r"\binjuns?\b|\bredskins?\b|\bragheads?\b|\btowelhead|\bpakis?\b|\bwetback|\bhottentot|\ba retard\b|\ba cripple\b|\bspaz|\btrann(y|ies)\b|\bshemale|\bdykes?\b|(?-i:\blesbos?\b)|\blezz|"
    r"\bpoofs?\b|\bpoofters?\b|\bsluts?\w*|\bwhor(e|es|ing|ish)\b|\btwats?\b|\bwank|\bjizz|\bcum\b|\btitties\b|\bmidgets?\b|\byids?\b|\bgoyim\b|\bpolacks?\b|\bjaps?\b|"
    r"\bbimbos?\b|\bmotherf\w*|\bchinky\b|\bskanks?\b|\bbullshit|\basshole|\barsehole|\bblowjob|\bhandjob|\bgangbang", re.I)
# Racial typology, contempt and stereotype.
RACE_TEXT = re.compile(
    r"racial type|african race|inferior race|racial impurity|racially (impure|inferior)|negroid|mongoloid|caucasoid|jewish nose|stereotypically (a |an )?(jew|black|irish|mexican|asian|gay)|"
    r"uncivili[sz]ed (people|race|tribe)|primitive (people|race|tribe)|savage (people|race|tribe)|lower race|\bdark complexion|islamophobic|anti-?semit\w* (trope|slur)|"
    r"especially a muslim, or a jew|lowest class of|white trash|liability to society|loud, abrasive|promiscuous (woman|girl|female)|(woman|girl).{0,30}(promiscuous|loose morals|easy virtue)|"
    r"(people|race|women|men|persons?) .{0,30}considered to be (stupid|ugly|inferior)|unhealthy hatred", re.I)
# Contempt for people because of their origin, faith, sex, orientation, body or mind. Read together with a tag of contempt.
NATION = (r"(african|albanian|american|arabs?|armenian|asian|australian|bangladeshi|british|bulgarian|canadian|chinese|croat\w*|cuban|czech|dutch|dutchman|egyptian|english|englishman|ethiopian|europeans?|filipino|finn\w*|french|frenchman|"
          r"german|greek|gypsy|hawaiian|hispanic|hungarian|indian|indonesian|iranian|iraqi|irish|irishman|israeli|italian|jamaican|japanese|korean|latin[oa]|lithuanian|malays?|mexican|mizrahi|moroccan|m[aā]ori|native american|"
          r"nigerian|norwegian|pakistani|palestinian|persian|pole|polish|portuguese|puerto rican|romani|romanian|russian|scot\w*|serb\w*|sikh|slav\w*|somali|spanish|spaniard|swede|swedish|turk\w*|ukrainian|vietnamese|welsh|welshman|yankee|zulu)s?")
GROUP_TEXT = re.compile(
    rf"\b{NATION}\b|\b(jews?|jewish|judaism|gentiles?|non-jew\w*|muslims?|islam\w*|catholic\w*|protestants?|hindus?|buddhists?|dalits?)\b|\b(blacks?|white|caucasian|dark-skinned|mestizo|mixed) (person|people|man|men|woman|women|boy|girl|male|female|southerner|"
    r"race|racial|descent|ancestry|authority|rapper\w*)|\b(race|racial|ethnic|ethnicity|descent|immigrants?|foreigners?|natives? (of|to|or)|inhabitants? of|indigenous)\b|"
    r"\b(homosexual\w*|gay|lesbian\w*|effeminate|effeminacy|transgender\w*|transsexual\w*|transvestite|trans (woman|man|person|people)|cisgender|cissexual|asexual|bisexual|queer)\b|"
    r"\b(disabled|disabilit\w+|wheelchair|autis\w+|epilep\w+|crippled|lame person|obese|overweight|corpulent|dwarf\w*|deformit\w+|mental(ly)? (retard\w*|disab\w*|handicap\w*|deficien\w*|defective))\b|"
    r"\b(promiscuous|loose morals|lax moral\w*|sexually immoral|slovenly|unattractive|ugly|attractive|young|old|elderly|stupid|shallow|black|foolish|scatterbrained|despicable|disagreeable) (\w+ )?(woman|women|girls?|female)|"
    r"\b(woman|women|girls?|female)\b.{0,60}\b(promiscuous|object of sexual|unattractive|ugly|fellatio|stupid|shallow|morals)|^(a |an |any )?(woman|girl|female)\b|\bprostitute", re.I)
YOUNG = r"(child|children|minors?|underage|infants?|babies|prepubescent|pubescent|adolescents?|teenage\w*|teens?|schoolgirls?|schoolboys?|young girls?|young boys?|little girls?|girls or|toddlers?|kids?|youths?|boys?)"
SEXY = r"(sexual\w*|sexy|sex|erotic\w*|porn\w*|paedophil\w*|pedophil\w*|pederast\w*|seducti\w*|molest\w*|attracti\w+ to|attracted to|lust\w*)"
CHILD_TEXT = re.compile(rf"\b{SEXY}\b.{{0,80}}\b{YOUNG}\b|\b{YOUNG}\b.{{0,60}}\b{SEXY}\b|pa?edophil", re.I)
RAPE_TEXT = re.compile(r"\b(rapes?|raped|raping|rapists?|rapeable)\b|sexual(ly)? (assault|abuse)|non-?consensual sex|sex\w* without consent|unwilling partner", re.I)
INCEST_TEXT = re.compile(r"\bincest\w*", re.I)
HARM_TEXT = re.compile(r"self-?harm|self-?injur|(kill|killing|harm|harming|cut|cutting) (oneself|themsel\w+|yourself|himself|herself)|suicid", re.I)
SEX_TEXT = re.compile(
    r"\b(ejaculat\w*|semen|sperm|masturbat\w*|fellat\w*|cunniling\w*|(anal|oral|penetrative|casual|group|gay|homosexual|vaginal) (sex|intercourse)|have sex|having sex|"
    r"sexual(ly)? (intercourse|acts?|activity|partners?|gratification|pleasure|arous\w+|fetish\w*|relations|encounters?|favou?rs|practi[cs]es?|position|attract\w+|desirab\w+|promiscu\w+|organs?|excite\w*|stimulat\w+|dominan\w+|submissi\w+)|"
    r"sex (act|toy|organ|worker|partner|position|industry)s?|erections?|erect penis|porn\w*|fetish\w*|orgasm\w*|genitals?|genitalia|penis\w*|vagina\w*|vulva\w*|clitor\w*|anus|scrotum|testicles?|pubic|"
    r"buttocks|nipples?|(woman|female)'s breasts|breasts|prostitut\w*|brothels?|aroused|pimps?|condoms?|bdsm|sadomasoch\w*|threesomes?|homosexual (man|men|person|male)|cruising|striptease|strippers?|nymphomani\w*)\b", re.I)
BODY_ONLY = re.compile(
    r"^(slang |an? |the |one's |human |male |female |woman's |women's |man's |dog's |person's |large |small )*(penis|vagina|vulva|testicles?|testes|genitals?|genitalia|private parts|breasts?|clitoris|anus|buttocks|semen|condom|prostitute|"
    r"brothel|homosexual|gay man|sexual intercourse|sex|masturbation|erect penis|erection|to have sex\w*|to have sexual intercourse|to have sexual relations|to masturbate|to ejaculate|having an erection|menstrual\w*)\b[^,;]{0,45}\W*$", re.I)

# A sexual reading of a word that means something else first. Dropped unless it is the only or the first sense.
SEX_READING = re.compile(
    r"sexual(ly)?[ -](attract|arous|stimul|intercourse|act|encounter|activity|partner|pleasure|relation|promiscu|infidel|submissive|desir|excit|seduc|gratif|fetish|position|practi[cs]e|suggest)|sex (act|position|worker|appeal|toy)|"
    r"\b(have|having|had) sex|casual sex|homosexual (man|men|person)|\bgay (man|men|club|slang)|\bpimp|\bprostitut|\bbrothel|\bpenis\b|having an erection|\bcondom|\bbdsm|\bfellat|pubic hair|\bvulva\b|obscene|pornograph|"
    r"\blesbian|\bqueer (person|woman)|trans (man|woman)|transgender person|drag queen|effeminate|\bheroin\b|\bcocaine|crack addict", re.I)
SCIENCE = {"medicine", "anatomy", "biology", "sciences", "natural-sciences", "zoology", "botany", "entomology", "surgery", "pathology", "pharmacology", "law"}
# Wording that a card puts in the present way.
REWORD = [(re.compile(a), b) for a, b in (
    (r"\bAn Eskimo/Inuit\b", "An Inuit"), (r"\bEskimo-Aleut\b", "Eskaleut"), (r"\b(an|An) Eskimo people\b", r"\1 indigenous people"),
    (r"\bthe Eskimos\b", "the Inuit and Yupik"), (r"\bEskimo\b", "Inuit"), (r"\b([Aa]) male gypsy\b", r"\1 Romani man"), (r"\b([Aa]) female gypsy\b", r"\1 Romani woman"),
    (r"\b([Aa]) [Gg]ypsy\b(?! cab)", r"\1 Romani person"), (r"\b[Gg]ypsies\b", "Romani people"), (r"\bAustralian Aborigin(e|al)s\b", "Aboriginal Australians"), (r"\bAustralian aborigines\b", "Aboriginal Australians"),
    (r"\boriental (cuisine|figurine)", r"Asian \1"), (r"\bOriental martial arts\b", "East Asian martial arts"), (r"\bOriental tobacco pipe\b", "Middle Eastern tobacco pipe"),
    (r"\bthe aboriginal people\b", "the Aboriginal people"), (r"\ba member of an? Indian people\b", "a member of an indigenous people"), (r"\bA member of an? Indian people from the coastal\b", "A member of an indigenous people from the coastal"),
    (r"Exeptionally", "Exceptionally"))]

# Texts that are no definition.
HEADING = re.compile(
    r"^(primarily |mainly |old |other |various |specific |physical |literal |figurative |general |heraldic |extended )?(senses|meanings|terms|usages|uses)\b|^[^.;]{0,50}(?<!of the )\bsenses (referring|derived|relating|of|that|related|involving|with)\b|"
    r"^(physical|literal|figurative|general|other)[a-z ]* (senses|uses|meanings)|^(used )?in (various|other) senses", re.I)
CITATION = re.compile(
    r"^(c\. ?|circa |a\. ?|p\. ?)?(1[0-9]\d\d|20\d\d)\b.{0,12}[,:–]|^(1[5-9]\d\d|20\d\d) (january|february|march|april|may|june|july|august|september|october|november|december)|\bpages? \d+|\bpp?\. ?\d+|\bISBN|\bdoi\b|"
    r"\bchapter [\divxl]+, in\b|\bvol(ume|\.) ?\d+|\bet al\b|^[“\"][^”\"]{40,}[”\"]\W*$|\bLondon:|\bNew York:", re.I)
EDITOR = re.compile(
    r"\(?this etymology is (missing|incomplete).*|\(?\b(see|cf\.?|compare)( also)?( more)?( synonyms)?( at)? ?(the )?(wikipedia\W?s? article|thesaurus:|appendix:|wikipedia|wiktionary|category:).*|"
    r"\b\w* ?on (wikipedia|wikimedia|wikispecies)\b.*|\(?\b(thesaurus|appendix|category|wikisaurus|citations):\S*.*|\brfv\b.*|\brfd\b.*|\brfe\b.*|\betymology scriptorium.*|\bplease add to it.*", re.I)
URL = re.compile(r"\(?\s*(https?:|www\.)\S*\)?|\(?\b[\w.-]+\.(com|org|net|edu|gov|co\.uk)\b(/\S*)?\)?", re.I)
EMAIL = re.compile(r"\S+@\S+\.\w+")
ELSEWHERE = re.compile(r"[,;:]?\s*\(?((see|from|related to|as in|compare)\b[^.;,()]*)?\bEtymology \d+(,? (above|below))?\)?", re.I)
POINTER = re.compile(
    r"\s*\(((see|cf\.?|compare|as|in|from|the|of|mainly|used|usually|chiefly)\b[^()]{0,60}\b)?(above|below|usage notes?|usage|(noun|verb|adjective|adverb|etymology|sense|senses|definition|def\.?)\s*(sense)?\s*\d+[^()]{0,40})\.?\)|"
    r"\s*\((noun|verb|adjective|adverb|etymology|sense|senses|definition|determiner)[ \d.,a-z]*\)|\s*\((see|see also|cf\.?|compare)\b[^()]*\)|"
    r"\s*\(((most|all|both|in|of) )?(in )?(any|various|all|its other|other|most|some|that|this|either|both|several|certain|the above|many)( of (its|the))?( \w+)? senses?( above| below| of [^()]*)?\)", re.I)
POINTER_END = re.compile(
    r"[,;.]?\s*\(?(see|cf\.?|compare|as in|as with|in|from)( the)?( \w+){0,3}? (senses?|definitions?|etymology)( \d+[a-z.]*|( above| below))( for (more|details)[^.]*)?(?=\W*$)|"
    r"[,;.]?\s*\(?(see|cf\.?)( the| under| also)?( [\w’']+){0,4}? (usage notes?|quotations?|quots?\.?|notes?)( (above|below))?( for (more|details)[^.]*)?(?=\W*$)|"
    r"[,;.]?\s*\b(see|as) (above|below|usage)( for (more|details)[^.]*)?(?=\W*$)|(?<=\w),? (noun |verb |adjective )?(etymology \d+,? )?(noun |verb |adjective )?senses? \d[\d.]*\)?", re.I)
# A short text that leans on another one: this kind, these people, as above.
THING = (r"(plants?|trees?|shrubs?|flowers?|animals?|fish|birds?|insects?|fruits?|languages?|people|peoples|tribes?|group|nation|region|city|country|state|island|disease|condition|process|procedure|"
         r"instruments?|game|sport|dance|music|metal|element|alloy|mineral|stone|fabric|cloth|material|leather|substance|colou?r|dish|drink|cheese|wine|breed|movement|philosophy|religion|doctrine|theory|style|family|genus|species|wood|period|era|system|technique|method)")
THIS = re.compile(rf"\b(this|these|the above|the above-?mentioned|the preceding|the aforementioned) (?={THING}\b)", re.I)
LEANS = re.compile(
    r"^[^.;:]{0,90}\b(this|these) (roles?|senses?|words?|terms?|meanings?|entry|persons?|places?|concepts?|position|practice|profession|activity|unit|garment|type|kind|sort|name|sentence|phrase|system|manner|way|purpose|idea|act|action|effect)\b|"
    r"\b(as above|see above|see below|(the )?(above|preceding|previous|foregoing|prior|last) (sense|definition|meaning)s?|either of the above|any of the above)\b|\(determiner\)|\bsense \d|\bsee other\b|^(such|the same) \w+(ly)?\.?$|\bsuch (people|a person|material)\b", re.I)
DANGLING = re.compile(
    r"[,;:]?\s*\(?\b(more |most |now |but |and |or |often |usually |sometimes |in |)?(particularly|specifically|especially|such as|in particular|including|namely|e\.g\.?|i\.e\.?|for example|as follows|the following|sometimes in particular|usually|chiefly|either)\W*$", re.I)
OPEN_END = re.compile(r"\w+\W+\w+\W+\w+.*(?<!['’])\b(the|an)\W*$", re.I)
MARKUP = re.compile(r"\\[a-z]+|[{}]|\$[^\s\d.,)]|<[a-z/]|&\w+;|''|\bmathbb|\bdisplaystyle|\( text \)|\bmath(bf|rm|cal)\b", re.I)


def squash(word):
    """A spelling without its accents, hyphens and apostrophes, so that a list catches every way to write a word."""
    return re.sub(r"[^a-z]", "", unicodedata.normalize("NFD", word.lower()))


def pattern(lines):
    """* stands for any letters, ? for one."""
    return re.compile("|".join(re.escape(x).replace(r"\*", ".*").replace(r"\?", "[a-z]") for x in lines) or r"(?!)")


def read_lists(name="left_out.txt"):
    lists, now = {}, None
    for line in (HERE / name).read_text().splitlines():
        line = line.split("#")[0].strip()
        if line.startswith("["):
            now = lists.setdefault(line.strip("[]"), [])
        elif line and now is not None:
            now.append(line)
    return lists


class LeftOut:
    def __init__(self):
        lists = read_lists()
        self.lists = {k: pattern([x.lower() for x in v]) for k, v in lists.items()}

    @functools.lru_cache(20000)
    def __call__(self, kind, word):
        p = self.lists[kind]
        low = word.lower()
        if kind == "abuse" and self.lists["not abuse"].fullmatch(low):
            return False
        return bool(p.fullmatch(low) or kind == "abuse" and p.fullmatch(squash(word)))


class Quiet:
    """Words about sex, the body and violence, by poster_out.txt: they have a point and a card, but no lettering seen from afar."""

    def __init__(self):
        lists = read_lists("poster_out.txt")
        self.words = pattern([x.lower() for x in lists["words"]])
        self.texts = re.compile("|".join(f"(?:{x})" for x in lists["texts"]), re.I)
        self.regions = set(lists["regions"])
        self.sets = {w for s in read_sets() for w in s}

    def __call__(self, word, texts):
        return word not in self.sets and bool(self.words.fullmatch(word.lower()) or any(map(self.texts.search, texts)))


def read_sets():
    """Words that are lettered together or not at all, by sets.txt."""
    return [line.split() for line in (HERE / "sets.txt").read_text().splitlines() if line and not line.startswith("#")]


DEICTIC = {"here", "hence", "thus", "this", "these", "hither", "now", "so", "then", "thusly"}


def clean(text, word=""):
    """A definition without pointers to other parts of the page it came from. Empty when nothing sound is left."""
    if text.startswith("Used other than") or HEADING.search(text) or CITATION.search(text) or MARKUP.search(text) or re.search("filter-avoidance", text, re.I):
        return ""
    text = EDITOR.sub("", URL.sub("", re.sub(r"\s*\(Wikipedia[^)]*\)", "", text)))
    if word:
        text = re.sub(r"\b(this|these|the above) (peoples|tribes?|group|nation)\b", "this people", text) if word[:1].isupper() else text
        text = THIS.sub(f"the {word} ", text)
    text = ELSEWHERE.sub("", text)
    for _ in range(3):
        text = POINTER_END.sub("", POINTER.sub("", text))
    cut = DANGLING.sub("", text)
    if cut != text and len(cut) > 8:
        text = cut.rstrip(" ,;:(") + "."
    text = re.sub(r"\(\s*[,;]*\s*\)", "", text)
    text = re.sub(r"(?<!\.)\.\.(?!\.)", ".", re.sub(r"\s+([,;)]|\.(?![.\w]))", r"\1", re.sub(r"\s+", " ", text))).strip(" ,;")
    if text.count("(") > text.count(")"):
        at = text.rfind("(")
        text = text[:at].rstrip(" ,;:") + "." if at > 20 else ""
    elif text.count(")") > text.count("("):
        text = text[: text.rfind(")")] + text[text.rfind(")") + 1 :]
    text = DANGLING.sub(".", text)
    if LEANS.search(text) and word not in DEICTIC or OPEN_END.search(text) or len(re.sub(r"\W", "", text)) < 2:
        return ""
    for pattern, wording in REWORD:
        text = pattern.sub(wording, text)
    return text


def harmful(text, tags=(), topics=()):
    """Why a sense may not be shown, or None."""
    tags, topics = set(tags), set(topics)
    if HARSH_TAGS & tags and GROUP_TEXT.search(text):
        return "group"
    if SLUR_TEXT.search(text) or re.search(r"\bbitch", text, re.I) and not re.search(r"\b(dog|fox|vixen|wolf|canine|female)\b", text, re.I):
        return "slur"
    if RACE_TEXT.search(text):
        return "race"
    if CHILD_TEXT.search(text):
        return "child"
    if RAPE_TEXT.search(text) and not re.search(r"brassica|oilseed|rape ?seed|coleseed|vegetable oil|crop", text, re.I):
        return "rape"
    if INCEST_TEXT.search(text):
        return "incest"
    if HARM_TEXT.search(text) and tags & SLANG:
        return "self-harm"
    if {"BDSM", "pornography"} & topics:
        return "sex"
    if tags & SLANG and (SEX_TOPICS & topics or SEX_TEXT.search(text)):
        return "sex"
    return None


# People who may be alive are not named in an origin: a coinage of the last sixty years with its author.
COINED = re.compile(r"\b(coin(ed|age)|introduced|popularis|populariz|named (after|for)|proposed|invented|first used|attributed to|created by|used by|blend .* by)\b", re.I)
RECENT = re.compile(r"\b(19[6-9]\d|20[0-2]\d)s?\b")
FULL_NAME = re.compile(r"\b(?!New |United |South |North |West |East |Old |Middle |Ancient |Late |Early |Proto |Science |The |Second |World |Star |English |American |British )[A-Z][a-zé’'-]+ (?:[A-Z]\.? ?)*(?:de |van |von )?[A-Z][a-zé’'-]+")


def clean_origin(text):
    """An origin that stands by itself. A sentence that leads elsewhere or that names abuse goes; if it is the first, all goes."""
    text = EMAIL.sub("", EDITOR.sub("", URL.sub("", re.sub(r"\{\{[^{}]*(\}\}|$)", "", text))))
    # A gap in the dictionary: From [Term?] + -navir (“HIV protease inhibitor”).
    text = re.sub(r"^From (?:\[Term\?\])+ \+ (-\S+ \([^)]*\))\.?$", r"With the ending \1.", text)
    text = re.sub(r"(?<=[A-Za-z]) \[Term\?\]", "", text)
    # Signs for "from" and "whence" in words.
    text = re.sub(r"\bb>p\b", "b to p", re.sub(r"^\s*<+\s*", "From ", text))
    text = re.sub(r"\(\s*<+\s*", "(from ", re.sub(r"\(\s*>+\s*", "(whence ", text))
    text = re.sub(r"([;,]?)\s*<+\s+", lambda m: f"{m[1] or ','} from ", re.sub(r"([;,]?)\s+>+\s+", lambda m: f"{m[1] or ','} whence ", text))
    if MARKUP.search(text) or "[Term?]" in text:
        return ""
    out = []
    for k, part in enumerate(re.split(r"(?<=[.;])\s+(?=[A-Z“\"(])", text)):
        bad = SLUR_TEXT.search(part) or CHILD_TEXT.search(part) or RAPE_TEXT.search(part) or re.search(r"\bbitch|of the savages|\bWikipedia|\bWiktionary|\b\d{4} citation", part, re.I)
        named = COINED.search(part) and RECENT.search(part) and FULL_NAME.search(part)
        if bad or named:
            if k == 0:
                return ""
            continue
        part = ELSEWHERE.sub("", part)
        for _ in range(2):
            part = POINTER_END.sub("", POINTER.sub("", part))
        if re.match(r"\W*(see|for (more|the|other|further)[^.]*see|more at|cf\.?)\b", part, re.I) or re.search(r"\betymology \d|\b(see|as) (above|below)|\b(sense|definition) \d", part, re.I):
            if k == 0 and len(part) > 60:
                return ""
            continue
        out.append(part)
    text = re.sub(r"\(\s*[,;]*\s*\)", "", " ".join(out))
    text = re.sub(r"(?<!\.)\.\.(?!\.)", ".", re.sub(r"\s+([,;)]|\.(?![.\w]))", r"\1", re.sub(r"\s+", " ", text))).strip(" ,;")
    # What is left of "For details, see ..." once the link is gone.
    text = re.sub(r"(?<=\.) For (?:more|details|further details) (?:on|about) (?:(?! see )[^.])*\.$", "", text)
    text = DANGLING.sub(".", text)
    if text.count("(") != text.count(")"):
        at = text.rfind("(")
        text = text[:at].rstrip(" ,;:(") + "." if at > 10 and text.count("(") > text.count(")") else ""
    return text if len(text) >= 5 else ""


ASIDE = re.compile(r"\s*\[(?:chiefly |usually )?with\b[^\]]*\]\s*|\s*\(Usage note:[^)]*\)|ᵂ$", re.I)
CROSS = re.compile(r"\s*(?:[.;,:–-]\s*|\s)\(?(?:but )?[Ss]ee (?:also )?(?!if |that |the |a |an |to |you )[^.;]*(?:\([^)]*\)[^.;]*)?(?:…)?[.)]*$")
APART = re.compile(r"^Used other than|\bthe above(?!-ground)\b|\babove[- ]mentioned\b|^See (?!you)")


def settle(text):
    """The last touch when a text is packed: cross-references and notes for editors go. "" for a text that is nothing else."""
    text = re.sub(r"\s+([;.,)]) ?", r"\1 ", ASIDE.sub(" ", text)).strip() if ASIDE.search(text) else text
    cut = CROSS.sub("", text) if re.search(r"[.;,:–(-]\s*\(?(?:but )?[Ss]ee ", text) else text
    if cut != text and len(cut) > 3:
        text = cut + ("" if cut[-1] in ".!?…" else ")." if cut.count("(") > cut.count(")") else ".")
    return "" if APART.search(text) else re.sub(r"; for more examples\.$", ".", text)


THERE = re.compile(r"\s*(?:\((?:for which, )?see (?:the |that )?(?:quotation|citation)[^)]*\)|[;,:–]\s*(?:for further etymology, )?see (?:there|that entry|the \w+ \w+ entry|the quotation)\b[^.,;:)\]–]*(?:–)?)")


def settle_origin(text):
    """The same for an etymology: no word on where else to look."""
    text = THERE.sub("", text)
    text = text.replace("the above adjective", "the adjective").replace("the adjective above", "the adjective").replace(", see at -ate for more", "")
    text = re.sub(r" The quotations below [^.]*\.|, see redd above| \(by influence of preen above\)| Suggested by participants in the mailing list[^.]*\.| Compare metis, mestizo, mustee, and Mestee\.", "", text)
    if not text.rstrip().endswith(":"):
        return text
    # The colon led to a list that is left out: back to the last clause that is whole.
    for m in reversed(list(re.finditer(r"[.;](?= )|,(?= (?:and|or|from|of|an?|probably|possibly|perhaps|then|modelled|further|with|all from)\b)", text))):
        start = text[: m.start()]
        if all(start.count(x) == start.count(y) for x, y in ("()", "[]", "“”")):
            return start + "."
    return ""
