"""Command line front end.

    scansort bulk.pdf gradebook.csv "Worksheet 8"

is the whole job: group the stack, read the handwritten names, match them to
the roster, write Worksheet8/Worksheet8_FirstLast.pdf. The other subcommands
are the ones you want when that goes wrong -- `names` to see the readings
without writing anything, `pages` to check the stack is what you think it is,
`sheet` to put every name band on one image you can read at a glance.
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
from pathlib import Path

from . import profile as profile_mod
from . import render, split
from .match import Match, similarity
from .roster import Roster

BOLD, DIM, RED, YELLOW, GREEN, OFF = "\033[1m", "\033[2m", "\033[31m", "\033[33m", "\033[32m", "\033[0m"


def paint(text: str, colour: str) -> str:
    return f"{colour}{text}{OFF}" if sys.stdout.isatty() else text


def status_colour(status: str) -> str:
    return {"matched": GREEN, "ambiguous": YELLOW}.get(status, RED)


def rect_arg(value: str) -> tuple:
    parts = [float(v) for v in value.split(",")]
    if len(parts) != 4:
        raise argparse.ArgumentTypeError("want x0,y0,x1,y1 as fractions of the page")
    return tuple(parts)


def build_profile(args) -> profile_mod.Profile:
    prof = profile_mod.load(args.profile)
    return prof.replace(
        name_rect=getattr(args, "name_rect", None),
        wide_rect=getattr(args, "wide_rect", None),
        pages_per_doc=getattr(args, "pages_per_doc", None),
        ocr_scale=getattr(args, "scale", None),
    )


# ---------------------------------------------------------------- reporting

def print_matches(result: split.Result) -> None:
    for match in result.matches:
        who = match.student.display if match.student else "-"
        line = (f"  p{match.page:<4d} {paint(f'{match.status:<9}', status_colour(match.status))}"
                f" {who:<24} {match.score:.2f}")
        if match.needs_review and match.runner_up:
            line += f"  {paint(f'(best guess {match.runner_up.display} {match.runner_up_score:.2f})', DIM)}"
        elif match.margin < 0.15:
            line += paint(f"  (next: {match.runner_up.display} {match.runner_up_score:.2f})", DIM)
        # Show the candidate reading that actually won the match, not merely
        # the first line in the band.
        line += paint(f'  read {(match.matched_text or match.read.text)!r}', DIM)
        print(line)


def print_summary(result: split.Result, wrote: bool) -> None:
    total = len(result.matches)
    print()
    print(f"{paint(str(len(result.matched)), BOLD)}/{total} documents matched to a student"
          + (f", {len(result.review)} need review" if result.review else ""))
    if result.absent:
        print(f"  not in the stack ({len(result.absent)}): "
              + ", ".join(s.display for s in result.absent))
    if not result.structure.clean:
        if result.structure.leftover:
            print(paint(f"  warning: {result.structure.leftover} leftover page(s) -- the last "
                        "document is short", YELLOW))
        for page, expected, best, score in result.structure.mismatches:
            print(paint(f"  warning: page {page} sits in slot {expected} but looks like "
                        f"slot {best} (corr {score})", YELLOW))
    if wrote:
        print(f"  wrote {len(result.written)} files to {result.outdir}")


# ---------------------------------------------------------------- review

def free_students(result: split.Result, roster: Roster):
    taken = {m.student.key for m in result.matches if m.student}
    return [s for s in roster if s.key not in taken]


def review(result: split.Result, roster: Roster, pdf: Path, prof) -> None:
    """Walk the doubtful documents and let a human settle them."""
    pending = [m for m in result.matches if m.needs_review]
    if not pending:
        return
    band_dir = result.outdir / "_review"
    print(f"\n{paint('Review', BOLD)} -- {len(pending)} document(s) scansort would not name")
    for n, match in enumerate(pending, 1):
        band = render.render_png(pdf, band_dir / f"p{match.page}.png", pages=[match.page],
                                 rect=prof.wide_rect, scale=prof.render_scale * 1.5)
        options = free_students(result, roster)
        guesses = sorted(((max((similarity(c, s) for c in match.read.candidates), default=0.0), s)
                          for s in options), key=lambda t: -t[0])[:5]
        print(f"\n[{n}/{len(pending)}] page {match.page}   read: {match.read.text!r}")
        print(f"  band image: {band}")
        for i, (score, student) in enumerate(guesses, 1):
            print(f"    {i}) {student.display:<24} {score:.2f}")
        while True:
            answer = input("  number, part of a name, [o]pen image, [b]lank, [s]kip: ").strip()
            if not answer or answer in {"s", "skip"}:
                break
            if answer in {"o", "open"}:
                if shutil.which("open"):
                    subprocess.run(["open", str(band)])
                continue
            if answer in {"b", "blank"}:
                match.student, match.status, match.score = None, "blank", 0.0
                break
            if answer.isdigit() and 1 <= int(answer) <= len(guesses):
                match.student = guesses[int(answer) - 1][1]
                match.status, match.score = "matched", 1.0
                break
            hits = [s for s in options if answer.lower() in s.display.lower()]
            if len(hits) == 1:
                match.student, match.status, match.score = hits[0], "matched", 1.0
                break
            print("    " + (f"{len(hits)} students match that" if hits else "no student matches that"))


# ---------------------------------------------------------------- commands

def cmd_split(args) -> int:
    prof = build_profile(args)
    roster = Roster.from_csv(args.gradebook)
    pdf = Path(args.pdf)
    print(f"{paint(pdf.name, BOLD)} -> {args.assignment}   "
          f"({len(roster)} students, profile {prof.name})")

    result = split.process(pdf, roster, args.assignment, profile=prof,
                           outdir=args.outdir, threshold=args.threshold,
                           titles=args.titles, write_files=False)
    print(f"  {result.structure.total_pages} pages, {result.structure.pages_per_doc} per document, "
          f"{len(result.structure.documents)} documents")
    print_matches(result)

    if args.review and sys.stdin.isatty():
        review(result, roster, pdf, prof)
    if args.titles:
        seen = {t for t in result.titles if t}
        if len(seen) > 1:
            print(paint(f"  warning: more than one title in this scan: {sorted(seen)}", YELLOW))

    if not args.dry_run:
        split.write(pdf, result, force=args.force)
        if not args.no_manifest:
            print(f"  manifest: {split.manifest(result)}")
    print_summary(result, wrote=not args.dry_run)
    if args.dry_run:
        print(paint("  dry run -- nothing written", DIM))
    return 1 if result.review and args.strict else 0


def cmd_names(args) -> int:
    prof = build_profile(args)
    roster = Roster.from_csv(args.gradebook)
    result = split.process(args.pdf, roster, "scan", profile=prof,
                           threshold=args.threshold, write_files=False)
    print_matches(result)
    print_summary(result, wrote=False)
    return 0


def cmd_pages(args) -> int:
    from . import layout
    structure = layout.analyse(Path(args.pdf), args.pages_per_doc)
    print(f"{structure.total_pages} pages, {structure.pages_per_doc} per document, "
          f"{len(structure.documents)} documents")
    if structure.periods:
        best = ", ".join(f"{k}:{v:.2f}" for k, v in sorted(structure.periods.items()))
        print(f"  repeat strength by period -- {best}")
    for page, expected, best, score in structure.mismatches:
        print(paint(f"  page {page}: sits in slot {expected}, looks like slot {best} "
                    f"(corr {score})", YELLOW))
    if structure.leftover:
        print(paint(f"  {structure.leftover} leftover page(s)", YELLOW))
    if structure.clean:
        print(paint("  stack is consistent", GREEN))
    return 0


def cmd_sheet(args) -> int:
    from . import layout
    prof = build_profile(args)
    pdf = Path(args.pdf)
    structure = layout.analyse(pdf, prof.pages_per_doc)
    pages = [d.first for d in structure.documents] if not args.all_pages else None
    out = Path(args.out or pdf.with_suffix("").name + "_names.png")
    rect = prof.wide_rect if args.wide else prof.name_rect
    render.render_png(pdf, out, pages=pages, rect=rect, scale=prof.render_scale)
    print(f"wrote {out}")
    return 0


def cmd_roster(args) -> int:
    roster = Roster.from_csv(args.gradebook)
    for s in roster:
        print(f"  {s.display:<28} {s.filename:<24} {s.student_id}")
    print(f"{len(roster)} students")
    return 0


def cmd_profiles(args) -> int:
    if args.name:
        print(profile_mod.dump(profile_mod.load(args.name)))
        return 0
    for name in profile_mod.names():
        print(f"  {name}")
    print(paint("override in " + ", ".join(str(p) for p in profile_mod.config_files()), DIM))
    return 0


def cmd_build(args) -> int:
    path = render.shim_path(rebuild=True)
    print(f"built {path}")
    return 0


# ---------------------------------------------------------------- parser

def add_profile_flags(p: argparse.ArgumentParser) -> None:
    p.add_argument("--profile", default="default", help="page profile to use (see `scansort profiles`)")
    p.add_argument("--name-rect", type=rect_arg, metavar="X0,Y0,X1,Y1",
                   help="where the handwritten name is, as fractions of the page")
    p.add_argument("--wide-rect", type=rect_arg, metavar="X0,Y0,X1,Y1",
                   help="wider band retried when the name band reads as nothing")
    p.add_argument("--pages-per-doc", type=int, help="pages per student (default: detect)")
    p.add_argument("--scale", type=float, help="pixels per point when reading (default 4)")


def parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="scansort", description=__doc__.splitlines()[0],
                                 formatter_class=argparse.RawDescriptionHelpFormatter,
                                 epilog="scansort bulk.pdf gradebook.csv \"Worksheet 8\"")
    sub = ap.add_subparsers(dest="command")

    sp = sub.add_parser("split", help="split a bulk scan into per-student PDFs")
    sp.add_argument("pdf")
    sp.add_argument("gradebook", help="roster CSV (a Canvas gradebook export works as-is)")
    sp.add_argument("assignment", help='e.g. "Worksheet 8" -- names the folder and the files')
    sp.add_argument("-o", "--outdir", help="where to write (default: <Assignment>/ beside the scan)")
    sp.add_argument("--threshold", type=float, help="minimum match score to accept (default 0.62)")
    sp.add_argument("--review", action="store_true", help="settle doubtful names interactively")
    sp.add_argument("--titles", action="store_true", help="also read the printed title as a cross-check")
    sp.add_argument("-n", "--dry-run", action="store_true", help="report, write nothing")
    sp.add_argument("--force", action="store_true", help="overwrite existing files")
    sp.add_argument("--no-manifest", action="store_true", help="skip the CSV record of the run")
    sp.add_argument("--strict", action="store_true", help="exit non-zero if anything needs review")
    add_profile_flags(sp)
    sp.set_defaults(func=cmd_split)

    np = sub.add_parser("names", help="read the names without writing anything")
    np.add_argument("pdf")
    np.add_argument("gradebook")
    np.add_argument("--threshold", type=float)
    add_profile_flags(np)
    np.set_defaults(func=cmd_names)

    pp = sub.add_parser("pages", help="check how the stack is put together")
    pp.add_argument("pdf")
    pp.add_argument("--pages-per-doc", type=int)
    pp.set_defaults(func=cmd_pages)

    hp = sub.add_parser("sheet", help="one image of every name band, to read at a glance")
    hp.add_argument("pdf")
    hp.add_argument("-o", "--out")
    hp.add_argument("--wide", action="store_true", help="use the wider band")
    hp.add_argument("--all-pages", action="store_true", help="every page, not just first pages")
    add_profile_flags(hp)
    hp.set_defaults(func=cmd_sheet)

    rp = sub.add_parser("roster", help="show how a roster CSV is being read")
    rp.add_argument("gradebook")
    rp.set_defaults(func=cmd_roster)

    fp = sub.add_parser("profiles", help="list page profiles, or show one")
    fp.add_argument("name", nargs="?")
    fp.set_defaults(func=cmd_profiles)

    bp = sub.add_parser("build", help="recompile the Swift back end")
    bp.set_defaults(func=cmd_build)
    return ap


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    known = {"split", "names", "pages", "sheet", "roster", "profiles", "build", "-h", "--help"}
    # `scansort bulk.pdf gradebook.csv "Worksheet 8"` means `scansort split ...`.
    if argv and argv[0] not in known and not argv[0].startswith("-"):
        argv.insert(0, "split")
    args = parser().parse_args(argv)
    if not getattr(args, "func", None):
        parser().print_help()
        return 2
    try:
        return args.func(args)
    except (render.ShimError, ValueError) as exc:
        print(paint(f"scansort: {exc}", RED), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 130
