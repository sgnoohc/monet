"""Pictures of recorded values (record.py) in plain characters: boxes for a few numbers, bars for many, a table or shades for two dimensions."""
BARS = " ▁▂▃▄▅▆▇█"
SHADES = " ░▒▓█"


def num(x, digits=4):
    if isinstance(x, bool):
        return "yes" if x else "no"
    if isinstance(x, (int, str)):
        return str(x)
    if x == int(x) and abs(x) < 1e6:
        return str(int(x))
    t = f"{x:.{digits}g}"
    return t.replace("e-0", "e-").replace("e+0", "e")


def shape(v):
    return "[" + ", ".join(map(str, v["shape"])) + "]"


def short(v, room=40):
    """A value on one line."""
    k = v["kind"]
    if k in ("number", "text", "thing"):
        t = v["text"]
        try:
            t = num(float(t), 6) if k == "number" and "." in t else t
        except ValueError:
            pass
    elif k == "array":
        t = shape(v)
        q = v.get("vals")
        if q and len(q) == 1:
            t = f"{t} {num(q[0], 5)}"
        elif q:
            head = " ".join(num(x, 3) for x in q[:4])
            t = f"{t} {head}" + (" ..." if len(q) > 4 else "")
        elif "min" in v:
            t += f" {num(v['min'], 3)} to {num(v['max'], 3)}"
    elif k == "list":
        t = f"{v['type']} of {v['n']}" + (": " + ", ".join(num(x, 4) for x in v["nums"][:6]) + (", ..." if v["n"] > 6 else "") if "nums" in v else "")
    else:
        t = f"dict of {v['n']}: " + ", ".join(k for k, _ in v["items"][:6])
    return t if len(t) <= room else t[:max(room - 1, 1)] + "…"


def boxes(vals, width, old=None):
    """A box for each number, if they fit; ▲ marks those that differ from `old`."""
    for digits, pad in ((4, 2), (4, 0), (3, 0), (2, 0)):
        cells = [num(x, digits) for x in vals]
        w = max(max(len(c) for c in cells) + pad, 3)
        if len(cells) * (w + 1) + 1 <= width:
            break
    else:
        return None
    new = [old is not None and len(old) == len(vals) and a != b for a, b in zip(vals, old or vals)]
    new = new if not all(new) else [False] * len(vals)
    row = lambda a, m, b: a + m.join("─" * w for _ in cells) + b
    return [row("┌", "┬", "┐"), "│" + "│".join(c.center(w) for c in cells) + "│", row("└", "┴", "┘"), " " + " ".join(("▲" * n + str(i)).center(w) for i, n in enumerate(new)) + ("  ▲ changed" if any(new) and len(cells) * (w + 1) + 12 <= width else "")]


def bars(vals, at, width, high=4):
    """Upright bars; from zero if all have one sign, else from the smallest."""
    q = [float(x) for x in vals if not isinstance(x, str)]
    if not q:
        return []
    lo, hi = min(q), max(q)
    lo0 = 0.0 if lo >= 0 else lo
    span = (hi - lo0) or 1.0
    wide = max(1, min(3, (width - 12) // len(vals)))
    out = []
    level = [0 if isinstance(x, str) else (float(x) - lo0) / span * high * 8 for x in vals]
    for r in range(high - 1, -1, -1):
        line = "".join((BARS[max(0, min(8, int(round(l - 8 * r))))] if l - 8 * r > 0 else " ") * wide for l in level)
        side = num(hi, 3) if r == high - 1 else num(lo0, 3) if r == 0 else ""
        out.append(f"{side:>9s} │{line}"[:width])
    first, last = str(at[0]), str(at[-1])
    out.append((" " * 10 + "└" + "─" * (len(vals) * wide))[:width])
    out.append((" " * 11 + first + " " * max(1, len(vals) * wide - len(first) - len(last)) + last)[:width])
    return out


def table(rows, at, width):
    n = len(rows[0])
    cells = [[num(x, 3) for x in r] for r in rows]
    w = max(len(c) for r in cells for c in r) + 1
    if n > 10 or 5 + n * w > width:
        return None
    return ["     " + "".join(str(i).rjust(w) for i in at)] + [f"{i:>3d} │" + "".join(c.rjust(w) for c in r) for i, r in enumerate(cells)]


def shades(rows, width):
    q = [float(x) for r in rows for x in r if not isinstance(x, str)]
    if not q:
        return []
    lo, hi = min(q), max(q)
    wide = max(1, min(2, (width - 6) // len(rows[0])))
    one = lambda x: "?" if isinstance(x, str) else SHADES[min(4, int((float(x) - lo) / ((hi - lo) or 1) * 4.999))]
    return [(f"{i:>3d} │" + "".join(one(x) * wide for x in r))[:width] for i, r in enumerate(rows)] + [f"     {num(lo, 3)} ░▒▓█ {num(hi, 3)}"[:width]]


def draw(name, v, width, before=None):
    """[rows of text] that show a value, and what it was before."""
    k = v["kind"]
    was = f"   (was {short(before, 24)})" if before is not None and before != v else ""
    if k == "array":
        head = f"{name}  {shape(v)} {v['type']}"
        vals, rows = v.get("vals"), v.get("rows")
        if vals is None and rows is None:
            return [head[:width]] + ([f"  {num(v['min'])} to {num(v['max'])}"] if "min" in v else [])
        if vals is not None and len(vals) == 1:
            return [f"{name} = {num(vals[0], 7)}   {shape(v)} {v['type']}{was}"[:width]]
        size = max(v["shape"])
        if v["at"] and v["at"][-1] + 1 > len(v["at"]):
            head += f", {len(v['at'])} of {v['at'][-1] + 1} shown"
        if vals is not None:
            if v["type"] == "bool":
                body = ["  " + "".join("■" if x else "□" for x in vals)[:width - 2], f"  ■ yes: {num(v['sum'])}   □ no: {num(size - v['sum'])}" if "sum" in v else "  ■ yes  □ no"]
            else:
                body = (boxes(vals, width, (before or {}).get("vals")) if len(vals) <= 8 else None) or bars(vals, v["at"], width)
        else:
            body = table(rows, v["at"], width) or shades(rows, width)
            tall = [n for n in v["shape"] if n != 1][0]
            if tall > len(rows):
                body.append(f"     ... {tall - len(rows)} more rows")
        tail = f"  {num(v['min'])} to {num(v['max'])}" + (f", sum {num(v['sum'])}" if "sum" in v and v["type"] != "bool" else "") if vals is not None and len(vals) > 8 and v["type"] != "bool" else None
        return [(head + was)[:width]] + body + ([tail[:width]] if tail else [])
    if k == "list" and 2 <= v["n"] == len(v.get("nums", ())):
        body = (boxes(v["nums"], width, (before or {}).get("nums")) if v["n"] <= 8 else None) or bars(v["nums"], range(v["n"]), width)
        return [f"{name}  {v['type']} of {v['n']}{was}"[:width]] + body
    if k in ("list", "dict") and v.get("items"):
        rows = [(str(i), q) for i, q in enumerate(v["items"])] if k == "list" else v["items"]
        w = min(max(len(a) for a, _ in rows), 16)
        left = v["n"] - len(rows)
        return [f"{name}  {v.get('type', 'dict')} of {v['n']}{was}"[:width]] + [f"  {a[:16]:>{w}s}: {short(q, max(width - w - 4, 8))}"[:width] for a, q in rows] + ([f"  ... {left} more"] if left > 0 else [])
    return [f"{name} = {short(v, max(width - len(name) - 3, 8))}{was}"[:width]]
