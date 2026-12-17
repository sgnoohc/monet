"""Build a synthetic bulk scan, so the tests need no student data.

Writes a PDF of `pages_per_doc`-page documents whose first page carries a
printed "Name: ..." line where a handwritten one would be. Printed text is
easier for Vision than handwriting, which is the point: the fixture exercises
the pipeline, not the recogniser.
"""

from __future__ import annotations

from pathlib import Path
from typing import Sequence

WIDTH, HEIGHT = 612, 792


def _stream(lines: Sequence[tuple[int, int, int, str]]) -> bytes:
    body = ["BT"]
    for x, y, size, text in lines:
        escaped = text.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
        body.append(f"/F1 {size} Tf 1 0 0 1 {x} {y} Tm ({escaped}) Tj")
    body.append("ET")
    return "\n".join(body).encode("latin-1")


def build(path: str | Path, names: Sequence[str], title: str = "PHYS1000 Worksheet 8",
          pages_per_doc: int = 2) -> Path:
    path = Path(path)
    objects: list[bytes] = []

    def add(raw: bytes) -> int:
        objects.append(raw)
        return len(objects)          # object numbers are 1-based

    font = add(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
    # Each page costs two objects (its content stream and the page itself), so
    # the page tree's number is known before it is written -- pages refer to it.
    pages_obj = font + 2 * len(names) * pages_per_doc + 1
    page_ids: list[int] = []
    for name in names:
        for slot in range(pages_per_doc):
            if slot == 0:
                content = _stream([(180, 720, 16, title),
                                   (300, 680, 15, f"Name: {name}"),
                                   (100, 500, 12, "A block of mass m = 2 kg sits on an incline.")])
            else:
                content = _stream([(100, 700, 12, f"page {slot + 1} of {title}"),
                                   (100, 500, 12, "Work shown here.")])
            stream = add(b"<< /Length %d >>\nstream\n%s\nendstream" % (len(content), content))
            page_ids.append(add(
                b"<< /Type /Page /Parent %d 0 R /MediaBox [0 0 %d %d] "
                b"/Resources << /Font << /F1 %d 0 R >> >> /Contents %d 0 R >>"
                % (pages_obj, WIDTH, HEIGHT, font, stream)))
    kids = b" ".join(b"%d 0 R" % i for i in page_ids)
    pages = add(b"<< /Type /Pages /Kids [%s] /Count %d >>" % (kids, len(page_ids)))
    assert pages == pages_obj, "page tree object number moved"
    catalog = add(b"<< /Type /Catalog /Pages %d 0 R >>" % pages)

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for number, raw in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % number + raw + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n" % (len(objects) + 1)
    out += b"0000000000 65535 f \n"
    for offset in offsets[1:]:
        out += b"%010d 00000 n \n" % offset
    out += (b"trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n"
            % (len(objects) + 1, catalog, xref))
    path.write_bytes(bytes(out))
    return path


#: An invented class. Everything in this repo's tests and docs is made up --
#: no real student's name, id or address belongs in a public checkout.
ROSTER_CSV = """Student,ID,SIS User ID,SIS Login ID,Section
"Points Possible",,,,
"Doe, Jane",9000101,5550101,jdoe@example.edu,PHYS1000
"Smith, John",9000102,5550102,jsmith@example.edu,PHYS1000
"Roe, Richard",9000103,5550103,rroe@example.edu,PHYS1000
"Doe, Zo\u00eb",9000104,5550104,zdoe@example.edu,PHYS1000
"""


def roster_csv(path: str | Path) -> Path:
    path = Path(path)
    path.write_text(ROSTER_CSV)
    return path


if __name__ == "__main__":
    build("fixture.pdf", ["Jane Doe", "John Smith", "Richard Roe"])
    roster_csv("fixture_roster.csv")
    print("wrote fixture.pdf and fixture_roster.csv")
