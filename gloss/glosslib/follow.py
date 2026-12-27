"""v: follow the numbers of one run. A map of all of them, and for each number the steps that make it: the line of code, what its parts are, the line with the numbers in it.

A program of the project writes them to .gloss/numbers.json (README.md, "The numbers"); this file only shows them. A row on the screen is [(style, text), ...]."""
import curses
import json
import os
import re

from .style import STYLES as S

NAME = "numbers.json"
LETTERS = "ABCDEFG"
MAP = [("map", "THE MAP", [("↑ ↓ ← →", "go to a number"), ("Enter  Space", "how it is made, step by step"), ("/", "find a number by its name"), ("J K", "scroll"), ("v  Esc", "back to the code")]),
       ("", "THE SIGNS", [("●", "this goes into the number under the cursor"), ("◆", "this is made from it")])]
PAGE = [("page", "ONE NUMBER, STEP BY STEP", [("Space  ↓", "next step; after the last one, the next number"), ("↑", "step before"), ("] [", "next number, number before"), ("A … G", "go to where this part comes from"), ("Backspace", "back from there"), ("m  Esc", "the map"),
                                              ("x", "all values of the arrays in this step; again: back"), ("Enter", "leave, at this line of the code; v there: back here"), ("/", "find a number by its name"), ("J K", "scroll"), ("v", "back to the code")]),
        ("", "THE SIGNS", [("▶ 372", "a line that does this step"), ("A━━━", "the part of the line that is explained at A below"), ("◂", "comes from another number: press its letter"),
                           ("✓", "a second calculation, separate from the code, gives the same"), ("✗", "it does not: a mistake"), ("!", "calculated right, but the network is further from FLUKA than chance explains")])]


# --------------------------------------------------------------------------------------------------------------------- the file
def path(p):
    return os.path.join(p.root, ".gloss", NAME)


def there(p):
    return os.path.isfile(path(p))


def load(p, have=None):
    """The file, read again only if it has changed. None if it cannot be shown."""
    f = path(p)
    try:
        at = os.path.getmtime(f)
        if have and have["read"] == at:
            return have
        with open(f, encoding="utf-8") as g:
            d = json.load(g)
        for k, v in (("title", "The numbers of a run"), ("command", ""), ("map", []), ("whole", None)):
            d.setdefault(k, v)
        for n in d["numbers"]:
            for k, v in (("name", str(n["id"])), ("what", ""), ("value", ""), ("symbol", ""), ("unit", ""), ("steps", [])):
                n.setdefault(k, v)
            n.setdefault("brief", n["value"])
            n.setdefault("tag", n["symbol"] or n["name"].partition(":")[0])
            for s in n["steps"]:
                for k, v in (("why", ""), ("file", None), ("lines", []), ("way", []), ("when", "run"), ("parts", []), ("sums", []), ("gives", ""), ("pic", None), ("note", ""), ("late", False), ("checks", [])):
                    s.setdefault(k, v)
                s["pic"] = [q for q in (s["pic"] if isinstance(s["pic"], list) else [s["pic"]]) if q]
                s["parts"] = s["parts"][:len(LETTERS)]
        d["by"] = {n["id"]: i for i, n in enumerate(d["numbers"])}
        if not d["numbers"]:
            return None
        d["map"] = d["map"] or [{"name": n["name"], "cells": [n["id"]]} for n in d["numbers"]]
        d["used"] = {i: [] for i in d["by"]}                      # where each number goes: [(number, step, letter)]
        for i, n in enumerate(d["numbers"]):
            for j, s in enumerate(n["steps"]):
                for k, q in enumerate(s["parts"]):
                    if q.get("from") in d["used"]:
                        d["used"][q["from"]].append((i, j, k))
        d["read"] = at
        return d
    except (OSError, ValueError, KeyError, TypeError, AttributeError):
        return None


def into(n):
    """The other numbers that go into a number."""
    return {q["from"] for s in n["steps"] for q in s["parts"] if not q["from"].startswith(("#", "fixed", "here"))}


def verdict(checks):
    bad = {c["kind"] == "fluka" for c in checks if not c["ok"]}
    return "" if not checks else "✓" if not bad else "✗" if False in bad else "!"


# ------------------------------------------------------------------------------------------------------------------------- rows
def size(row):
    return sum(len(t) for _, t in row)


def pad(row, n):
    return row + [("text", " " * max(n - size(row), 0))]


def fit(text, w):
    """Rows of at most w columns, cut at spaces; what goes on is moved in."""
    from .ui import folds
    cuts, move = folds(text, max(w, 12))
    return [(" " * move if n else "") + text[a:b].rstrip() for n, (a, b) in enumerate(cuts)] or [""]


def wrapped(text, w, st="text"):
    from .ui import wrap
    return [[(st, t)] for t in wrap(text, w)] if text else []


def flow(parts, w):
    """[(style, text)] one after the other, cut into rows of w columns between the parts, or inside one that is too long."""
    out = [[]]
    for st, t in parts:
        for n, piece in enumerate(fit(t, w)) if len(t) > w else [(0, t)]:
            if out[-1] and size(out[-1]) + len(piece) > w:
                out.append([])
                piece = piece.lstrip()
            out[-1].append((st, piece))
    return out


def formula(text, parts, w):
    """A calculation with the values of A, B, ... in their colours."""
    got, x = [], 0
    for m in re.finditer(r"\{([A-G])(?::([^{}]*))?\}", text):
        k = LETTERS.index(m[1])
        got += [("text", q) for q in re.findall(r"\S+\s*|\s+", text[x:m.start()])]
        got.append((m[1], m[2] if m[2] is not None else parts[k]["value"] if k < len(parts) else "?"))
        x = m.end()
    got += [("text", q) for q in re.findall(r"\S+\s*|\s+", text[x:])]
    rows = flow(got, w - 2)
    return [rows[0]] + [[("text", "  ")] + r for r in rows[1:]]


# --------------------------------------------------------------------------------------------------------------------- pictures
def ruler(c, w):
    """Chances laid end to end from 0 to 1, and where the random number falls."""
    n = min(w - 1, 100)
    col = lambda v: min(int(v * (n - 1)), n - 1)
    line, names, u = ["─"] * n, [" "] * n, c["at"]
    hit = next((r for r in c["ruler"] if r[1] <= u < r[2]), c["ruler"][-1])
    for name, a, b in c["ruler"]:
        line[col(a)] = "┼"
        room = col(b) - col(a) - 1
        if len(name) <= room:
            x = col(a) + 1 + (room - len(name)) // 2
            names[x:x + len(name)] = name
    line[0], line[-1] = "├", "┤"
    a, b, x = col(hit[1]), max(col(hit[2]), col(hit[1]) + 1), col(u)
    text = f"{u:.6g} hits {hit[0]}"
    at = max(0, min(x - 4, n - len(text)))
    return [[("dim", "".join(names))], [("title", "".join(line[:a])), ("in", "".join("━" if q == "─" else q for q in line[a:b + 1])), ("title", "".join(line[b + 1:]))], [("dim", f"0{'1':>{n - 1}}")], [("watch", " " * x + "▲")]] + (
        [[("watch", " " * at + text)]] if len(text) <= n else [[("watch", t)] for t in fit(text, w)])


def under(a, b, x, n, text, w):
    """The axis below a picture of n columns: its ends, and the value that is marked at column x."""
    return [[("title", "─" * x), ("watch", "▲"), ("title", "─" * (n - x - 1))], [("dim", a + " " * max(n - len(a) - len(b), 1) + b)]] + [[("watch", " " * max(0, min(x - 3, w - len(t))) + t)] for t in fit(text, w)]


def hist(c, w):
    """A distribution, and the value in it."""
    v, high = c["hist"], 6
    if len(v) > w:                                                # a narrow window: two columns in one
        v = [sum(v[i:i + 2]) for i in range(0, len(v), 2)]
        c = {**c, "hist": v}
        if len(v) > w:
            return hist(c, w)
    most, x = max(max(v), 1), max(min(int((c["at"] - c["from"]) / ((c["to"] - c["from"]) or 1) * len(v)), len(v) - 1), 0)
    out = [[("dim", t)] for t in fit(c["head"], w)]
    for r in range(high, 0, -1):
        cells = "".join(" ▁▂▃▄▅▆▇█"[max(1 if q and r == 1 else 0, min(8, int(round((q / most * high - (r - 1)) * 8))))] for q in v)
        out.append([("out", cells[:x]), ("watch", cells[x]), ("out", cells[x + 1:])])
    return out + under(f"{c['from']:.4g}", f"{c['to']:.4g}", x, len(v), f"{c['axis']} = {c['at']:.6g}", w)


def bars(c, w):
    """Shares as bars, with others beside them."""
    two = any(r[2] is not None for r in c["rows"])
    names, right = max(len(r[0]) for r in c["rows"]), 8 + (18 if two else 0)
    over = names + right + 8 > w                                  # the name in a row of its own
    bar = max(min(w - right - (2 if over else names + 2), 34), 4)
    most = max(max(r[1], r[2] or 0) for r in c["rows"]) or 1
    lead = 2 if over else names + 1
    head = [("dim", f"{'':{lead}}{c['head'][0]:<{bar + 8}}")] + ([("dim", " " + c["head"][1])] if two else [])
    rows = [head] if size(head) <= w else [[("dim", t)] for q in c["head"] for t in fit(q, w)]
    for name, a, b, e, on in c["rows"]:
        st = "in" if on else "text"
        if over:
            rows += [[(st, t)] for t in fit(name + ("  ◀ this one" if on else ""), w)]
        n = int(round(bar * a / most))
        row = [(st, "  " if over else f"{name:>{names}} "), ("in" if on else "tour", "█" * n + " " * (bar - n)), (st, f" {a:.4f} ")]
        rows.append(row + ([("out", f" {b:.4f} ± {e:.4f}")] if two and b is not None else []))
    return rows


def grid(c, w):
    """A table; in a window that is too narrow for it, its rows one after the other."""
    head, rows = c["table"], c["rows"]
    k = len(head)
    wide = [max(len(str(r[i])) for r in [head] + rows) for i in range(k)]
    right = [i > 0 and all(re.match(r"^[-+]?[\d.,]+(e[-+]?\d+)?%?$|^$", str(r[i])) for r in rows) for i in range(k)]
    cell = lambda t, i: f"{t:>{wide[i]}}" if right[i] else f"{t:<{wide[i]}}"
    if sum(wide) + 2 * (k - 1) <= w:
        return [[("dim", "  ".join(cell(t, i) for i, t in enumerate(head)))]] + [[("in" if n in c.get("on", ()) else "text", "  ".join(cell(t, i) for i, t in enumerate(r)))] for n, r in enumerate(rows)]
    out = []
    for n, r in enumerate(rows):
        text = " ".join(str(t) if not i or not head[i] else f"{head[i]} {t};" for i, t in enumerate(r) if str(t))
        out += [[("in" if n in c.get("on", ()) else "text", t)] for t in fit(text.rstrip(";"), w)]
    return out


def net(c, w):
    """The layers of a network, and the one that works now."""
    n, on, to = c["net"], c["on"], c.get("to", c["on"])
    got = [("text", f"[ {n[0]:,} ]")]
    for i, q in enumerate(n[1:]):
        st = "in" if on <= i <= to else "dim"
        got += [(st, " ━▶ " if st == "in" else " ─▶ "), (st if st == "in" else "text", f"[ {q:,} ]")]
    return flow(got, w)


def curve(c, w):
    """A share is read off a curve that rises from 0 to 1: across to the curve, then down."""
    v, high = c["curve"], 9
    lab = f"{c['y']:.3g} "
    n = max(min(len(v), w - len(lab) - 3), 8)
    v = [v[i * len(v) // n] for i in range(n)]
    lev = lambda q: min(int(q * (high - 1) + 0.5), high - 1)
    x, y = max(0, min(int((c["x"] - c["from"]) / ((c["to"] - c["from"]) or 1) * n), n - 1)), lev(c["y"])
    out = [[("dim", t)] for t in fit(c["head"], w)]
    for r in range(high - 1, -1, -1):
        name, row = {high - 1: "1 ", 0: "0 "}.get(r, ""), []
        for i in range(n):
            if r == y and i < x:
                row.append(("watch", "─"))
            elif i == x and r <= y:
                row.append(("watch", "┐" if r == y else "│"))
            else:
                a, b = lev(v[max(i - 1, 0)]), lev(v[i])
                row.append(("out", "•") if a < r <= b or r == b else ("text", " "))
        out.append([("watch" if r == y else "dim", f"{lab if r == y else name:>{len(lab)}}"), ("dim", "┤")] + row)
    return out + [[("text", " " * (len(lab) + 1))] + r for r in under(f"{c['from']:.4g}", f"{c['to']:.4g}", x, n, f"{c['axis']} = {c['x']:.6g}", w - len(lab) - 1)]


def bell(c, w):
    """A bell curve, and the share of it that lies below a number."""
    from math import exp
    n, high, at = min(61, w), 5, c["bell"]
    x = max(0, min(int((at + 3) / 6 * n), n - 1))
    out = []
    for r in range(high, 0, -1):
        cells = "".join(" ▁▂▃▄▅▆▇█"[max(0, min(8, int(round((exp(-((i + 0.5) / n * 6 - 3) ** 2 / 2) * high - (r - 1)) * 8))))] for i in range(n))
        out.append([("in", cells[:x]), ("watch", cells[x]), ("dim", cells[x + 1:])])
    return out + under("-3", "3", x, n, f"{100 * c['share']:.4g}% of the bell curve lies left of {at:.5g}", w)


def line(c, w):
    """A line made of pieces with names, and a place on it."""
    n = min(w, 110)
    a, b = c["line"][0][1], c["line"][-1][2]
    col = lambda v: max(0, min(int((v - a) / (b - a) * (n - 1)), n - 1))
    names, bar = [" "] * n, ["─"] * n
    for name, p, q in c["line"]:
        bar[col(p)] = bar[col(q)] = "┼"
        room = col(q) - col(p) - 1
        if len(name) <= room:
            x = col(p) + 1 + (room - len(name)) // 2
            names[x:x + len(name)] = name
    x, text = col(c["at"]), f"{c['axis']} = {c['at']:.6g}"
    return [[("dim", t)] for t in fit(c["head"], w)] + [[("text", "".join(names).rstrip())], [("title", "".join(bar))], [("watch", " " * x + "▲")], [("watch", " " * max(0, min(x - 3, n - len(text))) + text)], [("dim", f"{a:.0f}{'0':>{max(col(0) - len(f'{a:.0f}') + 1, 2)}}{f'{b:.0f}':>{max(n - 1 - col(0), 1)}}")]]


def picture(c, w):
    for k, f in (("ruler", ruler), ("hist", hist), ("table", grid), ("net", net), ("curve", curve), ("bell", bell), ("line", line)):
        if k in c:
            return f(c, w)
    return bars(c, w)


# ----------------------------------------------------------------------------------------------------------------------- the map
def grids(d):
    """The cells of the map: [[id, ...], ...], one list for each row that has some."""
    return [[c for c in r["cells"] if c in d["by"]] for r in d["map"] if r.get("cells")]


def overview(d, cur, w):
    """The map. -> rows, the row of the cursor"""
    N, by = d["numbers"], d["by"]
    now = N[by[grids(d)[cur[0]][cur[1]]]]
    feeds, makes = into(now), {N[i]["id"] for i, _, _ in d["used"][now["id"]]}
    names = max([len(r["name"]) for r in d["map"] if "name" in r] + [8])
    cw = min(max([len(N[by[c]]["brief"]) for r in d["map"] for c in r.get("cells", ()) if c in by] + [8]) + 4, 24)
    most = max(len(r.get("cells", ())) for r in d["map"])
    cw = max(min(cw, (w - names - 3) // most), min(cw, 18))       # narrower columns before the rows are split
    flat = names + 3 + most * cw <= w
    hows = flat and names + 5 + most * cw + 26 <= w
    out, here, k = [], 0, -1
    for r in d["map"]:
        if "head" in r:
            out += [[]] if out else []
            row = [("title", f"{r['head']:<{names + 3}}")] if flat else [("title", r["head"])]
            if r.get("cols") and flat:
                row += [("dim", f"  {t:<{cw - 2}}") for t in r["cols"]] + [("dim", " " * cw)] * (most - len(r["cols"]))
            if hows and not any("how" == st for st, _ in row) and not out:
                row = pad(row, names + 5 + most * cw) + [("dim", "how it is made")]
            out.append(row)
            continue
        cells = [c for c in r.get("cells", ()) if c in by]
        if not cells:
            continue
        k += 1
        row = [("text", f"  {r['name']:<{names + 1}}")]
        if not flat:
            out.append([("text", f"  {t}") for t in fit(r["name"], w - 2)[:1]])
            row = [("text", "   ")]
        for c, id in enumerate(cells):
            n = N[by[id]]
            sign, st = ("◆", "watch") if id in makes else ("●", "out") if id in feeds else (" ", "text")
            v = fit(n["brief"], cw - 4)
            v = v[0] if len(v) == 1 else n["brief"][:cw - 5] + "…"
            on = (k, c) == cur
            if not flat and size(row) + cw > w:
                out.append(row)
                row = [("text", "   ")]
            row += [(st, sign), ("found" if on else st if sign != " " else "code", f" {v} "), ("text", " " * (cw - len(v) - 3))]
            if on:
                here = len(out)
        if hows and r.get("how"):
            row = pad(row, names + 5 + most * cw)
            for i, (kind, t) in enumerate(r["how"]):
                row += ([("dim", " ▸ ")] if i else []) + [({"dice": "watch", "table": "out", "net": "tour"}.get(kind, "text"), t)]
            if size(row) > w:
                row = row[:-len(r["how"]) * 2 + 1]
        out.append(row)
    return out, here


def chain(n, w):
    """What a number goes through, in one line."""
    got = []
    for i, s in enumerate(n["steps"]):
        got.append(("text" if i < len(n["steps"]) - 1 else "in", ("" if not i else "─▶ ") + s["gives"] + " "))
    return flow(got, w)


def below(d, cur, w):
    """What stands under the map: the number under the cursor."""
    n = d["numbers"][d["by"][grids(d)[cur[0]][cur[1]]]]
    head = [("def", n["name"])] + [("text", f"   {n['symbol']} = " if n["symbol"] else "   "), ("in", n["value"] + (" " + n["unit"] if n["unit"] else ""))]
    rows = flow(head, w) + wrapped(n["what"], min(w, 130)) + chain(n, w)
    return rows + [[("out", "● "), ("dim", "goes into it   "), ("watch", "◆ "), ("dim", "is made from it")]]


# ------------------------------------------------------------------------------------------------------------------ one number
def source(d, n, q):
    """Where a part of a line comes from: (style, text)."""
    f = q["from"]
    if f == "here":
        return "in", "made here"
    if f.startswith("#"):
        k = next((i for i, s in enumerate(n["steps"]) if s.get("key") == f[1:]), None)
        return "text", f"step {k + 1}" if k is not None else ""
    if f.startswith("fixed"):
        return "dim", "fixed (" + f.partition(":")[2].strip() + ")" if ":" in f else "fixed"
    return ("link", "◂ " + d["numbers"][d["by"][f]]["name"]) if f in d["by"] else ("dim", f)


def ladder(d, i, at, w):
    """The steps of a number from top to bottom, what comes in from outside, and what each gives. -> rows, the row of the current step"""
    n = d["numbers"][i]
    out, here = [], 0
    for j, s in enumerate(n["steps"]):
        tags = list(dict.fromkeys(d["numbers"][d["by"][q["from"]]]["tag"] for q in s["parts"] if q["from"] in d["by"]))
        rows = fit(s["do"], w - 5)
        if j == at:
            here = len(out)
        for r, t in enumerate(rows):
            out.append([("found" if j == at else "text", f" {j + 1 if r == 0 else '':>2} {t} ")])
        for t in tags:
            for r, q in enumerate(fit(t, w - 8)):
                out.append([("dim", "  │   "), ("out", ("◂ " if r == 0 else "  ") + q)])
        for r, t in enumerate(fit(s["gives"], w - 5) if s["gives"] else []):
            out.append([("title", "  ▼ " if r == 0 else "    "), ("in", t)])
    if at == len(n["steps"]):
        here = len(out)
    out.append([("found" if at == len(n["steps"]) else "text", " → where it goes next ")])
    return out, here


def code(d, i, j, f, spans, w):
    """The lines that do a step, with a few lines around them, and under them the letters of their parts."""
    from .ui import folds
    s = d["numbers"][i]["steps"][j]
    on = [l for l, _ in s["lines"]]
    want = sorted({q for l in on for q in range(max(1, l - 1), min(len(f.lines), l + 1) + 1)})
    want = [q for q in want if f.lines[q - 1].strip() or q in on]
    lead = min((len(f.lines[q - 1]) - len(f.lines[q - 1].lstrip()) for q in want if f.lines[q - 1].strip()), default=0)
    num, out, last = len(str(max(want))) + 3, [], None
    for q in want:
        if last is not None and q > last + 1:
            out.append([("dim", " " * (num - 2) + "⋯")])
        last = q
        text = f.lines[q - 1].rstrip()[lead:]
        parts = [(p["col"] - lead, p["col"] - lead + len(p["code"]), LETTERS[k]) for k, p in enumerate(s["parts"]) if p["line"] == q]
        cuts, move = folds(text, w - num)
        for r, (a, b) in enumerate(cuts):
            b = a + len(text[a:b].rstrip())
            row = [("tour" if q in on else "lineno", f"{q:>{num - 3}} " if r == 0 else " " * (num - 2)), ("in", "▶ " if q in on and r == 0 else "  ")] + ([("text", " " * move)] if r else [])
            if q not in on:
                out.append(row + [("dim", text[a:b])])
                continue
            x, marks = a, [" "] * (b - a)
            colour = sorted([(p, e, k) for p, e, k in parts] + [(c - lead, c - lead + m, st) for c, m, st in (spans[q - 1] if q - 1 < len(spans) else ()) if not any(p < c - lead + m and c - lead < e for p, e, _ in parts)])
            for p, e, st in colour:
                p, e = max(p, x), min(e, b)
                if e > p:
                    row += [("code", text[x:p]), (st, text[p:e])]
                    x = e
            out.append([t for t in row + [("code", text[x:b])] if t[1]])
            below_, x = [("text", " " * (num + (move if r else 0)))], a
            for p, e, k in sorted(parts):
                first = p >= a
                p, e = max(p, a), min(e, b)
                if e > p:
                    below_ += [("text", " " * (p - x)), (k, (k if first else "━") + "━" * (e - p - 1))]
                    x = e
            if len(below_) > 1:
                out.append(below_)
    return out


def parts(d, i, j, w):
    """The table under the code: each part, what it is, its value in the run, where it comes from."""
    n = d["numbers"][i]
    s = n["steps"][j]
    if not s["parts"]:
        return []
    rows = [(LETTERS[k], q["code"], q["is"], q["value"], source(d, n, q)) for k, q in enumerate(s["parts"])]
    head = ("in the code", "what it is", "in this run" if s["when"] == "run" else "value", "comes from")
    out = []
    if w >= 96:
        most = [max(len(head[c]), max(len(r[c + 1]) if c < 3 else len(r[4][1]) for r in rows)) for c in range(4)]
        while sum(most) + 4 + 6 > w:                              # the widest column gives way
            k = max(range(4), key=lambda c: most[c])
            most[k] -= 1
        out.append([("dim", "   " + "  ".join(f"{t:<{most[c]}}" for c, t in enumerate(head)))])
        for k, c, what, v, (st, src) in rows:
            cols = [[(k, t) for t in fit(c, most[0])], [("text", t) for t in fit(what, most[1])], [("def", t) for t in fit(v, most[2])], [(st, t) for t in fit(src, most[3])]]
            for r in range(max(map(len, cols))):
                row = [(k, f" {k} " if r == 0 else "   ")]
                for c_, col in enumerate(cols):
                    a, t = col[r] if r < len(col) else ("text", "")
                    row += [(a, t), ("text", " " * (most[c_] - len(t) + 2))]
                out.append(row[:-1])
        return out
    for k, c, what, v, (st, src) in rows:
        for r, t in enumerate(fit(c, w - 3)):
            out.append([(k, (f" {k} " if r == 0 else "   ") + t)])
        out += [[("text", "     ")] + r for r in flow([("text", q) for q in re.findall(r"\S+\s*", what + ": ")] + [("def", v + "  "), (st, src)], w - 5)]
    return out


def said(c, w):
    """A comparison in words."""
    if c["kind"] == "fluka":
        st, t = ("ok", f"✓ like FLUKA: {c['how']}: {c['run']}. {c['redo'][:1].upper()}{c['redo'][1:]}.") if c["ok"] else ("watch", f"! The calculation is right, but the network is further from FLUKA than chance explains: {c['run']}. {c['redo'][:1].upper()}{c['redo'][1:]}. ({c['how']})")
    elif c["ok"]:
        st, t = "ok", f"✓ {c['how']}: the same" + (f", all {c['n']:,} numbers" if c["n"] > 2 else ", both numbers" if c["n"] == 2 else "")
    else:
        st, t = "fix", f"✗ DIFFERENT. In the run: {c['run']}.  {c['how']}: {c['redo']}"
    return wrapped(t, w, st)


def step(d, i, j, f, spans, w):
    """The page of one step. f: the file of its code, or None if it cannot be shown."""
    n = d["numbers"][i]
    s = n["steps"][j]
    text = min(w, 110)
    title = fit(s["do"], w - 5)
    out = [[("status", f" {j + 1} "), ("def", " " + title[0])]] + [[("def", "    " + t)] for t in title[1:]]
    out += wrapped(s["why"], text)
    way = {"training": "this ran in the training, before the run", "load": "this runs when the model is read in"}.get(s["when"]) or " ▸ ".join(s["way"])
    if s["file"]:
        out += [[]] + flow([("title", "THE CODE   "), ("tour", s["file"] + "   "), ("dim", way)], w)
        if f:
            out += code(d, i, j, f, spans, w)
        else:
            out += [[("fix", t)] for t in fit("the code has changed since these numbers were made: make them again", w)] + [[("lineno", f"{l:>5} "), ("dim", t)] for l, q in s["lines"] for t in fit(q, w - 6)]
        out += [[]]
    out += parts(d, i, j, w)
    sums = [[("text", "   ")] + r for q in s["sums"] for r in formula(q, s["parts"], w - 3)]
    pics = [[[("text", "   ")] + r for r in picture(c, w - 3)] for c in s["pic"]]
    if sums or pics:
        out += [[], [("title", "WITH THE NUMBERS")]]
        for k, rows in enumerate([q for q in (pics + [sums] if s["late"] else [sums] + pics) if q]):
            out += ([[]] if k else []) + rows
    if s["gives"]:
        out += [[]] + [[("title", "   ▼  " if r == 0 else "      "), ("found", f" {t} ")] for r, t in enumerate(fit(s["gives"], w - 8))]
    got = []
    for c in s["checks"]:
        got += [r for r in said(c, text) if r not in got]
    return out + ([[]] if got or s["note"] else []) + wrapped(s["note"], text, "watch") + got


def goes(d, i, w):
    """The page after the last step: where the number is used. -> rows, what 1 to 9 lead to"""
    n = d["numbers"][i]
    use = {}
    for a, b, k in d["used"][n["id"]]:                            # one row for each number that uses it
        use.setdefault(a, []).append((b, k))
    out = [[("status", " → "), ("def", f" Where {n['symbol'] or 'it'} goes next")]] + ([[]] if use else [])
    if not use:
        return out + wrapped("Nowhere: this is one of the results." if n["steps"] else "", w), []
    to = []
    for a, places in use.items():
        q = d["numbers"][a]
        b, k = places[0]
        s = q["steps"][b]
        to.append((a, b))
        key = f" {len(to)} " if len(to) < 10 else "   "
        head = flow([("def", q["name"]), ("dim", f"   step {b + 1}: "), ("text", s["do"])], w - 5)
        out += [[("status" if key.strip() else "text", key), ("text", " ")] + head[0]] + [[("text", "     ")] + r for r in head[1:]]
        p = s["parts"][k]
        out += [[("text", "     ")] + r for r in flow([("dim", f"{s['file'] and os.path.basename(s['file'])}, line {p['line']}   "), (LETTERS[k], p["code"]), ("dim", f"   and in {len(places) - 1} more step{'s' if len(places) > 2 else ''}" if len(places) > 1 else "")], w - 5)]
    return out, to


def arrays(d, i, j, w):
    """All values of the arrays in a step."""
    out = []
    for k, q in enumerate(d["numbers"][i]["steps"][j]["parts"]):
        v = q.get("values")
        if not v:
            continue
        cell = max(len(f"{x:.5g}") for x in v) + 2
        per = next((p for p in (20, 10, 8, 5, 4, 2, 1) if 8 + p * cell <= w), 1)
        out += ([[]] if out else []) + [[(LETTERS[k], (f" {LETTERS[k]} " if r == 0 else "   ") + t)] for r, t in enumerate(fit(f"{q['code']}: {q['is']}, {len(v):,} numbers. Smallest {min(v):.5g}, largest {max(v):.5g}", w - 3))]
        out += [[("lineno", f"{a + 1:>6}  ")] + [("text", f"{x:>{cell}.5g}") for x in v[a:a + per]] for a in range(0, len(v), per)]
    return out


# --------------------------------------------------------------------------------------------------------------------- the keys
def put(scr, y, x, row):
    for st, t in row:
        scr.put(y, x, t, S[st])
        x += len(t)


def lines(r, s):
    """The file of a step, if its lines are still the same, and its colours."""
    f = next((f for f in r.p.files if f.rel == s["file"]), None)
    if not f or any(l > len(f.lines) or f.lines[l - 1].strip() != t for l, t in s["lines"]) or not s["lines"]:
        return None, None
    return f, r.data(f)["spans"]


def here(r, d):
    """The step that the line under the cursor does, the nearest one in the same function if there is none: (number, step) or None."""
    got = [(abs(l - r.line), i, j) for i, n in enumerate(d["numbers"]) for j, s in enumerate(n["steps"]) if s["file"] == r.f.rel for l, _ in s["lines"]]
    u = r.f.unit_at(r.line) if hasattr(r.f, "unit_at") else None
    near = [g for g in got if g[0] == 0] or [g for g in got if u and u.kind != "code" and any(u.start <= l <= u.end for l, _ in d["numbers"][g[1]]["steps"][g[2]]["lines"]) and g[0] <= 6]
    return min(near)[1:] if near else None


def find(r, d, at):
    return r.pick("Find a number", [(f"{k:>3}. {n['name']}   {n['value']} {n['unit']}", k - 1) for k, n in enumerate(d["numbers"], 1)], at)


def cell(d, i):
    """Where a number is on the map."""
    id = d["numbers"][i]["id"]
    return next(((k, c) for k, row in enumerate(grids(d)) for c, q in enumerate(row) if q == id), (0, 0))


def show(r):
    """The view, until it is left. r: the reader (ui.Reader)."""
    d = r.numbers = load(r.p, getattr(r, "numbers", None))
    if not d:
        r.msg = "no numbers for this project yet: README.md, \"The numbers\""
        return
    st = getattr(r, "number", None)
    if st is None:
        st = r.number = {"at": None, "cur": cell(d, 0), "back": [], "from": None}
    if st["from"] != (r.f.rel, r.line):                           # the cursor has moved since: what does this line compute?
        to = here(r, d)
        if to:
            st["at"] = to
    st["from"] = (r.f.rel, r.line)
    while True:
        d = r.numbers = load(r.p, d) or d
        if st["at"]:
            i, j = st["at"]
            i = min(i, len(d["numbers"]) - 1)
            st["at"] = (i, min(j, len(d["numbers"][i]["steps"])))
        if (one(r, d, st) if st["at"] else chart(r, d, st)) == "leave":
            return


def frame(r, d, head, right):
    r.win.erase()
    curses.curs_set(0)
    h, w = r.size()
    r.scr.put(0, 0, f" {head}", S["status"], w)
    if len(head) + len(right) + 4 <= w:
        r.scr.put(0, w - len(right) - 1, right, S["status"])
    return h, w


def chart(r, d, st):
    """The map and its keys, until a number is opened or the view is left."""
    top, msg = None, ""
    G = grids(d)
    while True:
        k = min(st["cur"][0], len(G) - 1)
        st["cur"] = cur = (k, min(st["cur"][1], len(G[k]) - 1))
        checks = [c for n in d["numbers"] for s in n["steps"] for c in s["checks"]] + ([d["whole"]] if d["whole"] else [])
        bad = sum(not c["ok"] and c["kind"] != "fluka" for c in checks)
        h, w = frame(r, d, f"{d['title']}   {d['command']}", f"{bad} of {len(checks)} checks DIFFER " if bad else f"✓ {len(checks)} checks " if checks else "")
        rows, at = overview(d, cur, w - 2)
        foot = below(d, cur, w - 4)
        foot = foot if len(foot) + 12 < h else foot[:max(h - 14, 0)]
        room = max(h - 1 - r.foot() - (len(foot) + 1 if foot else 0), 1)
        if top is None or not top <= at < top + room:
            top = at - room // 2 if len(rows) > room else 0
        top = max(0, min(top, len(rows) - room))
        for y, row in enumerate(rows[top:top + room]):
            put(r.scr, y + 1, 1, row)
        if foot:
            r.scr.put(1 + room, 0, "─" * w, S["rule"])
            for y, row in enumerate(foot):
                put(r.scr, 2 + room + y, 2, row)
        if r.foot() > 1:
            r.scr.put(h - 2, 0, " " + msg, S["status"], w)
        more = len(rows) - room - top
        if more > 0 or top:
            t = f" {'▼ ' + str(more) + ' more rows' if more > 0 else '▲'} "
            r.scr.put(h - r.foot() if r.foot() > 1 else h - 1, max(w - len(t), 0), t, S["status"])
        r.bar([("↑ ↓ ← →", "go to a number"), ("Enter", "how it is made"), ("/", "find"), ("v", "leave")])
        r.win.refresh()
        key, msg = r.key(), ""
        k, c = cur
        if key in ("v", "ESC", "q", "\x03"):
            return "leave"
        if key in ("?", "H", curses.KEY_F1):
            r.help(MAP)
        elif key in ("j", curses.KEY_DOWN, "\x0e"):
            k += 1
        elif key in ("k", curses.KEY_UP, "\x10"):
            k -= 1
        elif key in ("l", curses.KEY_RIGHT):
            c += 1
        elif key in ("h", curses.KEY_LEFT):
            c -= 1
        elif key in ("J", curses.KEY_NPAGE, "\x04", "\x06"):
            k += 6
        elif key in ("K", curses.KEY_PPAGE, "\x15", "\x02"):
            k -= 6
        elif key == "/":
            to = find(r, d, d["by"][G[k][c]])
            if to is not None:
                k, c = cell(d, to)
        elif key in ("ENTER", " "):
            st["at"], st["back"] = (d["by"][G[k][c]], 0), []
            return ""
        k = max(0, min(k, len(G) - 1))
        st["cur"] = (k, max(0, min(c, len(G[k]) - 1)))


def one(r, d, st):
    """One number and its keys, until the map is wanted or the view is left."""
    top, whole, msg = 0, False, ""
    while True:
        i, j = was = st["at"]
        n = d["numbers"][i]
        st["cur"] = cell(d, i)
        h, w = frame(r, d, f"{n['symbol'] + ' = ' if n['symbol'] else ''}{n['value']}{' ' + n['unit'] if n['unit'] else ''}   {n['name']}", f"number {i + 1} of {len(d['numbers'])} ")
        last = j == len(n["steps"])
        s = None if last else n["steps"][j]
        head = wrapped(n["what"], w - 2)
        if h < 24:
            head = []
        for y, row in enumerate(head):
            put(r.scr, 1 + y, 1, row)
        lw = 0 if w < 110 else max(34, min(w * 28 // 100, 48))
        x, y0 = lw + 2 if lw else 1, 1 + len(head) + (1 if head else 0)
        if head:
            r.scr.put(y0 - 1, 0, "─" * lw + ("┬" + "─" * (w - lw - 1) if lw else "─" * w), S["rule"])
        room = max(h - y0 - r.foot(), 1)
        if lw:
            left, at = ladder(d, i, j, lw)
            a = max(0, min(at - room // 2, len(left) - room))
            for y, row in enumerate(left[a:a + room]):
                put(r.scr, y0 + y, 0, row)
            for y in range(room):
                r.scr.put(y0 + y, lw, "│", S["rule"])
        wide, to = w - x - 1, []
        if last:
            body, to = goes(d, i, wide)
        elif whole:
            body = arrays(d, i, j, wide)
        else:
            f, spans = lines(r, s)
            body = step(d, i, j, f, spans, wide)
        if not lw:                                                # no room for the ladder: where we are, in one line
            body = flow([("dim", "steps ")] + [("found" if q == j else "dim", f" {q + 1} ") for q in range(len(n["steps"]))] + [("found" if last else "dim", " → ")], wide) + [[]] + body
        top = max(0, min(top, len(body) - room))
        for y, row in enumerate(body[top:top + room]):
            put(r.scr, y0 + y, x, row)
        more = len(body) - room - top
        if r.foot() > 1:
            r.scr.put(h - 2, 0, " " + msg, S["status"], w)
            if more > 0 or top:
                t = f" {'▼ ' + str(more) + ' more rows: J' if more > 0 else '▲ K'} "
                r.scr.put(h - 2, max(w - len(t), 0), t, S["status"])
        out = [LETTERS[k] for k, q in enumerate(s["parts"]) if q["from"] in d["by"]] if s else []
        r.bar([("Space", "next number" if last else "next step"), ("↑", "back one")] + ([(" ".join(out), "go to where it comes from")] if out else []) + ([("1" + (f"…{min(len(to), 9)}" if len(to) > 1 else ""), "go there")] if to else []) + ([("Backspace", "back")] if st["back"] else []) + [("m", "map")]
              + ([("x", "the step" if whole else "all values")] if s and any(q.get("values") for q in s["parts"]) else []) + [("] [", "next, last number")] + ([("Enter", "open the code")] if s and s["file"] else []) + [("v", "leave")])
        r.win.refresh()
        k, msg = r.key(), ""
        if k in ("v", "q", "\x03"):
            return "leave"
        if k in ("m", "ESC", curses.KEY_LEFT):
            st["at"], st["back"] = None, []
            return ""
        if k in ("?", "H", curses.KEY_F1):
            r.help(PAGE)
        elif k in (" ", "j", curses.KEY_DOWN, "\x0e", curses.KEY_RIGHT):
            if not last:
                st["at"] = (i, j + 1)
            elif i + 1 < len(d["numbers"]):
                st["at"] = (i + 1, 0)
            else:
                msg = "this is the last number"
        elif k in ("k", curses.KEY_UP, "\x10"):
            if j:
                st["at"] = (i, j - 1)
            elif i:
                st["at"] = (i - 1, len(d["numbers"][i - 1]["steps"]))
            else:
                msg = "this is the first step"
        elif k == "]":
            st["at"] = (min(i + 1, len(d["numbers"]) - 1), 0)
        elif k == "[":
            st["at"] = (i, 0) if j else (max(i - 1, 0), 0)
        elif k in ("J", curses.KEY_NPAGE, "\x04", "\x06"):
            top += 3 if k == "J" else max(room - 2, 1)
        elif k in ("K", curses.KEY_PPAGE, "\x15", "\x02"):
            top -= 3 if k == "K" else max(room - 2, 1)
        elif k == "BACK":
            if st["back"]:
                st["at"] = st["back"].pop()
            else:
                st["at"] = None
                return ""
        elif k == "/":
            to = find(r, d, i)
            if to is not None:
                st["back"].append(was)
                st["at"] = (to, 0)
        elif k == "x" and s:
            whole = not whole and any(q.get("values") for q in s["parts"])
            top, msg = 0, "" if whole or any(q.get("values") for q in s["parts"]) else "no arrays in this step"
        elif isinstance(k, str) and len(k) == 1 and k in "123456789" and last:
            if int(k) <= len(to):
                st["back"].append(was)
                st["at"] = to[int(k) - 1]
        elif isinstance(k, str) and len(k) == 1 and k.upper() in LETTERS and s:
            q = s["parts"][LETTERS.index(k.upper())] if LETTERS.index(k.upper()) < len(s["parts"]) else None
            if not q:
                msg = f"this step has no {k.upper()}"
            elif q["from"] in d["by"]:
                st["back"].append(was)
                t = d["numbers"][d["by"][q["from"]]]
                st["at"] = (d["by"][q["from"]], 0)
            elif q["from"].startswith("#"):
                to = next((a for a, s_ in enumerate(n["steps"]) if s_.get("key") == q["from"][1:]), j)
                st["back"].append(was)
                st["at"] = (i, to)
            else:
                msg = f"{k.upper()} is made in this step" if q["from"] == "here" else f"{k.upper()} is fixed: it comes from no other number"
        elif k == "ENTER" and s and s["file"]:
            f, _ = lines(r, s)
            f = f or next((f for f in r.p.files if f.rel == s["file"]), None)
            if f:
                r.go(f, min(s["lines"][-1][0], len(f.lines)))
                st["from"] = (r.f.rel, r.line)
                r.msg = f"{n['name']}, step {j + 1}: {s['do']}   (v: back)"
                return "leave"
        if st["at"] != was:
            top, whole = 0, False
