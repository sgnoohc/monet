"""v: the numbers of one run. Where each comes from, its formula with the numbers in it, and a second calculation to compare with.

A program of the project writes them to .gloss/numbers.json (README.md, "The numbers"); this file only shows them."""
import curses
import json
import os

from .style import STYLES as S

NAME = "numbers.json"
KINDS = {                                       # letter, colour, what it is
    "random": ("R", "watch", "random number"), "data": ("D", "out", "from the dataset"), "weight": ("W", "tour", "trained weights"), "setting": ("S", "title", "setting"), "result": ("=", "in", "computed")}
KEYS = [("numbers", "THE NUMBERS", [("↑ ↓  j k", "the number before, the next"), ("1 … 9", "go to what it is made from: the frame with that number"), ("u", "go to where it is used"), ("Backspace", "back to where you came from"),
                                    ("Space  [ ]", "next stage; stage before, next"), ("x", "all values of the array; again: back"), ("m", "only the maths, with frames for what goes in; again: in the code"), ("o", "for data and weights: the code of the training that made it; again: back"), ("l", "the list of all numbers at the left, on or off"), ("Enter", "leave, at this line of the code; v there: back here"), ("/", "find a number by its name"),
                                    ("!", "next one that does not agree: ✗ or !"), ("J K", "scroll"), ("v  Esc", "back to the code")]),
        ("", "THE LETTERS", [(l, what) for l, _, what in KINDS.values()]),
        ("", "THE COMPARISON", [("✓ redone", "a second calculation of its own, from the files and the seed, gives the same"), ("✓ dataset", "made again from the dataset, it is the same"), ("✓ FLUKA", "the network's chances are those of the dataset, within its errors"),
                                ("✗", "they differ by more than rounding explains: a mistake"), ("! FLUKA", "calculated right, but here the network itself is further from FLUKA than chance explains")])]
SAY = {"redo": "redone", "data": "dataset", "fluka": "FLUKA"}


def path(p):
    return os.path.join(p.root, ".gloss", NAME)


def there(p):
    return os.path.isfile(path(p))


def load(p, have=None):
    """The file, read again only if it has changed."""
    f = path(p)
    try:
        at = os.path.getmtime(f)
        if have and have["read"] == at:
            return have
        with open(f, encoding="utf-8") as g:
            d = json.load(g)
    except (OSError, ValueError):
        return None
    if not isinstance(d, dict) or not isinstance(d.get("items"), list):
        return None
    d.setdefault("title", "The numbers of a run")
    d.setdefault("stages", [{"name": "All numbers"}])
    for i in d["items"]:                        # what a program may leave out
        for k, v in (("stage", 0), ("kind", "result"), ("value", ""), ("symbol", ""), ("unit", ""), ("say", ""), ("math", []), ("put", []), ("of", []), ("checks", []), ("chart", None), ("at", None), ("made", None), ("runs", []), ("begin", False), ("code", [])):
            i.setdefault(k, v)
        i.setdefault("name", str(i["id"]))
        i["kind"] = i["kind"] if i["kind"] in KINDS else "result"
        i["at"] = i["at"] and (list(i["at"]) + [None])[:3]
        i["made"] = i["made"] and (list(i["made"]) + [None])[:3]
        i["runs"] = i["runs"] if all(isinstance(e, int) and 0 <= e < len(d.get("events", ())) for e in i["runs"]) else []
        i["stage"] = i["stage"] if i["stage"] in range(len(d["stages"])) else 0
    d["items"].sort(key=lambda i: i["stage"])
    d.setdefault("calls", [])
    d.setdefault("events", [])
    known = {i["id"] for i in d["items"]}
    for i in d["items"]:
        i["of"] = [(list(o) + [""])[:2] for o in i["of"] if o[0] in known]
    d["read"], d["by"] = at, {i["id"]: j for j, i in enumerate(d["items"])}
    d["used"] = {i["id"]: [] for i in d["items"]}
    for j, i in enumerate(d["items"]):
        for o in i["of"]:
            if o[0] in d["used"] and j not in d["used"][o[0]]:
                d["used"][o[0]].append(j)
    return d


def fit(text, w):
    """Rows of at most w columns; what goes on is moved in."""
    from .ui import folds
    cuts, move = folds(text, max(w, 12))
    return [(" " * move if n else "") + text[a:b].rstrip() for n, (a, b) in enumerate(cuts)] or [""]


def verdict(i):
    """'✓', '✗', '!' (right, but the network itself is off) or '' for a number."""
    bad = {c["kind"] == "fluka" for c in i["checks"] if not c["ok"]}
    return "" if not i["checks"] else "✓" if not bad else "✗" if False in bad else "!"


def ruler(c, w):
    """Chances laid end to end from 0 to 1, and where the random number falls."""
    n = min(w - 1, 90)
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
    text = f"u = {u:.6g}  →  {hit[0]}"
    at = max(0, min(x - 4, n - len(text)))
    return [[("dim", "".join(names))], [("title", "".join(line[:a])), ("in", "".join("━" if q == "─" else q for q in line[a:b + 1])), ("title", "".join(line[b + 1:]))], [("dim", f"0{'1':>{n - 1}}")], [("watch", " " * x + "▲")]] + (
        [[("watch", " " * at + text)]] if len(text) <= n else [[("watch", t)] for t in fit(text, w)])


def hist(c, w):
    """The dataset's distribution, and the drawn value in it."""
    v, high = c["hist"], 6
    most, x = max(max(v), 1), min(int((c["at"] - c["from"]) / ((c["to"] - c["from"]) or 1) * len(v)), len(v) - 1)
    out = [[("dim", t)] for t in fit(c["head"], w)]
    for r in range(high, 0, -1):
        cells = "".join(" ▁▂▃▄▅▆▇█"[max(0, min(8, int(round((q / most * high - (r - 1)) * 8))))] for q in v)
        out.append([("out", cells[:x]), ("watch", cells[x]), ("out", cells[x + 1:])])
    a, b = f"{c['from']:.4g}", f"{c['to']:.4g}"
    text = f"{c['axis']} = {c['at']:.6g}"
    return out + [[("title", "─" * x), ("watch", "▲"), ("title", "─" * (len(v) - x - 1))], [("dim", a + " " * max(len(v) - len(a) - len(b), 1) + b)], [("watch", " " * max(0, min(x - 3, w - len(text))) + text)]]


def chart(c, w):
    """Shares as bars, with the dataset's beside them. Rows of [(style, text)]."""
    if "ruler" in c:
        return ruler(c, w)
    if "hist" in c:
        return hist(c, w)
    two = any(r[2] is not None for r in c["rows"])
    names, right = max(len(r[0]) for r in c["rows"]), 8 + (18 if two else 0)
    over = names + right + 8 > w                # the name in a row of its own
    bar = max(min(w - right - (2 if over else names + 2), 34), 4)
    most = max(max(r[1], r[2] or 0) for r in c["rows"]) or 1
    pad = 2 if over else names + 1
    head = [("dim", f"{'':{pad}}{c['head'][0]:<{bar + 8}}")] + ([("dim", " " + c["head"][1])] if two else [])
    rows = [head] if sum(len(t) for _, t in head) <= w else [head[:1], [("dim", " " * max(w - len(c["head"][1]), 0) + c["head"][1])]]
    for name, a, b, e, on in c["rows"]:
        st = "in" if on else "text"
        if over:
            rows += [[(st, t)] for t in fit(name + ("  ◀ this one" if on else ""), w)]
        n = int(round(bar * a / most))
        row = [(st, "  " if over else f"{name:>{names}} "), ("in" if on else "tour", "█" * n + " " * (bar - n)), (st, f" {a:.4f} ")]
        rows.append(row + ([("out", f" {b:.4f} ± {e:.4f}")] if two and b is not None else []))
    return rows


def sources(d, i, w):
    """What goes in, as frames that run together into one arrow; in a narrow window as a list."""
    got = []
    for n, (id, how) in enumerate(i["of"], 1):
        q = d["items"][d["by"][id]]
        got.append((n, KINDS[q["kind"]], q["name"], (f"{q['symbol']} = " if q["symbol"] and len(q["symbol"]) < 8 else "") + q["value"] + (" " + q["unit"] if q["unit"] else ""), how))
    if not got:
        return []
    k, gap = len(got), 2
    cw = min((w - gap * (k - 1)) // k, 40)
    out = []
    if cw >= 22:
        cells = []
        for n, (l, st, _), name, value, how in got:
            cells.append([(st, r) for r in fit(name, cw - 4)] + [("text", r) for r in fit(value, cw - 4)] + ([("dim", r) for r in fit(how, cw - 4)] if how else []))
        most = max(map(len, cells))
        top, body, low, line = [], [[] for _ in range(most)], [], []
        mid, all = cw // 2, k * cw + (k - 1) * gap
        for c, (n, (l, st, _), *_) in enumerate(got):
            sp = [("text", " " * gap)] if c else []
            title = f" {n} "
            top += sp + [(st, "┌─"), ("status", title), (st, f" {l} " + "─" * (cw - 6 - len(title)) + "┐")]
            for r in range(most):
                s, t = cells[c][r] if r < len(cells[c]) else ("text", "")
                body[r] += sp + [(st, "│ "), (s, f"{t:<{cw - 4}}"), (st, " │")]
            low += sp + [(st, "└" + "─" * (mid - 1) + "┬" + "─" * (cw - mid - 2) + "┘")]
        x = [c * (cw + gap) + mid for c in range(k)]
        m = x[0] if k == 1 else all // 2
        if k > 1:
            row = [" "] * all
            for q in range(x[0], x[-1] + 1):
                row[q] = "─"
            for q in x:
                row[q] = "┴"
            row[x[0]], row[x[-1]] = "└", "┘"
            row[m] = "┼" if m in x else "┬"
            line = [[("title", "".join(row))]]
        return [top] + body + [low] + line + [[("title", " " * m + "▼")]]
    for n, (l, st, _), name, value, how in got:
        a = fit(f"{name}: {value}" + (f"   ({how})" if how else ""), w - 10)
        out += [[("status", f" {n} "), (st, f" {l} "), ("text", t)] if r == 0 else [("text", " " * 6 + t)] for r, t in enumerate(a)]
    return out + [[("title", "   ▼")]]


def card(d, i, w):
    """One number, from what goes in down to where it goes. Rows of [(style, text)]."""
    out = []
    l, st, what = KINDS[i["kind"]]
    for r, t in enumerate(fit(i["name"], w - len(what) - 8)):
        out.append([(st, f" {l} "), ("def", " " + t), ("dim", "   " + what)] if r == 0 else [("def", "    " + t)])
    out += [[("text", t)] for t in (wrap_text(i["say"], w) if i["say"] else [])] + [[]]
    out += sources(d, i, w)
    if i["math"] or i["put"]:
        rows = [("title", t) for m in i["math"] for t in fit(m, w - 4)]
        rows += ([("dim", "─" * 12)] if i["math"] and i["put"] else []) + [("text", t) for m in i["put"] for t in fit(m, w - 4)]
        n = min(max([len(t) for _, t in rows] + [30]), w - 4)
        out += [[("in", "┏" + "━" * (n + 2) + "┓")]] + [[("in", "┃ "), (s, f"{t:<{n}}"), ("in", " ┃")] for s, t in rows] + [[("in", "┗" + "━" * (n + 2) + "┛")]]
    if i["chart"]:
        out += [[]] + chart(i["chart"], w)
    out.append([("title", "   ▼")])
    v = (f"{i['symbol']} = " if i["symbol"] else "") + i["value"] + (" " + i["unit"] if i["unit"] else "")
    out += [[("found" if r == 0 else "text", f" {t} ")] for r, t in enumerate(fit(v, w - 2))]
    if i.get("shape"):
        out[-1].append(("dim", f"  {' × '.join(map(str, i['shape']))} values: x shows them"))
    out.append([])
    for c in i["checks"]:
        s, sign = ("ok", "✓") if c["ok"] else ("watch", "!") if c["kind"] == "fluka" else ("fix", "✗")
        a, b = {"redo": ("the run", "redone"), "data": ("model", "dataset"), "fluka": ("distance", "expected")}[c["kind"]]
        how = (f"{c['n']:,} numbers, " if c["n"] > 1 else "") + ("exactly the same" if c["diff"] == 0 else f"largest difference {c['diff']:.1e}, allowed {c['limit']:.0e}") if c["kind"] != "fluka" else "" if c["ok"] else "calculated right, but here the network itself is further from FLUKA than chance explains"
        out += [[(s, f"{sign} {SAY[c['kind']]:<9}" if r == 0 else " " * 11), ("dim", t)] for r, t in enumerate(fit(how, w - 12))]
        for k, t in ((a, c["run"]), (b, c["redo"])):
            out += [[("dim", f"    {k if r == 0 else '':<9}"), ("text", q)] for r, q in enumerate(fit(t, w - 14))]
        out += [[("dim", "    " + q)] for q in fit(c["how"], w - 5)]
    if not i["checks"]:
        out += [[("dim", t)] for t in fit({"weight": "Not compared here: weights are only used.", "setting": ""}.get(i["kind"], "No comparison of its own: what is made from it is compared."), w)]
    use = d["used"][i["id"]]
    if use:
        names = [d["items"][j]["name"] for j in use]
        names = [q + (f" ({d['stages'][d['items'][j]['stage']]['name'].lower()})" if names.count(q) > 1 else "") for q, j in zip(names, use)]
        out += [[]] + [[("title", "   ▼"), ("status", " u "), ("text", " goes into: " + q)] if r == 0 else [("text", " " * 7 + q)] for r, q in enumerate(wrap_text(" · ".join(names[:6]) + (f" · {len(names) - 6} more" if len(names) > 6 else ""), w - 20))]
    return out


def wrap_text(t, w):
    from .ui import wrap
    return wrap(t, w)


def table(i, w):
    """All values of an array."""
    v = i["values"]
    n = 1
    for d in i["shape"]:
        n *= d
    cell = max(len(f"{x:.6g}") for x in v) + 2
    per = next((p for p in (10, 8, 5, 4, 2, 1) if 8 + p * cell <= w), 1)
    out = [[("def", q)] for q in fit(f"{i['name']}   {' × '.join(map(str, i['shape']))}", w)]
    out += [[("text", q)] for q in fit(f"smallest {min(v):.6g}   largest {max(v):.6g}   mean {sum(v) / len(v):.6g}" + (f"   (of the first {len(v):,})" if len(v) < n else ""), w)] + [[]]
    for a in range(0, len(v), per):
        out.append([("lineno", f"{a:>6}  ")] + [("text", f"{x:>{cell}.6g}") for x in v[a:a + per]])
    return out + ([[("dim", f"  {n - len(v):,} more are not kept")]] if n > len(v) else [])


def side(d, at, w, stage):
    """The list on the left: all stages, the numbers of the one you are in. -> rows, row of the current one"""
    out, here = [], 0
    for s, st in enumerate(d["stages"]):
        mine = [j for j, i in enumerate(d["items"]) if i["stage"] == s]
        marks = [verdict(d["items"][j]) for j in mine]
        sign, sty = ("✗", "fix") if "✗" in marks else ("!", "watch") if "!" in marks else ("✓", "ok") if "✓" in marks else (" ", "dim")
        for r, t in enumerate(fit(st["name"], w - 6)):
            out.append([(sty, f" {sign} ")] + [("title" if s == stage else "text", t)] if r == 0 else [("title" if s == stage else "text", "   " + t)])
        if s != stage:
            continue
        for j in mine:
            i = d["items"][j]
            l, c, _ = KINDS[i["kind"]]
            v = i["value"] + (" " + i["unit"] if i["unit"] else "")
            name = fit(i["name"], w - 9)
            for r, t in enumerate(name):
                row = f" {t}"
                if r == len(name) - 1 and len(row) + len(v) + 9 <= w:
                    row = f"{row:<{w - 9 - len(v)}}{v}"
                if j == at and r == 0:
                    here = len(out)
                out.append([(c, f"   {l}" if r == 0 else "    "), ("found" if j == at else "text", f"{row:<{w - 8}}"), ({"✗": "fix", "!": "watch"}.get(marks[j - mine[0]], "ok"), f" {marks[j - mine[0]]}" if r == 0 else "")])
    return out, here


def here(r, d, last):
    """The number that the line under the cursor computes; else the one that was shown last."""
    if last is not None and getattr(r, "number_from", None) == (r.f.rel, r.line):  # the cursor has not moved since
        return last
    if last is not None and d["items"][last]["at"] and d["items"][last]["at"][:2] == [r.f.rel, r.line]:
        return last
    u = r.f.unit_at(r.line) if hasattr(r.f, "unit_at") else None
    a, b = (u.start, u.end) if u and u.kind != "code" else (r.line, r.line)
    got = [(abs(i["at"][1] - r.line), j) for j, i in enumerate(d["items"]) if i["at"] and i["at"][0] == r.f.rel and a <= i["at"][1] <= b]
    if got and min(got)[0] <= 6:
        near = min(got)[0]
        same = [j for q, j in got if q == near]
        return next((j for j in same if last is not None and d["items"][j]["stage"] == d["items"][last]["stage"]), same[0])
    return last or 0


def show(r):
    """The view, until it is left. r: the reader (ui.Reader)."""
    d = r.numbers = load(r.p, getattr(r, "numbers", None))
    if not d or not d["items"]:
        r.msg = "no numbers for this project yet: README.md, \"The numbers\""
        return
    if not hasattr(r, "number_back"):
        r.number_math, r.number_list = False, False
        r.number_back = []                      # the way through the numbers, kept while one looks at the code
    from . import flow
    at, back, top, whole, made, msg = min(here(r, d, getattr(r, "number", None)), len(d["items"]) - 1), r.number_back, 0, False, False, ""
    while True:
        d = r.numbers = load(r.p, d) or d
        at = max(0, min(at, len(d["items"]) - 1))
        r.number, r.number_from = at, (r.f.rel, r.line)
        i = d["items"][at]
        h, w = r.size()
        r.win.erase()
        curses.curs_set(0)
        checks = [c["ok"] for q in d["items"] for c in q["checks"] if c["kind"] != "fluka"]
        off = sum(not c["ok"] for q in d["items"] for c in q["checks"] if c["kind"] == "fluka")
        good = (f" {sum(checks)} of {len(checks)} calculated right " if w > 90 else f" {sum(checks)}/{len(checks)} ✓ ") + (f"  ! {off} not like FLUKA " if off else "")
        r.scr.put(0, 0, f" {d['title']}", S["status"], w)
        r.scr.put(0, w - len(good), good, S["fix" if not all(checks) else "watch" if off else "ok"] | curses.A_REVERSE)
        spot = None if r.number_math or whole and i.get("values") else flow.place(d, i, made)
        file = spot and next((f for f in r.p.files if f.rel == spot["file"]), None)
        text = (i["made"] if made else i["at"]) or [None, 0, None]
        if file and (max(spot["lines"]) > len(file.lines) or text[2] is not None and file.lines[text[1] - 1].strip() != text[2]):
            file = None                         # the code has changed: only the maths
        lw = 0 if w < 112 or not (r.number_list or not file) else min(w * 30 // 100, 50) if file else min(w * 36 // 100, 58)
        rows, x = max(h - 1 - r.foot(), 1), lw + 2 if lw else 1
        if lw:
            left, cur = side(d, at, lw, i["stage"])
            a = max(0, min(cur - rows // 2, len(left) - rows))
            for y, row in enumerate(left[a:a + rows]):
                put(r.scr, y + 1, 0, row)
            for y in range(rows):
                r.scr.put(y + 1, lw, "│", S["rule"])
        room = w - x - 1
        head = base = 0
        if file:
            body, a, b = flow.page(d, i, file, r.data(file)["spans"], room, made)
            mine = [j for j, q in enumerate(d["items"]) if q["stage"] == i["stage"]]
            way = " ▸ ".join(flow.path(d, spot)) or "in the training"
            bar = [("title", f"{i['stage'] + 1}/{len(d['stages'])} {d['stages'][i['stage']]['name']}"), ("dim", f"  {mine.index(at) + 1} of {len(mine)}")]
            code = f"{spot['file']}   {way}"
            for t in fit(code, room) if sum(len(q) for _, q in bar) + len(code) + 4 > room else [None]:
                if t is not None:
                    put(r.scr, 2 + head, x, [("tour", t)])
                    head += 1
            put(r.scr, 1, x, bar + ([] if head else [("text", " " * (room - sum(len(q) for _, q in bar) - len(code))), ("tour", code)]))
            head, rows = head + 1, max(rows - head - 1, 1)
            base = max(a - 1, 0) if b - a + 2 > rows else max(min(a - rows // 4, len(body) - rows), b - rows + 2, 0)      # the line and its box in sight
            top += base
        else:
            body = table(i, room) if whole and i.get("values") else card(d, i, room)
        if not lw and not file:
            mine = [j for j, q in enumerate(d["items"]) if q["stage"] == i["stage"]]
            body = [[("title", t)] for t in fit(f"{i['stage'] + 1}/{len(d['stages'])} {d['stages'][i['stage']]['name']}  ·  {mine.index(at) + 1} of {len(mine)}", room)] + [[]] + body
        top = max(0, min(top, len(body) - rows))
        for y, row in enumerate(body[top:top + rows]):
            put(r.scr, y + 1 + head, x, row)
        below = len(body) - rows - top
        if i["at"] and not msg and not file:
            f = next((f for f in r.p.files if f.rel == i["at"][0]), None)
            if not f or i["at"][1] > len(f.lines) or i["at"][2] is not None and f.lines[i["at"][1] - 1].strip() != i["at"][2]:
                msg = "the code has changed since these numbers were made: make them again"
        if r.foot() > 1:
            r.scr.put(h - 2, 0, " " + (msg or (f"{i['at'][0]}, line {i['at'][1]}" if i["at"] else "")), S["status"], w)
            if below > 0 or top:
                t = f" {'▼ ' + str(below) + ' more rows: J' if below > 0 else '▲ K'} "
                r.scr.put(h - 2, max(w - len(t), 0), t, S["status"])
        r.bar([("↑ ↓", "move")] + ([("1" + (f"…{len(i['of'])}" if len(i["of"]) > 1 else ""), "made from")] if i["of"] else []) + ([("u", "used in")] if d["used"][i["id"]] else []) + ([("Backspace", "back")] if back else []) + ([("x", "the number" if whole else "all values")] if i.get("values") else [])
              + ([("o", "back to the run" if made else "how it was made")] if i["made"] else []) + [("m", "in the code" if r.number_math else "only maths")] + [("Space", "next stage"), ("/", "find"), ("l", "list")] + ([("Enter", "to this line")] if i["at"] else []) + [("v", "leave")])
        r.win.refresh()
        k, msg, was = r.key(), "", at
        stages = [next(j for j, q in enumerate(d["items"]) if q["stage"] == s) for s in range(len(d["stages"])) if any(q["stage"] == s for q in d["items"])]
        if k in ("v", "ESC", "q", "\x03"):
            return
        if k in ("?", "H", curses.KEY_F1):
            r.help(KEYS)
        elif k in ("j", curses.KEY_DOWN, "\x0e"):
            at += 1
        elif k in ("k", curses.KEY_UP, "\x10"):
            at -= 1
        elif k in ("J", curses.KEY_NPAGE, "\x04", "\x06"):
            top += 3 if k == "J" else rows - 2
        elif k in ("K", curses.KEY_PPAGE, "\x15", "\x02"):
            top -= 3 if k == "K" else rows - 2
        elif k in (" ", "]"):
            at = next((j for j in stages if j > at), at)
            msg = "this is the last stage" if at == was else ""
        elif k == "[":
            at = max([j for j in stages if j < at] or [0])
        elif isinstance(k, str) and k in "123456789" and len(k) == 1:
            if int(k) <= len(i["of"]):
                back.append(at)
                at = d["by"][i["of"][int(k) - 1][0]]
            else:
                msg = f"it is made from {len(i['of'])} numbers" if i["of"] else "nothing goes in here: the chain begins with this"
        elif k == "u":
            use = d["used"][i["id"]]
            to = use[0] if len(use) == 1 else r.pick(f"{i['name']} goes into", [(f"{n:>2}. {d['items'][j]['name']}   ({d['stages'][d['items'][j]['stage']]['name']})", j) for n, j in enumerate(use, 1)]) if use else None
            if to is not None:
                back.append(at)
                at = to
            elif not use:
                msg = "nothing is made from this"
        elif k == "BACK":
            at = back.pop() if back else at
        elif k == "/":
            to = r.pick("Find a number", [(f"{n:>3}. {q['name']}: {q['value']} {q['unit']}   ({d['stages'][q['stage']]['name']})", n - 1) for n, q in enumerate(d["items"], 1)], at)
            if to is not None:
                back.append(at)
                at = to
        elif k == "!":
            bad = [j for j, q in enumerate(d["items"]) if verdict(q) in ("✗", "!")]
            at = next((j for j in bad if j > at), bad[0] if bad else at)
            msg = "" if bad else "all comparisons agree"
        elif k == "x" and i.get("values"):
            whole, top, base = not whole, 0, 0
        elif k == "m":
            r.number_math, top, base = not r.number_math, 0, 0
        elif k == "l":
            r.number_list = not r.number_list
            msg = "the list needs a window of 112 columns" if w < 112 else ""
        elif k == "o":
            made = not made and bool(i["made"])
            top, base, msg = 0, 0, "" if i["made"] else "nothing from the training: this is computed in the run"
        elif k == "ENTER" and i["at"]:
            f = next((f for f in r.p.files if f.rel == i["at"][0]), None)
            if f:
                r.go(f, i["at"][1])
                r.msg = f"computes: {i['name']}   (v: back to the numbers)"
                return
        at = max(0, min(at, len(d["items"]) - 1))
        top -= base if file else 0              # how far one has scrolled away from the line
        if at != was:
            top, whole, made = 0, False, False


def put(scr, y, x, row):
    for st, t in row:
        scr.put(y, x, t, S[st])
        x += len(t)
