"""Rosters -- who the scan is allowed to belong to.

The canonical source is a Canvas gradebook export ("Student, ID, SIS User ID,
SIS Login ID, Section, ..." with a Points Possible row second), because that is
the file already sitting next to the scans. Any other CSV with something that
looks like a name column works too.
"""

from __future__ import annotations

import csv
import re
import unicodedata
from dataclasses import dataclass, field
from pathlib import Path
from typing import Iterator, Sequence

SKIP_ROWS = {"student, test", "points possible"}
NAME_COLUMNS = ("student", "name", "full name", "student name")
FIRST_COLUMNS = ("first", "first name", "given name")
LAST_COLUMNS = ("last", "last name", "family name", "surname")


def flatten(name: str) -> str:
    """'Doe, Jane' or 'JaneDoe' -> 'rosalindhartley'."""
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z]", "", name).lower()


@dataclass(frozen=True)
class Student:
    first: str
    last: str
    student_id: str = ""          # Canvas ID, the column Canvas matches imports on
    sis_id: str = ""
    login: str = ""
    section: str = ""
    row: dict = field(default_factory=dict, compare=False, repr=False)

    @property
    def display(self) -> str:
        return f"{self.first} {self.last}".strip()

    @property
    def filename(self) -> str:
        """FirstLast -- the spelling the Canvas upload scripts expect.

        Accents are folded rather than dropped, so Zoë Doe files as ZoeDoe, not ZDoe.
        """
        folded = unicodedata.normalize("NFKD", f"{self.first}{self.last}")
        return re.sub(r"[^A-Za-z0-9]", "", folded.encode("ascii", "ignore").decode())

    @property
    def key(self) -> str:
        return flatten(self.first + self.last)


@dataclass
class Roster:
    students: list[Student]
    source: Path | None = None

    def __iter__(self) -> Iterator[Student]:
        return iter(self.students)

    def __len__(self) -> int:
        return len(self.students)

    def words(self) -> list[str]:
        """Vocabulary to bias the text recogniser with."""
        out: list[str] = []
        for s in self.students:
            out += [s.first, s.last, s.display]
        return sorted({w for w in out if w})

    def find(self, text: str) -> Student | None:
        """Exact lookup by any obvious spelling of a name."""
        want = flatten(text)
        for s in self.students:
            if want in (s.key, flatten(s.last + s.first)):
                return s
        return None

    @classmethod
    def from_csv(cls, path: str | Path) -> "Roster":
        path = Path(path)
        with path.open(newline="", encoding="utf-8-sig") as fh:
            rows = [r for r in csv.reader(fh) if r]
        if not rows:
            raise ValueError(f"{path} is empty")
        header = [c.strip() for c in rows[0]]
        lower = [c.lower() for c in header]

        def column(names: Sequence[str]) -> int | None:
            for want in names:
                if want in lower:
                    return lower.index(want)
            return None

        name_col = column(NAME_COLUMNS)
        first_col, last_col = column(FIRST_COLUMNS), column(LAST_COLUMNS)
        if name_col is None and first_col is None:
            raise ValueError(f"{path}: no name column (looked for {', '.join(NAME_COLUMNS)})")

        def cell(row: list[str], key: str) -> str:
            i = column((key,))
            return row[i].strip() if i is not None and i < len(row) else ""

        students: list[Student] = []
        for row in rows[1:]:
            raw = row[name_col].strip() if name_col is not None and name_col < len(row) else ""
            if raw.lower() in SKIP_ROWS:
                continue
            if first_col is not None and last_col is not None:
                first = row[first_col].strip() if first_col < len(row) else ""
                last = row[last_col].strip() if last_col < len(row) else ""
            elif "," in raw:
                last, first = (p.strip() for p in raw.split(",", 1))
            else:
                parts = raw.split()
                if not parts:
                    continue
                first, last = parts[0], " ".join(parts[1:])
            if not (first or last):
                continue
            students.append(Student(
                first=first, last=last,
                student_id=cell(row, "id"),
                sis_id=cell(row, "sis user id"),
                login=cell(row, "sis login id"),
                section=cell(row, "section"),
                row=dict(zip(header, row)),
            ))
        if not students:
            raise ValueError(f"{path}: no student rows found")
        return cls(students, path)

    # Canvas exports are just CSVs; keep the older name as an alias.
    from_canvas_csv = from_csv
