"""The categories of the offline Wikipedia's articles, read once and then found by name."""

from pathlib import Path

from crawlviz.benchmark.wiki_categories import WikiCategories, write_categories
from crawlviz.benchmark.wiki_dump import build_part
from tests.benchmark.test_wiki_dump import write_dump

PAGES = (
    [("Trou noir", 0, "Astre.\n[[Catégorie:Trou noir|*]]\n[[Catégorie:Gravitation]]")],
    [
        ("Tunis", 0, "Ville.\n[[Catégorie:Ville en Tunisie]]"),
        ("Rien", 0, "Sans catégorie."),
        ("Pesanteur", 0, "Force.\n[[Catégorie:Gravitation]]"),
        ("Noir", 0, "{{homonymie}}"),
    ],
)


def test_articles_are_found_by_category(tmp_path: Path) -> None:
    for i, pages in enumerate(PAGES):
        write_dump(tmp_path / f"{i}.bz2", pages)
        build_part(tmp_path / f"{i}.bz2", tmp_path / f"part{i:02}.sqlite")
    assert write_categories(tmp_path) == 3
    categories = WikiCategories(tmp_path)
    assert categories.matching("tunisie$") == ["Ville en Tunisie"]
    assert categories.articles_in(["Gravitation"]).tolist() == [0, 3]
    assert categories.articles_in(["Gravitation", "Trou noir", "Absente"]).tolist() == [0, 3]
    assert categories.is_disambiguation.tolist() == [False, False, False, False, True]
