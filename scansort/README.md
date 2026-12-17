# scansort

Feed it the PDF that comes off the copier after scanning a stack of paper, and a
roster, and it hands back one PDF per student, named after them:

```bash
scansort bulk.pdf gradebook.csv "Worksheet 8"
```

```
bulk.pdf -> Worksheet 8   (40 students, profile phy2060)
  68 pages, 2 per document, 34 documents
  p1    matched   Jane Doe                 1.00  read 'Jane Doe'
  p3    matched   John Smith               0.93  read 'John Smilh'
  ...
  p51   unmatched -                        0.00  (best guess Richard Roe 0.40)  read 'aycom'

32/34 documents matched to a student, 2 need review
  not in the stack (8): Zoe Doe, Jane Roe, ...
  wrote 34 files to ./Worksheet8
```

**Nothing leaves the machine.** Pages are rasterised with CoreGraphics and the
handwritten names are read with Apple's Vision framework, both through a small
Swift helper that scansort compiles the first time you run it. No API keys, no
uploads, no `poppler`/`tesseract`/ImageMagick to install.

On a real class set — 40 students, handwritten signatures, no cooperation from
anyone — it names about 95% of the stack correctly and refuses to guess on the
rest, which it hands you for review rather than filing under a wrong name.

## Install

Requires macOS (for CoreGraphics and Vision) and the Xcode command line tools
(`xcode-select --install`), which is where `swiftc` comes from.

```bash
pip install -e ~/monet/scansort     # or just run bin/scansort from the checkout
```

## Commands

| Command | What it does |
|---|---|
| `scansort bulk.pdf roster.csv "Worksheet 8"` | The whole job — same as `scansort split` |
| `scansort split … --review` | Settle the doubtful ones interactively before writing |
| `scansort split … -n` | Dry run: report what it would write, write nothing |
| `scansort names bulk.pdf roster.csv` | Just the readings and matches, no files |
| `scansort pages bulk.pdf` | How the stack is put together, and whether it holds |
| `scansort sheet bulk.pdf -o names.png` | Every name band on one image, to read at a glance |
| `scansort roster gradebook.csv` | How a roster CSV is being parsed |
| `scansort profiles [name]` | Page profiles available, or one in full |
| `scansort build` | Recompile the Swift back end |

Useful flags on `split` and `names`: `--profile`, `--name-rect X0,Y0,X1,Y1`,
`--pages-per-doc N`, `--threshold 0.62`, `--force`, `--strict`, `--titles`.

## The roster

Any CSV with a name column works. A Canvas gradebook export works untouched —
`Student, ID, SIS User ID, SIS Login ID, Section, …`, `Last, First` names, the
`Points Possible` row ignored. Output filenames are `FirstLast` taken from the
**roster**, not from what the student wrote, so downstream tools get a
predictable spelling (`Zoë` files as `ZoeDoe`).

## Profiles

A profile says where the name is on the page and how many pages a student's
document takes. Rectangles are fractions of the page **as displayed** — origin
top left, page rotation already applied — so a profile keeps working at any scan
resolution.

```
$ scansort profiles phy2060
{ "name": "phy2060", "name_rect": [0.42, 0.085, 0.98, 0.155], ...
```

Built in: `default` (name at the top right of page 1), `phy2060`, `single` (one
page per student). Add your own in `~/.config/scansort/profiles.json` or a
`.scansort.json` beside the scans:

```json
{ "chem101": { "name_rect": [0.0, 0.0, 0.6, 0.12], "pages_per_doc": 4 } }
```

To find the rectangle, crop by eye with `scansort sheet bulk.pdf --wide -o x.png`
and narrow it down.

## How it decides

1. **Grouping.** Pages in a stack repeat: page 1 of every document looks like
   page 1 of every other. scansort rasterises each page small, correlates them,
   and recovers that period — so it works out "2 pages per student" on its own.
   The same comparison flags a page that sits in the wrong slot, which is how you
   catch the student who turned in one page or three before it shifts every
   filename after it by one.
2. **Reading.** Vision reads the name band of each document's first page, biased
   with the roster as its vocabulary. A band that reads as nothing gets a second
   look at a wider crop, which catches names written outside the ruled line.
3. **Matching.** Each reading is scored against the roster — whole string both
   ways round, and first/last names token by token, so one mangled half still
   matches. Because a student can appear only once in a stack, the assignment is
   solved globally: a confident page claims its student and takes them off
   everyone else's list.
4. **Splitting.** Pages are copied verbatim with `pypdf`, so scanner rotation
   survives untouched. Anything unresolved is written as
   `Worksheet8_UNMATCHED_p51.pdf` (or `_UNNAMED_` for a blank band) and listed in
   `Worksheet8_manifest.csv` alongside every score and reading.

Nothing is overwritten without `--force`.

## Review

`--review` walks the doubtful documents, renders each name band to a PNG, shows
the best remaining roster candidates, and lets you pick one (by number, by typing
part of a name, `o` to open the image, `b` for blank, `s` to skip):

```
[1/2] page 51   read: 'aycom'
  band image: Worksheet8/_review/p51.png
    1) Richard Roe           0.40
    2) Zoe Doe             0.31
  number, part of a name, [o]pen image, [b]lank, [s]kip:
```

An illegible signature is often settled by comparing it against the same
student's writing on an earlier assignment — the per-student folders scansort
produces are a ready-made specimen set.

## As a library

```python
from scansort import Roster, process, load_profile

roster = Roster.from_csv("gradebook.csv")
result = process("bulk.pdf", roster, "Worksheet 8", profile=load_profile("phy2060"))

for match in result.matches:
    print(match.page, match.student, match.status, round(match.score, 2))

print([s.display for s in result.absent])     # who is not in the stack
```

The pieces work on their own too, which is the point of the repo — new tools for
bulk scans can reuse them:

```python
from scansort import analyse, read_names, assign, render

structure = analyse("bulk.pdf")                       # group into documents
reads = read_names("bulk.pdf", structure.documents, profile, roster)
matches = assign(reads, roster)

render.render_png("bulk.pdf", "bands.png", pages=[1, 3, 5], rect=(0.4, 0.08, 1.0, 0.16))
render.ocr("bulk.pdf", pages=[1], rect=(0, 0, 1, 0.3))          # any band, any page
render.thumbs("bulk.pdf")                                       # rasters for comparing pages
```

## Student data

Student names never leave the folder you point scansort at. The roster is read
straight from your CSV and handed to Vision in memory (through a temporary file
that is deleted immediately); nothing is cached, logged or uploaded, and the
compiled helper in `~/.cache/scansort/` holds no data of any kind.

Every name in this repo -- README, tests, fixtures -- is invented. Keep it that
way: this is a public checkout, and real rosters, ids and addresses do not belong
in it.

## Tests

```bash
python3 -m unittest discover -s tests -t .
```

The end-to-end test builds a synthetic scan (`tests/fixture.py`) and runs the
real pipeline over it, so no student data is needed to work on this.
