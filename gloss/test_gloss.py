#!/usr/bin/env python3
"""python3 test_gloss.py: the parser, the storage, and the reader in a made-up terminal. Claude is not asked."""
import os
import shutil
import sys
import tempfile
import textwrap
import unittest

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glosslib import llm, ui  # noqa: E402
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


class Reader(Base):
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
        r.back = []
        return r

    def press(self, r, keys):
        r.win.keys = list(keys)
        while r.win.keys:
            k = r.key()
            r.act(k, 1, False)
            r.draw()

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
                      "J", "K", "f", "s", "<", ">", "i", "U", "mu", "mm", "A", "gr\x1b", "gd\x1b", "p\x1b", "o\x1b", "e\x1b", "t\x1b", "Hq", "/run\n", "q", ":3\n", ":e b.py\n", ":nonsense\n", "mxbad\n"]:
                self.press(r, k)

    def test_follow_and_back(self):
        r = self.reader()
        r.go(r.f, next(i for i, l in enumerate(r.f.lines, 1) if "t = T(x)" in l), 8)
        self.press(r, "\n")
        self.assertEqual((r.f.module, r.unit.name), ("pk.b", "Tool.__init__"))
        self.press(r, "\x0f")
        self.assertIn("t = T(x)", r.f.lines[r.y])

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
            self.press(r, "?why\n")
            r.ask["q"].join()
            r.settle()
            r.draw()
            self.assertIn("Because.", "\n".join(r.win.text()))
            self.assertEqual(self.n.asked(r.unit)[0]["question"], "why")
            self.press(r, "?and\n")
            self.assertEqual(r.ask["q"].prompt, "and")
        finally:
            llm.Question, llm.available = real, there


if __name__ == "__main__":
    unittest.main()
