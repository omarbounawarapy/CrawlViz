"""An article's wikitext becomes the page the crawler reads."""

import pytest

from crawlviz.benchmark.wikitext import normalize_title, parse_article, redirect_target
from crawlviz.extract import LinkExtractor
from crawlviz.shared import Domain, Node


def test_links_keep_their_words_and_their_order() -> None:
    article = parse_article(
        "Trou noir", "Un [[astre|objet]] décrit par la [[relativité générale]]."
    )
    assert article.links == ("Astre", "Relativité générale")
    assert '<a href="/wiki/Astre">objet</a>' in article.html
    assert article.html.count("<p>") == 1


def test_the_real_extractor_reads_the_page() -> None:
    article = parse_article(
        "A", "La [[Relativité générale#Histoire|théorie]] d'[[Albert Einstein]]."
    )
    node = Node(0, url="https://w.test/wiki/A", domain=Domain("w", "https://w.test", "//a[@href]"))
    links = LinkExtractor.extract_links(article.html, node)
    assert [link.anchor for link in links] == ["théorie", "Albert Einstein"]
    assert links[1].url == "https://w.test/wiki/Albert_Einstein"
    assert "théorie" in links[0].context


@pytest.mark.parametrize(
    "markup",
    [
        "{{Infobox|a=[[X]]|b={{c|[[Y]]}}}}",
        "<ref>[[X]]</ref>",
        '<ref name="a" />',
        "<!-- [[X]] -->",
        "[[Fichier:a.jpg|vignette|Une [[X]] ici]]",
        "[[en:X]]",
        "[[Aide:X]]",
        "[[:Catégorie:X]]",
    ],
)
def test_markup_that_is_not_prose_leaves_no_link(markup: str) -> None:
    article = parse_article("T", f"Avant {markup} [[Après]]")
    assert article.links == ("Après",)
    assert "Avant" in article.html


def test_a_reference_without_content_does_not_swallow_the_text_after_it() -> None:
    article = parse_article("T", 'Un<ref name="a"/> [[Deux]] trois<ref>note</ref> [[Quatre]]')
    assert article.links == ("Deux", "Quatre")


def test_lists_headings_and_tables_become_blocks() -> None:
    article = parse_article(
        "T", '== Titre ==\n* [[Un]]\n{| class="x"\n|-\n| style="a" | [[Deux]] || [[Trois]]\n|}'
    )
    assert "<h2>Titre</h2>" in article.html
    assert article.html.count("<li>") == 3
    assert article.links == ("Un", "Deux", "Trois")
    assert "style" not in article.html


def test_categories_and_disambiguation_are_noted() -> None:
    article = parse_article("T", "{{Homonymie}}\n[[Catégorie:Trou noir|*]]\n[[Catégorie:Astre]]")
    assert article.categories == ("Trou noir", "Astre")
    assert article.is_disambiguation


def test_text_from_the_article_is_escaped() -> None:
    page = parse_article("A & B", "a &lt;script&gt; [[x|<b>y</b> & z]]").html
    assert "<script>" not in page
    assert "y &amp; z</a>" in page


@pytest.mark.parametrize("text", ["#REDIRECT [[trou_noir#a]]", "#REDIRECTION[[Trou noir]]"])
def test_a_redirect_names_its_target(text: str) -> None:
    assert redirect_target(text) == "Trou noir"


def test_a_title_has_one_form() -> None:
    assert normalize_title(" élan_vital  #x") == "Élan vital"
