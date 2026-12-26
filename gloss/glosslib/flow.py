"""The numbers of a run inside the code (v): the function that computes them, what each of its lines gave, and the formula under the line.

ledger.py reads .gloss/numbers.json and holds the keys; here are the rows of the page. A row is [(style, text), ...]."""
import os

from .ledger import KINDS, SAY, chart, fit, wrap_text


def place(d, i, made=False):
    """Where a number is shown in the code: {file, lines, call, at, now} or None. made: where the training made it, not the run."""
    if made or not i["runs"]:
        at = i["made"] if made else i["at"]
        return at and {"file": at[0], "lines": [at[1]], "call": None, "now": None, "events": []}
    ev = [d["events"][e] for e in i["runs"]]
    return {"file": d["calls"][ev[-1][2]]["file"], "lines": [e[3] for e in ev], "call": ev[-1][2], "now": ev[-1][0] if i["begin"] else ev[-1][1], "events": ev}


def values(d, at):
    """{line: [[name, value], ...]}: what the lines of the call had given by then, each the last time it ran."""
    out = {}
    if at["call"] is not None:
        for t0, t1, call, line, ins, outs in d["events"]:
            if call == at["call"] and t1 <= at["now"]:
                out[line] = outs
    return out


def path(d, at):
    """The calls that lead here, from the outside in: [(name, line that calls the next)]."""
    out, c = [], at["call"]
    while c is not None:
        q = d["calls"][c]
        out.append(q["fn"].split(".")[-1])
        c = q["by"]
    return out[::-1]


def code(spans, text, a, b, dim):
    """A piece of a line in its colours."""
    if dim:
        return [("dim", text[a:b])]
    out, x = [], a
    for c, n, s in sorted(spans):
        c, e = max(c, x), min(c + n, b)
        if e > c:
            out += [("code", text[x:c]), (s, text[c:e])]
            x = e
    return [p for p in out + [("code", text[x:b])] if p[1]]


def reads(i, at):
    """The code's own names with their values, before and after: what goes into the lines that is not made by them, and what comes out."""
    ins, outs = [], []
    for n, e in enumerate(at["events"]):
        last = i["begin"] and n == len(at["events"]) - 1
        ins += [q for q in e[4] if q[0] not in [o[0] for o in outs] and q not in ins]
        if not last:
            outs = [o for o in outs if o[0] not in [q[0] for q in e[5]]] + e[5]
    return ins, outs


def names(rows, w, st):
    """name = value, one below the other."""
    n = min(max([len(k) for k, _ in rows] + [1]), 22)
    out = []
    for k, v in rows:
        for r, t in enumerate(fit(f"{k:<{n}} = {v}", w - 2)):
            out.append([("dim", "  "), (st if r == 0 else "text", t[:n]), ("text", t[n:])])
    return out


def box(d, i, at, made, w):
    """What stands under the line: the formula, the numbers in it, the code's names for them, where they come from, and the check."""
    l, st, what = KINDS[i["kind"]]
    two = w >= 124
    a = (w - 7) * 54 // 100 if two else w - 4
    b = w - 7 - a if two else w - 4
    left, right = [], []
    if i["say"]:
        left += [[("text", t)] for t in wrap_text(i["say"], a)] + [[]]
    if made:
        left += [[("watch", t)] for t in wrap_text("This is where the training made it. The run only reads the result from a file (o: back to that line).", a)] + [[]]
    elif not i["runs"] and i["at"]:
        left += [[("watch", t)] for t in wrap_text("The training does this, not the run: the lines have no values here.", a)] + [[]]
    left += [[("title", t)] for m in i["math"] for t in fit(m, a)]
    left += [[("text", t)] for m in i["put"] for t in fit("  " + m, a)]
    if i["code"] and not made:
        left += [[]] + [[("dim", "in the code")]]
        n = max(len(q[0]) for q in i["code"])
        for k, c, *v in i["code"]:
            for r, t in enumerate(fit(f"  {k:<{n}}  {c}" + (f" = {v[0]}" if v and v[0] and c != "returns" else ""), a)):
                e = n + 4 + len(c) if r == 0 else 0
                left.append([("title", t[:n + 2]), ("in", t[n + 2:e]), ("text", t[e:])] if r == 0 else [("text", t)])
    ins, outs = reads(i, at) if at and not made else ([], [])
    if ins or outs:
        right += [[("dim", "goes into " + ("these lines" if len(at["lines"]) > 1 else "this line"))]] + names(ins, b, "out") if ins else []
        right += [[("dim", "comes out")]] + names(outs, b, "in") if outs else []
    if i["of"]:
        right += ([[]] if right else []) + [[("dim", "made from")]]
        for n, (id, how) in enumerate(i["of"], 1):
            q = d["items"][d["by"][id]]
            k, s, _ = KINDS[q["kind"]]
            o = place(d, q)
            for r, t in enumerate(fit(q["name"] + (f": {q['value']} {q['unit']}".rstrip() if len(q["value"]) < 40 else ""), b - 7)):
                right.append([("status", f" {n} "), (s, f" {k} "), ("text", " " + t)] if r == 0 else [("text", " " * 7 + t)])
            if o:
                t = f"{os.path.basename(o['file'])}, line {o['lines'][-1]}"
                if sum(len(x) for _, x in right[-1]) + len(t) + 3 <= b:
                    right[-1].append(("dim", "   " + t))
                else:
                    right += [[("dim", " " * 7 + x)] for x in fit(t, b - 7)]
    if i["chart"]:
        side = right if two and len(right) <= len(left) else left
        side += [[]] + chart(i["chart"], b if side is right else a)
    v = (f"{i['symbol']} = " if i["symbol"] else "") + i["value"] + (" " + i["unit"] if i["unit"] else "")
    end = [[("found", f" {t} ")] for t in fit(v, w - 6)]
    for c in i["checks"]:
        s, sign = ("ok", "✓") if c["ok"] else ("watch", "!") if c["kind"] == "fluka" else ("fix", "✗")
        t = f"{sign} {SAY[c['kind']]}: " + ("the same" if c["ok"] and c["kind"] != "fluka" else "agrees" if c["ok"] else "the network is further off than chance explains" if c["kind"] == "fluka" else f"{c['run']}  against  {c['redo']}")
        end += [[(s, q)] for q in fit(t, w - 4) if [(s, q)] not in end]
    use = [d["items"][j] for j in d["used"][i["id"]]]
    if use:
        end += [[("status", " u ") if r == 0 else ("text", "   "), ("text", (" goes into: " if r == 0 else " ") + t)] for r, t in enumerate(fit(" · ".join(dict.fromkeys(q["name"] for q in use[:3])) + (f" · {len(use) - 3} more" if len(use) > 3 else ""), w - 21))]
    size = lambda row: sum(len(t) for _, t in row)
    pad = lambda row, n: row + [("text", " " * max(n - size(row), 0))]
    rows = []
    if two:
        for r in range(max(len(left), len(right))):
            rows.append(pad(left[r] if r < len(left) else [], a) + [("rule", " │ ")] + pad(right[r] if r < len(right) else [], b))
    else:
        rows = [pad(r, a) for r in left + ([[]] if left and right else []) + right]
    head = fit(f"{i['name']}", w - len(what) - 14)
    top = [(st, "┏━"), (st, f" {l} "), ("def", head[0] + " "), ("dim", what + " ")]
    out = [top + [(st, "━" * max(w - size(top) - 1, 0) + "┓")]]
    for r in [[("def", t)] for t in head[1:]] + rows + [[]] + end:
        out.append([(st, "┃ ")] + pad(r, w - 4) + [(st, " ┃")])
    return out + [[(st, "┗" + "━" * (w - 2) + "┛")]]


def page(d, i, f, spans, w, made=False):
    """All rows of the page, (first row that matters, last row that matters)."""
    at = place(d, i, made)
    got = values(d, at)
    on = {l for l in at["lines"]}
    u = next((u for u in sorted(f.units, key=lambda u: u.end - u.start) if u.kind != "code" and u.start <= at["lines"][-1] <= u.end), None)
    first, end = (u.start, u.end) if u else (max(1, at["lines"][0] - 10), min(len(f.lines), at["lines"][-1] + 10))
    first = min([first] + at["lines"])
    num = len(str(end)) + 3
    lead = min((len(l) - len(l.lstrip()) for l in f.lines[first - 1:end] if l.strip()), default=0)
    from .ui import folds
    out, begin, last = [], None, 0
    ran = at["call"] is not None
    k = max(at["lines"])
    stop = {n: n for n in on}                                        # the last row of a statement, for the lines that are shown
    for n in on:
        e = n
        depth = 0
        while e <= len(f.lines):
            depth += sum(f.lines[e - 1].count(q) for q in "([{") - sum(f.lines[e - 1].count(q) for q in ")]}")
            if depth <= 0 and not f.lines[e - 1].rstrip().endswith("\\"):
                break
            e += 1
        stop[n] = min(e, end)
    lit = {q for n, e in stop.items() for q in range(n, e + 1)}
    for n in range(first, end + 1):
        text = f.lines[n - 1].rstrip()[lead:]
        sp = [(c - lead, m, s) for c, m, s in (spans[n - 1] if n - 1 < len(spans) else ())]
        here = n in lit
        sign = "▶ " if n in on else "┃ " if here else "  "
        if here and begin is None:
            begin = len(out)
        dim = not here and (n not in got if ran else True)
        val = "   ".join(f"{a} = {b}" for a, b in got.get(n, ())) if ran else ""
        cuts, move = folds(text, w - num - 1)
        for r, (a, b) in enumerate(cuts):
            out.append([("tour" if here else "lineno", f"{n:>{num - 3}} " if r == 0 else " " * (num - 2)), ("in", sign if r == 0 or here else "  ")] + ([("text", " " * move)] if r else []) + code(sp, text, a, b, dim))
        if val:
            used = sum(len(t) for _, t in out[-1])
            if used + len(val) + 5 <= w:
                out[-1] += [("rule", " " * max(3, min(w - len(val) - 2, 84) - used) + "▏ " if used + 5 <= min(w - len(val) - 2, 84) else "   ▏ "), ("in" if here else "out", val)]
            else:
                ind = num + min(len(text) - len(text.lstrip()), w // 3)
                out += [[("rule", " " * ind + ("╰ " if r == 0 else "  ")), ("in" if here else "out", t)] for r, t in enumerate(fit(val, w - ind - 3))]
        if n == stop[k]:
            out += box(d, i, at, made, w)
            last = len(out) - 1
    return out, begin or 0, last
