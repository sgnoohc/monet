"""Guided tours: a run of the program, taught line by line.

1. The program runs once under record.py (if a command is given). The trace decides what the tour contains: every statement that ran, in the order in which it ran. Without a command the
   order is read off the code.
2. Claude puts neighbouring pieces of the trace together into chapters and names them; it cannot leave any out.
3. Claude teaches each chapter, a few of them at the same time: every statement, with a diagram where it helps. Statements that it left out are asked for once more, and shown as such after that.
The pictures of the recorded values are drawn by pic.py in the reader; Claude's own diagrams are text.
"""
import ast
import concurrent.futures as cf
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time

from . import llm, pic, route

PIC = 62                                        # columns of a diagram
TEXT = {"type": "string"}
PLAN = {"type": "object", "required": ["title", "intro", "chapters"], "properties": {"title": TEXT, "intro": TEXT, "chapters": {"type": "array", "items": {
    "type": "object", "required": ["first", "title", "goal"], "properties": {"first": {"type": "integer"}, "title": TEXT, "goal": TEXT}}}}}
CHAPTER = {"type": "object", "required": ["opening", "map", "steps", "recap"], "properties": {"opening": TEXT, "map": TEXT, "recap": TEXT, "steps": {"type": "array", "items": {
    "type": "object", "required": ["piece", "start", "end", "head", "text"],
    "properties": {"piece": {"type": "integer"}, "start": {"type": "integer"}, "end": {"type": "integer"}, "head": TEXT, "text": TEXT, "picture": TEXT, "why": TEXT, "question": TEXT, "answer": TEXT,
                   "terms": {"type": "array", "items": {"type": "object", "required": ["word", "meaning"], "properties": {"word": TEXT, "meaning": TEXT}}}}}}}}

LEVELS = {"type": "object", "required": ["parts", "keys"], "properties": {
    "parts": {"type": "array", "items": {"type": "object", "required": ["first", "title", "text", "map"], "properties": {"first": {"type": "integer"}, "title": TEXT, "text": TEXT, "map": TEXT}}},
    "keys": {"type": "array", "items": {"type": "object", "required": ["chapter", "steps"], "properties": {"chapter": {"type": "integer"}, "steps": {"type": "array", "items": {"type": "integer"}}}}}}}

TEACH = f"""You are teaching, one to one. The student is a physicist who programs well but did not write this code and is not at home in machine learning or in its tricks with arrays. They want to
see what every line does to the data. They told us what helps them: small steps, real numbers, pictures, and every new word explained when it first comes up. They get lost when a text jumps ahead,
uses a word before it is explained, or calls a number by a name that they have not met.
- One idea per step. First say in everyday words what the line achieves, then how the code does it, piece by piece from the inside of the expression to the outside.
- Follow the recorded numbers: "the first entry, 0.339, is the chance of N = 1". Do the arithmetic of one entry in full where there is any. Never invent a number: use the recorded ones; if you need an
  example of your own, call it made up.
- Say what one row and one column mean every time a new array appears, and its unit (cm, ns, GeV).
- Python and numpy/torch tricks (broadcasting, [:, None], masks, cumsum, gather, scatter, in-place methods with _) are explained the first time in a chapter that they appear.
- Short sentences. No praise, no filler, no "simply", no "just". No Markdown and no LaTeX: plain text."""


# ------------------------------------------------------------------------------------------------------------ the recorded run
def command(p, text):
    """What someone would type to run the program -> (python, arguments for record.py)."""
    w = shlex.split(text)
    if not w:
        raise llm.ClaudeError("--run needs a command")
    if re.match(r"python[\d.]*$", os.path.basename(w[0])):
        rest = w[1:]
        while rest and rest[0] in ("-B", "-u", "-I", "-s", "-E"):
            rest = rest[1:]
        return w[0], rest
    toml = os.path.join(p.root, "pyproject.toml")
    if os.path.isfile(toml):                    # a command that the project itself installs
        with open(toml, encoding="utf8") as f:
            part = re.search(r"^\[project\.scripts\]\s*$(.*?)(?=^\[|\Z)", f.read(), re.M | re.S)
        m = re.search(rf"^\s*[\"']?{re.escape(w[0])}[\"']?\s*=\s*[\"']([\w.]+):([\w.]+)[\"']", part.group(1), re.M) if part else None
        if m:
            code = f"import sys; sys.argv[0] = {w[0]!r}; from {m.group(1)} import {m.group(2).split('.')[0]}; sys.exit({m.group(2)}())"
            return shutil.which("python3") or sys.executable, ["-c", code] + w[1:]
    if w[0].endswith(".py"):
        return shutil.which("python3") or sys.executable, w
    raise llm.ClaudeError(f"--run: {w[0]!r} is neither python, a .py file, nor a command in pyproject.toml")


def record(p, starts, text, visits=3, timeout=1800):
    """Run the program and write down what every function of the project does from `starts` on -> {"events", "path", "exit"}."""
    units = list(p.units)
    python, rest = command(p, text)
    roots = {p.root}
    for f in p.files:                           # the folder from which its packages are imported
        roots.add(f.path[:-len(f.rel)] if f.path.endswith(f.rel) else p.root)
        roots.add(f.path[:-3][:-len(f.module)].rstrip("/") if f.path[:-3].replace("/", ".").endswith(f.module) and f.module else p.root)
        pack = f.path[:-len("/__init__.py")] if f.path.endswith("/__init__.py") else None
        if pack and pack.replace("/", ".").endswith(f.module) and f.module:
            roots.add(pack[:-len(f.module)].rstrip("/"))
    with tempfile.TemporaryDirectory() as d:
        a, b = os.path.join(d, "plan.json"), os.path.join(d, "out.json")
        with open(a, "w") as f:
            json.dump({"visits": visits, "starts": list(starts), "heads": {f.path: statements(f) for f in {p.units[i].file for i in units}}, "units": [[p.units[i].file.path, p.units[i].start, p.units[i].end, i] for i in units]}, f)
        env = dict(os.environ, PYTHONPATH=os.pathsep.join([*sorted(roots), *filter(None, [os.environ.get("PYTHONPATH")])]), PYTHONDONTWRITEBYTECODE="1")
        r = subprocess.run([python, os.path.join(os.path.dirname(os.path.abspath(__file__)), "record.py"), a, b, *rest], capture_output=True, text=True, timeout=timeout, env=env, stdin=subprocess.DEVNULL)
        if not os.path.exists(b):
            raise llm.ClaudeError("the program could not be recorded: " + (r.stderr or r.stdout).strip()[-400:])
        with open(b) as f:
            got = json.load(f)
    if not got["events"]:
        raise llm.ClaudeError(f"nothing of the tour ran ({got['exit']}): " + (r.stderr or r.stdout).strip()[-300:])
    return got


def statements(f):
    """{line: first line of the statement that it belongs to}; an `if` or `for` owns only its header. Doc strings, comments and blank lines are not in it."""
    out = {}
    try:
        tree = ast.parse(f.text)
    except SyntaxError:
        return out
    for n in ast.walk(tree):                    # outer statements first, so inner ones overwrite them
        if not isinstance(n, ast.stmt) or (isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str)):
            continue
        a, b = n.lineno, n.end_lineno
        if getattr(n, "body", None) and isinstance(n.body, list):
            b = max(a, min(q.lineno - len(getattr(q, "decorator_list", ())) for q in n.body) - 1)
        for l in range(a, b + 1):
            if f.lines[l - 1].strip() and not f.lines[l - 1].lstrip().startswith("#"):
                out[l] = a
    for n in ast.walk(tree):                    # a doc string can sit inside a header's lines
        if isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant) and isinstance(n.value.value, str):
            for l in range(n.lineno, n.end_lineno + 1):
                out.pop(l, None)
    return out


def targets(f, first):
    """Names that the statement at a line gives a value to, as the recorder calls them."""
    out = []
    for n in ast.walk(ast.parse(f.text)) if f.text else ():
        if isinstance(n, ast.stmt) and n.lineno == first:
            goals = n.targets if isinstance(n, ast.Assign) else [n.target] if isinstance(n, (ast.AugAssign, ast.AnnAssign, ast.For)) else []
            for t in goals:
                for q in ast.walk(t):
                    if isinstance(q, ast.Attribute) and isinstance(q.value, ast.Name) and q.value.id == "self":
                        out.append("self." + q.attr)
                    elif isinstance(q, ast.Name) and q.id != "self":
                        out.append(q.id)
    return list(dict.fromkeys(out))


class Run:
    """The recorded run: which statements ran, in which order, and what they did."""

    def __init__(self, p, rec):
        self.path = (rec or {}).get("path", [])
        self.p, self.ev, self.own, self.by = p, sorted((rec or {}).get("events", []), key=lambda e: e["begin"]), {}, {}
        for e in self.ev:
            self.by.setdefault((e["unit"], e["call"]), []).append(e)

    def heads(self, f):
        if f.rel not in self.own:
            self.own[f.rel] = statements(f)
        return self.own[f.rel]

    @classmethod
    def read(cls, p, starts, most=400):
        """Without a run: the statements in the order in which the code calls them, as far as can be seen, each once and without values."""
        r, ev, seen, path = cls(p, None), [], set(), []

        def go(i, depth):
            seen.add(i)
            u = p.units[i]
            own = r.heads(u.file)
            path.append(["c", i, 1])
            ev.append({"unit": i, "call": 1, "depth": depth, "line": 0, "visit": 1, "begin": len(ev), "set": {}})
            for l in range(u.start, u.end + 1):
                if own.get(l) == l and len(ev) < most and not re.match(r"\s*(async\s+)?def\s|\s*@", u.file.lines[l - 1]):
                    path.append(["l", l])
                    ev.append({"unit": i, "call": 1, "depth": depth, "line": l, "visit": 1, "begin": len(ev), "set": {}})
                    for c in u.calls:
                        for q in c.targets if c.sure and own.get(c.line) == l else ():
                            if q in p.units and q not in seen and depth < 40:
                                go(q, depth + 1)
            path.append(["r", None])
        for i in starts:
            if i not in seen:
                go(i, 1)
        return cls(p, {"events": ev, "path": path})

    def way(self, e):
        """The functions that are open at an event, outermost first."""
        out = []
        for q in self.ev:
            if q["begin"] > e["begin"]:
                break
            if not q["line"]:
                out = out[:q["depth"] - 1] + [q["unit"]]
        return out[:e["depth"] - 1] + [e["unit"]]

    def pieces(self, most=8):
        """Every statement that ran, once, where it ran first: [(unit, call, [events])], cut where the run goes to another function and after `most` statements."""
        out, seen = [], set()
        for e in self.ev:
            k = (e["unit"], e["line"])
            if not e["line"] or k in seen:
                continue
            seen.add(k)
            if not out or out[-1][:2] != (e["unit"], e["call"]) or e["line"] < out[-1][2][-1]["line"]:
                out.append((e["unit"], e["call"], []))
            out[-1][2].append(e)
        cut = []
        for u, c, es in out:                    # long ones into equal parts
            n = -(-len(es) // most)
            cut += [(u, c, es[len(es) * i // n:len(es) * (i + 1) // n]) for i in range(n)]
        return cut

    def before(self, e):
        """The variables when a statement began."""
        now = {}
        for q in self.by[e["unit"], e["call"]]:
            now.update(q.get("was", {}))
            if q is e:
                break
            now.update(q["set"])
        return now

    def did(self, e):
        """[[name, value, value before, [values in the next rounds]]] of a statement; what it returned is called `returns`."""
        old = self.before(e)
        now = dict(old, **e["set"])
        mine = [k for k in targets(self.p.units[e["unit"]].file, e["line"]) if k in now]
        rest = [q for q in self.by[e["unit"], e["call"]] if q["line"] == e["line"] and q["begin"] > e["begin"]]
        out = [[k, now[k], old.get(k), [q["set"][k] for q in rest if k in q["set"]]] for k in dict.fromkeys(mine + list(e["set"]))]
        if e.get("back", {}).get("text", "") != "None" and "back" in e:
            out.append(["returns", e["back"], None, []])
        return out


def spans(ls):
    out = []
    for l in ls:
        if out and l <= out[-1][1] + 1:
            out[-1][1] = l
        else:
            out.append([l, l])
    return ", ".join(f"{a}" if a == b else f"{a}-{b}" for a, b in out) or "nothing"


def tell(name, v, before=None):
    """A recorded value in words for Claude, with more numbers than the reader sees at a glance."""
    t = "\n".join(pic.draw(name, v, 100))
    if v["kind"] == "array" and v.get("vals") and len(v["vals"]) > 1:
        q = v["vals"]
        t = f"{name} {pic.shape(v)} {v['type']}, smallest {pic.num(v['min'])}, largest {pic.num(v['max'])}: " + ", ".join(f"[{i}] {pic.num(x)}" for i, x in list(zip(v["at"], q))[:14]) + (" ..." if len(q) > 14 else "")
    return t + (f"\n    (before: {pic.short(before, 60)})" if before is not None and before != v else "")


# ----------------------------------------------------------------------------------------------------------------- questions
def span(piece):
    ls = [e["line"] for e in piece[2]]
    return min(ls), max(ls)


def tail(p, u, piece, own):
    """Last line of the last statement of a piece."""
    last = span(piece)[1]
    return max([l for l, a in own.items() if a == last] or [last])


def plan_prompt(p, notes, question, starts, pieces, run, ran):
    units = list(dict.fromkeys(q[0] for q in pieces))
    show, code, room = [], [], 4000             # lines of source that go along
    for i in units:
        u, n = p.units[i], notes.get(p.units[i])
        show.append(f"- {i}  ({u.file.rel}): {n['summary'] if n else u.doc}")
        room -= u.end - u.start + 1
        if room > 0:
            code.append(f"<code unit=\"{i}\">\n{llm.numbered(u.file, u.start, u.end)}\n</code>")
    trace = "\n".join(f"{k:3d} {'  ' * (es[0]['depth'] - 1)}{i} lines {spans([e['line'] for e in es])}  ({len(es)} statements)" for k, (i, c, es) in enumerate(pieces, 1))
    return f"""<about_the_project>
{llm.about(p, 3000)}
</about_the_project>

<units>
{chr(10).join(show)}
</units>

{chr(10).join(code)}

<trace{f' command="{ran}"' if ran else ''}>
{trace}
</trace>
{"This is what really ran" if ran else "This is the order in the code"}: every statement once, at the place where it ran first, cut into numbered pieces. A new piece starts where the run enters a function or comes back.

Turn it into a course that teaches this run, line by line, to someone who sees the code for the first time, and answers: {question}

Group neighbouring pieces into chapters. Another teacher then explains every line of each chapter, so nothing is left out here.
- first: the number of the chapter's first piece. The chapter goes on up to the next chapter's first piece. The first chapter starts at 1.
- A chapter achieves one thing. It has about 5 to 14 statements. A small helper belongs to the chapter of the place that calls it, with the lines after the call.
- title: 2 to 6 words, what is achieved. goal: one sentence, what the student will understand after it.
title of the course: a few words. intro: 3 to 5 sentences for the student: the big picture of the run, before any code, in everyday words."""


def chapter_prompt(p, notes, plan, k, run):
    c = plan["chapters"][k]
    outline = "\n".join(f"{'>>' if i == k else '  '} {i + 1}. {q['title']}: {q['goal']}" for i, q in enumerate(plan["chapters"]))
    lines, code, data = {}, [], []
    for i, _, es in c["pieces"]:
        lines.setdefault(i, set()).update(e["line"] for e in es)
    for i, ls in lines.items():
        u, n, own = p.units[i], notes.get(p.units[i]), run.heads(p.units[i].file)
        body = "\n".join(f"{'>' if own.get(l) in ls else ' '}{l:5d}  {u.file.lines[l - 1]}" for l in range(u.start, u.end + 1))
        code.append(f"<function id=\"{i}\" file=\"{u.file.rel}\">\n{(n or {}).get('summary', u.doc)}\n{(n or {}).get('why', '')}\n{body}\n</function>")
    for j, (i, call, es) in enumerate(c["pieces"], 1):
        u, own = p.units[i], run.heads(p.units[i].file)
        data.append(f"PIECE {j}: {i}, reached through {' > '.join(q.partition(':')[2] for q in run.way(es[0]))}")
        if run.real:
            words = set(re.findall(r"[A-Za-z_]\w*", "\n".join(u.file.lines[l - 1] for l in range(u.start, u.end + 1) if own.get(l) in {e["line"] for e in es})))
            have = [tell(q, v) for q, v in run.before(es[0]).items() if q.split(".")[-1] in words]
            data.append("Variables before it:\n" + ("\n".join(have) or "(none of those used here)"))
        for e in es:
            data.append(f"Line {e['line']}:  {u.file.lines[e['line'] - 1].strip()}")
            for name, v, old, later in run.did(e)[:8] if run.real else ():
                data.append("  after it: " + tell(name, v, old) + (f"\n    (in the next rounds of the loop: {'; '.join(pic.short(q, 60) for q in later)})" if later else ""))
    return f"""<about_the_project>
{llm.about(p, 2500)}
</about_the_project>

<course title="{plan['title']}">
{plan['intro']}
{outline}
</course>

{chr(10).join(code)}

<{'trace' if run.real else 'order'}>
{chr(10).join(data)}
</{'trace' if run.real else 'order'}>
{'These are the values of a real run. A value after a line that calls a function is there once that function is done.' if run.real else 'The program was not run: there are no real numbers. Any number in an example is made up, and you say so.'}

{TEACH}

Teach chapter {k + 1}, "{c['title']}": the lines marked with >, in the order of the pieces. The student has done the chapters before it and sees the code beside your text.
- opening: 2 to 4 sentences: where we are in the run, what we have in hand, what this chapter does with it.
- map: a diagram of the whole chapter: the data as it goes from one form to the next, with arrows, shapes and real values.
- steps: one for each statement ("Line n" above), in the order above; every one of them must be in a step. Two or three statements may share a step only if they are the same small thing. A statement with
  several ideas takes several steps with the same start and end. Plain bookkeeping gets a short step of one or two sentences, without a picture. If a line calls a function whose lines come next, say what
  we want from it and that we now go into it.
  piece: the number of its piece. start, end: its first and last line. head: 3 to 8 words. text: 2 to 8 short sentences.
  picture: a diagram of what this line does to the data. Give one wherever something is computed, selected, reshaped, looked up or drawn at random: numbers in boxes with arrows between them, a
  row being picked out of a table, a ruler from 0 to 1 with the random number on it, before and after, a sketch of the geometry. Use the recorded numbers. The reader draws the plain contents of the new
  variables by itself, so show the operation, not only the result.
  why: one or two sentences, if there is a reason worth knowing: why it is needed, what would go wrong without it. terms: words that are new here, with their meaning in a sentence.
  question, answer: at one to three places in the chapter, a short question that the student can answer from what they have just seen, and its answer.
- recap: 1 to 3 sentences: what we have now, and what comes next.
Diagrams are plain text, at most {PIC} characters wide and 14 lines high, with real line breaks, made of letters, numbers, spaces and these: ─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼ → ← ↑ ↓ ▼ ▲ █ ▓ ▒ ░ ■ □ ● ○. Every character takes one column:
count them so that boxes close and columns line up."""


def levels_prompt(p, t):
    n, show = len(t["chapters"]), []
    for k, c in enumerate(t["chapters"]):
        mine = [s for s in t["steps"] if s["chapter"] == k]
        page = next((s for s in mine if s["kind"] == "chapter"), None)
        lines = [s for s in mine if s["kind"] == "line"]
        show.append(f"CHAPTER {k + 1}: {c['title']}. {c['goal']}\n{page['text'] if page else ''}\n" + "\n".join(
            f"  {i}. {s['unit'].partition(':')[2]}: {s['head']}. {s['text'][:170]}" + (f"  [{s['data'][:110]}]" if s["data"] else "") for i, s in enumerate(lines, 1)) + f"\nAt its end: {next((s['recap'] for s in lines if s.get('recap')), '')}")
    return f"""<about_the_project>
{llm.about(p, 3000)}
</about_the_project>

<course title="{t['title']}" command="{t['run']}">
{t['intro']}

{(chr(10) * 2).join(show)}
</course>

{TEACH}

This course explains every line of a run. Not everybody wants to go that deep, so it gets shorter versions.
1. parts: the version for someone who reads only this. Put neighbouring chapters together into {"3 to 5" if n < 15 else "6 to 9"} parts, each one a stage of the run that can be named in everyday words. first: the number of its first chapter; a
   part goes on up to the next one's first chapter, and the first part starts at 1. Weight them by what matters for the question "{t['question']}", not by the number of chapters: bookkeeping goes together.
   title: 2 to 6 words. text: 4 to 7 short sentences: what goes in, what is done with it and why, what comes out, with the real numbers of this run. It must be clear without the chapters: do not
   mention chapters or line numbers, and explain each technical word. map: a diagram of the part, the data from one form to the next, with real values: at most {PIC} characters wide and 14 lines high,
   plain text from letters, numbers, spaces and ─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼ → ← ↑ ↓ ▼ ▲ █ ▓ ▒ ░ ■ □ ● ○.
2. keys: for every chapter, the numbers of its 1 to 4 steps where its aim is reached: the lines that someone must have seen to know how it works. Not the bookkeeping, checks and imports around them.
   Someone who sees only these steps should be able to follow the data through the whole run. A chapter that is all bookkeeping gets 1."""


# --------------------------------------------------------------------------------------------------------------------- work
def levels(p, t, model=None):
    """Give a tour its shorter versions: pages of kind "part", and `key` on the lines that matter most -> dollars."""
    o, usd = llm.ask_json(levels_prompt(p, t), LEVELS, model)
    n = len(t["chapters"])
    steps = [s for s in t["steps"] if s["kind"] != "part"]
    for s in steps:
        s.pop("key", None)
    for k in range(n):
        lines = [s for s in steps if s["kind"] == "line" and s["chapter"] == k]
        want = {i for q in o["keys"] if q["chapter"] == k + 1 for i in q["steps"] if 1 <= i <= len(lines)}
        for i in want or ({1} if lines else ()):
            lines[i - 1]["key"] = True
    parts = {}
    for q in o["parts"]:
        parts.setdefault(min(max(int(q["first"]), 1), n), q)
    first, out = min(parts, default=1), []
    if first != 1:
        parts[1] = parts.pop(first)
    order = sorted(parts)
    for s in steps:
        if s["kind"] == "chapter" and s["chapter"] + 1 in parts:
            q = parts[s["chapter"] + 1]
            out.append(dict({k: v for k, v in s.items() if k != "key"}, kind="part", part=order.index(s["chapter"] + 1), head=q["title"], text=q["text"], pic=drawing(q["map"]), data=""))
        out.append(s)
    t["steps"], t["parts"] = out, [parts[i]["title"] for i in order]
    return usd


def drawing(text):
    rows = [r.rstrip().replace("\t", "    ") for r in str(text or "").strip("\n").split("\n")]
    rows = [r for r in rows if not r.startswith("```")]
    return rows if any(rows) else []


def chapters(raw, pieces, most=18):
    """Claude's chapters with their pieces: all pieces, in order, whatever the answer says; one that is too long is cut."""
    at = {}
    for c in raw:
        at.setdefault(min(max(int(c["first"]), 1), len(pieces)), c)
    if not at:
        raise llm.ClaudeError("the plan that came back has no chapters")
    first = sorted(at)
    out = []
    for i, a in enumerate(first):
        mine = pieces[0 if i == 0 else a - 1:first[i + 1] - 1 if i + 1 < len(first) else None]
        parts = [[]]
        for q in mine:
            if parts[-1] and sum(len(r[2]) for r in parts[-1]) + len(q[2]) > most:
                parts.append([])
            parts[-1].append(q)
        out += [{"title": at[a]["title"] + (f", part {j}" if len(parts) > 1 else ""), "goal": at[a]["goal"], "pieces": part} for j, part in enumerate(parts, 1)]
    return out


def teach(p, notes, plan, k, run, model):
    """One chapter -> (its steps, lines without an explanation, dollars)."""
    c = plan["chapters"][k]
    prompt, usd, got, first = chapter_prompt(p, notes, plan, k, run), 0.0, [], None
    order = {(j, e["line"]): n for n, (j, e) in enumerate((j, e) for j, q in enumerate(c["pieces"], 1) for e in q[2])}
    ends = {(j, l): max([m for m, h in run.heads(p.units[c["pieces"][j - 1][0]].file).items() if h == l] or [l]) for j, l in order}

    def missing():
        have = {q for s in got for q in s["what"]}
        return [q for q in order if q not in have]

    for turn in range(2):
        gone = missing()
        if not gone:
            break
        more = f"\n\nYou have taught this chapter already, except {', '.join(f'line {l} of piece {j}' for j, l in gone)}. Give steps for these only." if got else ""
        try:
            o, d = llm.ask_json(prompt + more, CHAPTER, model)
        except llm.ClaudeError:
            continue
        usd += d
        first = first or o
        for s in o["steps"]:
            a, b = int(s["start"]), max(int(s["end"]), int(s["start"]))
            what = [q for q in order if a <= q[1] <= b or q[1] <= a <= ends[q]]
            js = {j for j, _ in what}
            j = s.get("piece") if s.get("piece") in js else min(js, default=None)
            if j is not None:
                got.append(dict(s, piece=j, what=[q for q in what if q[0] == j]))
    gone = missing()
    for q in gone:                              # say so rather than skip it
        got.append({"piece": q[0], "what": [q], "head": "Not explained", "text": "Claude gave no explanation for this line. ? asks about it."})
    got.sort(key=lambda s: order[s["what"][0]])
    first = first or {"opening": c["goal"], "map": "", "recap": ""}
    out = []
    for n, s in enumerate([None] + got):
        i, call, es = piece = c["pieces"][(s["piece"] if s else 1) - 1]
        u, own = p.units[i], run.heads(p.units[i].file)
        a, b = span(piece)[0], tail(p, u, piece, own)
        step = {"unit": i, "chapter": k, "from": a - u.start, "to": b - u.start, "way": [q.partition(":")[2] for q in run.way(es[0])]}
        if s is None:
            out.append(dict(step, line=a - u.start, end=b - u.start, kind="chapter", head=c["title"], text=first["opening"], data=c["goal"], pic=drawing(first["map"])))
            continue
        x, y = s["what"][0][1], max(ends[q] for q in s["what"])
        last = n == len(got) or got[n]["what"] != s["what"]                 # several steps on one statement: its values after the last
        vals = [v for e in es if (s["piece"], e["line"]) in s["what"] for v in run.did(e)] if last and run.real else []
        out.append(dict(step, line=x - u.start, end=y - u.start, kind="line", head=s["head"], text=s["text"], pic=drawing(s.get("picture")), why=s.get("why") or "", question=s.get("question") or "",
                        answer=s.get("answer") or "", terms=[[t["word"], t["meaning"]] for t in s.get("terms") or []], values=vals[:6], more=[v[0] for v in vals[6:]],
                        data="\n".join(f"{v[0]} = {pic.short(v[1], 60)}" for v in vals)))
    out[-1]["recap"] = first["recap"]
    return out, gone, usd


def make_tour(p, notes, question, starts, model=None, run=None, jobs=6, say=lambda text: None, rec=None, only=None):
    """Record, plan, teach and save a tour -> (tour, dollars). run: the command that shows what the tour is about; rec: its recording, if there is one; only: chapters to teach (to try it)."""
    if run and rec is None:
        say(f"running {run!r} and writing down what its lines do ...")
        rec = record(p, starts, run)
        say(f"  the program {rec['exit']}; {len(rec['events']):,} statements written down in {len({e['unit'] for e in rec['events']})} functions")
    r = Run(p, rec) if rec else Run.read(p, starts)
    r.real = bool(rec)
    pieces = r.pieces()
    if not pieces:
        raise llm.ClaudeError("there is no statement to teach")
    say(f"Claude puts {sum(len(q[2]) for q in pieces)} different statements into chapters ...")
    plan, usd = llm.ask_json(plan_prompt(p, notes, question, starts, pieces, r, run or ""), PLAN, model)
    plan["chapters"] = chapters(plan["chapters"], pieces)[:only]
    n, t0 = len(plan["chapters"]), time.time()
    say(f"  {plan['title']}: {n} chapters")
    parts, none = [None] * n, 0
    with cf.ThreadPoolExecutor(max(1, jobs)) as pool:
        todo = {pool.submit(teach, p, notes, plan, k, r, model): k for k in range(n)}
        for i, j in enumerate(cf.as_completed(todo), 1):
            k = todo[j]
            parts[k], gone, d = j.result()
            usd, none = usd + d, none + len(gone)
            say(f"  [{i}/{n}] {k + 1}. {plan['chapters'][k]['title']}: {len(parts[k]) - 1} steps" + (f", {len(gone)} lines without an explanation" if gone else "") + f" ({time.time() - t0:.0f} s, ${usd:.2f})")
    steps = [s for part in parts for s in part]
    steps, idle = route.follow(p, r, r.path, steps, notes)
    steps.insert(0, dict(next(s for s in steps if s["kind"] == "chapter"), kind="start", head="The whole run", text=plan["intro"], data=run or "not run", pic=[]))
    t = {"title": plan["title"], "question": question, "intro": plan["intro"], "run": run or "", "chapters": [{q: c[q] for q in ("title", "goal")} for c in plan["chapters"]],
         "idle": idle, "hashes": {i: p.units[i].hash for i in {s["unit"] for s in steps}}, "steps": steps, "when": time.strftime("%Y-%m-%d %H:%M")}
    say("Claude writes the shorter versions ...")
    try:
        usd += levels(p, t, model)
    except llm.ClaudeError as e:
        say(f"  no shorter versions: {e}")
    notes.add_tour(t)
    return t, usd
