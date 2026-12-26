"""Run a Python program once and write down what each line does to its variables.

This file is run by the program's own Python, so it uses nothing but the standard library, and does not import the rest of gloss:
    python record.py PLAN.json OUT.json (-m MODULE | -c CODE | SCRIPT.py) ARGUMENTS ...
PLAN: {"units": [[file, first line, last line, id], ...], "heads": {file: {line: first line of its statement}}, "starts": [ids: only what runs inside these; none: everything],
       "visits": how many rounds of a loop, and calls of a function, are written down with their values}
OUT:  {"events": [{"unit", "call", "depth", "line", "visit", "begin", "was": {name: value}, "set": {name: value}, "back": value}, ...], "path": [...], "exit": how the program ended}
An event is one statement that has run: `begin` counts when it started, `was` holds what changed since the event before it, `set` what is new or different after it, `back` what the function returned. Line 0 of a call holds its arguments.
The path is the whole run without values: ["c", unit, call] a function is entered, ["l", line] a statement begins, ["r", value or null] the function is left. Nothing is left out of it.
A value is a small dictionary: see value().
"""
import json
import math
import os
import runpy
import sys
import threading

MANY = 40                                       # numbers kept of a long array
MOST = 40000                                    # events
LONG = 1000000                                  # moves of the path


def number(x):
    """A plain number that JSON can hold: nan and inf become strings."""
    if isinstance(x, (bool, int)):
        return x
    x = float(x)
    return x if math.isfinite(x) else str(x)


def array(a):
    """A numpy array (or what a torch tensor becomes): shape, range, and enough numbers to draw it."""
    v = {"kind": "array", "type": str(a.dtype), "shape": [int(n) for n in a.shape]}
    if a.size == 0 or a.dtype.kind not in "biuf":
        return v
    b = a if a.dtype.kind in "biu" else a.astype("float64")
    flat = b.reshape(-1)
    some = flat if flat.size <= 1000000 else flat[::flat.size // 1000000 + 1]
    v["min"], v["max"], v["sum"] = number(some.min().item()), number(some.max().item()), number(some.sum(dtype="float64").item())
    if flat.size > some.size:
        v.pop("sum")
    row = b.reshape([n for n in b.shape if n != 1] or [1])
    if row.ndim == 1:
        n = row.shape[0]
        at = list(range(n)) if n <= MANY else [round(i * (n - 1) / (MANY - 1)) for i in range(MANY)]
        v["at"], v["vals"] = at, [number(row[i].item()) for i in at]
    elif row.ndim == 2:
        rows, cols = min(row.shape[0], 8), row.shape[1]
        at = list(range(cols)) if cols <= MANY else [round(i * (cols - 1) / (MANY - 1)) for i in range(MANY)]
        v["at"], v["rows"] = at, [[number(row[r, i].item()) for i in at] for r in range(rows)]
    return v


def value(x, deep=2):
    try:
        if x is None or isinstance(x, (bool, int, float)):
            return {"kind": "number", "text": repr(x)}
        if isinstance(x, str):
            return {"kind": "text", "text": repr(x if len(x) <= 80 else x[:77] + "...")}
        t = type(x)
        if t.__module__.split(".")[0] == "torch" and hasattr(x, "detach") and hasattr(x, "cpu"):
            y = x.detach().cpu()
            if str(y.dtype) == "torch.bfloat16":
                y = y.float()
            return dict(array(y.numpy()), type=str(x.dtype).replace("torch.", ""), place=str(x.device))
        if t.__module__ == "numpy" and hasattr(x, "dtype"):
            if getattr(x, "ndim", 1) == 0:
                return {"kind": "number", "text": repr(x.item())}
            return array(x)
        if isinstance(x, (list, tuple, set, frozenset, range)) and deep:
            some = list(x)[:6] if not isinstance(x, range) else [x[i] for i in range(min(6, len(x)))]
            if len(x) and all(isinstance(q, (bool, int, float)) for q in some):
                n = len(x)
                every = list(x) if n <= MANY else None
                return {"kind": "list", "type": t.__name__, "n": n, "nums": [number(q) for q in every or some if isinstance(q, (bool, int, float))]}
            return {"kind": "list", "type": t.__name__, "n": len(x), "items": [value(q, deep - 1) for q in some]}
        if isinstance(x, dict) and deep:
            return {"kind": "dict", "n": len(x), "items": [[str(k)[:40], value(q, deep - 1)] for k, q in list(x.items())[:8]]}
        if callable(x) and hasattr(x, "__name__"):
            return {"kind": "thing", "text": f"function {x.__name__}"}
        return {"kind": "thing", "text": f"{t.__name__} object"}
    except Exception as e:                      # a strange object must not stop the program that is being watched
        return {"kind": "thing", "text": f"{type(x).__name__} object ({type(e).__name__})"}


class Recorder:
    """Follows the program. The first `visits` rounds of the first `visits` calls of a function are written down, and after that only statements that never ran before, so that no line that ran is missing."""

    def __init__(self, plan):
        self.units, self.heads, self.most, self.starts, self.path = {}, {}, int(plan.get("visits", 3)), set(plan.get("starts", ())), []
        for f, a, b, i in plan["units"]:
            self.units.setdefault(os.path.realpath(f), []).append((a, b, i))
        for f, own in plan.get("heads", {}).items():            # {line: first line of its statement}
            self.heads[os.path.realpath(f)] = {int(k): v for k, v in own.items()}
        self.events, self.ran, self.calls, self.times, self.known = [], set(), {}, {}, {}
        self.depth, self.clock, self.off = 0, 0, False

    def unit(self, code):
        if code not in self.known:
            i, f = None, os.path.realpath(code.co_filename)
            if not code.co_name.startswith("<") and code.co_flags & 1:         # not the body of a class, which runs when its file is imported
                for a, b, u in self.units.get(f, ()):
                    if a <= code.co_firstlineno <= b:
                        i = u
            self.known[code] = i and (i, self.heads.get(f, {}))
        return self.known[code]

    def look(self, frame):
        """The variables of a function as they are now, with the attributes of self that it names."""
        self.off = True                         # what looking runs (repr, tensor functions) is not the program
        try:
            now = {k: value(v) for k, v in frame.f_locals.items() if k not in ("self", "cls") and not k.startswith(("__", "."))}
            me = getattr(frame.f_locals.get("self"), "__dict__", None)
            if isinstance(me, dict):
                now.update({"self." + k: value(me[k]) for k in frame.f_code.co_names if k in me})
            return now
        finally:
            self.off = False

    def call(self, frame, event, arg):
        if self.off or event != "call":
            return None
        known = self.unit(frame.f_code)
        if known is None or len(self.events) >= MOST:
            return None
        u, own = known
        if self.starts and not self.depth and u not in self.starts:
            return None
        self.calls[u] = c = self.calls.get(u, 0) + 1
        self.times[frame.f_code] = times = self.times.get(frame.f_code, 0) + 1
        self.depth += 1
        self.clock += 1
        path = self.path if len(self.path) < LONG else []
        path.append(["c", u, c])
        start, depth, first = self.clock, self.depth, self.look(frame) if times <= self.most else None
        now = {"line": None, "want": False, "vars": first, "was": {}, "begin": 0, "rounds": {}, "told": False}

        def tell(line, begin, visit, new, **more):
            self.events.append(dict({"unit": u, "call": c, "depth": depth, "line": line, "visit": visit, "begin": begin, "set": new}, **more))

        def step(frame, event, arg):
            if self.off or event not in ("line", "return"):
                return step
            line = own.get(frame.f_lineno, frame.f_lineno)
            if event == "line" and line == now["line"]:         # still inside a statement of several lines
                return step
            if now["want"]:
                new = self.look(frame)
                more = {}
                if event == "return":
                    self.off = True
                    more["back"] = value(arg)
                    self.off = False
                tell(now["line"], now["begin"], now["rounds"][now["line"]], {k: v for k, v in new.items() if now["vars"].get(k) != v}, was=now["was"], **more)
                now["vars"] = new
            if event == "return":
                self.depth = depth - 1
                self.off = True
                path.append(["r", value(arg) if now["told"] else None])
                self.off = False
                return step
            path.append(["l", line])
            now["rounds"][line] = n = now["rounds"].get(line, 0) + 1
            before, now["line"] = now["want"], line
            now["want"] = (u, line) not in self.ran or (times <= self.most and n <= self.most)
            if now["want"]:
                self.ran.add((u, line))
                self.clock += 1
                now["begin"] = self.clock
                now["was"] = {}
                if not before:                  # rounds that were not written down lie between: what they changed
                    new, old = self.look(frame), now["vars"]
                    now["vars"], now["was"] = new, {k: v for k, v in new.items() if old is not None and old.get(k) != v}
                if not now["told"]:             # what the call was given
                    now["told"] = True
                    tell(0, start, 1, first if first is not None else now["vars"])
            return step
        return step


def main(argv):
    with open(argv[0]) as f:
        r = Recorder(json.load(f))
    out, how, rest = argv[1], argv[2], argv[3:]
    end = "finished"
    sys.path.pop(0)                             # this file's folder
    try:
        if how in ("-m", "-c"):
            sys.path.insert(0, os.getcwd())
            sys.argv = ["-c" if how == "-c" else rest[0]] + rest[1:]
            run = (lambda: runpy.run_module(rest[0], run_name="__main__", alter_sys=True)) if how == "-m" else (lambda: exec(compile(rest[0], "<command>", "exec"), {"__name__": "__main__"}))
        else:
            sys.path.insert(0, os.path.dirname(os.path.abspath(how)))
            sys.argv = [how] + rest
            run = lambda: runpy.run_path(how, run_name="__main__")
        threading.settrace(None)
        sys.settrace(r.call)
        try:
            run()
        finally:
            sys.settrace(None)
    except SystemExit as e:
        end = "finished" if e.code in (None, 0) else f"ended with {e.code}"
    except BaseException as e:
        end = f"{type(e).__name__}: {e}"
    with open(out, "w") as f:
        json.dump({"events": r.events, "path": r.path, "exit": end}, f)
    return 0 if end == "finished" else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
