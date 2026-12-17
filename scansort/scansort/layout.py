"""Working out where one student's document ends and the next begins.

A bulk scan is a stack of identical documents, so pages repeat with a period:
page 1 of every document looks like page 1 of every other. Comparing small
grayscale rasters of the pages recovers that period, and -- more usefully --
catches the stack where it breaks, which is exactly the case (a student who
turned in one page, or three) that would otherwise silently shift every
filename after it by one.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from statistics import mean

from . import render


@dataclass
class Document:
    """One student's pages, 1-based, in scan order."""
    index: int
    pages: list[int]

    @property
    def first(self) -> int:
        return self.pages[0]


@dataclass
class Structure:
    documents: list[Document]
    pages_per_doc: int
    total_pages: int
    #: (page, expected_slot, best_slot, score) for every page that fits its
    #: slot worse than it fits some other slot.
    mismatches: list[tuple] = field(default_factory=list)
    #: Mean correlation at each candidate period, for reporting.
    periods: dict = field(default_factory=dict)

    @property
    def clean(self) -> bool:
        return not self.mismatches and self.total_pages % self.pages_per_doc == 0

    @property
    def leftover(self) -> int:
        return self.total_pages % self.pages_per_doc


def correlation(a: list[float], b: list[float]) -> float:
    """Pearson correlation; 1.0 means the two rasters are the same layout."""
    n = min(len(a), len(b))
    if n == 0:
        return 0.0
    a, b = a[:n], b[:n]
    ma, mb = sum(a) / n, sum(b) / n
    da = [x - ma for x in a]
    db = [x - mb for x in b]
    num = sum(x * y for x, y in zip(da, db))
    den = (sum(x * x for x in da) * sum(y * y for y in db)) ** 0.5
    return num / den if den else 0.0


def detect_period(vectors: dict[int, list[float]], max_period: int = 6,
                  tolerance: float = 0.02) -> tuple[int, dict[int, float]]:
    """Smallest page count whose repeat explains the stack."""
    pages = sorted(vectors)
    scores: dict[int, float] = {}
    for period in range(1, max_period + 1):
        pairs = [(p, q) for p, q in zip(pages, pages[period:])]
        if len(pairs) < 2:
            break
        scores[period] = mean(correlation(vectors[p], vectors[q]) for p, q in pairs)
    if not scores:
        return 1, scores
    best = max(scores.values())
    for period in sorted(scores):
        if scores[period] >= best - tolerance:
            return period, scores
    return 1, scores


def analyse(pdf: Path, pages_per_doc: int | None = None, cols: int = 24) -> Structure:
    """Group a scan into per-student documents and check the grouping holds."""
    vectors = render.thumbs(pdf, cols=cols)
    total = len(vectors)
    periods: dict[int, float] = {}
    if pages_per_doc is None:
        pages_per_doc, periods = detect_period(vectors)

    pages = sorted(vectors)
    documents = [Document(i // pages_per_doc + 1, pages[i:i + pages_per_doc])
                 for i in range(0, total, pages_per_doc)]

    # Templates: the first document's pages define what each slot looks like.
    templates = documents[0].pages if documents else []
    mismatches: list[tuple] = []
    if pages_per_doc > 1 and len(documents) > 1:
        for doc in documents:
            for slot, page in enumerate(doc.pages):
                scored = [(correlation(vectors[page], vectors[t]), i)
                          for i, t in enumerate(templates)]
                score, best = max(scored)
                if best != slot:
                    mismatches.append((page, slot + 1, best + 1, round(score, 3)))
    return Structure(documents, pages_per_doc, total, mismatches, periods)
