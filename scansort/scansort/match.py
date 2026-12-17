"""Turning what the OCR read into a specific student.

Two things make this reliable enough to trust with filenames. First, the
comparison is against a closed roster of forty-odd names rather than open text,
so a mangled reading usually still has exactly one plausible owner. Second,
every student can appear at most once in a stack, so the assignment is solved
globally: a confident page claims its student and removes them from everyone
else's options.
"""

from __future__ import annotations

from dataclasses import dataclass
from difflib import SequenceMatcher
from typing import Sequence

from .names import NameRead
from .roster import Roster, Student, flatten

#: Below this the reading is not trusted to name a file on its own.
THRESHOLD = 0.62
#: A best match this close to the runner-up is reported as ambiguous.
AMBIGUOUS_MARGIN = 0.06


def ratio(a: str, b: str) -> float:
    return SequenceMatcher(None, a, b).ratio() if a and b else 0.0


def similarity(text: str, student: Student) -> float:
    """How much a candidate reading looks like this student's name.

    Scores the whole string both ways round, and separately scores the best
    token against the first and last name -- which is what rescues a reading
    where one of the two names is badly mangled and the other is perfect.
    """
    flat = flatten(text)
    if not flat:
        return 0.0
    whole = max(ratio(flat, student.key), ratio(flat, flatten(student.last + student.first)))

    tokens = [flatten(t) for t in text.split() if flatten(t)]
    parted = 0.0
    if tokens:
        first_scores = sorted(((ratio(t, flatten(student.first)), i) for i, t in enumerate(tokens)),
                              reverse=True)
        last_scores = sorted(((ratio(t, flatten(student.last)), i) for i, t in enumerate(tokens)),
                             reverse=True)
        best_first, fi = first_scores[0]
        best_last, li = last_scores[0]
        if fi == li and len(tokens) > 1:
            # One token cannot be both names; take the better pairing available.
            alt_first = first_scores[1][0] if len(first_scores) > 1 else 0.0
            alt_last = last_scores[1][0] if len(last_scores) > 1 else 0.0
            parted = max(best_first + alt_last, alt_first + best_last) / 2
        else:
            parted = (best_first + best_last) / 2
        if len(tokens) == 1:
            parted = max(best_first, best_last) * 0.85   # half a name is half the evidence
    return max(whole, parted)


def score_read(read: NameRead, roster: Roster) -> list[tuple[float, Student, str]]:
    """(score, student, the candidate string that scored it), best first."""
    scored: list[tuple[float, Student, str]] = []
    for student in roster:
        best = max(((similarity(c, student), c) for c in read.candidates), default=(0.0, ""))
        scored.append((best[0], student, best[1]))
    scored.sort(key=lambda t: (-t[0], t[1].display))
    return scored


@dataclass
class Match:
    read: NameRead
    student: Student | None = None
    score: float = 0.0
    runner_up: Student | None = None
    runner_up_score: float = 0.0
    matched_text: str = ""
    status: str = "unmatched"      # matched | ambiguous | unmatched | blank

    @property
    def document(self) -> int:
        return self.read.document

    @property
    def page(self) -> int:
        return self.read.page

    @property
    def margin(self) -> float:
        return self.score - self.runner_up_score

    @property
    def needs_review(self) -> bool:
        return self.status != "matched"


def assign(reads: Sequence[NameRead], roster: Roster, threshold: float = THRESHOLD,
           allow_duplicates: bool = False) -> list[Match]:
    """Match every document to at most one student, globally.

    Confident readings are settled first, so a student claimed by a clear page
    is off the table for the smudged one that also half-resembles them.
    """
    tables = {r.document: score_read(r, roster) for r in reads}
    matches = {r.document: Match(read=r, status="blank" if r.blank else "unmatched")
               for r in reads}

    claims = sorted(
        ((score, doc, student, text)
         for doc, table in tables.items() for score, student, text in table
         if score >= threshold and not matches[doc].read.blank),
        key=lambda c: (-c[0], c[1]),
    )
    taken: dict[str, int] = {}
    for score, doc, student, text in claims:
        match = matches[doc]
        if match.status == "matched":
            continue
        if not allow_duplicates and student.key in taken:
            continue
        match.student, match.score, match.matched_text = student, score, text
        match.status = "matched"
        taken[student.key] = doc

    # Record the runner-up to expose close calls. For a document nobody was
    # assigned to, the useful runner-up is the best student still unclaimed --
    # that is the elimination argument a human would make next.
    for doc, match in matches.items():
        if match.student is None:
            rest = [(s, st) for s, st, _ in tables[doc] if st.key not in taken]
        else:
            rest = [(s, st) for s, st, _ in tables[doc] if st.key != match.student.key]
        if rest:
            match.runner_up_score, match.runner_up = rest[0][0], rest[0][1]
        if match.status == "matched" and match.margin < AMBIGUOUS_MARGIN:
            match.status = "ambiguous"
    return [matches[r.document] for r in reads]


def unclaimed(matches: Sequence[Match], roster: Roster) -> list[Student]:
    """Roster students no document was assigned to -- the absentee list."""
    used = {m.student.key for m in matches if m.student}
    return [s for s in roster if s.key not in used]
