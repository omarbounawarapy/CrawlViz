"""The outline keeps what a selector can hold on to and leaves out the bulk of a page."""

from crawlviz.extract.page_outline import outline_page
from crawlviz.shared import parse_html

ROWS = "".join(f"<li class='item'>Row {i}</li>" for i in range(500))
LIMIT = 3000
PAGE = f"""<html><head><meta property="article:author" content="A. Writer">
<script>x()</script></head><body>
<h1 id="top">A <b>title</b></h1><div class="a b c d"><p>Some <i>text</i> here</p></div>
<ul>{ROWS}</ul></body></html>"""


def test_names_are_kept_and_repeats_are_counted() -> None:
    outline = outline_page(parse_html(PAGE), 5000)
    assert 'meta[property=article:author] "A. Writer"' in outline
    assert 'h1#top "A title"' in outline
    assert "div.a.b.c\n" in outline
    assert 'p "Some text here"' in outline
    assert "... 498 more li.item" in outline
    assert "x()" not in outline
    assert "Row 2" not in outline


def test_a_label_is_shown_as_it_reads() -> None:
    outline = outline_page(parse_html("<dl><dt>Author<span class='colon'>:</span></dt></dl>"), 500)
    assert 'dt "Author:"' in outline


def test_a_long_page_fits_the_limit() -> None:
    page = "".join(
        f"<section id='s{i}' class='c{i}'><h2>Part {i}</h2></section>" for i in range(900)
    )
    outline = outline_page(parse_html(f"<body>{page}</body>"), LIMIT)
    assert len(outline) < LIMIT + 100
    assert outline.endswith("the rest of the page is left out")


def test_a_very_deep_page_is_cut_not_followed() -> None:
    page = "<div>" * 5000 + "deep" + "</div>" * 5000
    assert len(outline_page(parse_html(page), 4000)) < 4100
