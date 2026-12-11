"""The human side of the judge audit: the sample a person labels, and their label files.

Annotator 1 labels the whole sample; annotator 2 labels its first items, so the two can be
compared. Labels are written to ``audit_ui_<annotator>.tsv``, never to ``audit_filled.tsv``.
"""

import csv
from pathlib import Path

from crawlviz.benchmark.audit_score import labels_of

ANNOTATORS = ("1", "2")
# Annotator 2 labels the first ids of the same sample.
SECOND_ANNOTATOR_ITEMS = 50
HUMAN_LABELS = (0, 1, 2)
SAMPLE_FILE = "audit.tsv"
LABEL_FILE_COLUMNS = ("id", "title", "excerpt", "human_label")


class UnknownAnnotatorError(ValueError):
    """The annotator is not one of ANNOTATORS."""


class UnknownAuditItemError(KeyError):
    """The item id is not in the annotator's sample."""


def label_file(data_dir: Path, annotator: str) -> Path:
    if annotator not in ANNOTATORS:
        raise UnknownAnnotatorError("annotator must be 1 or 2")
    return data_dir / f"audit_ui_{annotator}.tsv"


def sample_rows(data_dir: Path, annotator: str = "1") -> list[dict[str, str]]:
    """The sample rows an annotator labels.

    Raises:
        FileNotFoundError: If the sample has not been drawn yet.
    """
    path = data_dir / SAMPLE_FILE
    if not path.is_file():
        raise FileNotFoundError(path)
    with path.open(newline="") as f:
        rows = list(csv.DictReader(f, delimiter="\t"))
    return rows[:SECOND_ANNOTATOR_ITEMS] if annotator == "2" else rows


def annotation_items(data_dir: Path, annotator: str) -> list[dict[str, object]]:
    """The sample for a human, with their labels so far. The judge's label is never included."""
    labels = labels_of(label_file(data_dir, annotator))
    return [
        {
            "id": row["id"],
            "title": row["title"],
            "excerpt": row["excerpt"],
            "human_label": labels.get(row["id"]),
        }
        for row in sample_rows(data_dir, annotator)
    ]


def save_label(data_dir: Path, annotator: str, item_id: str, human_label: int | None) -> int:
    """Set or clear one item's label in the annotator's file; returns how many are labelled.

    The file is written beside itself and then swapped in, so a reader never sees half of it.

    Raises:
        UnknownAnnotatorError, FileNotFoundError, UnknownAuditItemError.
    """
    path = label_file(data_dir, annotator)
    rows = sample_rows(data_dir, annotator)
    if item_id not in {row["id"] for row in rows}:
        raise UnknownAuditItemError(item_id)
    labels = labels_of(path)
    if human_label is None:
        labels.pop(item_id, None)
    else:
        labels[item_id] = human_label
    tmp = path.with_suffix(".tmp")
    with tmp.open("w", newline="") as f:
        writer = csv.writer(f, delimiter="\t")
        writer.writerow(LABEL_FILE_COLUMNS)
        for row in rows:
            writer.writerow([row["id"], row["title"], row["excerpt"], labels.get(row["id"], "")])
    tmp.replace(path)
    return len(labels)


def scoring_inputs(
    data_dir: Path, annotator: str, source: str
) -> tuple[Path, int | None, Path | None]:
    """What to score the judge against: the label file, how many items were sampled for it
    (None for the whole sample) and annotator 1's file when annotator 2 is compared with it.

    ``source="filled"`` scores the original ``audit_filled.tsv``.
    """
    if source == "filled":
        return data_dir / "audit_filled.tsv", None, None
    labels = label_file(data_dir, annotator)
    if annotator == "2":
        return labels, SECOND_ANNOTATOR_ITEMS, label_file(data_dir, "1")
    return labels, None, None
