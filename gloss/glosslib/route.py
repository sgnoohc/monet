"""The way of a run between the steps of a tour: arrows, stops where it enters and leaves functions, lines that run again, and why lines are passed. All of it from the recording; Claude is not asked."""
import ast
import re
import textwrap

from . import pic

WIDE = 62


def short(id):
    return id.partition(":")[2]


def cut(text, n):
    text = re.sub(r"\s+", " ", text.strip())
    return text if len(text) <= n else text[:max(n - 1, 0)] + "…"


def hang(head, text, w):
    """Rows of a text after `head`, the later ones under its first."""
    text = re.sub(r"\s+", " ", text.strip())
    rows = textwrap.wrap(text, max(w - len(head), 12), break_on_hyphens=False) or [""]
    return [(head if i == 0 else " " * len(head)) + l for i, l in enumerate(rows)]


def picture(d, w, whole=False):
    """The picture of a stop, at most w columns wide; `whole`: all rows of a long one."""
    if d["kind"] == "enter":
        return hang("", d["from"], w) + hang(f"  {d['at']}  ", d["src"], w) + ["   │ calls"] + hang("   └──▶ ", d["to"], w) + hang(f"        {d['line']}  ", d["def"], w)
    if d["kind"] == "leave":
        top, low = hang(f"  {d['at']}  ", d["src"], w - 6), hang(f"        {d['end'] or ''}  ", d["last"], w - 6)
        name = hang("      ", d["from"], w - 6)
        edge = max(len(l) for l in top + low + name) + 4
        return hang("", d["to"], w) + top[:-1] + [top[-1] + "  ◀" + "─" * (edge - len(top[-1]) - 3) + "┐", " " * edge + "│"] + [l.ljust(edge) + "│" for l in name + low[:-1]] + [
            low[-1] + "  " + "─" * (edge - len(low[-1]) - 2) + "┘"]
    rows = d["rows"]
    rows = rows if whole or len(rows) <= 15 else rows[:12] + [f"… {len(rows) - 14} more rows"] + rows[-2:]
    out = []
    for l in rows:
        m = re.match(r"[\s│┌└]*(?:[↻→←·]\s)?", l)
        lead = m.group(0)
        got = textwrap.wrap(l[len(lead):], max(w - len(lead) - 2, 12), break_on_hyphens=False) or [""]
        out += [lead + got[0]] + [re.sub("[^│ ]", " ", lead) + "  " + q for q in got[1:]]
    return out


def branches(f):
    """{first line of a statement: [(node around it, "body" or "orelse" ...), ...] outermost first}"""
    out = {}

    def go(node, around):
        for field, value in ast.iter_fields(node):
            for q in value if isinstance(value, list) else [value]:
                if isinstance(q, (ast.stmt, ast.ExceptHandler)):
                    here = around + ([(node, field)] if not isinstance(node, ast.Module) else [])
                    out.setdefault(q.lineno, here)
                    go(q, here)
    try:
        go(ast.parse(f.text), [])
    except SyntaxError:
        pass
    return out


def why(f, tree, line, to):
    """Why the run passed a statement that never ran, on its way to line `to`."""
    there = {(id(n), q) for n, q in tree.get(to, ())}
    for n, q in tree.get(line, ()):
        if (id(n), q) in there:
            continue
        head = f.lines[n.lineno - 1].strip()
        if isinstance(n, ast.If):
            test = cut(re.sub(r"^(el)?if\s+|:\s*(#.*)?$", "", head), 40)
            return f"`{test}` was false" if q == "body" else f"`{test}` was true"
        if isinstance(n, (ast.For, ast.While)):
            return "the loop had nothing to do" if q == "body" else "the loop was left early"
        if isinstance(n, (ast.ExceptHandler, ast.Try)):
            return "no error happened"
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
            return f"only defined here: runs when {n.name} is called"
        return "not run"
    return "not run"


def spans(ls):
    out = []
    for l in sorted(set(ls)):
        if out and l <= out[-1][1] + 1:
            out[-1][1] = l
        else:
            out.append([l, l])
    return ", ".join(f"{a}" if a == b else f"{a}-{b}" for a, b in out)


def fold(rows):
    """Rows that repeat, as ("x", how often, rows): short patterns first, so that loops inside loops fold too."""
    p = 1
    while p <= min(len(rows) // 2, 24):
        out, i, any_ = [], 0, False
        while i < len(rows):
            n = 1
            while rows[i:i + p] == rows[i + n * p:i + (n + 1) * p] and len(rows[i:i + p]) == p:
                n += 1
            if n > 1:
                out.append(("x", n, tuple(rows[i:i + p])))
                i, any_ = i + n * p, True
            else:
                out.append(rows[i])
                i += 1
        rows, p = out, 1 if any_ else p + 1
    return rows


def paint(rows, bar=""):
    out = []
    for r in rows:
        if r[0] == "x":
            out.append(f"{bar}┌ {r[1]} times")
            out += paint(r[2], bar + "│ ")
            out.append(f"{bar}└")
        else:
            kind, name, depth, lines = r
            out.append(f"{bar}{'  ' * depth}{kind} {name}  line{'s' if '-' in lines or ',' in lines else ''} {lines}")
    return out


class Way:
    """Walks along the recorded path from step to step."""

    def __init__(self, p, run, path, notes=None):
        self.p, self.run, self.notes, self.path = p, run, notes, []
        self.trees, self.seen, self.taught = {}, {}, None
        stack = []
        for q in path:                          # (kind, (unit, call), line, depth, value)
            if q[0] == "c":
                stack.append((q[1], q[2]))
                self.path.append(("c", stack[-1], None, len(stack), None))
            elif q[0] == "l":
                self.path.append(("l", stack[-1], q[1], len(stack), None))
            else:
                self.path.append(("r", stack.pop(), None, len(stack), q[1]))
        self.first = {}
        for i, q in enumerate(self.path):
            if q[0] == "l":
                self.first.setdefault((q[1][0], q[2]), i)
        self.at, self.stack = -1, []            # events that are done; [[(unit, call), line, {line: how often}]] of the open functions

    def tree(self, f):
        if f.rel not in self.trees:
            self.trees[f.rel] = branches(f)
        return self.trees[f.rel]

    def done(self, i):
        for q in self.path[self.at + 1:i + 1]:
            if q[0] == "c":
                self.stack.append([q[1], None, {}])
            elif q[0] == "r":
                self.stack.pop()
            else:
                top = self.stack[-1]
                top[1] = q[2]
                top[2][q[2]] = top[2].get(q[2], 0) + 1
                self.seen.setdefault(q[1][0], set()).add(q[2])
        self.at = max(self.at, i)

    def base(self, unit, line):
        u, own = self.p.units[unit], self.run.heads(self.p.units[unit].file)
        end = max([l for l, a in own.items() if a == line] or [line])
        return {"unit": unit, "line": line - u.start, "end": end - u.start, "from": 0, "to": u.end - u.start, "way": [short(q[0][0]) for q in self.stack]}

    def define(self, unit):
        u = self.p.units[unit]
        return next((u.start + i for i, l in enumerate(u.lines) if re.match(r"\s*(async\s+)?def\s", l)), u.start)

    def who(self, unit, line):
        """(name, line of its def) of the function that a line is in: the unit, or a function defined inside it."""
        u = self.p.units[unit]
        n = [q for q, _ in self.tree(u.file).get(line, ()) if isinstance(q, (ast.FunctionDef, ast.AsyncFunctionDef)) and u.start <= q.lineno <= u.end] if line else []
        return (short(unit), self.define(unit)) if len(n) < 2 else (n[-1].name, n[-1].lineno)

    def src(self, unit, line, n):
        return cut(self.p.units[unit].file.lines[line - 1], n)

    def event(self, key, line, visit):
        return next((e for e in self.run.by.get(key, ()) if e["line"] == line and e["visit"] == visit), None)

    def enter(self, i):
        """The run goes into a function."""
        old = (self.stack[-1][0][0], self.stack[-1][1]) if self.stack else None
        self.done(i)
        unit, call = self.path[i][1]
        u, ahead = self.p.units[unit], self.path[i + 1][2] if i + 1 < len(self.path) else None
        name, line = self.who(unit, ahead)
        given = next((e["set"] for e in self.run.by.get((unit, call), ()) if not e["line"]), {})
        vals = [[k, v, None, []] for k, v in given.items() if not k.startswith("self.")]
        n = (self.notes.get(u) if self.notes else None) or {}
        about = n.get("summary") or u.doc or "" if name == short(unit) else f"{name} is a small function that is defined inside {short(unit)}."
        s = dict(self.base(unit, line), kind="move", head=f"→ Into {name}", values=vals[:5], more=[v[0] for v in vals[5:]], arrow={"kind": "enter"}, data="")
        if old:
            a, b = self.who(*old)[0], name
            s["arrow"].update(unit=old[0], line=old[1] - self.p.units[old[0]].start)
            s["text"] = f"Line {old[1]} of {a} calls {b}. The run stops there for now and goes on in {b}." + (f"\n{about}" if about else "") + ("\nThis is what it is given:" if vals else "\nIt is given nothing.")
            s["draw"] = {"kind": "enter", "from": a, "at": old[1], "src": self.src(*old, 2000), "to": b + (f"   in {u.file.rel}" if self.p.units[old[0]].file is not u.file else ""), "line": line, "def": self.src(unit, line, 2000)}
            s["pic"] = picture(s["draw"], WIDE)
        else:
            s["text"], s["pic"] = f"The run starts here." + (f"\n{about}" if about else ""), []
        return s

    def leave(self, i):
        """The run comes back from one or more functions."""
        gone, inner, value = self.stack[-1][0][0], self.stack[-1][1], None
        for q in self.path[self.at + 1:i + 1]:
            gone, value = q[1][0], q[4]
            last = self.stack[-1]
            self.done(self.at + 1)
            out = last
        end = out[1]
        name = self.who(gone, end)[0]
        if not self.stack:
            return None
        key, line, times = self.stack[-1]
        home = self.who(key[0], line)[0]
        whole = i + 1 >= len(self.path) or self.path[i + 1][0] != "c"            # else the line calls another function before it is done
        e = self.event(key, line, times[line]) if whole else None
        vals = ([[f"{name} gave back", value, None, []]] if value and value.get("text") != "None" else []) + ([v for v in self.run.did(e) if v[0] != "returns"] if e else [])
        s = dict(self.base(key[0], line), kind="move", head=f"← Back in {home}", values=vals[:4], more=[v[0] for v in vals[4:]], data="",
                 arrow={"kind": "return", "unit": gone, "line": (end or self.define(gone)) - self.p.units[gone].start})
        s["text"] = f"{name} is done, and line {line} of {home} was waiting for it." + (" That line can now finish." if whole else " The line is not finished: it calls another function next.") + (
            "\nThis is what it has now:" if vals else "\nNothing comes back from it.")
        s["draw"] = {"kind": "leave", "to": home, "at": line, "src": self.src(key[0], line, 2000), "from": name, "end": end, "last": self.src(gone, end, 2000) if end else ""}
        s["pic"] = picture(s["draw"], WIDE)
        return s

    def again(self, i, to):
        """Lines that were explained before run again."""
        part = self.path[self.at + 1:i + 1]
        rows, now, low = [], None, min(q[3] - (q[0] == "c") for q in part)
        for q in part:
            if q[0] == "l":
                if now is None or now[1] != q[1] or q[2] <= now[3][-1]:
                    kind = "↻" if now and now[1] == q[1] else now[0] if now and not now[3] else "↻"
                    now = [kind, q[1], q[3] - max(low, 1), []]
                    rows.append(now)
                now[3].append(q[2])
            else:
                now = ["→" if q[0] == "c" else "←", None, 0, []]
        calls = [q[1] for q in part if q[0] == "l"]
        key = to if to in calls else self.stack[-1][0] if self.stack[-1][0] in calls else calls[0]
        mine = [q[2] for q in part if q[0] == "l" and q[1] == key]
        unit, f = key[0], self.p.units[key[0]].file
        came = [self.stack[-1][0][0], self.stack[-1][1]]
        loop = next((n for n in (self.node(f, l) for l in sorted(set(mine))) if isinstance(n, (ast.For, ast.While))), None)
        rounds = mine.count(loop.body[0].lineno) if loop else 0
        self.done(i)
        if rounds and len(self.stack) and any(l == loop.lineno for l in mine):
            head = f"↻ The loop goes round {rounds} more time{'s' if rounds > 1 else ''}"
            text = f"The loop on line {loop.lineno} runs again: `{self.src(unit, loop.lineno, 60)}`."
        elif len(calls) == 1 and isinstance(self.node(f, mine[0]), (ast.With, ast.AsyncWith)):
            head, text = "↻ The `with` ends", f"The run is through with the lines inside the `with` on line {mine[0]}, so it goes back there to close what was opened."
        else:
            head, text = f"↻ {len(calls)} line{'s' if len(calls) > 1 else ''} that you know run{'s' if len(calls) == 1 else ''} again", f"In {short(unit)}: line{'s' if len(set(mine)) > 1 else ''} {spans(mine)}."
        out = [q for q in part if q[0] == "l" and self.taught is not None and (q[1][0], q[2]) not in self.taught]
        if out:
            head = f"⋯ {len(calls)} lines that this tour leaves out"
        s = dict(self.base(unit, mine[0]), kind="move", head=head, values=[], more=[], data="", again=sorted({l - self.p.units[unit].start for l in mine}),
                 arrow={"kind": "loop", "unit": came[0], "line": (came[1] or self.define(came[0])) - self.p.units[came[0]].start})
        total = len(calls)
        if out:
            s["arrow"]["kind"], s["again"] = "skip", []
            s["passed"] = [[min(mine) - self.p.units[unit].start, max(mine) - self.p.units[unit].start, "not explained in this tour"]]
            s["text"] = f"In {short(unit)}: line{'s' if len(set(mine)) > 1 else ''} {spans(mine)}.\nThey do run, but they do not matter for the question of this tour, so it goes past them. The picture says which they are."
        else:
            s["text"] = text if total == 1 else text + f"\nAll of these lines were explained before, so the tour does not stop at each: {total} lines run here, in the order of the picture."
        s["draw"] = {"kind": "way", "rows": paint(fold([(k, self.who(u[0], ls[0])[0], d, spans(ls)) for k, u, d, ls in rows]))}
        s["pic"] = picture(s["draw"], WIDE)
        return s

    def node(self, f, line):
        if ("ast", f.rel) not in self.trees:
            self.trees["ast", f.rel] = {n.lineno: n for n in ast.walk(ast.parse(f.text)) if isinstance(n, ast.stmt)}
        return self.trees["ast", f.rel].get(line)

    def moves(self, to):
        """The stops between where the run is and event `to`, which is a line."""
        out, end = [], to - 1
        if self.at + 1 > end:
            return out
        i = self.at + 1
        while i <= end and self.path[i][0] == "r":
            i += 1
        if i > self.at + 1:
            out.append(self.leave(i - 1))
        key = self.path[to][1]
        into = next((j for j in range(end, i - 1, -1) if self.path[j][0] == "c" and self.path[j][1] == key), None)         # where the function of the next line was entered
        if into is None:
            if i <= end:
                out.append(self.again(end, key))
        else:
            if i < into:
                out.append(self.again(into - 1, key))
            out.append(self.enter(into))
            if into < end:
                out.append(self.again(end, key))
        return [s for s in out if s]

    def passed(self, unit, a, b):
        """[[first, last line, why]] of the statements between two lines of a function that the run jumped over."""
        f, out = self.p.units[unit].file, []
        own, tree = self.run.heads(f), self.tree(f)
        for l in range(a + 1, b):
            h = own.get(l)
            if h is None or h <= a:
                continue
            around = {id(n) for n, _ in tree.get(b, ())}
            looped = any(isinstance(n, (ast.For, ast.While)) and id(n) not in around for n, _ in tree.get(h, ()))
            reason = ("the loop is finished" if looped else "explained before") if h in self.seen.get(unit, ()) else why(f, tree, h, b) if self.run.real else "comes elsewhere"
            if out and out[-1][2] == reason:
                out[-1][1] = l
            else:
                out.append([l, l, reason])
        start = self.p.units[unit].start
        return [[x - start, y - start, r] for x, y, r in out]


def follow(p, run, path, steps, notes=None):
    """The steps of a tour with the run's way between them: new steps of kind "move", and `arrow` and `passed` on the others."""
    w = Way(p, run, path, notes)
    lines = [s for s in steps if s["kind"] == "line"]
    where = {}
    for s in lines:
        i = w.first.get((s["unit"], p.units[s["unit"]].start + s["line"]))
        if i is not None:
            where[id(s)] = i
    w.taught = {(s["unit"], l) for s in lines for l in range(p.units[s["unit"]].start + s["line"], p.units[s["unit"]].start + s["end"] + 1)}
    order = sorted(set(where.values()))
    after = dict(zip(order, order[1:] + [len(w.path)]))
    out, hold = [], []
    for s in steps:
        if s["kind"] == "move":
            continue
        if s["kind"] != "line":
            hold.append(s)                      # a chapter's first page: after the way back, before the way in
            continue
        i = where.get(id(s))
        if i is None or i <= w.at:              # another idea about the same lines
            out += hold + [s]
            hold = []
            continue
        got = w.moves(i)
        k = next((n for n, q in enumerate(got) if q["arrow"]["kind"] == "enter"), len(got))
        for n, q in enumerate(got):
            q["chapter"] = s["chapter"] if n >= k or not out else out[-1]["chapter"]
        out += got[:k] + hold + got[k:]
        hold = []
        u, line = p.units[s["unit"]], w.path[i][2]
        a = w.stack[-1][1] if w.stack and w.stack[-1][1] else w.define(s["unit"])
        s["passed"] = w.passed(s["unit"], a, line) if a < line else []
        s["arrow"] = {"kind": "next" if a < line else "loop", "unit": s["unit"], "line": a - u.start}
        out.append(s)
        own = run.heads(u.file)
        w.done(max([i] + [j for l in range(line, u.start + s["end"] + 1) if own.get(l) == l for j in [w.first.get((s["unit"], l))] if j is not None and i < j < after[i]]))
    idle = {}
    for unit in {s["unit"] for s in out}:
        u = p.units[unit]
        idle[unit] = [l - u.start for l, h in sorted(run.heads(u.file).items()) if u.start <= l <= u.end and (unit, h) not in w.first and h > w.define(unit)] if run.real else []
    return out + hold, idle
