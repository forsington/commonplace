"""No common word may be missing without a stated reason: run on the built data."""
import gzip
import json
import re
from pathlib import Path

import pytest
from wordfreq import top_n_list, zipf_frequency

from pack import cited_names, fold, stems
from text import LeftOut, read_lists

HERE = Path(__file__).resolve().parent
DATA = HERE.parent / "public" / "data"
EXCEPTIONS = HERE / "checks" / "absent_common.txt"
KINDS = {"names", "abbreviations", "parts of phrases and of other languages", "misspellings", "written sounds", "abuse"}


def regular(w):
    """The words a regular form may come from, by the rule of the search, and the owner in "mother's"."""
    return ([w[:-2]] if w.endswith("'s") else []) + stems(w)


def lines(name):
    return gzip.decompress((DATA / name).read_bytes()).decode().split("\n")


def leads():
    return dict(line.split("\t") for line in lines("forms.bin"))


def exceptions():
    kinds, kind = {}, None
    for line in EXCEPTIONS.read_text().split("\n"):
        if m := re.fullmatch(r"\[(.+)\]", line):
            kind = m[1]
            kinds[kind] = []
        elif line and not line.startswith("#"):
            kinds[kind] += line.split()
    return kinds


@pytest.fixture(scope="module")
def missing():
    here = {fold(w) for w in lines("words.bin")}
    lead = leads()
    known = lambda w: w in here or w in lead
    out = []
    for w in top_n_list("en", 30000):
        f = fold(w)
        if re.search("[a-z]", f) and not re.search(r"\d", f) and not known(f) and not any(map(known, regular(f))):
            out.append(w)
    return out


def test_every_common_word_is_here_or_leads_here_or_is_a_stated_exception(missing):
    stated = {w for words in exceptions().values() for w in words}
    assert sorted(set(missing) - stated) == []


def test_the_exceptions_are_of_known_kinds_and_none_is_out_of_date(missing):
    kinds = exceptions()
    assert set(kinds) == KINDS
    words = [w for v in kinds.values() for w in v]
    assert len(words) == len(set(words))
    assert sorted(set(words) - set(missing)) == []


def test_months_and_weekdays_and_pronouns_are_words():
    here = set(lines("words.bin"))
    wanted = ("January February March April May June July August September October November December "
              "Monday Tuesday Wednesday Thursday Friday Saturday Sunday I you he she it we they who what which this that these "
              "me him us them my your his her its our their mine yours hers ours theirs whose myself yourself himself herself itself ourselves themselves oneself "
              "here there where now then when how why all some any none each every both either neither someone anyone everyone nobody something anything everything nothing "
              "one two three four five six seven eight nine ten eleven twelve twenty hundred thousand million "
              "and or but if because although while until since unless about above across after against along among around at before behind below beneath beside between beyond "
              "by down during except for from in into near of off on over through to toward under up with within without").split()
    lead = leads()
    assert [w for w in wanted if w not in here and w.lower() not in lead] == []


def test_the_spellings_of_a_word_are_not_two_points():
    here = set(lines("words.bin"))
    spelled = json.loads((HERE / "work" / "spelled.json").read_text()) if (HERE / "work" / "spelled.json").exists() else []
    assert [w for w in spelled if w in here] == []


def test_a_form_leads_to_its_own_word_and_not_to_a_rare_one_that_shares_its_letters():
    lead = leads()
    at = {fold(w): i for i, w in enumerate(lines("words.bin"))}
    for w, base in {"harder": "hard", "cows": "cow", "shells": "shell", "homes": "home"}.items():
        assert w not in at and (w not in lead or lead[w] == base), w
    assert (lead["grew"], lead["taught"], lead["ate"], lead["went"]) == ("grow", "teach", "eat", "go")
    # A form may lead to a rarer word than its ending says (planes to plane, not plan), but not to one hardly anybody knows.
    odd = [(w, lead[w]) for w in top_n_list("en", 30000) if w in lead and any(zipf_frequency(x, "en") > zipf_frequency(lead[w], "en") + 2 for x in regular(w) if x in at)]
    assert [x for x in odd if zipf_frequency(x[1], "en") < 2] == []


def test_names_and_abuse_are_kept_apart():
    # A line of names.bin is a name, which goes first, and a word shown with it.
    names = {n.split("\t")[0]: n.split("\t")[1:] for n in lines("names.bin")}
    assert {"John", "Peter", "Daniel", "Nancy", "Betty", "Chen", "London", "Canada", "Dick", "Fanny", "Les", "Trần"} <= set(names)
    left = LeftOut()
    listed = {w.lower() for w in cited_names()} | set(read_lists()["name"])
    assert [n for n in names if left("abuse", n) and n.lower() not in listed] == []
    here = {w.lower() for w in lines("words.bin")}
    assert [n for n in names if n.lower() in here] == []


def test_no_lead_goes_to_another_word_on_its_sound():
    lead = leads()
    assert [w for w in read_lists()["no lead"] if w in lead] == []
    # Short ones stand for too many things: they lead by the lists or as an inflected form only.
    assert not {"cia", "ny", "vp", "tu", "es"} & set(lead)
