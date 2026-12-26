#!/usr/bin/env python3
"""python3 test_gloss.py: the parser, the storage, and the reader in a made-up terminal. Claude is not asked."""
import json
import os
import shutil
import sys
import tempfile
import textwrap
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glosslib import flow, ledger, lesson, llm, pic, ui  # noqa: E402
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
    """v: where numbers come from, and the comparison with a second calculation."""

    def write(self, **more):
        at = ["src/pk/a.py", self.line("src/pk/a.py", "t = T(x)"), "t = T(x)"]
        ok = {"kind": "redo", "how": "by hand", "run": "0.25", "redo": "0.25", "n": 1, "diff": 0.0, "limit": 0.0, "ok": True}
        d = {"title": "A run", "stages": [{"name": "Sources"}, {"name": "Calculation"}], "items": [
            {"id": "data", "stage": 0, "name": "The dataset", "kind": "data", "value": "9 rows", "checks": [dict(ok, kind="data")]},
            {"id": "u", "stage": 0, "name": "A random number", "kind": "random", "value": "0.25", "symbol": "u", "of": [["data", ""]]},
            {"id": "p", "stage": 1, "name": "The chances", "kind": "result", "value": "2 chances", "of": [["data", "its shares"]], "values": [0.5, 0.5], "shape": [2],
             "chart": {"head": ["the network", "FLUKA: 9 decays"], "rows": [["a rather long name of a class", 0.5, 0.4, 0.1, True], ["b", 0.5, 0.6, 0.1, False]]}},
            {"id": "y", "stage": 1, "name": "The result", "kind": "result", "value": "3", "symbol": "y", "unit": "cm", "math": ["y = f(u, p) with a formula that is quite long, so that it has to go on in the next row of a narrow window"], "put": ["f(0.25) = 3"],
             "of": [["u", "picks"], ["p", "added up"]], "at": at, "checks": [dict(ok, **more)], "chart": {"ruler": [["a", 0, 0.5], ["b", 0.5, 1]], "at": 0.25}},
            {"id": "e", "stage": 1, "name": "An energy", "kind": "result", "value": "2 MeV", "of": [["y", "y"]], "chart": {"hist": [0, 1, 5, 2, 0], "from": 0, "to": 5, "at": 2.5, "axis": "E", "head": "FLUKA: 8 particles"}}]}
        os.makedirs(os.path.join(self.d, ".gloss"), exist_ok=True)
        with open(ledger.path(self.p), "w") as f:
            json.dump(d, f)

    def line(self, rel, text):
        return next(n for n, l in enumerate(next(f for f in self.p.files if f.rel == rel).lines, 1) if text in l)

    def test_the_way_through_the_numbers(self):
        r = self.reader(h=44, w=160)
        self.press(r, "v")
        self.assertIn("no numbers", r.msg)
        self.write()
        name = lambda: r.numbers["items"][r.number]["id"]
        self.press(r, "vv")
        self.assertEqual(name(), "y")                                           # what the function under the cursor computes
        self.press(r, "v[[v")
        for keys, to in (("j", "u"), ("k", "data"), (" ", "p"), ("[", "data"), (" jj", "e"), ("1", "y"), ("1", "u"), ("\x7f", "y"), ("2", "p"), ("u", "y"), ("9", "y"), ("!", "y")):
            self.press(r, "v" + keys + "v")
            self.assertEqual(name(), to, keys)
        self.press(r, "v\n")                                                    # to the line of code, and back
        self.assertEqual((r.f.rel, r.line), ("src/pk/a.py", self.line("src/pk/a.py", "t = T(x)")))
        self.assertIn("computes: The result", r.msg)
        self.press(r, "v[[vjkjjkk")
        self.press(r, "vv")
        self.assertEqual(name(), "data")                                        # the cursor is where it was: the number too
        self.press(r, "jjkvv")
        self.assertEqual(name(), "y")

    def test_every_card_fits(self):
        """Nothing is cut in any window, and what matters is on it."""
        self.write(ok=False, redo="0.75", diff=0.5)
        d = ledger.load(self.p)
        for w in (40, 58, 74, 100, 130):
            for i in d["items"]:
                for row in ledger.table(i, w) if i.get("values") else []:
                    self.assertLessEqual(len("".join(q for _, q in row).rstrip()), w)
                rows = ledger.card(d, i, w)
                text = "\n".join("".join(t for _, t in row) for row in rows)
                self.assertLessEqual(max(len(l.rstrip()) for l in text.split("\n")), w, (w, i["id"], text))
                flat = " ".join(text.replace("┃", " ").replace("│", " ").split())
                for q in [i["name"], i["value"]] + i["put"]:
                    self.assertIn(q, flat, (w, text))
                if i["id"] == "y":
                    for q in ("✗ redone", "0.25", "0.75", "largest difference 5.0e-01", "u = 0.25 → a", "next row of a narrow window", "goes into: An energy"):
                        self.assertIn(q, flat, (w, text))
                if i["id"] == "p":
                    self.assertIn("0.4000 ± 0.1000", flat)
        self.assertEqual([ledger.verdict(i) for i in d["items"]], ["✓", "", "", "✗", ""])
        right, off = {"kind": "redo", "ok": True}, {"kind": "fluka", "ok": False}
        self.assertEqual([ledger.verdict({"checks": c}) for c in ([right, off], [off, dict(right, ok=False)], [right])], ["!", "✗", "✓"])

    def test_the_numbers_stand_in_the_code(self):
        """The function with what each line gave, the formula under the line that does it, and never a value from later."""
        self.write()
        with open(ledger.path(self.p)) as f:
            d = json.load(f)
        a, first = "src/pk/a.py", self.line("src/pk/a.py", "def run(x):")
        t, h = self.line(a, "t = T(x)"), self.line(a, "return t.work(LIMIT)")
        d["calls"] = [{"fn": "main", "file": a, "from": 1, "by": None, "line": 1}, {"fn": "A.run", "file": a, "from": first, "by": 0, "line": 1}]
        d["events"] = [[1, 2, 1, t, [["x", "0.25"]], [["t", "77.5"]]], [3, 4, 1, t + 1, [], [["q", "88.5"]]], [5, 6, 1, h, [["LIMIT", "3"]], [["returns", "99.5"]]]]
        y, e = d["items"][3], d["items"][4]
        y.update(runs=[0], code=[["u", "x", "0.25"]], made=[a, self.line(a, "def lonely():"), "def lonely():"])
        e.update(runs=[2], begin=True, at=[a, h, "return t.work(LIMIT)"])
        with open(ledger.path(self.p), "w") as f:
            json.dump(d, f)
        r = self.reader(h=44, w=160)

        def page(keys):
            """What the view shows after these keys."""
            seen = []
            r.win.refresh = lambda: seen.append("\n".join(r.win.text()))
            self.press(r, "v" + keys + "v")
            return [q for q in seen if q.startswith(" A run")][-1]
        text = page("/The result\n")
        for q in ("main ▸ run", "t = T(x)", "t = 77.5", "x = 0.25", "f(0.25) = 3", "✓ redone: the same", "goes into: An energy", "return t.work(LIMIT)"):
            self.assertIn(q, text)
        self.assertNotIn("88.5", text)                                          # the line below has not run yet
        self.assertLess(text.index("t = T(x)"), text.index("f(0.25) = 3"))      # the formula is under its line
        self.assertLess(text.index("f(0.25) = 3"), text.index("helper(x)"))
        text = page("/An energy\n")
        self.assertIn("q = 88.5", text)
        self.assertIn("LIMIT = 3", text)
        self.assertNotIn("99.5", text)                                          # shown before the line has run
        text = page("/The result\no")
        self.assertIn("def lonely():", text)
        self.assertIn("This is where the training made it", text)
        text = page("/The result\nm")
        self.assertIn("goes into: An energy", text)
        self.assertNotIn("t = 77.5", text)
        self.assertIn("t = 77.5", page("m"))
        got = ledger.load(self.p)
        spans = r.data(r.f)["spans"]
        for w in (44, 60, 90, 130, 170):
            for i in got["items"]:
                for made in (False, True) if i["made"] else (False,):
                    if flow.place(got, i, made):
                        for row in flow.page(got, i, r.f, spans, w, made)[0]:
                            self.assertLessEqual(len("".join(q for _, q in row).rstrip()), w, (w, i["id"]))
        for h_, w_ in ((14, 50), (24, 80), (50, 170)):
            r = self.reader(h=h_, w=w_)
            self.press(r, "v[[jjjjJJKKlxmxolv")

    def test_old_code_and_poor_files(self):
        self.write()
        r = self.reader(h=44, w=160)
        with open(ledger.path(self.p)) as f:
            d = json.load(f)
        d["items"][3]["at"][2] = "t = other(x)"
        d["items"].append({"id": "bare", "of": [["nobody", ""]]})
        with open(ledger.path(self.p), "w") as f:
            json.dump(d, f)
        got = ledger.load(self.p)
        self.assertEqual([(i["id"], i["of"]) for i in got["items"]][2], ("bare", []))
        for keys, to in (("[[jjxj?qkv", "bare"), ("[jjjjjv", "e")):
            self.press(r, "v" + keys)
            self.assertEqual(r.numbers["items"][r.number]["id"], to)
        for text in ("[]", "{", '{"items": 3}'):
            with open(ledger.path(self.p), "w") as f:
                f.write(text)
            os.utime(ledger.path(self.p), (1, len(text)))
            self.assertIsNone(ledger.load(self.p))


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
