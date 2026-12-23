"""A link's context is the sentence it stands in."""

import pytest
from lxml import html

from crawlviz.extract import LinkExtractor
from crawlviz.extract.link_context import TextWithLinks
from crawlviz.shared import Domain, Node


def contexts(page: str, limit: int = 100) -> list[str]:
    node = Node(0, url="https://site.test/p", domain=Domain("site", "https://site.test", "//a"))
    return [link.context for link in LinkExtractor.extract_links(page, node, limit)]


def test_a_link_far_into_a_paragraph_gets_its_own_sentence() -> None:
    page = f"<p>{'Une phrase sans rapport. ' * 20}Le <a href='/a'>trou noir</a> attire. Fin.</p>"
    assert contexts(page) == ["Le trou noir attire."]


def test_words_are_joined_as_they_are_read() -> None:
    page = "<p>La théorie d'<a href='/a'>Albert\n  <b>Einstein</b></a>, publiée<!-- x --> ici</p>"
    assert contexts(page) == ["La théorie d'Albert Einstein, publiée ici"]


def test_blocks_and_line_breaks_do_not_run_together() -> None:
    page = "<div><h2>Titre</h2><a href='/a'>Un</a><br>Deux<ul><li>Trois</li></ul>Quatre</div>"
    assert contexts(page) == ["Titre Un Deux Trois Quatre"]


def test_two_links_with_the_same_words_get_their_own_sentences() -> None:
    page = "<p>Lire <a href='/a'>ici</a> le début. Voir <a href='/b'>ici</a> la fin.</p>"
    assert contexts(page) == ["Lire ici le début.", "Voir ici la fin."]


@pytest.mark.parametrize("limit", [1, 5, 12, 13, 25, 40, 90])
@pytest.mark.parametrize("before", [0, 3, 30])
@pytest.mark.parametrize("after", [0, 3, 30])
def test_a_long_sentence_is_cut_around_the_link(limit: int, before: int, after: int) -> None:
    left, right = "avant " * before, " apres" * after
    element = html.fromstring(f"<p>{left}<a>le lien visé</a>{right}</p>")
    context = TextWithLinks(element).around(element[0], limit)
    assert len(context) <= limit
    if limit >= 12:
        assert "le lien visé" in context
        assert set(context.split()) <= {"avant", "le", "lien", "visé", "apres"}


def test_a_link_with_no_text_around_it_has_only_its_own() -> None:
    assert contexts("<p><a href='/a'>seul</a></p>") == ["seul"]
    assert contexts("<p><a href='/a'><img src='x.png'></a></p>") == [""]


def test_initials_and_abbreviations_do_not_end_a_sentence() -> None:
    page = "<p>Avant. Selon A. Einstein, env. trois <a href='/a'>effets</a> existent. Fin.</p>"
    assert contexts(page) == ["Selon A. Einstein, env. trois effets existent."]


def test_scripts_are_not_part_of_the_text() -> None:
    page = "<div><script>var a = 1;</script><a href='/a'>Un</a> mot</div>"
    assert contexts(page) == ["Un mot"]
