"""What a definition or an origin may say, and what the lists catch."""
import pytest

from text import LeftOut, clean, clean_origin, harmful, squash


@pytest.mark.parametrize("text", [
    "Senses referring to subjective quality.",
    "Meanings relating to a rigid tube.",
    "2007, Clive James, Cultural Amnesia, pages 630-1",
])
def test_headings_and_citations_are_no_definition(text):
    assert clean(text, "word") == ""


@pytest.mark.parametrize("text, end", [("A question to be resolved, particularly", "particularly"), ("To make, for example (sometimes in particular:)", "particular:)")])
def test_no_loose_end(text, end):
    assert not clean(text, "word").endswith(end)


@pytest.mark.parametrize("text, kind", [
    ("Capable of being raped.", "rape"),
    ("An instance of self-harm, typically with multiple parallel cuts.", "self-harm"),
    ("Consensual adult incest.", "incest"),
    ("Synonym of negroid.", "slur"),
])
def test_harmful(text, kind):
    assert harmful(text, ["slang"]) == kind


@pytest.mark.parametrize("text", ["The seed of the rape plant (Brassica napus).", "Something that serves to retard the action of something.", "A small, narrow opening, fissure or chink."])
def test_plain_uses_stay(text):
    assert harmful(text) is None


def test_origin_stands_by_itself():
    assert clean_origin("From Latin ovum, see Etymology 2, below.") == "From Latin ovum."
    assert "http" not in clean_origin("From Latin ovum. More at https://example.org/x?utm_source=y.")
    assert clean_origin("From pickaninny.") == ""


def test_lists_see_through_hyphens_and_accents():
    left = LeftOut()
    assert squash("Bull-Dagger") == "bulldagger" and squash("m\u00e9tis") == "metis"
    for word in ("bull-dagger", "bulldagger", "k-word", "n-word", "Child-Love", "maric\u00f3n"):
        assert left("abuse", word), word
    for word in ("night", "water", "x-ray", "cock", "rape", "incest", "molester"):
        assert not left("abuse", word), word


def test_settle_takes_out_references():
    from text import settle
    assert settle("The act of rearranging. See reorganize.") == "The act of rearranging."
    assert settle("A small protein; see also oligopeptide.") == "A small protein."
    assert settle("Synonym of backward; see usage notes there.") == "Synonym of backward."
    assert settle("To agree or assent [with to ‘a proposal’]; to give way.") == "To agree or assent; to give way."
    assert settle("Used other than figuratively or idiomatically: see dog, hair.") == ""
    assert settle("A serving of the above beverage.") == ""
    assert settle("The above-ground surface of plants.") == "The above-ground surface of plants."
    assert settle("Unable to see distant objects unaided.") == "Unable to see distant objects unaided."
