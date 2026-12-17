# scansort — notes for agents

Tools for bulk paper scans. First and currently only tool: split a scan into
per-student PDFs by reading the handwritten names. Everything runs locally on
macOS; there is no network path anywhere in this package and there should not be
one.

## Shape

```
scansort/
├── swift/scanshim.swift   CoreGraphics rendering + Vision OCR, JSON on stdout
├── render.py              compiles scanshim on demand (cached by source hash), calls it
├── roster.py              Canvas gradebook / any CSV -> Roster of Students
├── layout.py              groups a stack into documents, flags pages in the wrong slot
├── names.py               OCRs the name band, cleans readings into candidates
├── match.py               scores candidates against the roster, solves the assignment
├── split.py               orchestration (`process`) + writing PDFs and the manifest
└── cli.py                 argparse front end; bare `scansort a.pdf r.csv "X"` == `split`
```

`__init__.py` is the library surface — keep new public names exported there.

## Things that will bite

- **Rectangles are fractions of the *displayed* page**, origin top left, with
  `/Rotate` already applied by `getDrawingTransform`. `drawPDFPage` does not
  apply rotation on its own; that is why the transform is built by hand in
  `render()`.
- **Never re-rotate pages when splitting.** Scanner pages already carry
  `/Rotate`; `pypdf`'s `add_page` copies it. Re-rotating produces sideways output.
- `swiftc` takes ~30s, so the binary is cached in `~/.cache/scansort/` keyed by a
  hash of the source. Editing the Swift invalidates it automatically;
  `scansort build` forces it.
- Vision reads handwriting far better with `customWords` set to the roster, and
  with `usesLanguageCorrection = false` (names are not dictionary words).
- The wide-band retry sees printed body copy as well as the name, so those reads
  go through `prose_filter` (drops long, punctuated or numeric lines). Without it
  a body word can plausibly match a surname.
- Matching is deliberately conservative: below `THRESHOLD` (0.62) nothing is
  named. Unmatched documents are written as `_UNMATCHED_p<page>.pdf`, never
  guessed into a student's name.

## Student data

Names in this repo are invented (`tests/fixture.py` is the only roster here) and
must stay that way -- monet is public. When debugging against a real scan, keep
the scan, the roster and the output outside the checkout, and do not paste
readings or rosters into code, tests, docs or commit messages.

The roster is passed to Vision through a temporary file that is deleted straight
after the call, so no student data lingers in `~/.cache/scansort/`. Anything
added here that writes outside the chosen output directory needs the same care.

## Testing

```bash
python3 -m unittest discover -s tests -t .
```

`tests/fixture.py` writes a synthetic scan (hand-rolled PDF, printed names) so
the pipeline can be tested without student work. The end-to-end case skips
itself off macOS.

Real-world check used during development: a 76-page PHY2060 scan with 38 known
students — 36 named automatically, 0 wrong, 2 handed to review. If a change makes
that worse, it is a regression regardless of what the unit tests say.
