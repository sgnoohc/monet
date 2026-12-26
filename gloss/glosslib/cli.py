"""gloss build | tour | status | todo, and gloss PATH to read."""
import argparse
import concurrent.futures as cf
import os
import sys
import time

from . import lesson, llm
from .index import Project
from .notes import Notes


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] in ("build", "tour", "status", "todo"):
        name = argv.pop(0)
    else:
        name = "read"
    ap = argparse.ArgumentParser(prog="gloss" if name == "read" else f"gloss {name}", description=DESCRIPTION[name], formatter_class=argparse.RawDescriptionHelpFormatter,
                                 epilog=HELP if name == "read" else None)
    ap.add_argument("path", nargs="?", default=".", help="project folder, package folder or a .py file (default: here)")
    ap.add_argument("--tests", action="store_true", help="include the tests")
    if name in ("build", "tour", "read"):
        ap.add_argument("--model", help="Claude model, e.g. opus, sonnet, haiku (default: the one that the claude command uses)")
    if name == "read":
        ap.add_argument("--at", metavar="NAME", help="open at this function, file:line, or part of a name")
    if name == "build":
        ap.add_argument("--from", dest="start", action="append", metavar="NAME", help="only what runs after this function (may be repeated), and a tour of it")
        ap.add_argument("--run", metavar="COMMAND", help="for the tour: run this, and show the values that its lines really had")
        ap.add_argument("--file", action="append", metavar="PART", help="only files with this in their path (may be repeated)")
        ap.add_argument("--jobs", type=int, default=3, help="questions to Claude at the same time (default 3)")
        ap.add_argument("--dry-run", action="store_true", help="only list what would be explained")
    if name == "tour":
        ap.add_argument("--from", dest="start", action="append", required=True, metavar="NAME", help="where it starts")
        ap.add_argument("--question", metavar="TEXT", help="what the tour should answer")
        ap.add_argument("--run", metavar="COMMAND", help="run this first, e.g. \"python3 train.py --small\", and show the values that its lines really had")
        ap.add_argument("--jobs", type=int, default=6, help="chapters written at the same time (default 6)")
    a = ap.parse_args(argv)
    if not os.path.exists(a.path):
        ap.error(f"no such file or folder: {a.path}")
    p = Project(a.path, a.tests)
    if not p.files:
        ap.error(f"no Python files in {p.top}")
    return {"build": build, "tour": tour, "status": status, "todo": todo, "read": read}[name](a, p, Notes(p))


DESCRIPTION = {
    "read": "Read a Python project with explanations beside the code. Press H inside for the keys.",
    "build": "Let Claude explain the code: every function, block by block. Only what is new or changed; safe to stop and start again.",
    "tour": "Let Claude make a guided tour: the program's run from a starting function, in chapters, line by line, with pictures.",
    "status": "How much of each file is explained and reviewed.", "todo": "Your remarks, as a Markdown list."}
HELP = "also: gloss build PATH, gloss tour PATH --from NAME, gloss status PATH, gloss todo PATH (each with --help)"


def say(text):
    print(text, flush=True)


def one(p, text):
    ids = [i for i in p.find(text) if p.units[i].kind != "code"] or p.find(text)
    if len(ids) != 1:
        sys.exit(f"gloss: {text!r} " + ("matches nothing" if not ids else "could be any of\n  " + "\n  ".join(ids[:25])))
    return ids[0]


def build(a, p, notes):
    starts = [one(p, t) for t in a.start or ()]
    files = [f for f in p.files if not a.file or any(q in f.rel for q in a.file)]
    usd, t0, failed, tried = 0.0, time.time(), [], set()

    def wanted():
        if starts:
            r = p.reach(starts, notes.links())
            for i in list(r):                   # with a class, also its first lines
                u = p.units[i]
                if u.cls:
                    r += [v.id for v in u.file.units if v.kind == "code" and v.cls == u.cls and v.id not in r]
            us = [p.units[i] for i in r]
        else:
            us = [u for f in p.files for u in f.units]
        return [u for u in notes.missing(us) if u.file in files and u.id not in tried]
    while True:                                 # what Claude finds in one round (calls the parser cannot see) can lead further
        left = wanted()
        work = [(f, b) for f in files for b in llm.batches([u for u in f.units if u in left])]
        if not work:
            break
        print(f"{len(left)} functions and pieces to explain, {sum(u.end - u.start + 1 for u in left):,} lines, in {len(work)} questions to Claude", flush=True)
        if a.dry_run:
            print("\n".join(f"  {u}" for u in left))
            return 0
        tried |= {u.id for u in left}
        with cf.ThreadPoolExecutor(max(1, a.jobs)) as pool:
            jobs = {pool.submit(llm.explain, p, notes, f, b, a.model): (f, b) for f, b in work}
            try:
                for k, j in enumerate(cf.as_completed(jobs), 1):
                    f, b = jobs[j]
                    try:
                        done, c = j.result()
                    except llm.ClaudeError as e:
                        failed.append(f"{f.rel} {b[0].start}-{b[-1].end}: {e}")
                        print(f"  failed: {failed[-1]}", flush=True)
                        continue
                    usd += c
                    gone = [u.id for u in b if u not in done]
                    print(f"  [{k}/{len(work)}] {f.rel} {b[0].start}-{b[-1].end}: {len(done)} explained" + (f", not: {', '.join(gone)}" if gone else ""), f"({time.time() - t0:.0f} s)", flush=True)
            except KeyboardInterrupt:
                pool.shutdown(wait=False, cancel_futures=True)
                sys.exit("\ngloss: stopped; what is explained is saved, the same command goes on from there")
        if not starts:
            break
    for s in starts:
        if not any(t["steps"] and t["steps"][0]["unit"] == s for t in notes.tours) and not failed:
            t, c = lesson.make_tour(p, notes, f"What happens, step by step, when {s} runs?", [s], a.model, a.run, a.jobs, say)
            usd += c
            print(f"tour: {t['title']} ({len(t['steps'])} steps)")
    print(f"done in {time.time() - t0:.0f} s, {usd:.2f} dollars at list price (with a subscription it counts toward your usage limits instead)" + (f"; {len(failed)} questions failed, run it again" if failed else ""))
    return 1 if failed else 0


def tour(a, p, notes):
    s = [one(p, t) for t in a.start]
    try:
        t, usd = lesson.make_tour(p, notes, a.question or f"What happens, step by step, when {s[0]} runs?", s, a.model, a.run, a.jobs, say)
    except llm.ClaudeError as e:
        sys.exit(f"gloss: {e}")
    print(f"{t['title']}: {len(t['chapters'])} chapters, {len(t['steps'])} steps, {usd:.2f} dollars at list price\n{t['intro']}")
    return 0


def progress(notes, f):
    """(blocks understood, blocks to fix, blocks, units explained, units)"""
    b = notes.blocks(f)
    m = [(notes.marked(u, a) or {}).get("state") for a, _, u, _, _ in b]
    return m.count("ok"), m.count("fix"), len(b), len(f.units) - len(notes.missing(f.units)), len(f.units)


def status(a, p, notes):
    print(f"{'file':44s} {'explained':>12s} {'understood':>12s} {'to fix':>7s}")
    tot = [0] * 5
    for f in p.files:
        q = progress(notes, f)
        tot = [x + y for x, y in zip(tot, q)]
        print(f"{f.rel[-44:]:44s} {q[3]:5d} / {q[4]:4d} {q[0]:5d} / {q[2]:4d} {q[1] or '':>7}")
    print(f"{'all':44s} {tot[3]:5d} / {tot[4]:4d} {tot[0]:5d} / {tot[2]:4d} {tot[1] or '':>7}\ntours: {', '.join(t['title'] for t in notes.tours) or 'none'}")
    return 0


def todo(a, p, notes):
    n = 0
    for f in p.files:
        for first, last, u, _, b in notes.blocks(f):
            m = notes.marked(u, first)
            if m and (m["state"] == "fix" or m["remark"]):
                n += 1
                print(f"- [ ] `{f.rel}:{first}` {u.name}: {m['remark'] or '(marked, no remark)'}\n      `{m['code'][:100]}`")
    print(f"{n} remarks" if n else "no remarks yet: press m, then x on a block", file=sys.stderr)
    return 0


def read(a, p, notes):
    if not sys.stdout.isatty():
        sys.exit("gloss: reading needs a terminal (try gloss status)")
    from .ui import run
    return run(p, notes, a.at, a.model)
