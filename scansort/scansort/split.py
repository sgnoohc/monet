"""Splitting the stack into one named PDF per student.

This is the end of the pipeline and the only part that writes: analyse the
stack, read the names, match them to the roster, then copy page ranges out into
`Assignment/Assignment_FirstLast.pdf`. Pages are copied verbatim, so whatever
rotation the scanner put on them survives untouched.
"""

from __future__ import annotations

import csv
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Sequence

from . import layout, names as names_mod
from .layout import Structure
from .match import Match, assign, unclaimed
from .names import NameRead
from .profile import Profile, load as load_profile
from .roster import Roster, Student

try:
    from pypdf import PdfReader, PdfWriter
except ImportError:                                           # pragma: no cover
    PdfReader = PdfWriter = None


def slug(text: str) -> str:
    """'Worksheet 8' -> 'Worksheet8' -- the filename half of an assignment name."""
    return re.sub(r"[^A-Za-z0-9]", "", text) or "Scan"


@dataclass
class Result:
    pdf: Path
    assignment: str
    outdir: Path
    structure: Structure
    matches: list[Match]
    written: dict[int, Path] = field(default_factory=dict)   # document index -> file
    titles: list[str] = field(default_factory=list)
    absent: list[Student] = field(default_factory=list)

    @property
    def matched(self) -> list[Match]:
        return [m for m in self.matches if m.status == "matched"]

    @property
    def review(self) -> list[Match]:
        return [m for m in self.matches if m.needs_review]

    def filename(self, match: Match) -> str:
        stem = slug(self.assignment)
        if match.student:
            return f"{stem}_{match.student.filename}.pdf"
        tag = "UNNAMED" if match.status == "blank" else "UNMATCHED"
        return f"{stem}_{tag}_p{match.page}.pdf"


def read(pdf: Path, roster: Roster, profile: Profile | None = None,
         pages_per_doc: int | None = None, threshold: float | None = None,
         fallback: bool = True, titles: bool = False) -> tuple[Structure, list[Match], list[str]]:
    """Everything up to the point of writing: structure, names, assignment.

    Documents whose name band reads as nothing (or as nobody) get a second look
    at a wider crop, which catches names written outside the ruled line.
    """
    profile = profile or load_profile()
    structure = layout.analyse(pdf, pages_per_doc if pages_per_doc is not None
                               else profile.pages_per_doc)
    reads = names_mod.read_names(pdf, structure.documents, profile, roster)
    kwargs = {} if threshold is None else {"threshold": threshold}
    matches = assign(reads, roster, **kwargs)

    if fallback:
        stuck = [m for m in matches if m.needs_review]
        if stuck:
            docs = [d for d in structure.documents if d.index in {m.document for m in stuck}]
            wide = names_mod.read_names(pdf, docs, profile.replace(name_rect=profile.wide_rect),
                                        roster, prose_filter=True)
            merged = {r.document: r for r in wide}
            retry: list[NameRead] = []
            for m in stuck:
                extra = merged.get(m.document)
                combined = NameRead(m.document, m.page,
                                    m.read.lines + (extra.lines if extra else []),
                                    prose_filter=True)
                retry.append(combined)
            # Re-solve the whole stack so a rescued name cannot collide with a
            # student some other page already owns.
            by_doc = {r.document: r for r in retry}
            matches = assign([by_doc.get(m.document, m.read) for m in matches], roster, **kwargs)

    title_lines = names_mod.read_titles(pdf, structure.documents, profile) if titles else []
    return structure, matches, title_lines


def write(pdf: Path, result: Result, force: bool = False) -> Result:
    """Copy each document out to its own PDF."""
    if PdfWriter is None:
        raise SystemExit("pypdf is required to split PDFs -- pip install pypdf")
    reader = PdfReader(str(pdf))
    result.outdir.mkdir(parents=True, exist_ok=True)
    by_doc = {d.index: d for d in result.structure.documents}
    for match in result.matches:
        target = result.outdir / result.filename(match)
        if target.exists() and not force:
            raise SystemExit(f"{target} already exists -- pass --force to overwrite")
        writer = PdfWriter()
        for page in by_doc[match.document].pages:
            writer.add_page(reader.pages[page - 1])     # verbatim: keeps /Rotate
        with target.open("wb") as fh:
            writer.write(fh)
        result.written[match.document] = target
    return result


def manifest(result: Result, path: Path | None = None) -> Path:
    """A CSV of what went where, so a run can be audited or redone later."""
    path = path or result.outdir / f"{slug(result.assignment)}_manifest.csv"
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["document", "pages", "file", "student", "student_id",
                    "status", "score", "margin", "ocr_text", "runner_up"])
        by_doc = {d.index: d for d in result.structure.documents}
        for m in result.matches:
            w.writerow([
                m.document,
                " ".join(str(p) for p in by_doc[m.document].pages),
                result.written.get(m.document, Path(result.filename(m))).name,
                m.student.display if m.student else "",
                m.student.student_id if m.student else "",
                m.status, f"{m.score:.3f}", f"{m.margin:+.3f}",
                m.read.text,
                m.runner_up.display if m.runner_up else "",
            ])
    return path


def process(pdf: str | Path, roster: Roster, assignment: str, *,
            profile: Profile | None = None, outdir: str | Path | None = None,
            pages_per_doc: int | None = None, threshold: float | None = None,
            titles: bool = False, write_files: bool = True, force: bool = False) -> Result:
    """Read a bulk scan and split it into per-student PDFs.

    The one call the CLI (and anyone using scansort as a library) needs.
    """
    pdf = Path(pdf)
    structure, matches, title_lines = read(pdf, roster, profile, pages_per_doc,
                                           threshold, titles=titles)
    result = Result(
        pdf=pdf, assignment=assignment,
        outdir=Path(outdir) if outdir else pdf.parent / slug(assignment),
        structure=structure, matches=matches, titles=title_lines,
        absent=unclaimed(matches, roster),
    )
    if write_files:
        write(pdf, result, force=force)
    return result
