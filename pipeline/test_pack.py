"""The texts of the cards: shortened, never emptied, and free of loose ends."""
import pytest

from pack import shorten, tidy


@pytest.mark.parametrize("text", ["", "Short.", "x" * 400, "A " + "long, " * 90 + "one", "(" + "a b " * 100, "; ; ;" + " word" * 90])
def test_shorten_never_empties(text):
    out = shorten(text, 100)
    assert len(out) <= 101
    assert bool(out) == bool(text)


def test_cuts_at_a_sentence_or_a_word():
    assert shorten("One sentence that is long enough. " + "And more " * 20, 60) == "One sentence that is long enough."
    out = shorten("alpha beta, gamma delta epsilon zeta", 20)
    assert out == "alpha beta, gamma…"


@pytest.mark.parametrize("text, clean", [
    ("A list of these:", "A list of these."),
    ("Ends in the middle,", "Ends in the middle…"),
    ("Whole.", "Whole."),
])
def test_tidy(text, clean):
    assert tidy(text) == clean
