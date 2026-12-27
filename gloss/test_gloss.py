#!/usr/bin/env python3
"""python3 test_gloss.py: the parser, the storage, and the reader in a made-up terminal. Claude is not asked."""
import json
import os
import re
import shutil
import sys
import tempfile
import textwrap
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glosslib import follow, lesson, llm, pic, ui  # noqa: E402
from glosslib.index import Project  # noqa: E402
from glosslib.notes import Notes  # noqa: E402

FILES = {
    "pyproject.toml": "",
    "src/pk/__init__.py": "from .a import run\n",
    "src/pk/a.py": '''\
        """Docs."""
        import os
        from . import b
        from .b import Tool as T, helper

        LIMIT = 3


        # about run
        @staticmethod
        def run(x):
            """Runs.

            More."""
            t = T(x)
            helper(x)
            b.helper(x)
            return t.work(LIMIT)


        def lonely():
            def inner():
                helper(1)
            return inner
        ''',
    "src/pk/b.py": '''\
        class Base:
            def shared(self):
                return 1


        class Tool(Base):
            """A tool."""
            size = 2

            def __init__(self, x):
                self.x = x

            def work(self, n):
                self.shared()
                return " ".join([]) + str(n)

            tail = 5


        def helper(x):
            return x
        ''',
    "src/pk/broken.py": "def f(:\n",
}


class Base(unittest.TestCase):
    def setUp(self):
        self.d = tempfile.mkdtemp()
        for name, text in FILES.items():
            os.makedirs(os.path.dirname(os.path.join(self.d, name)), exist_ok=True)
            with open(os.path.join(self.d, name), "w") as f:
                f.write(textwrap.dedent(text))
        self.p = Project(self.d)
        self.n = Notes(self.p)

    def tearDown(self):
        shutil.rmtree(self.d)

    def explain(self, id, *starts):
        u = self.p.units[id]
        self.n.save(u, {"summary": "s", "why": "w", "in": [{"name": "x", "what": "number"}], "out": [], "blocks": [
            {"start": u.start + s, "title": f"t{s}", "text": "words " * 30, "goes_to": ["pk.b:helper", "no:such"]} for s in starts]})
        return u


class Parser(Base):
    def test_every_line_is_in_one_unit(self):
        for f in self.p.files:
            for i, l in enumerate(f.lines, 1):
                self.assertEqual(sum(u.start <= i <= u.end for u in f.units), 1 if l.strip() else 0 if not any(u.start <= i <= u.end for u in f.units) else 1, (f.rel, i))

    def test_units(self):
        self.assertEqual([u.name for u in self.p.modules["pk.a"].units], ["<top 1>", "run", "lonely"])
        self.assertEqual([u.name for u in self.p.modules["pk.b"].units], ["Base.<class 1>", "Base.shared", "Tool.<class 1>", "Tool.__init__", "Tool.work", "Tool.<class 2>", "helper"])
        self.assertTrue(self.p.units["pk.a:run"].lines[0].startswith("# about"))
        self.assertEqual(self.p.units["pk.a:run"].doc, "Runs.")
        self.assertIsNotNone(self.p.modules["pk.broken"].error)

    def test_calls(self):
        c = [(q.text, q.targets, q.sure) for q in self.p.units["pk.a:run"].calls]
        self.assertEqual(c, [("T", ["pk.b:Tool.__init__"], True), ("helper", ["pk.b:helper"], True), ("helper", ["pk.b:helper"], True), ("work", ["pk.b:Tool.work"], False)])
        self.assertEqual([q.targets for q in self.p.units["pk.b:Tool.work"].calls], [["pk.b:Base.shared"]])
        self.assertIn("pk.a:lonely", [i for i, _, _ in self.p.callers["pk.b:helper"]])
        self.assertEqual(self.p._symbol("pk", "run"), "pk.a:run")

    def test_columns_point_at_the_name(self):
        for u in self.p.units.values():
            for c in u.calls:
                self.assertEqual(u.file.lines[c.line - 1][c.col:c.col + len(c.text)], c.text)

    def test_reach_and_find(self):
        self.assertEqual(set(self.p.reach(["pk.a:run"])), {"pk.a:run", "pk.b:Tool.__init__", "pk.b:helper"})
        self.assertIn("pk.b:Base.shared", self.p.reach(["pk.a:run"], {"pk.a:run": ["pk.b:Tool.work"]}))
        self.assertEqual(self.p.find("Tool.work"), ["pk.b:Tool.work"])


class Storage(Base):
    def test_blocks_cover_the_unit(self):
        u = self.explain("pk.a:run", 4, 2, 2, 99)
        b = [(a - u.start, z - u.start) for a, z, v, _, _ in self.n.blocks(u.file) if v is u]
        self.assertEqual(b, [(0, 3), (4, u.end - u.start)])
        self.assertEqual(self.n.get(u)["blocks"][0]["goes_to"], ["pk.b:helper"])

    def test_saved_and_out_of_date(self):
        u = self.explain("pk.a:run", 0)
        path = u.file.path
        self.assertFalse(Notes(self.p).get(u)["stale"])
        with open(path) as f:
            text = f.read()
        with open(path, "w") as f:                    # a line above: still valid; a line inside: not
            f.write("X = 1\n" + text)
        p = Project(self.d)
        self.assertEqual(Notes(p).missing([p.units["pk.a:run"]]), [])
        with open(path, "w") as f:
            f.write(text.replace("t = T(x)", "t = T(x + 1)"))
        p = Project(self.d)
        self.assertTrue(Notes(p).get(p.units["pk.a:run"])["stale"])
        with open(os.path.join(self.d, ".gloss/.gitignore")) as f:
            self.assertIn("*", f.read().split("\n"))

    def test_marks(self):
        u = self.explain("pk.a:run", 0, 5)
        self.n.mark(u, u.start + 5, "fix", "why?")
        m = Notes(self.p).marked(u, u.start + 5)
        self.assertEqual((m["state"], m["remark"]), ("fix", "why?"))
        self.n.mark(u, u.start, "ok")
        self.n.marks[self.n.key(u, u.start)]["hash"] = "old"
        self.assertEqual(self.n.marked(u, u.start)["state"], "changed")

    def test_two_writers(self):
        other = Notes(self.p)
        self.explain("pk.a:run", 0)
        u = self.p.units["pk.a:lonely"]
        other.save(u, {"summary": "l", "blocks": []})
        self.assertEqual(set(Notes(self.p).notes), {"pk.a:run", "pk.a:lonely"})
        self.assertTrue(self.n.reload() and "pk.a:lonely" in self.n.notes)


class Window:
    """A window that remembers what was written into it."""

    def __init__(self, h, w, keys=()):
        self.h, self.w, self.keys, self.cells = h, w, list(keys), {}

    def getmaxyx(self):
        return self.h, self.w

    def addnstr(self, y, x, s, n, attr=0):
        assert 0 <= y < self.h and 0 <= x < self.w
        for i, c in enumerate(s[:n]):
            self.cells[y, x + i] = c

    def erase(self):
        self.cells = {}

    def get_wch(self):
        return self.keys.pop(0) if self.keys else ":"

    def refresh(self): pass
    def move(self, y, x): pass
    def timeout(self, t): pass

    def text(self):
        return ["".join(self.cells.get((y, x), " ") for x in range(self.w)) for y in range(self.h)]


class Screen(Base):
    def setUp(self):
        super().setUp()
        ui.curses.curs_set = lambda v: None
        for name in ui.style.COLOURS:
            ui.S[name] = 0
        self.saved, ui.CONFIG = ui.CONFIG, os.path.join(self.d, "config.json")
        self.explain("pk.a:run", 0, 5, 6)

    def tearDown(self):
        ui.CONFIG = self.saved
        super().tearDown()

    def reader(self, keys="", h=24, w=120):
        r = ui.Reader(Window(h, w, list(keys)), self.p, self.n, None)
        r.go(self.p.modules["pk.a"], 9)
        r.back, r.places, r.other = [], {}, None
        return r

    def press(self, r, keys):
        r.win.keys = list(keys)
        while r.win.keys:
            k = r.key()
            r.act(k, 1, False)
            r.draw()


class Reader(Screen):
    def test_note_is_level_with_its_block(self):
        for side in ("left", "right"):
            r = self.reader()
            r.cfg["side"] = side
            self.press(r, "]")
            row = next(i for i, l in enumerate(r.win.text()) if "t5" in l)
            self.assertEqual(row, r.y - r.top + 1)

    def test_every_key_in_every_size(self):
        for h, w in ((3, 20), (7, 52), (24, 80), (60, 220)):
            r = self.reader(h=h, w=w)
            r.draw()
            for k in ["j", "k", "w", "b", "$", "0", "^", "\x04", "\x15", "\x06", "\x02", "G", "gg", "zz", "zt", "zb", "M", "L", "]", "[", "}", "{", ")", "(", "\n", "\x0f", "\t", "''", "n", "N", " ", "T", "f",
                      "J", "K", "f", "s", "<", ">", "i", "U", "mu", "mm", "A", "gr\x1b", "gd\x1b", "p\x1b", "o\x1b", "e\x1b", "eb\x0e\x0e\x04\x10\x7f\n", "gt", "gT", "\x1e", "t\x1b", "Hq", "?q", "?jj q", "t?q\x1b", "e?q\x1b", "o?q\x1b", "m\x1b", "g\x1b", "/run\n", "q", ":3\n", ":e b.py\n", ":nonsense\n", "mxbad\n", "Shelper\n\n", "n", "N", "S\x1b", "\x1b", "*", "#", "g*\x1b", ", ", ",x", ":noh\n", ":grep Tool\n\x1b", "\x1b", "S(\n\x1b", "\x1b", "Snowhere at all\n"]:
                self.press(r, k)

    def test_follow_and_back(self):
        r = self.reader()
        r.go(r.f, next(i for i, l in enumerate(r.f.lines, 1) if "t = T(x)" in l), 8)
        self.press(r, "\n")
        self.assertEqual((r.f.module, r.unit.name), ("pk.b", "Tool.__init__"))
        self.press(r, "\x0f")
        self.assertIn("t = T(x)", r.f.lines[r.y])

    def test_files(self):
        r = self.reader(w=160)
        r.y, r.x, there = 12, 4, (self.p.modules["pk.a"], 12, 4)
        DOWN, UP = ui.curses.KEY_DOWN, ui.curses.KEY_UP
        screens, draw = [], r.win.refresh
        r.win.refresh = lambda: (screens.append("\n".join(r.win.text())), draw())
        self.press(r, ["e", DOWN, "\x1b"])             # b.py is shown beside the list, and Esc undoes it
        shown = next(s for s in screens if "class Tool" in s)
        self.assertIn("src/pk/", shown)
        self.assertIn("broken.py", shown)
        self.assertEqual(((r.f, r.y, r.x), r.back, r.other, r.panel), (there, [], None, 0))
        self.press(r, ["e", DOWN, UP, DOWN, "\n"])
        self.assertEqual((r.f.module, r.line, len(r.back)), ("pk.b", 1, 1))
        self.press(r, "\x0f")
        self.assertEqual((r.f, r.y, r.x), there)
        self.press(r, "ebroken\n")
        self.assertEqual(r.f.module, "pk.broken")
        self.press(r, "enothing like it\n")            # an empty list: nothing happens
        self.assertEqual((r.f.module, r.panel), ("pk.broken", 0))

    def test_next_file_and_the_one_before(self):
        r = self.reader()
        self.press(r, "\x1e")
        self.assertEqual(r.f.module, "pk.a")
        r.y, r.x = 12, 4
        self.press(r, "gt")
        self.assertEqual((r.f.module, r.y), ("pk.b", 0))
        r.y = 7
        self.press(r, "\x1e")
        self.assertEqual((r.f.module, r.y, r.x), ("pk.a", 12, 4))
        self.press(r, "\x1e")
        self.assertEqual((r.f.module, r.y), ("pk.b", 7))
        self.press(r, "gT")
        self.assertEqual((r.f.module, r.y), ("pk.a", 12))
        seen = []
        for _ in self.p.files:
            self.press(r, "gt")
            seen.append(r.f)
        self.assertEqual((len(set(seen)), r.f.module), (len(self.p.files), "pk.a"))

    def test_search_everywhere(self):
        r = self.reader()
        self.press(r, "Shelper\n\n")                    # the first hit is in this file
        self.assertEqual({h[3] for h in r.hits}, {"code"})
        self.assertEqual((r.f.module, "helper" in r.f.lines[r.y]), ("pk.a", True))
        seen = {(r.f.module, r.line)}
        for _ in range(len(r.hits) - 1):
            self.press(r, "n")
            seen.add((r.f.module, r.line))
        self.assertEqual(len(seen), len(r.hits))
        self.assertIn("pk.b", {m for m, _ in seen})
        self.press(r, "n")                               # around
        self.assertEqual(r.hit, 0)
        self.press(r, "\x1b")
        self.assertEqual((r.hits, r.pattern), ([], ""))
        self.press(r, "Swords\n\n")                      # only the explanations have this word
        self.assertEqual({h[3] for h in r.hits}, {"note"})
        self.assertEqual(r.line, r.block()[0])
        self.press(r, "\x0f")
        self.press(r, "\x1b")
        self.press(r, "SHELPER\n")                       # capitals count
        self.assertEqual(r.hits, [])

    def test_star(self):
        r = self.reader()
        r.go(r.f, next(i for i, l in enumerate(r.f.lines, 1) if l.strip() == "helper(x)"), 4)
        spots = [(i, m.start()) for i, l in enumerate(r.f.lines) for m in ui.re.finditer(r"\bhelper\b", l)]
        at = spots.index((r.y, r.x))
        for keys, d in (("*", 1), ("n", 1), ("N", -1), ("N", -1), ("#", -1), ("n", -1), ("N", 1)):
            self.press(r, keys)
            at = (at + d) % len(spots)
            self.assertEqual((r.y, r.x), spots[at], keys)
        r.go(r.f, 4, 0)                                  # two hits on one line, and part of a word does not count
        r.f.lines[3] = "x = xx + x"
        self.press(r, "*")
        self.assertEqual((r.y, r.x), (3, 9))

    def test_highlight_off(self):
        r = self.reader()
        self.press(r, "/helper\n")
        there = (r.y, r.x)
        self.assertTrue(r.lit)
        self.press(r, ", ")
        self.assertEqual((r.lit, bool(r.pattern), (r.y, r.x), r.tour), (False, True, there, None))
        self.press(r, "n")
        self.assertTrue(r.lit)
        self.assertNotEqual((r.y, r.x), there)

    def test_tour(self):
        self.n.add_tour({"title": "T1", "question": "q", "intro": "i", "steps": [{"unit": "pk.a:run", "line": 5, "head": "first", "text": "x", "data": "d1"}, {"unit": "pk.b:helper", "line": 1, "head": "second", "text": "y", "data": "d2"}]})
        r = self.reader()
        self.press(r, "t\n")
        self.assertIn("first", "\n".join(r.win.text()))
        self.press(r, " ")
        self.assertEqual(r.unit.name, "helper")
        self.press(r, "f")
        self.assertIn("d1", "\n".join(r.win.text()))

    def test_marks_and_todo(self):
        r = self.reader()
        self.press(r, "mxlook\n")
        self.assertEqual(self.n.marked(r.unit, r.block()[0])["remark"], "look")

    def test_question(self):
        class Fake(llm.Question):
            def run(self):
                self.text, self.session, self.done = "Because.", "s1", True
        real, llm.Question, there, llm.available = llm.Question, Fake, llm.available, lambda: True
        try:
            r = self.reader()
            self.press(r, "awhy\n")
            r.ask["q"].join()
            r.settle()
            r.draw()
            self.assertIn("Because.", "\n".join(r.win.text()))
            self.assertEqual(self.n.asked(r.unit)[0]["question"], "why")
            self.press(r, "aand\n")
            self.assertEqual(r.ask["q"].prompt, "and")
        finally:
            llm.Question, llm.available = real, there


class Numbers(Screen):
    """v: the map of the numbers of a run, and the steps that make each."""
    A = "src/pk/a.py"

    def line(self, text):
        return next(n for n, l in enumerate(next(f for f in self.p.files if f.rel == self.A).lines, 1) if text in l)

    def part(self, text, code, what, value, src, **more):
        l = next(f for f in self.p.files if f.rel == self.A).lines[self.line(text) - 1]
        return dict({"line": self.line(text), "col": l.index(code), "code": code, "is": what, "value": value, "from": src}, **more)

    def step(self, key, do, *texts, **more):
        return dict({"key": key, "do": do, "why": f"Why we {do.lower()} is explained here, in a sentence that is long enough to need a second row.", "file": self.A if texts else None, "lines": [[self.line(t), t] for t in texts], "way": ["main", "run"], "gives": f"gives {key}"}, **more)

    def write(self, change=None, **more):
        ok = {"kind": "redo", "how": "by hand", "run": "0.25", "redo": "0.25", "n": 1, "diff": 0.0, "limit": 0.0, "ok": True}
        p = self.part
        d = {"title": "A run", "command": "pk --seed 1", "map": [{"head": "WHAT GOES IN"}, {"name": "dataset", "cells": ["data"], "how": [["calc", "measured"]]}, {"head": "THE RUN", "cols": ["first", "second"]}, {"name": "u, p", "cells": ["u", "p"], "how": [["dice", "dice"], ["table", "shares"]]}, {"name": "y   the result", "cells": ["y"]}], "numbers": [
            {"id": "data", "name": "The dataset", "value": "9 rows", "steps": [self.step("read", "Read it", "from .b import Tool", when="load", pic={"hist": [0, 1, 5, 2, 0], "from": 0, "to": 5, "at": 2.5, "axis": "E", "head": "FLUKA: 8 particles"}, checks=[dict(ok, kind="data")])]},
            {"id": "u", "name": "A random number", "value": "0.25", "symbol": "u", "steps": [self.step("draw", "Draw it", "t = T(x)", parts=[p("t = T(x)", "t", "the number", "0.25", "here"), p("t = T(x)", "x", "the generator", "seed 1", "fixed: --seed")], sums=["{A} was drawn"], pic={"bell": 0.5, "share": 0.69})]},
            {"id": "p", "name": "The chances", "value": "2 chances", "brief": "2 chances of a and b", "steps": [
                self.step("count", "Count them", pic={"table": ["class", "rows", "share"], "rows": [["a rather long name of a class", 5, "0.5"], ["b", 4, "0.4"]], "on": [0]}),
                self.step("chance", "Make chances", "LIMIT = 3", when="training", parts=[p("LIMIT = 3", "LIMIT", "the chances", "0.5, 0.5", "here", values=[0.5, 0.5]), p("LIMIT = 3", "3", "rows", "9", "data")],
                          pic=[{"net": [1, 1024, 40], "on": 0}, {"head": ["the network", "FLUKA: 9 decays"], "rows": [["a rather long name of a class", 0.5, 0.4, 0.1, True], ["b", 0.5, 0.6, 0.1, False]]}])]},
            {"id": "y", "name": "The result", "what": "What comes out in the end.", "value": "3", "symbol": "y", "unit": "cm", "steps": [
                self.step("pick", "Pick a piece", "t = T(x)", "return t.work(LIMIT)", parts=[p("t = T(x)", "t", "the piece", "1", "here"), p("t = T(x)", "x", "the random number", "0.25", "u"), p("return t.work(LIMIT)", "LIMIT", "the chances", "0.5, 0.5", "p")], late=True,
                          sums=["{B} lies in piece {A}, by a calculation with {C:both chances} that is quite long, so that it has to go on in the next row"], pic={"ruler": [["a", 0, 0.5], ["b", 0.5, 1]], "at": 0.25}, checks=[dict(ok, **more)]),
                self.step("read", "Read it off", "helper(x)", parts=[p("helper(x)", "x", "the piece", "1", "#pick")], note="Only a note.", pic=[{"curve": [0, 0.1, 0.3, 0.8, 1], "from": -2, "to": 2, "x": 0.4, "y": 0.5, "axis": "z (m)", "head": "share further left"}, {"line": [["left", -9, 0], ["right", 0, 9]], "at": 4, "axis": "s", "head": "laid out flat"}])]}]}
        if change:
            change(d)
        os.makedirs(os.path.join(self.d, ".gloss"), exist_ok=True)
        with open(follow.path(self.p), "w") as f:
            json.dump(d, f)
        self.age = getattr(self, "age", 1) + 1
        os.utime(follow.path(self.p), (self.age, self.age))
        return follow.load(self.p)

    def at(self, r):
        a = r.number["at"]
        return "map " + follow.grids(r.numbers)[r.number["cur"][0]][r.number["cur"][1]] if a is None else f"{r.numbers['numbers'][a[0]]['id']} {a[1] + 1}"

    def page(self, r, keys):
        """What the view shows after these keys."""
        seen = []
        r.win.refresh = lambda: seen.append("\n".join(r.win.text()))
        self.press(r, "v" + keys + "v")
        r.win.refresh = lambda: None
        return [q for q in seen if "leave" in q or "all keys" in q][-2]

    def test_the_way_through_the_numbers(self):
        r = self.reader(h=44, w=160)
        self.press(r, "v")
        self.assertIn("no numbers", r.msg)
        self.write()
        self.press(r, "ggvv")
        self.assertEqual(self.at(r), "map data")                                # nothing is computed near the cursor: the map
        for keys, to in (("k", "map data"), ("j", "map u"), ("l", "map p"), ("l", "map p"), ("j", "map y"), ("k", "map u"), ("\n", "u 1"), (" ", "u 2"), (" ", "p 1"), ("k", "u 2"), ("jj", "p 2"), ("m", "map p"), ("\n]", "y 1"), ("[", "p 1"), ("m", "map p"), ("j\n", "y 1"),
                         ("B", "u 1"), ("\x7f", "y 1"), ("c", "p 1"), (" B", "data 1"), ("\x7f", "p 2"), ("\x7f", "y 1"), ("jA", "y 1"), ("\x7f", "y 2"), ("j", "y 3"), ("j", "y 3"), ("9", "y 3"), ("/chances\n", "p 1"), ("\x7f", "y 3"), ("m/dataset\n", "map data"), ("\n ", "data 2"), ("1", "p 2"), ("\x7f", "data 2"), ("\x7f", "map data")):
            self.press(r, "v" + keys + "v")
            self.assertEqual(self.at(r), to, keys)
        self.press(r, "v/result\n\nj\n")                                        # leave at the line of a step
        self.assertEqual((r.f.rel, r.line), (self.A, self.line("helper(x)")))
        self.assertIn("The result, step 2", r.msg)
        self.press(r, "vmv")
        self.press(r, "vv")
        self.assertEqual(self.at(r), "map y")                                   # the cursor has not moved: as it was
        self.press(r, "jkkvv")
        self.assertEqual(self.at(r), "u 1")                                     # it has: what this line computes

    def test_what_stands_on_a_page(self):
        self.write()
        r = self.reader(h=60, w=172)
        self.press(r, "gg")
        text = self.page(r, "/result\n\n")
        for q in ("y = 3 cm", "What comes out in the end.", " 1 Pick a piece", "◂ u", "▼ gives pick", " 2 Read it off", "→ where it goes next", "THE CODE   src/pk/a.py   main ▸ run", "t = T(x)", "A     B", "return t.work(LIMIT)", "the random number", "◂ A random number", "made here",
                  "0.25 lies in piece 1, by a calculation with both chances", "0.25 hits a", "✓ by hand: the same", "B C go to where it comes from"):
            self.assertIn(q, text)
        rows = text.split("\n")
        a = next(n for n, l in enumerate(rows) if "▶ t = T(x)" in l or "▶ " in l and "t = T(x)" in l)
        self.assertEqual((rows[a + 1].index("A", rows[a].index("▶")), rows[a + 1].rindex("B")), (rows[a].index("t = T(x)"), rows[a].index("(x)") + 1))    # each letter is under its part
        self.assertLess(text.index("hits a"), text.index("lies in piece"))      # late: the picture first
        text = self.page(r, "j")
        for q in ("step 1", "Only a note.", "z (m) = 0.4", "s = 4"):
            self.assertIn(q, text)
        self.assertIn("Nowhere: this is one of the results.", self.page(r, "j"))
        text = self.page(r, "m/A random\n\nj")
        for q in ("Where u goes next", " 1  The result   step 1: Pick a piece", "a.py, line"):
            self.assertIn(q, text)
        self.assertIn("this ran in the training", self.page(r, "m/chances\n\nj"))
        self.assertIn("2 numbers. Smallest 0.5", self.page(r, "x"))
        text = self.page(r, "m/result\n")                                      # the map: what goes into y, and what is made from it
        for q in ("✓ 2 checks", "WHAT GOES IN", "first", "● 0.25", "● 2 chances of a and b", "dice ▸ shares", "y = 3 cm", "gives pick ─▶ gives read"):
            self.assertIn(q, text)
        self.assertIn("◆ 2 chances of a and b", self.page(r, "kk"))

    def test_every_page_fits(self):
        """Nothing is cut in any window, and what matters is on it."""
        flat = lambda rows: re.sub(r"[ ━]+", "", "".join("".join(t for _, t in row) for row in rows))
        for ok in (True, False):
            d = self.write(ok=ok, redo="0.75")
            for w in (40, 58, 74, 100, 130, 170):
                pages = [follow.overview(d, (k, c), w)[0] for k, row in enumerate(follow.grids(d)) for c in range(len(row))] + [follow.below(d, (2, 0), w)]
                for i, n in enumerate(d["numbers"]):
                    pages += [follow.goes(d, i, w)[0]] + [follow.arrays(d, i, j, w) for j in range(len(n["steps"]))] + [follow.ladder(d, i, j, q)[0] for j in range(len(n["steps"]) + 1) for q in ([w] if w < 60 else [])]
                    for j, s in enumerate(n["steps"]):
                        f = next((f for f in self.p.files if f.rel == s["file"]), None)
                        rows = follow.step(d, i, j, f, self.reader().data(f)["spans"] if f else None, w)
                        for q in [s["do"], s["why"], s["gives"], s["note"]] + [q[k] for q in s["parts"] for k in ("code", "value")] + [l for _, l in s["lines"]]:
                            self.assertIn(re.sub(r"\s+", "", q), flat(rows).replace("▼", ""), (w, n["id"], j))
                        if s["checks"] and n["id"] == "y":
                            self.assertIn("bothchances", flat(rows))
                            self.assertIn("thesame" if ok else "DIFFERENT.Intherun:0.25.byhand:0.75", flat(rows))
                        pages.append(rows)
                for rows in pages:
                    for row in rows:
                        self.assertLessEqual(len("".join(t for _, t in row).rstrip()), w, (w, "".join(t for _, t in row)))
        right, off = {"kind": "redo", "ok": True}, {"kind": "fluka", "ok": False}
        self.assertEqual([follow.verdict(c) for c in ([right, off], [off, dict(right, ok=False)], [right], [])], ["!", "✗", "✓", ""])
        self.assertIn("1 of 2 checks DIFFER", self.page(self.reader(h=44, w=120), "m"))
        for h, w in ((8, 30), (14, 50), (24, 80), (50, 170)):
            r = self.reader(h=h, w=w)
            self.press(r, "vmkkkkjjJKhl\n" + " J K x x ?q " * 8 + "mv")

    def test_old_code_and_poor_files(self):
        def change(d):
            d["numbers"][3]["steps"][0]["lines"][0][1] = "t = other(x)"
            d["numbers"].append({"id": "bare", "steps": [{"do": "Nothing", "parts": [{"line": 1, "col": 0, "code": "x", "is": "", "value": "", "from": "nobody"}]}]})
        self.write(change)
        r = self.reader(h=44, w=160)
        self.press(r, "gg")
        text = self.page(r, "/result\n\n")
        self.assertIn("the code has changed since", text)
        self.assertIn("t = other(x)", text)
        self.press(r, "v]xAA\n" + "v")
        self.assertEqual(self.at(r), "bare 1")
        for text in ("[]", "{", '{"numbers": 3}', '{"numbers": []}', '{"items": []}'):
            with open(follow.path(self.p), "w") as f:
                f.write(text)
            os.utime(follow.path(self.p), (1, 100 + len(text)))
            self.assertIsNone(follow.load(self.p), text)


class Lesson(Screen):
    """Line-by-line tours: the trace, the chapters, and how they are shown. Claude's answers are made up here."""
    CODE = 'from pk.a import run; getattr(run, "__func__", run)(4)'

    def ask(self, prompt, schema, model=None, *a, **k):
        self.prompts.append(prompt)
        if schema is lesson.PLAN:
            return {"title": "Course", "intro": "big picture", "chapters": [{"first": 1, "title": "One", "goal": "g1"}, {"first": 3, "title": "Two", "goal": "g2"}]}, 0.5
        if schema is lesson.LEVELS:
            return {"parts": [{"first": 1, "title": "All of it", "text": "in short", "map": "x → y"}], "keys": [{"chapter": 1, "steps": [2]}, {"chapter": 2, "steps": [99]}]}, 0.125
        steps, piece = [], 0
        for l in prompt.partition("<trace>")[2].splitlines() or prompt.partition("<order>")[2].splitlines():
            if l.startswith("PIECE"):
                piece = int(l.split()[1].strip(":"))
            elif l.startswith("Line "):
                n = int(l.split()[1].strip(":"))
                steps.append({"piece": piece, "start": n, "end": n, "head": f"about {n}", "text": "words", "picture": "```\n┌─┐\n└─┘\n```", "question": "why?", "answer": "because"})
        return {"opening": "here we are", "map": "a → b", "recap": "done", "steps": steps[self.skip:]}, 0.25

    def tour(self, skip=0, run=True):
        self.prompts, self.skip = [], skip
        real, llm.ask_json = llm.ask_json, self.ask
        try:
            return lesson.make_tour(self.p, self.n, "q", ["pk.a:run"], run=f"python3 -c '{self.CODE}'" if run else None)
        finally:
            llm.ask_json = real

    def test_trace_has_every_statement_that_ran(self):
        rec = lesson.record(self.p, ["pk.a:run"], f"python3 -c '{self.CODE}'")
        self.assertEqual(rec["exit"], "finished")
        r = lesson.Run(self.p, rec)
        self.assertEqual([(i.split(":")[1], [self.p.units[i].file.lines[e["line"] - 1].strip() for e in es]) for i, _, es in r.pieces()], [
            ("run", ["t = T(x)"]), ("Tool.__init__", ["self.x = x"]), ("run", ["helper(x)"]), ("helper", ["return x"]), ("run", ["b.helper(x)", "return t.work(LIMIT)"]),
            ("Tool.work", ["self.shared()"]), ("Base.shared", ["return 1"]), ("Tool.work", ['return " ".join([]) + str(n)'])] if any(i == "pk.b:Tool.work" for i, _, _ in r.pieces()) else [
            ("run", ["t = T(x)"]), ("Tool.__init__", ["self.x = x"]), ("run", ["helper(x)"]), ("helper", ["return x"]), ("run", ["b.helper(x)", "return t.work(LIMIT)"])])
        last = [e for e in r.ev if "back" in e and e["unit"] == "pk.a:run"][0]
        self.assertEqual(r.did(last)[-1][:2], ["returns", {"kind": "text", "text": "'3'"}])

    def test_late_branch_and_loop_are_in_the_trace(self):
        f = os.path.join(self.d, "src/pk/loop.py")
        with open(f, "w") as g:
            g.write("def f(n):\n    s = 0\n    for i in range(n):\n        s += (i +\n              1)\n        if i == 7:\n            s = -s\n    return s\n\n\nf(10)\n")
        p = Project(self.d)
        rec = lesson.record(p, ["pk.loop:f"], f"python3 {f}")
        r = lesson.Run(p, rec)
        lines = [e["line"] for _, _, es in r.pieces() for e in es]
        self.assertEqual(sorted(lines), [2, 3, 4, 6, 7, 8])
        late = next(e for e in r.ev if e["line"] == 7)
        self.assertEqual([q[:3] for q in r.did(late)], [["s", {"kind": "number", "text": "-36"}, {"kind": "number", "text": "36"}]])
        first = next(e for e in r.ev if e["line"] == 4)
        self.assertEqual([q["text"] for q in r.did(first)[0][3]], ["3", "6"])

    def test_every_statement_gets_a_step(self):
        for skip in (0, 1):
            t, usd = self.tour(skip)
            taught = {(s["unit"], s["line"]) for s in t["steps"] if s["kind"] == "line"}
            r = lesson.Run(self.p, lesson.record(self.p, ["pk.a:run"], f"python3 -c '{self.CODE}'"))
            self.assertEqual(taught, {(i, e["line"] - self.p.units[i].start) for i, _, es in r.pieces() for e in es})
            self.assertEqual(any(s["head"] == "Not explained" for s in t["steps"]), bool(skip))
        t, _ = self.tour(run=False)
        self.assertIn("pk.b:Tool.__init__", {s["unit"] for s in t["steps"]})
        self.assertFalse(any(s.get("values") for s in t["steps"]))
        self.assertIn("no real numbers", self.prompts[-2])

    def test_chapters_keep_every_piece(self):
        ps = [("u", 1, [0] * 8)] * 7
        for raw in ([{"first": 3, "title": "a", "goal": ""}], [{"first": 99, "title": "a", "goal": ""}, {"first": -4, "title": "b", "goal": ""}, {"first": 4, "title": "c", "goal": ""}]):
            self.assertEqual(sum(len(c["pieces"]) for c in lesson.chapters(raw, ps)), 7)

    def test_lesson_on_the_screen(self):
        self.tour()
        r = self.reader(h=50, w=160)
        show = lambda: "\n".join(r.win.text())
        self.press(r, "t\n4\n")
        self.assertIn("big picture", show())
        self.press(r, " ")
        self.assertIn("x → y", show())
        self.press(r, " ")
        self.assertIn("a → b", show())
        self.press(r, " ")
        self.assertIn("→ Into run", show())
        self.press(r, " ")
        first = r.y
        self.assertIn("words", show())
        self.assertIn("└─┘", show())
        self.assertNotIn("because", show())
        for k in ("x", "x", "j", "G", "gg", "]", "gt", "/helper\n"):          # the lesson stays, whatever the cursor does
            self.press(r, k)
            self.assertIn("because" if r.more else "words", show(), k)
        self.press(r, " ")
        self.assertEqual((r.f.rel.rsplit("/", 1)[-1], r.y), ("a.py", first))
        here = r.step
        self.press(r, "s")
        self.assertIn("words", show())
        self.press(r, "sx")
        self.assertIn("because", show())
        self.press(r, " ")
        self.assertEqual(r.step, here + 1)
        self.assertIn("→ Into Tool.__init__", show())
        self.assertIn("═══▶", show())
        self.assertIn("a.py line 15 ━━ calls ━━▶", show())
        self.assertNotIn("because", show())
        self.press(r, "c\n")
        self.press(r, "f")
        self.press(r, "f")
        r.go(self.p.modules["pk.b"], self.p.units["pk.b:helper"].start + 1)
        self.press(r, ".")
        self.assertEqual(r.tour["steps"][r.step]["unit"], "pk.b:helper")
        self.press(r, "T")
        self.assertIsNone(r.lesson())

    def test_the_way_between_steps(self):
        """Every line of the path is a step's own, or in a stop that says so; passed lines have their reason."""
        f = os.path.join(self.d, "src/pk/way.py")
        with open(f, "w") as g:
            g.write("def g(i):\n    if i > 5:\n        return 0\n    return i\n\n\ndef f(n):\n    s = 0\n    if n < 0:\n        s = 1\n        s = 2\n    for i in range(n):\n        s += g(i)\n    t = g(9)\n    return s\n\n\nf(4)\n")
        self.p = Project(self.d)
        real, llm.ask_json, self.prompts, self.skip = llm.ask_json, self.ask, [], 0
        try:
            t, _ = lesson.make_tour(self.p, self.n, "q", ["pk.way:f"], run=f"python3 {f}")
        finally:
            llm.ask_json = real
        way = [(s["head"] if s["kind"] == "move" else self.p.units[s["unit"]].start + s["line"]) for s in t["steps"] if s["kind"] in ("move", "line")]
        self.assertEqual(way, ["→ Into f", 8, 9, 12, 13, "→ Into g", 2, 4, "← Back in f", "↻ The loop goes round 3 more times", 14, "→ Into g", "↻ 1 line that you know runs again", 3, "← Back in f", 15])
        at = {self.p.units[s["unit"]].start + s["line"]: s for s in t["steps"] if s["kind"] == "line"}
        self.assertEqual(at[12]["passed"], [[3, 4, "`n < 0` was false"]])
        back = next(s for s in t["steps"] if s["head"] == "← Back in f")
        self.assertEqual([v[0] for v in back["values"]], ["g gave back", "s"])
        self.assertEqual(t["idle"]["pk.way:f"], [3, 4])
        for s in t["steps"]:
            for l in s["pic"]:
                self.assertLessEqual(len(l), 62)
        r = lesson.Run(self.p, lesson.record(self.p, ["pk.way:f"], f"python3 {f}"))         # a tour that leaves lines out says so
        r.real = True
        some = [s for s in t["steps"][1:] if s["kind"] != "line" or s["unit"] == "pk.way:f" and self.p.units[s["unit"]].start + s["line"] in (8, 15)]
        steps, _ = lesson.route.follow(self.p, r, r.path, some)
        self.assertEqual([s["head"] for s in steps if s["kind"] == "move"], ["→ Into f", "⋯ 21 lines that this tour leaves out"])

    def test_a_function_inside_another_has_its_own_name(self):
        f = os.path.join(self.d, "src/pk/inner.py")
        with open(f, "w") as g:
            g.write("def f(n):\n    def add(i):\n        return i + n\n    return add(1)\n\n\nf(4)\n")
        self.p = Project(self.d)
        r = lesson.Run(self.p, lesson.record(self.p, ["pk.inner:f"], f"python3 {f}"))
        r.real = True
        steps = [{"unit": "pk.inner:f", "line": l, "end": l, "kind": "line", "chapter": 0, "head": str(l)} for l in (1, 3, 2)]
        self.assertEqual([s["head"] for s in lesson.route.follow(self.p, r, r.path, steps)[0]], ["→ Into f", "1", "3", "→ Into add", "2"])

    def test_older_tours_are_out_of_the_way(self):
        self.n.add_tour({"title": "Before", "question": "q", "intro": "i", "steps": [{"unit": "pk.a:run", "line": 5, "head": "first", "text": "x", "data": "d1"}]})
        self.tour()
        r = self.reader()
        self.press(r, "t\n\n")
        self.assertEqual(r.tour["title"], "Course")
        self.press(r, "tolder\n\n")
        self.assertEqual(r.tour["title"], "Before")

    def test_every_step_in_every_size(self):
        t, _ = self.tour()
        for h, w in ((3, 20), (7, 52), (24, 80), (60, 220)):
            for level in "1234":
                r = self.reader(h=h, w=w)
                self.press(r, f"t\n{level}\n")
                self.assertEqual(r.level(), int(level))
                for _ in range(400):
                    if r.step == r.stops()[-1]:
                        break
                    self.press(r, " ")
                self.assertEqual(r.step, r.stops()[-1])
                for _ in range(400):
                    self.press(r, "\x7f")
                self.assertEqual(r.step, 0)

    def test_depths(self):
        t, _ = self.tour()
        r = self.reader(h=50, w=160)
        strip = lambda: [l.rstrip() for l in r.win.text()[50 - 7:50 - 2]]
        self.press(r, "t\n1\n")
        self.assertEqual([len(r.stops(n)) for n in (1, 2, 3, 4)], [2, 4, 6, len(t["steps"])])
        for n in (1, 2, 3):
            self.assertLessEqual(set(r.stops(n)), set(r.stops(n + 1)))
        self.press(r, " ")
        self.assertTrue(strip()[0].startswith("┏━ ▂ Big picture ━"))
        self.assertRegex(strip()[1], r"^┃ Part 1/1 +┃   \+   │ 2 chapters +│ +│ 2 key lines +│ +│ \d+ steps +│$")
        self.assertRegex(strip()[2], r"^┃ All of it +┃ ━━━━▶ │ One ")
        self.press(r, "+")                                                      # into the part
        self.assertEqual((r.level(), t["steps"][r.step]["head"]), (2, "One"))
        self.assertIn("At its end", "\n".join(r.win.text()))
        self.assertRegex(strip()[1], r"^│ Part 1/1 +│   -   ┃ Chapter 1/2 +┃   \+   │ 1 key line ")
        self.assertRegex(strip()[2], r"^│ All of it +│ ◀━━━━ ┃ One +┃ ━━━━▶ │ ")
        self.press(r, "+")
        self.assertEqual((r.level(), t["steps"][r.step].get("key")), (3, True))
        self.assertIn("later ━━▶", "\n".join(r.win.text()))
        key = r.step
        self.press(r, "+")                                                      # what leads to that line
        self.assertEqual((r.level(), t["steps"][r.step]["head"]), (4, "→ Into run"))
        self.assertRegex(strip()[1], r"│ Key line 1/1 +│   -   ┃ Step 1/\d+ +┃$")
        self.press(r, " +")
        self.assertIn("no more detail", r.msg)
        here = r.step
        self.press(r, "-")
        self.assertEqual((r.level(), r.step), (3, key))
        self.press(r, "+")                                                      # back to where - came from
        self.assertEqual((r.level(), r.step), (4, here))
        self.press(r, "----")
        self.assertEqual((r.level(), t["steps"][r.step]["kind"]), (1, "part"))
        self.assertEqual(ui.config()["depth"], 1)
        u = self.p.units["pk.b:helper"]
        r.go(u.file, u.start + 1)
        self.press(r, ".")                                                      # a line that only the deepest level explains
        self.assertEqual((r.level(), t["steps"][r.step]["unit"]), (4, "pk.b:helper"))

    def test_the_levels_everywhere(self):
        """At every step of every level: - and + move one frame, to a step of that level; - and then + come back; one frame is bright."""
        t, _ = self.tour()
        for parts, key in ((True, True), (False, True), (True, False), (False, False)):
            steps = [{k: v for k, v in s.items() if key or k != "key"} for s in t["steps"] if parts or s["kind"] != "part"]
            for h, w in ((50, 160), (34, 80), (20, 60)):
                r = self.reader(h=h, w=w)
                r.tour = dict(t, steps=steps)
                all = r.depths()
                for level in all:
                    for i in list(r.stops(level)):
                        for d in (1, -1):
                            r.cfg["depth"], r.step = level, i
                            r.at_step()
                            r.draw()
                            rows = r.ladder()
                            self.assertEqual([n for n, *_, on in rows if on], [level])
                            self.assertEqual([k for _, k, *_ in rows], ["-" if all.index(n) == all.index(level) - 1 else "+" if all.index(n) == all.index(level) + 1 else "" for n in all])
                            r.deeper(d)
                            if 0 <= all.index(level) + d < len(all):
                                self.assertEqual(r.level(), all[all.index(level) + d])
                                self.assertIn(r.step, r.stops())
                                if d < 0:
                                    self.assertLessEqual(r.tour["steps"][r.step]["chapter"], r.tour["steps"][i]["chapter"])
                                    r.deeper(1)
                                    self.assertEqual((r.level(), r.step), (level, i))
                            else:
                                self.assertEqual((r.level(), r.step), (level, i))

    def test_keys_are_always_shown(self):
        self.tour()
        for h, w in ((12, 60), (40, 100), (46, 172)):
            r = self.reader(h=h, w=w)
            last = lambda: r.win.text()[-1]
            seen = []
            second, r.second = r.second, lambda *k: (seen.append((second(*k), last())), seen[-1][0])[1]
            r.draw()
            self.assertIn("] [ block", last())
            self.assertIn("? all keys", last())
            r.msg = "a message"
            r.draw()                            # a message does not hide them
            self.assertIn("a message", r.win.text()[-2])
            self.assertIn("? all keys", last())
            self.press(r, "mu")
            self.assertIn("x to fix", seen[-1][1])
            for keys, there in (("t\n4\n", "Space "), ("  ", "- less"), ("G", "Space back to the step"), ("T", "] [ block")):
                self.press(r, keys)
                self.assertIn(there, last(), keys)
                self.assertIn("? all keys", last())

    def test_help_has_every_key(self):
        self.tour()
        pages = []
        for h, w in ((60, 60), (40, 120), (30, 172), (12, 60)):
            r = self.reader(h=h, w=w)
            self.press(r, "t\n1\n")
            erase = r.win.erase
            r.win.erase = lambda: (pages.append("\n".join(r.win.text())), erase())[1]
            r.win.keys = list("j" * 100 + "x")
            pages.clear()
            r.help()
            pages.append("\n".join(r.win.text()))
            self.assertIn("ON A TOUR   (you are here)", pages[1])
            got = "\n".join(pages)
            for _, name, keys in ui.KEYS:
                self.assertIn(name, got)
                for k, what in keys:
                    self.assertIn(f" {k:15s} {what[:20]}", got)

    def test_nothing_is_cut_off(self):
        for room in (12, 20, 33, 60, 200):
            for l in ("", "x", "    y = f(" + ", ".join(f"argument_{i}" for i in range(30)) + ")", "        " + "z" * 150, " " * 40 + "deep = 1  # " + "word " * 20):
                rows, move = ui.folds(l, room)
                self.assertEqual("".join(l[a:b] for a, b in rows), l.rstrip())
                for k, (a, b) in enumerate(rows):
                    self.assertLessEqual(len(l[a:b].rstrip()) + (move if k else 0), room)
        f = os.path.join(self.d, "src/pk/long.py")
        words = [f"name_{i}" for i in range(40)]
        with open(f, "w") as g:
            g.write("def g(*a):\n    return len(a)\n\n\ndef f(n):\n" + "".join(f"    {q} = {i}\n" for i, q in enumerate(words)) + "    s = g(" + ", ".join(words) + ")\n    return s\n\n\nf(4)\n")
        self.p = Project(self.d)
        real, llm.ask_json, self.prompts, self.skip = llm.ask_json, self.ask, [], 0
        try:
            t, _ = lesson.make_tour(self.p, self.n, "q", ["pk.long:f"], run=f"python3 {f}")
        finally:
            llm.ask_json = real
        for w, there in ((60, False), (72, True), (100, True), (160, True)):              # a diagram stands below the text before it gives way to the values
            r = self.reader(h=60, w=w)
            self.press(r, "t\n4\n  ")
            self.assertEqual(r.tour["steps"][r.step]["kind"], "chapter")
            r.tour["steps"][r.step]["pic"] = ["█" * 62]
            r.draw()
            self.assertEqual("█" * 62 in "\n".join(r.win.text()), there, w)
        for h, w in ((40, 90), (40, 130), (60, 200)):
            r = self.reader(h=h, w=w)
            self.press(r, "t\n4\n")
            for _ in range(300):
                s = t["steps"][r.step]
                if s["kind"] == "line" and self.p.units[s["unit"]].start + s["line"] == 46:
                    break
                self.press(r, " ")
            top = "\n".join(r.win.text()[1:1 + r.rows()])
            for q in words:
                self.assertIn(q, top)
            self.press(r, " ")
            self.assertIn("→ Into g", "\n".join(r.win.text()))
            got = "\n".join(r.win.text()[1 + r.rows():h - r.strip() - 2])
            while r.below:
                self.press(r, " ")
                got += "\n".join(r.win.text()[1 + r.rows():h - r.strip() - 2])
            for q in words:
                self.assertIn(q, got)

    def test_pictures_fit(self):
        vals = [{"kind": "array", "type": "float64", "shape": [n], "min": 0.0, "max": 1e-9, "sum": 1.0, "at": list(range(min(n, 40))), "vals": [1e-9 * i for i in range(min(n, 40))]} for n in (1, 3, 8, 9, 40, 5000)]
        vals += [{"kind": "array", "type": "bool", "shape": [3], "min": False, "max": True, "sum": 1.0, "at": [0, 1, 2], "vals": [True, False, False]}, {"kind": "array", "type": "float32", "shape": [0]},
                 {"kind": "array", "type": "float64", "shape": [2], "min": "nan", "max": "nan", "sum": "nan", "at": [0, 1], "vals": ["nan", 1.0]},
                 {"kind": "array", "type": "float32", "shape": [9, 30], "min": -1.0, "max": 1.0, "sum": 0.0, "at": list(range(30)), "rows": [[0.5, "nan"] * 15] * 8},
                 {"kind": "list", "type": "list", "n": 2, "nums": [1, 2]}, {"kind": "dict", "n": 9, "items": [["a", {"kind": "number", "text": "1.5"}]]}, {"kind": "text", "text": "'x'"}]
        row = lambda *q: {"kind": "array", "type": "float32", "shape": [1, len(q)], "min": 0, "max": 1, "at": list(range(len(q))), "vals": list(q)}
        self.assertIn("▲1", pic.draw("o", row(0.0, 5.0, 1.0), 60, row(0.0, 2.0, 1.0))[-1])
        self.assertNotIn("▲", "".join(pic.draw("o", row(1.0, 5.0), 60, row(0.0, 2.0))))
        for v in vals:
            for w in (20, 60, 100):
                for l in pic.draw("name", v, w, {"kind": "number", "text": "1"}):
                    self.assertLessEqual(len(l), w)
                self.assertTrue(pic.short(v))


if __name__ == "__main__":
    unittest.main()
