"""Reading the handwritten name off the first page of each document."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Sequence

from . import render
from .layout import Document
from .profile import Profile
from .roster import Roster

#: Printed furniture that shares the name band and is never part of a name.
NOISE = re.compile(r"""^(name|nome|nane|printed\s*name|student)\b[:.\s]*""", re.I)
TITLE = re.compile(r"(worksheet|quiz|exam|homework|page|\d{3,})", re.I)
#: Printed body copy: long, punctuated, mathematical, or simply too many words.
PROSE = re.compile(r"[=/<>{}\\]|\d")


@dataclass
class NameRead:
    """What Vision made of one document's name band."""
    document: int
    page: int
    lines: list[dict] = field(default_factory=list)

    #: Drop lines that look like printed body copy rather than a signature.
    prose_filter: bool = False

    @property
    def candidates(self) -> list[str]:
        """Plausible renderings of the name, best first.

        Every line that is not printed furniture, plus the joined line pair (a
        name written across two lines) and Vision's own alternate readings --
        the matcher scores them all and keeps the best.
        """
        kept: list[str] = []
        for line in self.lines:
            for variant in [line["text"]] + [a["text"] for a in line.get("alternates", [])]:
                text = NOISE.sub("", variant).strip(" .:_-")
                if not text or TITLE.search(text):
                    continue
                if not re.search(r"[A-Za-z]{2}", text):
                    continue
                if self.prose_filter and (len(text) > 24 or len(text.split()) > 3
                                          or PROSE.search(text)):
                    continue
                if text not in kept:
                    kept.append(text)
        if len(kept) > 1:
            joined = " ".join(kept[:2])
            if joined not in kept:
                kept.append(joined)
        return kept

    @property
    def text(self) -> str:
        return self.candidates[0] if self.candidates else ""

    @property
    def blank(self) -> bool:
        return not self.candidates


def read_names(pdf: Path, documents: Sequence[Document], profile: Profile,
               roster: Roster | None = None, prose_filter: bool = False) -> list[NameRead]:
    """OCR the name band of each document's first page."""
    first_pages = [d.first for d in documents]
    results = render.ocr(pdf, pages=first_pages, rect=profile.name_rect,
                         scale=profile.ocr_scale,
                         words=roster.words() if roster else ())
    by_page = {r["page"]: r for r in results}
    return [NameRead(document=d.index, page=d.first,
                     lines=by_page.get(d.first, {}).get("lines", []),
                     prose_filter=prose_filter)
            for d in documents]


def read_titles(pdf: Path, documents: Sequence[Document], profile: Profile) -> list[str]:
    """The printed title line of each document -- a check that one scan is one assignment."""
    results = render.ocr(pdf, pages=[d.first for d in documents], rect=profile.title_rect,
                         scale=max(2.0, profile.ocr_scale / 2))
    out = []
    for entry in sorted(results, key=lambda r: r["page"]):
        lines = [l["text"].strip() for l in entry["lines"] if TITLE.search(l["text"])]
        out.append(lines[0] if lines else "")
    return out
