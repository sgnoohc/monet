"""The reader: code on one side, its explanation level with it on the other. Curses only."""
import curses
import json
import locale
import os
import re
import textwrap
import threading
import time

from . import ledger, lesson, llm, pic, route, style
from .style import STYLES as S

CONFIG = os.path.expanduser("~/.config/gloss.json")
LANE = 6                                        # columns of the arrows beside the code
LEVELS = {1: ("Big picture", "the stages of the run, in everyday words"), 2: ("Chapters", "what each piece of the code achieves"), 3: ("Key lines", "the lines that do the work"),
          4: ("Every line", "all of it, with every way in, out and around")}
FILL = {1: "▂", 2: "▄", 3: "▆", 4: "█"}         # how much detail a level has
NAMES = {1: "Part", 2: "Chapter", 3: "Key line", 4: "Step"}
WORD = re.compile(r"\w+|[^\w\s]+")
KEYS = [
    ("tour", "ON A TOUR", [("Space", "next stop"), ("Backspace", "the stop before"), ("+", "more detail, at the same place"), ("-", "less detail"), ("x", "more about this step: values, why, new words, a question"), ("c", "chapters: go to one"),
                           (".", "the step that explains the cursor's line"), ("s", "the box beside the code, or under it"), ("f", "the data at every step; again: back"), ("T", "leave the tour; again: come back to it"), ("t", "all tours; a new one")]),
    ("", "THE NUMBERS", [("v", "where every number comes from: random, FLUKA, weights or computed; the formula, and a second calculation to compare")]),
    ("ask", "ASK CLAUDE", [("a", "ask about the block that you are in; again: ask further"), ("A", "earlier questions about it"), ("J K", "scroll the answer"), ("Ctrl-c", "stop an answer"), ("q", "back to the explanation"), ("E", "explain this function (again)")]),
    ("hits", "FIND", [("/", "search in this file"), ("S", "a word in all code and explanations; again: the list"), ("n N", "next, previous hit"), ("* #", "the word here: next, previous"), ("g*", "the word here, in all files"), ("Esc", "done with the search"),
                      (", Space", "highlighting off; n: on again"), ("p", "any function, by name"), ("o", "functions of this file"), ("e", "files, with your progress")]),
    ("read", "FOLLOW THE CODE", [("gd  Enter", "into the function under the cursor"), (") (", "next, previous call that can be followed"), ("gr", "who calls this function"), ("Ctrl-o  Tab", "back, forward"), ("''", "where you were (twice ')"),
                                 ("i", "what the name under the cursor is"), ("f", "the data on the way here; again: back")]),
    ("", "MOVE", [("j k h l  w b", "as in vim, with counts"), ("0 $", "start, end of the line"), ("Ctrl-d  Ctrl-u", "half a page"), ("Ctrl-f  Ctrl-b", "a page"), ("gg G 12G  M L", "start, end, line 12, screen"), ("zz zt zb", "put the line there"),
                  ("] [", "next, previous block"), ("} {", "next, previous function"), ("gt gT", "next, previous file"), ("Ctrl-^", "the file before this one")]),
    ("", "REVIEW", [("mu", "block understood, on to the next"), ("mx", "to fix, with a remark"), ("mm", "clear the mark"), ("U", "next block that you have not marked")]),
    ("", "LOOK AND LEAVE", [("s", "swap the sides (not on a tour)"), ("< >", "narrower, wider explanation"), ("J K", "scroll the explanation"), (":12", "go to line 12"), (":set nonu", "no line numbers"), (":q", "quit"), ("?  H", "these keys")]),
]
LIST = [("list", "IN A LIST", [("letters", "narrow the list"), ("a number", "the item with that number"), ("↑ ↓", "move, also Ctrl-p Ctrl-n"), ("PgUp PgDn", "a page"), ("Ctrl-u", "clear what you typed"), ("Enter", "take it"), ("Esc", "back, nothing changes")])]


def config():
    c = {"side": "left", "notes": 0.48, "numbers": True, "leader": ","}
    try:
        with open(CONFIG) as f:
            c.update(json.load(f))
    except (OSError, ValueError):
        pass
    return c


def pattern(t):
    """What someone typed, as a regular expression; case counts only if it has capitals."""
    flags = 0 if t.lower() != t else re.I
    try:
        return re.compile(t, flags)
    except re.error:
        return re.compile(re.escape(t), flags)


def wrap(text, width, indent="", first=None):
    out = []
    for para in str(text).split("\n"):
        first_ = indent if first is None or out else first
        out += textwrap.wrap(para, max(width, 8), initial_indent=first_, subsequent_indent=indent, break_long_words=True, break_on_hyphens=False) or [""]
    return out


def folds(text, room):
    """Where a line of code is cut to fit into `room` columns: ([(from, to)], columns by which the later rows are moved in)."""
    text = text.rstrip()
    lead = len(text) - len(text.lstrip())
    move = min(lead + 4, max(room // 3, 0))
    out, a = [], 0
    while len(text) - a > (room - (move if out else 0)):
        n = max(room - (move if out else 0), 8)
        b = text.rfind(" ", a + max(n // 2, lead + 1 if not out else 0), a + n + 1) + 1
        b = b if b > a else a + n
        out.append((a, b))
        a = b
    return out + [(a, len(text))], move


class Screen:
    """Drawing that never fails at the window's edge."""

    def __init__(self, win):
        self.w = win

    def put(self, y, x, text, attr=0, width=None):
        h, w = self.w.getmaxyx()
        if 0 <= y < h and 0 <= x < w:
            n = min(w - x, len(text) if width is None else width)
            try:
                self.w.addnstr(y, x, text.replace("\t", " ").ljust(n) if width is not None else text.replace("\t", " "), max(n, 0), attr)
            except curses.error:                # the last cell of the window
                pass


class Reader:
    def __init__(self, win, p, notes, model):
        self.win, self.scr, self.p, self.notes, self.model, self.cfg = win, Screen(win), p, notes, model, config()
        self.f = next((f for f in p.files if f.lines), p.files[0])
        self.y = self.x = self.top = self.left = 0
        self.back, self.fwd, self.mark = [], [], None
        self.scroll, self.pane = 0, "note"      # note | flow | ask
        self.tour, self.step = None, 0
        self.left_from = None                   # where the last - came from, and where it went: ((level, step), (level, step))
        self.shown = None                       # (tour, {level: its steps}, levels)
        self.more, self.below, self.fits = False, 0, 1      # the tour's box shows what it keeps back; rows that do not fit in it; rows that do
        self.ask, self.ask_at = None, None      # the running or shown conversation: {"q": Question or None, "log": [(question, answer)], ...}
        self.msg, self.pattern, self.work = "", "", {}
        self.way = 1                            # the direction of n
        self.lit = True                         # hits are highlighted (vim: hlsearch; leader Space turns it off until the next search)
        self.hits, self.hit, self.typed = [], 0, ""       # of a search in the whole project: [(file, line, column, where, text)]
        self.cache = {}
        self.panel = 0                          # columns that the list of files takes at the left while it is open
        self.born = self.age()
        self.places, self.other = {}, None      # where each file was left: {path: (y, x, top)}; the file before this one

    # ------------------------------------------------------------------------------------------------------------ position
    @property
    def line(self):
        return self.y + 1

    @property
    def unit(self):
        return self.f.unit_at(self.line)

    def data(self, f=None):
        """Highlighting, blocks and links of a file; blocks again whenever the notes change."""
        f = f or self.f
        d = self.cache.get(f.rel)
        if d is None:
            links = {}
            for u in f.units:
                for c in u.calls:
                    links.setdefault(c.line, []).append(c)
            d = self.cache[f.rel] = {"spans": style.spans(f.text.expandtabs(4), len(f.lines)), "links": links, "blocks": self.notes.blocks(f)}
        return d

    def block(self, line=None):
        """(first, last, unit, number, block) at a line."""
        line, best = line or self.line, None
        for b in self.data()["blocks"]:
            if b[0] <= line:
                best = b
        return best or (self.data()["blocks"][0] if self.data()["blocks"] else None)

    def go(self, f, line, col=None, keep=True):
        if keep:
            self.back = (self.back + [(self.f, self.y, self.x)])[-200:]
            self.fwd = []
        far = f is not self.f or abs(line - self.line) > self.rows() // 2
        if f is not self.f:
            self.places[self.f.rel], self.other = (self.y, self.x, self.top), self.f
        self.f, self.y = f, max(0, min(line - 1, len(f.lines) - 1))
        text = f.lines[self.y] if f.lines else ""
        self.x = len(text) - len(text.lstrip()) if col is None else col
        if self.pane != "note" or not self.tour:            # the tour's text does not move with the cursor
            self.scroll = 0
        if far:
            self.top = max(0, self.y - self.rows() // 4)

    def show(self, f):
        """Put a file on the screen where it was left, without a trace in the way back."""
        self.f, self.scroll = f, 0
        self.y, self.x, self.top = self.places.get(f.rel, (0, 0, 0))

    def open(self, f):
        """Go to a file, to the place where it was left."""
        if f is not self.f:
            self.go(f, 1)
            self.show(f)

    def next_file(self, d):
        fs = [f for f in self.p.files if f.lines or f is self.f]
        i = fs.index(self.f) + d
        self.open(fs[i % len(fs)])
        self.msg = f"file {i % len(fs) + 1} of {len(fs)}" + ("" if 0 <= i < len(fs) else ", around the end")

    def goto(self, id, line=None):
        u = self.p.units[id]
        if line is None:                        # the def line, below decorators and comments
            line = next((u.start + i for i, l in enumerate(u.lines) if re.match(r"\s*(async\s+)?(def|class)\s", l)), u.start)
        self.go(u.file, line)

    def jump(self, a, b):
        if a:
            b.append((self.f, self.y, self.x))
            f, y, x = a.pop()
            self.go(f, y + 1, x, keep=False)
        else:
            self.msg = "no further place"

    # ------------------------------------------------------------------------------------------------------------- drawing
    def size(self):
        return self.win.getmaxyx()

    def rows(self):
        """Rows of code. A tour takes the lower part of the window for its box."""
        n = max(self.size()[0] - 1 - self.strip() - self.foot(), 1)
        return max(8, min(20, n * 2 // 5)) if self.under() else n

    def columns(self):
        """x and width of the code, x and width of the notes, x of the line between them"""
        a = self.panel
        w = self.size()[1] - a
        n = max(20, min(int(w * self.cfg["notes"]), w - 24))
        if self.under():
            return a, w, a, w, None
        if self.boxed():                        # room for its pictures, as long as some code stays
            n = max(n, min(lesson.PIC + 4, w - 32))
        c = w - n - 3
        return (a, c, a + c + 3, n, a + c + 1) if self.cfg["side"] == "left" else (a + n + 3, c, a, n, a + n + 1)

    def draw(self, over=None):
        """The whole window; over() draws on top of it."""
        self.win.erase()
        h, w = self.size()
        if h < 6 or w < 50:
            self.scr.put(0, 0, "gloss: make the window larger")
            self.win.refresh()
            return
        self.f_lines = len(self.f.lines)
        self.y = max(0, min(self.y, self.f_lines - 1))
        rows = self.rows()
        self.top = max(0, min(max(self.y - rows + 1 + min(3, rows // 4), min(self.top, self.y - min(3, rows // 4))), max(self.f_lines - 1, 0)))
        cx, cw, nx, nw, bar = self.columns()
        self.draw_head(w)
        self.trail()
        cur, at = self.block(), None
        if self.boxed():                        # a tour: long lines go on in the next row
            self.left = 0
            for _ in range(2):                  # what stands beside a line can depend on where the window starts
                while self.top < self.y and self.height(self.top, min(self.y + 2, self.f_lines - 1)) > rows:
                    self.top += 1
                self.trail()
            at = self.draw_folded(cx, cw, rows)
        for r in range(rows):
            i = self.top + r
            here = cur is not None and cur[0] <= i + 1 <= cur[1]
            if bar is not None:
                self.scr.put(r + 1, bar, "┃" if here else "│", S["bar"] if here else S["rule"])
            if i < self.f_lines and not self.boxed():
                self.draw_code(r + 1, cx, cw, i, here)
        self.below = 0
        if self.under():
            self.draw_box(rows + 1, nx, h - 1 - self.strip() - self.foot() - rows, nw)
        elif self.boxed():
            self.draw_box(1, nx, h - 1 - self.strip() - self.foot(), nw)
        else:
            (self.draw_notes if self.pane == "note" else self.draw_flow if self.pane == "flow" else self.draw_ask)(nx, nw, rows, cur)
        if self.strip():
            self.draw_strip(h - self.foot() - self.strip(), w)
        self.draw_foot(h, w)
        if over:
            curses.curs_set(0)
            over()
            self.win.refresh()
            return
        num = self.gutter()
        curses.curs_set(1)
        try:
            self.win.move(*(at or (self.y - self.top + 1, min(cx + num + max(self.x - self.left, 0), cx + cw - 1))))
        except curses.error:
            pass
        self.win.refresh()

    def gutter(self):
        return ((len(str(max(len(self.f.lines), 1))) + 3) if self.cfg["numbers"] else 2) + (LANE if self.boxed() else 0)

    def draw_head(self, w):
        u = self.unit
        lefts, rights = [f" {self.f.rel}  {u.name if u else ''}"], [""]
        if self.tour:
            t, s = self.tour, self.tour["steps"][self.step]
            lefts += [f" {self.f.rel.rsplit('/', 1)[-1]}  {u.name if u else ''}", f" {self.f.rel.rsplit('/', 1)[-1]}"]
            if self.strip():
                rights = [t["title"] + " ", ""]
            elif t["chapters"]:
                see = set(self.stops())
                mine = [i for i, q in enumerate(t["steps"]) if q["kind"] == "line" and q["chapter"] == s["chapter"] and i in see]
                where = f"chapter {s['chapter'] + 1}/{len(t['chapters'])}"
                part = f"part {s['part'] + 1}/{len(t['parts'])}" if s["kind"] == "part" else ""
                step = f"   {'key line' if self.level() == 3 else 'step'} {sum(i <= self.step for i in mine)}/{len(mine)}" if mine and not part else ""
                deep = f"   depth {self.level()}/4" if len(self.depths()) > 1 else ""
                rights = [part + deep + " "] if part else [f"{where}: {t['chapters'][s['chapter']]['title']}{step}{deep} ", f"{where}{step}{deep} ", f"{where}{deep} "]
            else:
                rights = [f"tour: {t['title']}  {self.step + 1}/{len(t['steps'])} ", f"{self.step + 1}/{len(t['steps'])} "]
        left, right = next(((a, b) for a in lefts for b in rights[:1] if len(a) + len(b) + 2 <= w), None) or next(((a, b) for a in lefts for b in rights if len(a) + len(b) + 2 <= w), (lefts[-1], rights[-1]))
        self.scr.put(0, 0, left, S["status"], w)
        if right:
            self.scr.put(0, max(len(left) + 2, w - len(right)), right, S["status"])

    def fold(self, i):
        """The rows of a line on a tour: ([(from, to)], move, rows of what stands beside it, whether that fits behind the last one)."""
        _, cw, _, _, _ = self.columns()
        room = max(cw - self.gutter() - 1, 12)
        got, move = folds(self.f.lines[i], room)
        tag = self.tags.get(i + 1, "")
        used = got[-1][1] - got[-1][0] + (move if len(got) > 1 else 0)
        behind = not tag or used + len(tag) + 3 <= room
        return got, move, [tag] if behind else wrap(tag, room), behind

    def height(self, a, b):
        """Rows that the lines a to b (counted from 0) take on a tour."""
        n = 0
        for i in range(max(a, 0), min(b, len(self.f.lines) - 1) + 1):
            got, _, tag, behind = self.fold(i)
            n += len(got) + (0 if behind else len(tag))
        return n

    def draw_folded(self, x, w, rows):
        """The code on a tour: nothing is cut off at the right. -> the cursor's place"""
        num, r, i, at, y0 = self.gutter(), 0, self.top, None, 1
        while r < rows and i < len(self.f.lines):
            got, move, tag, behind = self.fold(i)
            lane = self.lane.get(i + 1, "")
            goes = "┃" if lane[:1] in ("┏", "┃") else "┊" if lane[:1] == "┊" else ""          # the arrow beside the later rows of the line
            for k, (a, b) in enumerate(got):
                if r >= rows:
                    break
                self.draw_code(r + y0, x, w, i, False, (k, a, b, move if k else 0))
                if k:
                    self.scr.put(r + y0, x + num - LANE, goes, S[self.colour()] | curses.A_BOLD)
                if i == self.y and (a <= self.x < b or k == len(got) - 1):
                    at = r + y0, min(x + num + (move if k else 0) + max(self.x - a, 0), x + w - 1)
                if behind and tag[0] and k == len(got) - 1:
                    self.scr.put(r + y0, x + w - len(tag[0]) - 2, tag[0], S["watch"])
                r += 1
            for l in () if behind else tag:
                if r < rows:
                    self.scr.put(r + y0, x + num - LANE, goes, S[self.colour()] | curses.A_BOLD)
                    self.scr.put(r + y0, x + max(w - len(l) - 2, num), l, S["watch"])
                    r += 1
            i += 1
        return at

    def draw_code(self, y, x, w, i, here, part=None):
        """A line of code; part: (number, from, to, columns moved in) of one row of it."""
        num, d = self.gutter() - (LANE if self.boxed() else 0), self.data()
        text = self.f.lines[i]
        room = w - num
        if part is None:
            self.left = max(0, self.x - room + 4) if i == self.y and self.x >= room - 2 else self.left if self.x >= room - 2 else 0
        start = [b for b in d["blocks"] if b[0] == i + 1]
        m = self.notes.marked(start[0][2], i + 1) if start else None
        sign, st = {"ok": ("✓", "ok"), "fix": ("✗", "fix"), "changed": ("~", "watch")}.get(m["state"], (" ", "dim")) if m else ("·" if start else " ", "dim")
        now = self.lesson()
        on = now is not None and now[0] <= i + 1 <= now[1]
        first = part is None or part[0] == 0
        if self.cfg["numbers"] and first:
            self.scr.put(y, x, f"{i + 1:{num - 3}d}", S["tour"] | curses.A_REVERSE if on else S["title"] if i == self.y else S["lineno"])
        if self.boxed() and first:
            sign, st = ("▶", self.colour()) if on else ("↻", "watch") if i + 1 in self.redo else ("×", "dim") if i + 1 in self.idle else ("•", "dim") if i + 1 in self.known else (" ", "dim")
            self.scr.put(y, x + num, self.lane.get(i + 1, ""), S[self.colour()] | curses.A_BOLD)
        if first:
            self.scr.put(y, x + num - 2, sign, S[st])
        num, room = self.gutter(), w - self.gutter()
        x0, a = x + num, self.left
        if part is not None:
            x0, a, room, text = x0 + part[3], part[1], part[2] - part[1], text[:part[2]]
        if self.boxed() and now and not on and i != self.y and i + 1 not in self.redo:           # a tour: only its lines keep their colours
            self.scr.put(y, x0, text[a:a + room], S["dim"])
            return
        self.scr.put(y, x0, text[a:a + room], S["code"])
        for c, n, s in d["spans"][i] if i < len(d["spans"]) else ():
            b, e = max(c, a), min(c + n, a + room, len(text))
            if e > b:
                self.scr.put(y, x0 + b - a, text[b:e], S[s])
        for c in d["links"].get(i + 1, ()):
            b, e = max(c.col, a), min(c.col + len(c.text), a + room)
            if e > b:
                self.scr.put(y, x0 + b - a, text[b:e], S["link"])
        if self.pattern and self.lit:
            for q in re.finditer(self.pattern, text):
                b, e = max(q.start(), a), min(q.end(), a + room)
                if e > b:
                    self.scr.put(y, x0 + b - a, text[b:e], S["found"])

    # -- the tour, line by line. Its text stays until the next step, wherever the cursor goes
    def lesson(self):
        """(first, last line of the step, first, last line of its piece of code) if the step is in this file, else four zeros; None without a tour."""
        if not self.tour:
            return None
        s = self.tour["steps"][self.step]
        u = self.p.units.get(s["unit"])
        if u is None or u.file is not self.f:
            return 0, 0, 0, 0
        return tuple(min(u.start + s[q], u.end) for q in ("line", "end" if s["kind"] in ("line", "move") else "line", "from", "to"))       # a page about a part: only where it starts

    def depths(self):
        """The levels that this tour has: 1 parts, 2 chapters, 3 key lines, 4 every line."""
        if self.shown is None or self.shown[0] is not self.tour:
            q = self.tour["steps"]
            self.shown = self.tour, {}, [n for n, there in ((1, any(s["kind"] == "part" for s in q)), (2, any(s["kind"] == "chapter" for s in q)), (3, any(s.get("key") for s in q)), (4, True)) if there]
        return self.shown[2]

    def level(self):
        """The one that is on: what was chosen last, or the next deeper one that the tour has."""
        return next((n for n in self.depths() if n >= self.cfg.get("depth", 4)), 4)

    def stops(self, n=None):
        """Numbers of the steps that a level shows. Each level has all steps of the one above it."""
        self.depths()
        n, got = n or self.level(), self.shown[1]
        if n not in got:
            show = lambda s: s["kind"] in ("start", "part") or n >= 2 and s["kind"] == "chapter" or n == 3 and s.get("key") or n == 4
            got[n] = [i for i, s in enumerate(self.tour["steps"]) if show(s)]
        return got[n]

    def last(self):
        """The step that was shown before this one, going forward."""
        return max((i for i in self.stops() if i < self.step), default=None)

    def arrow(self):
        """How the run came to this step: from the line before, or, if the level leaves steps out, from the last one that it shows."""
        t, s, i = self.tour, self.tour["steps"][self.step], self.last()
        if s["kind"] != "line" or i is None or i == self.step - 1 or t.get("idle") is None:
            return s.get("arrow")
        q = t["steps"][i]
        return {"kind": "skip", "unit": q["unit"], "line": q["line"], "steps": self.step - i - 1}

    # The tour as a tree: a part holds chapters, a chapter key lines, a key line the steps that lead to it (the last one also those after it).
    def row(self):
        """What the step on the screen is: 0 the first page, 1 a part, 2 a chapter, 3 a key line, 4 a step."""
        kind = self.tour["steps"][self.step]["kind"]
        return {"start": 0, "part": 1, "chapter": 2}.get(kind, 3 if self.level() == 3 else 4)

    def inside(self, n, i=None):
        """(first, last step) of the part, chapter or key line (n: 1, 2, 3) that a step is in; without its own page."""
        q, i = self.tour["steps"], self.step if i is None else i
        if n == 0:
            return 1, len(q) - 1
        pages = [j for j, s in enumerate(q) if s["kind"] in (("part",) if n == 1 else ("part", "chapter"))]
        a = max((j for j in pages if j <= i), default=0)
        b = min((j for j in pages if j > i), default=len(q)) - 1
        if n < 3:
            return a + 1, b
        keys = [j for j in range(a + 1, b + 1) if q[j].get("key")]
        k = next((j for j in keys if j >= i), keys[-1] if keys else b)
        return max([j for j in keys if j < k], default=a) + 1, b if not keys or k == keys[-1] else k

    def pages(self, n, a, b):
        """The parts, chapters, key lines or steps (n: 1 to 4) from step a to step b."""
        q = self.tour["steps"]
        return [i for i in range(a, b + 1) if (q[i]["kind"] == {1: "part", 2: "chapter"}[n] if n < 3 else q[i].get("key") if n == 3 else q[i]["kind"] in ("line", "move"))]

    def holder(self, n):
        """The part, chapter or key line that the step on the screen is in."""
        a, b = self.inside(n)
        if n < 3:
            return a - 1 if self.tour["steps"][a - 1]["kind"] == {1: "part", 2: "chapter"}[n] else None
        keys = self.pages(3, a, b)
        return keys[0] if keys else None

    def way_in(self):
        """(level, step) that + goes to: always one level deeper; None at the deepest."""
        n = next((n for n in self.depths() if n > self.level()), None)
        if n is None:
            return None
        if self.left_from and self.left_from[0] == (self.level(), self.step):   # - came from there: back again
            return self.left_from[1]
        kind = self.tour["steps"][self.step]["kind"]
        if kind == "start":
            return n, self.step
        see = self.stops(n)
        if kind == "line":                      # the steps that lead to this line
            return n, next(i for i in see if i >= self.inside(3)[0])
        return n, next((i for i in see if i > self.step), self.step)

    def way_out(self):
        """(level, step) that - goes to: always one level up, to what holds this; None at the top."""
        n = next((n for n in self.depths()[::-1] if n < self.level()), None)
        if n is None:
            return None
        if self.step in self.stops(n):
            return n, self.step
        at = [self.holder(m) for m in (3, 2, 1) if m <= n and m in self.depths()]
        return n, next((i for i in at if i is not None), max(i for i in self.stops(n) if i < self.step))

    def deeper(self, d):
        """One level more or less detail, at the same place."""
        to, was = self.way_in() if d > 0 else self.way_out(), (self.level(), self.step)
        if to is None:
            self.msg = "this is every line: there is no more detail" if d > 0 else "this is the shortest version"
            return
        self.cfg["depth"], self.step = to
        self.save_config()
        self.at_step()
        if d < 0:
            self.left_from = to, was

    def ladder(self):
        """[(level, key that leads there, where or how many, name, is it on)], from the least to the most detail."""
        q, r, i = self.tour["steps"], self.row(), self.step
        up, down, out = self.way_out(), self.way_in(), []
        for n in self.depths():
            name, on = NAMES[n], n == self.level()
            key, to = ("-", up[1]) if up and up[0] == n else ("+", down[1]) if down and down[0] == n else ("", None)
            at = i if n == r else self.holder(n) if n < r else None
            if at is not None:
                mine = self.pages(n, *self.inside(0 if n < 3 else 2 if n == 3 or 3 not in self.depths() else 3))
                out.append((n, key, f"{name} {mine.index(at) + 1}/{len(mine)}" if at in mine else name, q[at]["head"], on))
            else:
                got = self.pages(n, *self.inside(r))
                out.append((n, key, f"{len(got)} {name.lower()}{'s' if len(got) != 1 else ''}", q[to]["head"] if to is not None and to in got else q[got[0]]["head"] if got else "", on))
        return out

    def strip(self):
        """Rows of the strip under the box that shows the levels: frames, in a low window one row, in a very low one none."""
        h = self.size()[0]
        return 0 if not self.boxed() or len(self.depths()) < 2 or h < 16 else 5 if h >= 32 and self.size()[1] >= 76 else 1

    def draw_strip(self, y, w):
        """The levels side by side, more detail to the right: the one that is on is bright, - and + point to where they lead."""
        got, size = self.ladder(), self.strip()
        if size == 1:
            x = 1
            for n, key, what, _, on in got:
                part = f" {FILL[n]} {what} "
                if x + len(part) + 7 > w:
                    break
                if key == "+":
                    self.scr.put(y, x, " + ", S["status"])
                    self.scr.put(y, x + 3, "━▶", S["title"])
                    x += 5
                self.scr.put(y, x, part, S["tour"] | curses.A_REVERSE if on else S["text"] if key else S["dim"])
                x += len(part)
                if key == "-":
                    self.scr.put(y, x, "◀━", S["title"])
                    self.scr.put(y, x + 2, " - ", S["status"])
                    x += 5
            return
        gap = 7 if w >= 130 else 5
        cw = (w - gap * (len(got) - 1)) // len(got)
        for j, (n, key, what, name, on) in enumerate(got):
            x = j * (cw + gap)
            edge, st = (S["tour"], S["code"]) if on else (S["title"], S["text"]) if key else (S["rule"], S["dim"])
            tl, tr, bl, br, side, flat = "┏┓┗┛┃━" if on else "┌┐└┘│─"
            self.scr.put(y, x, tl + flat * (cw - 2) + tr, edge)
            title = f" {FILL[n]} {LEVELS[n][0]} "
            self.scr.put(y, x + 2, title[:cw - 4], edge | curses.A_REVERSE if on else edge)
            rows = wrap(name, cw - 4)
            if len(rows) > 2:
                rows = [rows[0], rows[1][:cw - 5] + "…"]
            for r, l in enumerate([what] + rows + [""] * (2 - len(rows)), 1):
                self.scr.put(y + r, x, side, edge)
                self.scr.put(y + r, x + 2, l, S["title"] if r == 1 and (on or key) else st)
                self.scr.put(y + r, x + cw - 1, side, edge)
            self.scr.put(y + 4, x, bl + flat * (cw - 2) + br, edge)
            if key:                             # from the frame that is on, across the gap
                a = x + cw if key == "-" else x - gap
                self.scr.put(y + 1, a + gap // 2 - 1, f" {key} ", S["status"])
                self.scr.put(y + 2, a + 1, "◀" + "━" * (gap - 3) if key == "-" else "━" * (gap - 3) + "▶", S["title"] | curses.A_BOLD)

    def depth(self):
        """Ask how deep a tour should go -> level or None."""
        if len(self.depths()) == 1:
            return self.depths()[0]
        items = [(f"{n}. " + f"{'    ' * (n - 1)}{'└─ ' if n > 1 else ''}{LEVELS[n][0]}".ljust(32) + f"{len(self.stops(n)):4d} stops   {LEVELS[n][1]}", n) for n in self.depths()]
        return self.pick("How much detail? + and - change it on the way", items, self.depths().index(self.level()) if "depth" in self.cfg else 0)

    def away(self):
        """The cursor is not on the step's lines."""
        q = self.lesson()
        return q is not None and not q[0] <= self.line <= q[1]

    def changed(self, s):
        u, h = self.p.units.get(s["unit"]), self.tour.get("hashes", {}).get(s["unit"])
        return u is not None and h is not None and u.hash != h

    def boxed(self):
        """The tour's box is on the screen: under the code, or beside it in a low window or if so chosen (s)."""
        return bool(self.tour) and self.pane == "note"

    def colour(self):
        """Of the arrow and the box: how the run came to this step."""
        return {"enter": "in", "return": "out", "loop": "watch"}.get((self.arrow() or {}).get("kind"), "tour")

    def came(self, s):
        """The arrow in words, for the upper edge of the box."""
        arrow, u = self.arrow(), self.p.units.get(s["unit"])
        other = self.p.units.get((arrow or {}).get("unit"))
        if u is None or other is None:
            return "same line" if arrow is None and s["kind"] == "line" and self.tour.get("idle") is not None else ""
        a, b = other.start + arrow["line"], u.start + s["line"]
        there = f"{other.file.rel.rsplit('/', 1)[-1]} " if other.file is not u.file else ""
        if "steps" in arrow:
            return f"{there}line {a} ━━ {arrow['steps']} step{'s' if arrow['steps'] > 1 else ''} later ━━▶ line {b}"
        word = {"enter": "calls", "return": "back", "loop": "up again", "skip": "goes past"}.get(arrow["kind"], "next line" if b == a + 1 else "jumps")
        return f"{there}line {a} ━━ {word} ━━▶ line {b}"

    def trail(self):
        """What the tour draws beside the code: the arrow from the line before, why lines were passed, what was explained, runs again, or never ran."""
        self.lane, self.tags, self.redo, self.idle, self.known = {}, {}, set(), set(), set()
        if not self.boxed():
            return
        t, s = self.tour, self.tour["steps"][self.step]
        for u in self.f.units:
            self.idle.update(u.start + l for l in t.get("idle", {}).get(u.id, ()))
        for q in (t["steps"][i] for i in self.stops() if i < self.step):
            u = self.p.units.get(q["unit"])
            if q["kind"] == "line" and u and u.file is self.f:
                self.known.update(range(u.start + q["line"], u.start + q["end"] + 1))
        u, arrow = self.p.units.get(s["unit"]), self.arrow()
        if u is not None and u.file is self.f and s["kind"] in ("start", "part", "chapter") and t.get("idle") is not None:
            self.tags[u.start + s["line"]] = f"◀ the {'run' if s['kind'] == 'start' else s['kind']} starts here"
        if u is None or u.file is not self.f or not arrow:
            return
        b, other = u.start + s["line"], self.p.units.get(arrow.get("unit"))
        self.redo = {u.start + l for l in s.get("again", ())}
        if other is None:
            return
        a = other.start + arrow["line"]
        if other.file is not self.f:
            self.lane[b] = "═══▶"
            self.tags[b] = f"◀ from {other.file.rel.rsplit('/', 1)[-1]} line {a}"
        elif a != b:
            down = a < b
            self.lane = {l: "┃" for l in range(min(a, b) + 1, max(a, b))}
            self.lane[a], self.lane[b] = "┏━━━" if down else "┗━━━", "┗━━▶" if down else "┏━━▶"
            if a <= self.top or a > b and self.height(self.top, a - 1) > self.rows():
                self.tags[b] = f"◀ from line {a}"
        for x, y, reason in s.get("passed", ()) if "steps" not in arrow else ():
            self.lane.update({l: "┊" for l in range(u.start + x, u.start + y + 1)})
            self.tags[max(u.start + x, min(self.top + 1, u.start + y))] = "passed: " + reason

    def under(self):
        return self.boxed() and self.cfg.get("tour", "under") == "under" and self.size()[0] >= 20

    @staticmethod
    def sentences(text, w):
        """Rows of a text with a gap after every second sentence, so that it does not stand there as one block."""
        out = []
        for para in str(text).split("\n"):
            q = re.split(r"(?<=[^.\s][.?!])\s+(?=[A-Z\"'(])", para.strip())
            for i in range(0, len(q), 2):
                out += ([("text", "")] if out else []) + [("text", l) for l in wrap(" ".join(q[i:i + 2]), w)]
        return out

    def values(self, s, w):
        out = []
        for n, v, before, later in s.get("values") or ():
            out += [("text", "")] if out else []
            out += [("in" if i == 0 else "pic", l) for i, l in enumerate(pic.draw(n, v, w, before))]
            if later:
                out += [("dim", l) for l in wrap("next rounds: " + "  →  ".join(pic.short(q, 30) for q in later), w, "    ", "  ")]
        return out + ([("dim", l) for l in wrap("and " + ", ".join(s["more"]), w)] if s.get("more") else [])

    def extras(self, s):
        """What the box keeps back, by name."""
        if s["kind"] == "move":
            return ["all rows"] if len(s.get("draw", {}).get("rows", ())) > 15 else []
        got = [("the values", s.get("values") and s.get("pic")), ("the reason", s.get("why")), ("new words", s.get("terms")), ("a question", s.get("question")), ("a summary so far", s.get("recap"))]
        return [n for n, there in got if there]

    def picture(self, s, w):
        """Rows of a step's diagram; Claude's have their width, and give way to the values where they do not fit."""
        if s.get("draw"):
            return [("pic", l) for l in route.picture(s["draw"], w, self.more)]
        need = max(map(len, s.get("pic") or [""]))
        if need > w and w < lesson.PIC + 4:
            vals = self.values(s, w)
            return [("dim", l) for l in wrap(f"The diagram needs a window that is {need - w} columns wider." + (" The values instead:" if vals else ""), w)] + ([("text", "")] if vals else []) + vals
        return [("pic", l) for l in s.get("pic") or ()]

    def card(self, s, w, wide):
        """(title, rows of text, rows of the picture) of a step: what is to be read, and nothing else. After x: the rest instead. w, wide: columns of the text and of the picture."""
        t = self.tour
        if s["kind"] == "start":
            signs = ["Beside the code:", " ▶      the line that the box is about", " ┏━━━", " ┃      the way from the line before to this one", " ┗━━▶", " ┊      lines that the run passes, and why", " ↻      lines that run again", " •      lines explained already", " ×      lines that never ran", " → ←    in a title: into a function, back from it"]
            signs = signs if self.level() > 2 else []
            return t["title"], self.sentences(s["text"], w), [("text" if l.endswith(":") else "pic", l) for l in signs] if t.get("idle") is not None else []
        if s["kind"] == "move":
            vals = [] if self.more else self.values(s, wide)
            drawn = self.picture(s, wide)
            return s["head"], self.sentences(s["text"], w), drawn + ([("text", "")] if drawn and vals else []) + vals
        if not self.more:
            text = self.sentences(s["text"], w)
            if s["kind"] == "chapter" and self.level() == 2:                    # nobody reads its lines: where it gets to
                end = next((q["recap"] for q in t["steps"] if q["chapter"] == s["chapter"] and q.get("recap")), "")
                text += [("text", ""), ("tour", "At its end")] + self.sentences(end, w) if end else []
            return s["head"], text, self.picture(s, wide) if s.get("pic") else self.values(s, wide)
        out = []
        for word, style, text in [("WHY", "out", s.get("why"))] + [(q, "link", what) for q, what in s.get("terms") or ()] + [("QUESTION", "watch", s.get("question")), ("ANSWER", "ok", s.get("answer") if s.get("question") else ""), ("SO FAR", "tour", s.get("recap"))]:
            if text:
                out += ([("text", "")] if out else []) + [(style, word)] + [("text", l) for l in wrap(text, w, "  ")]
        vals = self.values(s, wide) if s.get("pic") else []
        return "More about: " + s["head"], out, ([("dim", l) for l in wrap("the values that the program had after this line", wide)] + [("text", "")] if vals else []) + vals

    def draw_box(self, y, x, h, w):
        """The tour's text in a frame, the only thing to read. Its picture stands beside the text if there is room, else below. Both use the width that there is."""
        t, s = self.tour, self.tour["steps"][self.step]
        room = w - 4
        pw = min(100, max(room // 2 - 2, min(lesson.PIC, room - 47)))             # half for the picture, more if Claude's diagrams need it
        tw = min(100, room - pw - 3)
        need = 0 if s.get("draw") or self.more and s["kind"] != "move" else max(map(len, s.get("pic") or [""]))
        if need > pw and room - need - 3 >= 40:                                     # a diagram that is wider than usual
            pw, tw = need, min(100, room - need - 3)
        wide = pw >= 48 and need <= pw
        title, text, picture = self.card(s, tw, pw) if wide else self.card(s, min(room, 100), room)
        if wide and max((len(l) for _, l in picture), default=0) > pw:
            wide = False
            title, text, picture = self.card(s, min(room, 100), room)
        if wide and not text:
            text, picture = picture, []
        come = self.came(s)
        if len(title) > w - 8:                  # what the edge has no room for goes inside
            text = [("title", l) for l in wrap(title, tw if wide else room)] + [("text", "")] + text
        elif come and len(title) + len(come) + 12 >= w:
            text = [(self.colour(), l) for l in wrap(come, tw if wide else room)] + [("text", "")] + text
        rows = max(h - 2, 1)
        if wide:
            n = max(len(text), len(picture))
        else:
            text, picture = text + ([("text", "")] if text and picture else []) + picture, []
            n = len(text)
        rows = rows if self.strip() else min(rows, max(n, 6))                       # the frame ends at the strip, or where its text ends
        h = rows + 2
        self.scroll = max(0, min(self.scroll, n - rows))
        self.below, self.fits = max(0, n - self.scroll - rows), rows
        edge = S[self.colour()]
        self.scr.put(y, x, "┏" + "━" * (w - 2) + "┓", edge)
        self.scr.put(y, x + 2, f" {title if len(title) <= w - 8 else title[:w - 9] + '…'} ", edge | curses.A_REVERSE)
        if come and len(title) + len(come) + 12 < w:
            self.scr.put(y, x + w - len(come) - 4, f" {come} ", edge)
        for r in range(rows):
            self.scr.put(y + 1 + r, x, "┃", edge)
            self.scr.put(y + 1 + r, x + w - 1, "┃", edge)
            for part, at, most in ((text, x + 2, room if not wide else tw if picture else room), (picture, x + 2 + tw + 3, room - tw - 3)):
                if self.scroll + r < len(part):
                    st, l = part[self.scroll + r]
                    self.scr.put(y + 1 + r, at, l[:max(most, 0)], S[st])
        self.scr.put(y + h - 1, x, "┗" + "━" * (w - 2) + "┛", edge)
        more = self.extras(s)
        left = "Space: back to the step" if self.away() else f"Space: {self.below} more lines" if self.below else "Space: next"
        self.scr.put(y + h - 1, x + 2, f" {left} ", edge)
        right = "x: back" if self.more else "x: more" if more else ""
        if right and len(left) + len(right) + 10 < w:
            self.scr.put(y + h - 1, x + w - len(right) - 4, f" {right} ", S["text"])

    # -- explanations: each a list of (style, text) rows
    def full(self, b, w):
        """The explanation of the block that the cursor is in."""
        first, last, u, i, q = b
        out = []
        if q is None:
            n = self.notes.get(u)
            busy = u.id in self.work
            out += [("title", u.name)] + [("text", l) for l in wrap(u.doc or "", w) if l]
            why = "Claude is explaining it ..." if busy else "The code changed since it was explained: E explains it again." if n else "Not explained yet: E asks Claude, `gloss build` does all."
            return out + [("dim", l) for l in wrap(why, w)] + ([("text", "")] + [("dim", l) for l in wrap("Before the change: " + n["summary"], w)] if n else [])
        n = self.notes.get(u)
        if i == 0 and n["summary"]:
            out += [("title", l) for l in wrap(u.name, w)] + [("text", l) for l in wrap(n["summary"], w)]
            out += [("text", "")] + [("text", l) for l in wrap(n["why"], w)] if n["why"] else []
            out += self.flow_rows(n, w) + [("rule", "─" * w)]
        k = len(n["blocks"])
        out += [("title", l) for l in wrap(q["title"] + (f"  ({i + 1}/{k})" if k > 1 else ""), w)]
        out += [("text", l) for l in wrap(q["text"], w)] if q["text"] else []
        out += self.flow_rows(q, w)
        if q["watch"]:
            out += [("watch", l) for l in wrap("CHECK " + q["watch"], w, "      ", "")]
        for t in q["goes_to"]:
            out.append(("link", f"→ {t.partition(':')[2]}"))
        m = self.notes.marked(u, first)
        if m:
            word = {"ok": "✓ understood", "fix": "✗ to fix", "changed": "~ understood, but the code changed since"}[m["state"]]
            out += [("ok" if m["state"] == "ok" else "fix", l) for l in wrap(word + (f": {m['remark']}" if m["remark"] else ""), w)]
        a = len(self.notes.asked(u, first))
        if a:
            out.append(("dim", f"{a} question{'s' if a > 1 else ''} asked here: A"))
        return out

    @staticmethod
    def flow_rows(n, w):
        out = []
        for key, word in (("in", "IN  "), ("out", "OUT ")):
            for j, q in enumerate(n[key]):
                rows = wrap(f"{q['name']}  {q['what']}", w - 4, "  ", "")
                out += [(key, (word if j == 0 and k == 0 else "    ") + l) for k, l in enumerate(rows)]
        return out

    def draw_notes(self, x, w, rows, cur):
        taken = [None] * rows
        for b in self.data()["blocks"]:         # the other blocks: what fits beside them
            if b is cur or b[1] <= self.top or b[0] > self.top + rows:
                continue
            q, a = b[4], b[0] - 1 - self.top
            if q is None:
                part = [("dim", b[2].name + ("" if b[2].kind == "code" else "  (not explained)"))]
            else:
                part = [("dim", l) for l in wrap(q["title"], w)] + ([("dim", l) for l in wrap(q["text"], w)] if q["text"] else [])
            room = b[1] - b[0] + 1
            if len(part) > room:
                part = part[:room]
                part[-1] = (part[-1][0], part[-1][1][:w - 2] + " …")
            for r, l in enumerate(part):
                if 0 <= a + r < rows:
                    taken[a + r] = l
        if cur is not None:                     # this one: all of it, level with its first line if the window allows
            part = self.full(cur, w)
            at = max(0, cur[0] - 1 - self.top)
            if len(part) > rows - at:
                at = max(0, rows - len(part))
            self.scroll = max(0, min(self.scroll, len(part) - (rows - at)))
            show = part[self.scroll:self.scroll + rows - at]
            for r in range(len(show)):
                taken[at + r] = show[r]
            if at + len(show) < rows:
                taken[at + len(show)] = ("rule", "")
            if self.scroll + len(show) < len(part):
                taken[rows - 1] = ("dim", f"… {len(part) - self.scroll - len(show) + 1} more lines: J")
        for r, l in enumerate(taken):
            if l:
                self.scr.put(r + 1, x, l[1][:w], S[l[0]])
                self.show_found(r + 1, x, l[1][:w])

    def show_found(self, y, x, text):
        for q in re.finditer(self.pattern, text) if self.pattern and self.lit else ():
            self.scr.put(y, x + q.start(), q.group(), S["found"])

    def rows_flow(self, w):
        """Tour: the data at each step. Otherwise: what goes in and out along the way here."""
        out, at = [], 0
        if self.tour:
            out += [("title", l) for l in wrap(self.tour["title"], w)] + [("text", l) for l in wrap(self.tour["intro"], w)] + [("text", "")]
            for i, s in ((i, self.tour["steps"][i]) for i in self.stops()):
                on = i == self.step
                if s.get("kind") == "chapter":
                    out += [("text", ""), ("out", f"{s['chapter'] + 1}. {s['head']}")]
                if on:
                    at = len(out)
                out.append(("tour" if on else "title", f"{'▶' if on else ' '} {i + 1:2d}. {s['head']}"))
                out.append(("dim", f"       {s['unit'].partition(':')[2]}"))
                out += [("in" if on else "dim", l) for l in wrap(s["data"], w, "         ", "       ")]
            return out, at
        out += [("title", "The data on the way here"), ("dim", "each place that you came from, the last one below"), ("text", "")]
        seen = []
        for f, y, _ in self.back[-12:] + [(self.f, self.y, 0)]:
            u = f.unit_at(y + 1)
            if u and (not seen or seen[-1] is not u):
                seen.append(u)
        for u in seen:
            n = self.notes.get(u)
            at = len(out)
            out.append(("title", f"↓ {u.name}  {u.file.rel.rsplit('/', 1)[-1]}:{u.start}"))
            if n:
                out += [("text", l) for l in wrap(n["summary"], w, "  ")] + [(s, "  " + l) for s, l in self.flow_rows(n, w - 2)]
        return out, at

    def rows_ask(self, w):
        out, a = [], self.ask
        for q, t in a["log"]:
            out += [("tour", l) for l in wrap("? " + q, w, "  ", "")] + [("text", l) for l in wrap(t, w)] + [("rule", "─" * w)]
        q = a["q"]
        if q is not None:
            out += [("tour", l) for l in wrap("? " + a["question"], w, "  ", "")]
            out += [("text", l) for l in wrap(q.text, w)] if q.text else []
            out.append(("fix", q.error) if q.error else ("dim", f"{q.doing} ... {time.time() - a['since']:.0f} s"))
        else:
            out.append(("dim", "a asks further, q goes back to the explanation"))
        return out, None

    def draw_flow(self, x, w, rows, cur):
        out, at = self.rows_flow(w)
        if self.scroll == 0 and at > rows * 2 // 3:
            self.scroll = min(at - rows // 3, max(len(out) - rows, 0))
        self.draw_rows(out, x, w, rows)

    def draw_ask(self, x, w, rows, cur):
        out, _ = self.rows_ask(w)
        if self.ask.get("follow", True):        # stay at the end while the answer comes, but show its start first
            last = max(i for i, l in enumerate(out) if l[0] == "tour" and l[1].startswith("? "))
            self.scroll = min(last, max(len(out) - rows, 0)) if len(out) > rows else 0
        self.draw_rows(out, x, w, rows)

    def draw_rows(self, out, x, w, rows, key="J"):
        self.scroll = max(0, min(self.scroll, len(out) - rows))
        for r, (s, l) in enumerate(out[self.scroll:self.scroll + rows]):
            self.scr.put(r + 1, x, l[:w], S[s])
        if self.scroll + rows < len(out):
            self.scr.put(rows, x, f"… {len(out) - self.scroll - rows + 1} more lines: {key}", S["dim"], w)

    @staticmethod
    def age():
        d = os.path.dirname(os.path.abspath(__file__))
        try:
            return max(os.path.getmtime(os.path.join(d, f)) for f in os.listdir(d) if f.endswith(".py"))
        except OSError:
            return 0

    def foot(self):
        """Rows below the text: messages and the keys, or in a very low window one for both."""
        return 2 if self.size()[0] >= 12 else 1

    def draw_foot(self, h, w):
        if not self.msg and self.age() > self.born:
            self.msg = "gloss itself was updated: leave with :q and start it again to get the new version"
        low = self.foot() == 1
        msg, right = self.msg or (f"Claude explains {len(self.work)} ... " if self.work else ""), ""
        if self.boxed():
            msg = msg or ("The code changed since this tour was made: lines and numbers may be off." if self.changed(self.tour["steps"][self.step]) else "")
        else:
            b = self.data()["blocks"]
            m = [(self.notes.marked(u, a) or {}).get("state") for a, _, u, _, _ in b]
            right = f"{m.count('ok')}/{len(b)} understood" + (f", {m.count('fix')} to fix" if m.count("fix") else "") + f"   {self.line}/{len(self.f.lines)} "
        if not (low and msg):
            self.bar(self.hotkeys())
        if msg or right and not low:
            self.scr.put(h - 1 if low else h - 2, 0, " " + msg, S["status"], w)
            if right and not low and len(msg) + len(right) + 3 < w:
                self.scr.put(h - 2, w - len(right), right, S["status"])

    # -------------------------------------------------------------------------------------------------------------- input
    def key(self, wait=None):
        """The next key, as a string or a curses number; None after `wait` ms."""
        self.win.timeout(-1 if wait is None else wait)
        try:
            k = self.win.get_wch()
        except curses.error:
            return None
        except KeyboardInterrupt:
            return "\x03"
        return {"\n": "ENTER", "\r": "ENTER", curses.KEY_ENTER: "ENTER", "\x1b": "ESC", "\x7f": "BACK", "\b": "BACK", curses.KEY_BACKSPACE: "BACK", "\t": "TAB"}.get(k, k)

    def prompt(self, label, text=""):
        """One line of text at the bottom; None if left with Esc."""
        at = len(text)
        while True:
            self.draw()
            h, w = self.size()
            room = max(w - len(label) - 2, 10)
            a = max(0, at - room + 1)
            y = h - self.foot()
            self.scr.put(y, 0, label + text[a:a + room], S["code"], w)
            if y < h - 1:
                self.bar([("Enter", "done"), ("Esc", "cancel"), ("Ctrl-u", "clear"), ("Ctrl-w", "delete a word"), ("← →", "move")], more=False)
            try:
                self.win.move(y, min(len(label) + at - a, w - 1))
            except curses.error:
                pass
            self.win.refresh()
            k = self.key(500 if self.busy() else None)
            if k == "ENTER":
                return text
            if k in ("ESC", "\x03"):
                return None
            if k == "BACK":
                text, at = (text[:at - 1] + text[at:], at - 1) if at else (text, 0)
            elif k == "\x15":
                text, at = text[at:], 0
            elif k == "\x17":
                t = re.sub(r"\S*\s*$", "", text[:at])
                text, at = t + text[at:], len(t)
            elif k in (curses.KEY_LEFT, "\x02"):
                at = max(0, at - 1)
            elif k in (curses.KEY_RIGHT, "\x06"):
                at = min(len(text), at + 1)
            elif k in (curses.KEY_HOME, "\x01"):
                at = 0
            elif k in (curses.KEY_END, "\x05"):
                at = len(text)
            elif isinstance(k, str) and len(k) == 1 and k.isprintable():
                text, at = text[:at] + k + text[at:], at + 1

    def pick(self, title, items, at=0):
        """Choose from [(text, value)]; typing narrows the list. None if left with Esc."""
        typed = ""
        while True:
            words = typed.lower().split()
            got = [i for i in items if all(q in i[0].lower() for q in words)]
            if typed.strip().isdigit():         # a number means the item with that number
                got.sort(key=lambda i: not i[0].strip().startswith(typed.strip() + "."))
            at = max(0, min(at, len(got) - 1))
            h, w = self.size()
            self.win.erase()
            curses.curs_set(0)
            self.scr.put(0, 0, f" {title}", S["status"], w)
            rows = max(h - 1 - self.foot(), 1)
            a = max(0, min(at - rows // 2, len(got) - rows))
            for r, (t, _) in enumerate(got[a:a + rows]):
                self.scr.put(r + 1, 0, " " + t, S["found"] if a + r == at else S["text"], w)
            self.narrow(typed, len(got), len(items))
            self.win.refresh()
            k = self.key()
            if k == "?":
                self.help(LIST)
            if k == "ENTER":
                return got[at][1] if got else None
            if k in ("ESC", "\x03"):
                return None
            if k in (curses.KEY_DOWN, "\x0e", "\x0a"):
                at += 1
            elif k in (curses.KEY_UP, "\x10", "\x0b"):
                at -= 1
            elif k in (curses.KEY_NPAGE, "\x04"):
                at += rows
            elif k in (curses.KEY_PPAGE,):
                at -= rows
            elif k == "BACK":
                typed, at = typed[:-1], 0
            elif k == "\x15":
                typed, at = "", 0
            elif isinstance(k, str) and len(k) == 1 and k.isprintable() and k != "?":
                typed, at = typed + k, 0

    def narrow(self, typed, n, of):
        """What stands below a list: what was typed, and the keys."""
        h, w = self.size()
        if self.foot() == 1:
            self.scr.put(h - 1, 0, f" {typed}▏   {n} of {of}   ? keys", S["status"], w)
            return
        self.scr.put(h - 2, 0, f" {typed}▏" + ("" if typed else " type to narrow the list"), S["status"], w)
        self.scr.put(h - 2, max(w - len(f"{n} of {of} "), 0), f"{n} of {of} ", S["status"])
        self.bar([("↑ ↓", "move"), ("Enter", "take it"), ("Esc", "back"), ("letters", "narrow"), ("Ctrl-u", "clear")])

    def mode(self):
        """What the keys act on now: tour, flow, ask, hits or read."""
        return "tour" if self.boxed() else self.pane if self.pane != "note" else "hits" if self.hits else "read"

    def hotkeys(self):
        """[(key, what it does)] here and now, the most useful first."""
        seen = [("v", "numbers")] if ledger.there(self.p) else []
        end = [("a", "ask Claude"), ("t", "tours")] + seen + [(":q", "quit")]
        m = self.mode()
        if m == "tour":
            on = f"next {NAMES[self.level()].lower()}" if len(self.depths()) > 1 else "next"
            return [("Space", "back to the step" if self.away() else "more" if self.below else on), ("Backspace", "back")] + ([("+", "more")] if self.way_in() else []) + ([("-", "less")] if self.way_out() else []) + (
                [("x", "back to the text" if self.more else "more about it")] if self.more or self.extras(self.tour["steps"][self.step]) else []) + ([("c", "chapters")] if self.tour.get("chapters") else []) + seen + [
                ("T", "leave tour"), ("a", "ask Claude"), (".", "step of this line"), ("s", "box beside/under"), ("gd", "into function"), (":q", "quit")]
        if m == "ask":
            return ([("Ctrl-c", "stop")] if self.ask and self.ask["q"] is not None else [("a", "ask further")]) + [("J K", "scroll"), ("q", "close"), ("A", "earlier questions"), (":q", "quit")]
        if m == "flow":
            return [("f", "close")] + ([("Space", "next"), ("Backspace", "back")] if self.tour else []) + [("J K", "scroll")] + end
        first = [("n N", "next, previous hit"), ("S", "list"), ("Esc", "done")] if m == "hits" else []
        return first + [("] [", "block"), ("gd", "into function"), ("Ctrl-o", "back"), ("a", "ask Claude"), ("t", "tours")] + seen + [("e", "files"), ("p", "functions")] + ([("/", "find"), ("S", "find everywhere")] if not first else []) + [
            ("mu", "understood"), ("mx", "to fix"), (":q", "quit")]

    def bar(self, keys, more=True):
        """The last row of the window: keys and what they do, as many as fit; the way to all of them always."""
        h, w = self.size()
        y, x, last = h - 1, 1, " ? all keys " if more else ""
        self.scr.put(y, 0, "", S["text"], w)
        for k, what in keys:
            if x + len(k) + len(what) + 1 > w - len(last) - 1:
                break
            self.scr.put(y, x, k, S["title"] | curses.A_BOLD)
            self.scr.put(y, x + len(k) + 1, what, S["text"])
            x += len(k) + len(what) + 4
        if last:
            self.scr.put(y, max(w - len(last), 0), last, S["status"])

    def second(self, *keys):
        """The key after a first one like g or m; the bar says which there are."""
        self.bar(list(keys) + [("Esc", "none")], more=False)
        self.win.refresh()
        return self.key()

    def help(self, parts=None):
        """All keys, those for what you are doing first, in as many columns as fit."""
        here = parts[0][0] if parts else {"flow": "tour" if self.tour else "read"}.get(self.mode(), self.mode())
        parts, top = sorted(parts or KEYS, key=lambda p: p[0] != here), 0
        while True:
            h, w = self.size()
            n = max(1, min(len(parts), w // 56))
            cw, cols = w // n, [[]]
            blocks = []
            for id, name, keys in parts:
                rows = [[("tour" if id == here else "out", name + ("   (you are here)" if id == here and len(parts) > 1 else ""))]]
                for k, what in keys:
                    for i, l in enumerate(wrap(what, cw - 20)):
                        rows.append([("title", f" {k if i == 0 else '':15s} "), ("text", l)])
                blocks.append(rows + [[]])
            most = max(-(-sum(map(len, blocks)) // n), max(map(len, blocks)))
            while True:                         # the lowest height at which they fit into the columns, in order
                cols = [[]]
                for q in blocks:
                    if cols[-1] and len(cols[-1]) + len(q) - 1 > most:
                        cols.append([])
                    cols[-1] += q
                if len(cols) <= n:
                    break
                most += 1
            size, rows = max(map(len, cols)), max(h - 2, 1)
            top = max(0, min(top, size - 1 - rows))
            self.win.erase()
            curses.curs_set(0)
            self.scr.put(0, 0, " gloss: keys", S["status"], w)
            for c, col in enumerate(cols):
                for r, row in enumerate(col[top:top + rows]):
                    x = c * cw + 1
                    for st, l in row:
                        self.scr.put(r + 1, x, l, S[st])
                        x += len(l)
            self.bar(([("j k", "scroll")] if size - 1 > rows else []) + [("any other key", "goes back")], more=False)
            self.win.refresh()
            k = self.key()
            if k in ("j", curses.KEY_DOWN, "J", " ", curses.KEY_NPAGE) and size - 1 > rows:
                top += 1 if k in ("j", curses.KEY_DOWN) else rows - 2
            elif k in ("k", curses.KEY_UP, "K", curses.KEY_PPAGE) and size - 1 > rows:
                top -= 1 if k in ("k", curses.KEY_UP) else rows - 2
            elif k != curses.KEY_RESIZE:
                return

    # ------------------------------------------------------------------------------------------------------------- moving
    def calls_here(self):
        return self.data()["links"].get(self.line, [])

    def follow(self):
        """Go to what the cursor is on: a call, else any name of the project, else where the block leads."""
        text = self.f.lines[self.y] if self.f.lines else ""
        word = next((m.group() for m in re.finditer(r"\w+", text) if m.start() <= self.x < m.end()), "")
        here = self.calls_here()
        on = [c for c in here if c.col <= self.x < c.col + len(c.text)] or [c for c in here if c.text == word]
        ids, sure = [], True
        for c in on:
            ids += [t for t in c.targets if t not in ids]
            sure = sure and c.sure
        b = self.block()
        leads = [t for t in (b[4]["goes_to"] if b and b[4] else [])]
        if not sure and len(ids) > 1:           # Claude's reading of the call decides between equal names
            ids = [i for i in ids if i in leads] or ids
        if not ids and word:
            ids = [i for i in (f"{self.f.module}:{word}",) if i in self.p.units] or [i for i in leads if i.split(".")[-1].split(":")[-1] == word]
        if not ids:
            ids = list(leads)
            for c in here:
                ids += [t for t in c.targets if t not in ids]
        ids = [i for i in ids if i in self.p.units]
        if not ids:
            self.msg = f"nothing of this project to follow at {word!r}" if word else "nothing to follow here"
            return
        t = ids[0] if len(ids) == 1 else self.pick("Where to?", [(self.label(i), i) for i in ids])
        if t:
            self.goto(t)

    def label(self, id):
        u = self.p.units[id]
        n = self.notes.get(u)
        return f"{u.name:38s} {u.file.rel.rsplit('/', 1)[-1]}:{u.start:<5d} {(n or {}).get('summary') or u.doc}"

    def next_call(self, d):
        links = self.data()["links"]
        places = [(l, c.col) for l in sorted(links) for c in links[l]]
        here = (self.line, self.x)
        new = [q for q in places if q > here] if d > 0 else [q for q in reversed(places) if q < here]
        if new:
            self.move(new[0][0] - 1)
            self.x = new[0][1]
        else:
            self.msg = "no further call"

    def move(self, y):
        b = self.block()
        self.y = max(0, min(y, len(self.f.lines) - 1))
        if self.block() is not b and self.pane == "note" and not self.tour:
            self.scroll = 0

    def next_block(self, d, n=1, unit=False):
        for _ in range(n):
            starts = sorted({(b[2].start if unit else b[0]) for b in self.data()["blocks"] if not unit or b[2].kind != "code"})
            new = [s for s in starts if s > self.line] if d > 0 else [s for s in reversed(starts) if s < self.line]
            if not new:
                self.msg = "the last one in this file: gt for the next file" if d > 0 else "the first one in this file"
                return
            self.move(new[0] - 1)
            t = self.f.lines[self.y]
            self.x = len(t) - len(t.lstrip())

    def search(self, d, first=False):
        """To the next (d = 1) or previous (-1) place in this file that matches, around its end if need be. first: a new search."""
        if not self.pattern:
            self.msg = "/ searches here, S everywhere, * the word under the cursor"
            return
        self.lit = True
        places = [(i, m.start()) for i, t in enumerate(self.f.lines) for m in re.finditer(self.pattern, t) if m.group()]
        if not places:
            self.msg = f"not in this file: {self.pattern.pattern}"
            return
        here = (self.y, self.x)
        ahead = [q for q in places if q > here] if d > 0 else [q for q in reversed(places) if q < here]
        to = ahead[0] if ahead else places[0] if d > 0 else places[-1]
        if first:
            self.mark = (self.f, self.y, self.x)
        self.move(to[0])
        self.x = to[1]
        self.msg = f"{places.index(to) + 1} of {len(places)} in this file" + ("" if ahead else ", from the top again" if d > 0 else ", from the end again")

    def star(self, d):
        """vim's * and #: the word under the cursor, or the next one on the line, as a whole word."""
        m = next((m for m in re.finditer(r"\w+", self.f.lines[self.y] if self.f.lines else "") if m.end() > self.x), None)
        if m is None:
            self.msg = "no word here"
            return
        self.pattern, self.hits, self.way = re.compile(rf"\b{re.escape(m.group())}\b"), [], d
        self.x = m.start()
        self.search(d, True)

    def everywhere(self, typed):
        """Search all code and all explanations, and show the hits."""
        self.typed, self.pattern, self.lit, out = typed, pattern(typed), True, []
        order = self.p.files[self.p.files.index(self.f):] + self.p.files[:self.p.files.index(self.f)]       # this file first
        for f in order:
            for i, t in enumerate(f.lines, 1):
                m = self.pattern.search(t)
                if m:
                    out.append((f, i, m.start(), "code", t.strip()))
            for first, _, u, k, b in self.data(f)["blocks"]:
                if b is None:
                    continue
                n = self.notes.notes[u.id]
                parts = ([n["summary"], n["why"], *(f"{q['name']}  {q['what']}" for q in n["in"] + n["out"])] if k == 0 else []) + [b["title"], b["text"], b["watch"], *(f"{q['name']}  {q['what']}" for q in b["in"] + b["out"])]
                t = next((q for q in parts if self.pattern.search(q)), None)
                if t is not None:
                    m, t = self.pattern.search(t), " ".join(t.split())
                    a = max(0, m.start() - 40)
                    out.append((f, first, None, "note", ("…" if a else "") + t[a:]))
        self.hits, self.hit = out, 0
        if out:
            self.list_hits()
        else:
            self.msg = f"nowhere in this project: {typed}"

    def list_hits(self):
        items = []
        for i, (f, line, _, where, text) in enumerate(self.hits):
            items.append((f"{f.rel.rsplit('/', 1)[-1] + ':' + str(line):22s} {f.unit_at(line).name[:28]:28s} {'  ' if where == 'code' else '✎ '}{text}", i))
        code = sum(h[3] == "code" for h in self.hits)
        i = self.pick(f"{self.typed}: {code} lines of code, {len(self.hits) - code} explanations (✎)", items, self.hit)
        if i is not None:
            self.to_hit(i)

    def to_hit(self, i, keep=True):
        self.hit, self.lit = i % len(self.hits), True
        f, line, col, _, _ = self.hits[self.hit]
        self.pane = "note"
        self.go(f, line, col, keep)
        self.msg = f"{self.typed}: {self.hit + 1} of {len(self.hits)}   n N next, previous; S the list; Esc ends"

    def word_here(self):
        t = self.f.lines[self.y] if self.f.lines else ""
        return next((m.group() for m in re.finditer(r"\w+", t) if m.end() > self.x), "")

    def word(self, d):
        t = self.f.lines[self.y]
        s = [m.start() for m in WORD.finditer(t)]
        new = [q for q in s if q > self.x] if d > 0 else [q for q in reversed(s) if q < self.x]
        if new:
            self.x = new[0]
        elif 0 <= self.y + d < len(self.f.lines):
            self.move(self.y + d)
            s = [m.start() for m in WORD.finditer(self.f.lines[self.y])]
            self.x = (s[0] if d > 0 else s[-1]) if s else 0

    # --------------------------------------------------------------------------------------------------------- the lists
    def files(self):
        """The files by folder, beside the code, which shows the chosen one. Typing narrows the list; Esc goes back to where you were."""
        from .cli import progress
        note = {}                               # understood/blocks, with ✗ if something is to fix; - if nothing is explained
        for f in self.p.files:
            ok, fix, n, ex, _ = progress(self.notes, f)
            note[f.rel] = (f"{'✗ ' if fix else ''}{ok}/{n}" if ex else "-", "fix" if fix else "ok" if ex and ok == n else "dim")
        need = max(max(len(os.path.basename(f.rel)) + len(note[f.rel][0]) + 7, len(os.path.dirname(f.rel)) + 4) for f in self.p.files)
        start, came = self.f, (self.f, self.y, self.x, self.top, self.scroll)
        typed, got, at = "", self.p.files, self.p.files.index(self.f)

        def back():
            self.f, self.y, self.x, self.top, self.scroll = came
        try:
            while True:
                h, w = self.size()
                self.panel = min(max(need, 26), w // 3) if w >= 90 else w       # a small window: the list alone
                if got and got[at] is not self.f:
                    back() if got[at] is start else self.show(got[at])
                if self.panel < w and h >= 6:
                    self.draw(lambda: self.draw_files(got, at, note, typed))
                else:
                    self.win.erase()
                    curses.curs_set(0)
                    self.draw_files(got, at, note, typed)
                    self.win.refresh()
                k, was = self.key(250 if self.busy() else None), typed
                if k in ("ENTER", "ESC", "\x03"):
                    back()
                    if k == "ENTER" and got:
                        self.open(got[at])
                    return
                if k == "?":
                    self.help(LIST)
                elif k in (curses.KEY_DOWN, "\x0e"):
                    at += 1
                elif k in (curses.KEY_UP, "\x10", "\x0b"):
                    at -= 1
                elif k in (curses.KEY_NPAGE, "\x04"):
                    at += h - 2
                elif k == curses.KEY_PPAGE:
                    at -= h - 2
                elif k == "BACK":
                    typed = typed[:-1]
                elif k == "\x15":
                    typed = ""
                elif isinstance(k, str) and len(k) == 1 and k.isprintable():
                    typed += k
                if typed != was:                # stay on the file if it is still in the list
                    got = [f for f in self.p.files if all(q in f.rel.lower() for q in typed.lower().split())]
                    at = got.index(self.f) if self.f in got else 0
                at = max(0, min(at, len(got) - 1))
        finally:
            self.panel = 0

    def draw_files(self, got, at, note, typed):
        h, full = self.size()
        w, rows, lines = self.panel, max(h - 1 - self.foot(), 1), []
        for i, f in enumerate(got):             # a heading for each folder: (None, folder), then its files: (number, name)
            d, name = os.path.split(f.rel)
            if i == 0 or d != os.path.dirname(got[i - 1].rel):
                lines.append((None, (d or ".") + "/"))
            lines.append((i, name))
        on = next((r for r, l in enumerate(lines) if l[0] == at), 0)
        a = max(0, min(on - rows // 2, len(lines) - rows))
        for r, (i, name) in enumerate(lines[a:a + rows], 1):
            if i is None:
                self.scr.put(r, 0, " " + (name if len(name) <= w - 3 else "…" + name[4 - w:]), S["title"], w - 1)
                continue
            text, st = note[got[i].rel]
            room = w - len(text) - 6
            self.scr.put(r, 0, "   " + (name if len(name) <= room else name[:max(room - 1, 0)] + "…"), S["found"] if i == at else S["text"], w - 1)
            self.scr.put(r, w - len(text) - 2, text, S["found"] if i == at else S[st])
        for r in range(1, rows + 1) if w < full else ():
            self.scr.put(r, w - 1, "│", S["rule"])
        if w == full:
            self.scr.put(0, 0, " Files", S["status"], w)
        self.narrow(typed, len(got), len(self.p.files))

    def functions(self, f=None):
        us = [u for g in ([f] if f else self.p.files) for u in g.units if u.kind != "code" or f]
        at = next((i for i, u in enumerate(us) if u is self.unit), 0)
        t = self.pick(f"Functions of {f.rel}" if f else "All functions", [(self.label(u.id), u.id) for u in us], at)
        if t:
            self.goto(t)

    def callers(self):
        u = self.unit
        got = {}
        for i, l, sure in self.p.callers.get(u.id, []):
            got[(i, l)] = sure
        for i, n in self.notes.notes.items():   # and those that Claude saw
            if i in self.p.units:
                for b in n["blocks"]:
                    if u.id in b["goes_to"] and not any(k[0] == i for k in got):
                        got[(i, self.p.units[i].start + b["start"])] = True
        if not got:
            self.msg = f"nobody in this project calls {u.name}, as far as can be seen"
            return
        items = [(f"{self.p.units[i].name:38s} {self.p.units[i].file.rel.rsplit('/', 1)[-1]}:{l:<5d} {'' if sure else '(perhaps) '}{self.p.units[i].file.lines[l - 1].strip()}", (i, l)) for (i, l), sure in got.items()]
        t = items[0][1] if len(items) == 1 else self.pick(f"Who calls {u.name}?", items)
        if t:
            self.goto(*t)

    # -------------------------------------------------------------------------------------------------------------- tours
    def tours(self):
        size = lambda t: f"{len(t['chapters'])} chapters, line by line" if t.get("chapters") else f"OLDER, no arrows: {len(t['steps'])} steps"
        items = [(f"{t['title']}   ({size(t)})  {t['question']}", t) for t in reversed(self.notes.tours)]
        old = [q for q in items if q[1].get("idle") is None]
        if len(old) < len(items):               # tours without arrows are out of the way once there is one with them
            items = [q for q in items if q not in old]
        else:
            old = []
        t = self.pick("Guided tours", items + [("+ a new tour that starts at this function ...", "new")] + ([(f"  older tours, without arrows ({len(old)}) ...", "old")] if old else []))
        if t == "old":
            t = self.pick("Older tours, without arrows", old)
        if t == "new":
            u = self.unit
            q = self.prompt("What should the tour answer? ", f"What happens, step by step, when {u.name} runs?")
            run = self.prompt("Command to run, for real values (empty: do not run): ") if q else None
            if run is not None:
                self.later(("tour", u.id), lambda: lesson.make_tour(self.p, self.notes, q, [u.id], self.model, run.strip() or None), "the tour is ready: t")
        elif t:
            for s in t["steps"]:                # tours made before they went line by line
                if "kind" not in s:
                    s.update({"kind": "line", "end": s["line"], "from": 0, "to": 10 ** 6, "chapter": 0, "way": [s["unit"].partition(":")[2]], "pic": s["data"].split("\n") if s["data"] else []})
            t.setdefault("chapters", [])
            if t.get("idle") is None:
                self.msg = "This is an OLDER tour, without arrows. t shows the others; `gloss tour ... --run` makes a new one."
            before, self.tour = (self.tour, self.step), t
            n = self.depth()
            if n is None:
                self.tour, self.step = before
                return
            if len(self.depths()) > 1:
                self.cfg["depth"] = n
                self.save_config()
            self.step, self.kept, self.pane = 0, None, "note"
            self.at_step()

    def chapters(self):
        if not self.tour or not self.tour.get("chapters"):
            self.msg = "c shows the chapters of a line-by-line tour: t starts one"
            return
        at = [i for i in self.stops() if self.tour["steps"][i]["kind"] in ("start", "part", "chapter")]
        name = lambda s: f"{s['chapter'] + 1:7d}. {s['head']}   {s['data']}" if s["kind"] == "chapter" else f"PART {s['part'] + 1}: {s['head']}" if s["kind"] == "part" else s["head"]
        items = [(name(self.tour["steps"][i]), i) for i in at]
        i = self.pick(self.tour["title"], items, max(j for j, q in enumerate(at) if q <= self.step))
        if i is not None:
            self.step = i
            self.at_step()

    def step_here(self):
        """Go to the step that teaches the cursor's line."""
        u = self.unit
        at = [i for i, s in enumerate(self.tour["steps"] if self.tour else ()) if s.get("kind") == "line" and u and s["unit"] == u.id and u.start + s["line"] <= self.line <= u.start + s["end"]]
        if at:
            see = [i for i in at if i in self.stops()]
            deep = not see
            if deep:                            # this level leaves the line out
                self.cfg["depth"], see = 4, at
                self.save_config()
            self.step = next((i for i in see if i >= self.step), see[0])
            self.at_step()
            if deep:
                self.msg = "depth 4 of 4: only this level explains the line. - goes back"
        else:
            self.msg = "the tour does not teach this line: it did not run" if self.tour and self.tour.get("chapters") else "t starts a guided tour"

    def at_step(self):
        s = self.tour["steps"][self.step]
        self.more, self.scroll, self.left_from = False, 0, None
        self.pane = "flow" if self.pane == "flow" else "note"
        if s["unit"] in self.p.units:
            u = self.p.units[s["unit"]]
            self.go(u.file, min(u.start + s["line"], u.end))
            a, b, first, last = self.lesson()
            if self.under():                    # its lines right above the box
                self.top = 0
                self.trail()
                self.top = min(self.above(b + 2), max(a - 4, 0))
                if self.height(self.top, b - 1) > self.rows():
                    self.top = min(self.above(b - 1), a - 1)
                came = self.arrow() or {}
                if came.get("unit") in self.p.units and self.p.units[came["unit"]].file is self.f:       # both ends of an arrow that goes up, if they fit
                    far = self.p.units[came["unit"]].start + came["line"]
                    if b < far and self.height(max(a - 3, 0), far - 1) <= self.rows():
                        self.top = min(self.above(far), max(a - 3, 0))
            else:                               # its piece of code from the top of the window, the step's lines in any case
                self.top = max(0, first - 3 if b - first < self.rows() - 6 else a - 4)
        else:
            self.msg = f"{s['unit']} does not exist any more: gloss tour makes the tour again"

    def above(self, i):
        """The first line of a window of code whose last line is i (from 0), on a tour."""
        n = i = min(i, len(self.f.lines) - 1)
        room = self.rows() - self.height(i, i)
        while n > 0 and room - self.height(n - 1, n - 1) >= 0:
            n -= 1
            room -= self.height(n, n)
        return n

    def take(self, d):
        if not self.tour:
            self.msg = "t starts a guided tour"
        elif self.away() and self.pane == "note" and self.tour["steps"][self.step]["unit"] in self.p.units:
            more, there = self.more, self.scroll
            self.at_step()                      # from elsewhere: first back to the step
            self.more, self.scroll = more, there
        elif d == 1 and self.pane == "note" and self.below:
            self.scroll += max(1, min(self.below, self.fits - 2))
        elif d > 0 and self.step < self.stops()[-1] or d < 0 and self.step > self.stops()[0]:
            see = self.stops()
            on = [i for i in see if i > self.step] if d > 0 else [i for i in see if i < self.step][::-1]
            self.step = on[min(abs(d), len(on)) - 1]
            self.at_step()
        else:
            self.msg = "the end of the tour: T leaves it" if d > 0 else "the start of the tour"

    # ------------------------------------------------------------------------------------------------------------- Claude
    def later(self, key, job, done):
        """Run a job with Claude beside the reading."""
        if key in self.work:
            return
        self.work[key] = True

        def run():
            try:
                job()
                self.msg = done
            except (llm.ClaudeError, OSError) as e:
                self.msg = f"Claude: {e}"[:200]
            self.work.pop(key, None)
            self.cache.clear()
        threading.Thread(target=run, daemon=True).start()

    def explain(self):
        if not llm.available():
            self.msg = "the claude command is not installed here"
            return
        u = self.unit
        self.later(u.id, lambda: llm.explain(self.p, self.notes, u.file, [u], self.model), f"{u.name} is explained")
        self.msg = ""

    def question(self):
        if not llm.available():
            self.msg = "the claude command is not installed here"
            return
        more = self.pane == "ask" and self.ask and self.ask["q"] is None
        if self.pane == "ask" and self.ask and self.ask["q"] is not None:
            self.msg = "one moment: the answer is still coming (Ctrl-c stops it)"
            return
        first, last, u, i, q = self.block()
        t = self.prompt("? " if more else f"? about {u.name} {first}-{last}: ")
        if not t or not t.strip():
            return
        if not more:
            self.ask = {"log": [], "unit": u, "first": first, "session": None}
        a = self.ask
        text = t if more and a["session"] else llm.question_prompt(self.p, self.notes, u, first, last, t)
        a.update(question=t, since=time.time(), follow=True, q=llm.Question(self.p, text, self.model, a["session"]))
        a["q"].start()
        self.pane, self.scroll = "ask", 0

    def settle(self):
        """Store an answer that has arrived."""
        a = self.ask
        if a and a["q"] is not None and a["q"].done and not a["q"].error:
            q = a["q"]
            a["log"].append((a["question"], q.text))
            a["session"], a["q"] = q.session, None
            self.notes.add_ask({"unit": a["unit"].id, "line": a["first"] - a["unit"].start, "question": a["question"], "answer": q.text, "session": q.session, "when": time.strftime("%Y-%m-%d %H:%M")})

    def busy(self):
        return bool(self.work) or bool(self.ask and self.ask["q"] is not None and not self.ask["q"].done)

    def earlier(self):
        b = self.block()
        got = self.notes.asked(b[2], b[0]) or self.notes.asked(b[2])
        if not got:
            self.msg = "nothing asked here yet: a asks"
            return
        a = got[-1] if len(got) == 1 else self.pick("Questions asked here", [(f"{q['when']}  {q['question']}", q) for q in reversed(got)])
        if a:
            same = [q for q in got if q["session"] == a["session"]]
            self.ask = {"log": [(q["question"], q["answer"]) for q in same], "unit": b[2], "first": b[0], "session": a["session"], "q": None, "follow": False}
            self.pane, self.scroll = "ask", 0

    # ------------------------------------------------------------------------------------------------------------- review
    def set_mark(self):
        k = self.second(("u", "understood"), ("x", "to fix"), ("m", "clear the mark"))
        first, _, u, _, _ = self.block()
        if k in ("u", "x"):
            r = None
            if k == "x":
                old = self.notes.marked(u, first) or {}
                r = self.prompt("to fix: ", old.get("remark", ""))
                if r is None:
                    return
            self.notes.mark(u, first, "ok" if k == "u" else "fix", r)
            if k == "u":
                self.next_block(1)
        elif k == "m":
            self.notes.mark(u, first, None)
        else:
            self.msg = "mu understood, mx to fix, mm clear"

    def unread(self):
        order = self.p.files[self.p.files.index(self.f):] + self.p.files[:self.p.files.index(self.f)]
        for j, f in enumerate(order):
            for b in self.data(f)["blocks"]:
                if b[4] is not None and (j or b[0] > self.line) and self.notes.marked(b[2], b[0]) is None:
                    self.go(f, b[0])
                    return
        self.msg = "every explained block after this one has a mark"

    def save_config(self):
        try:
            os.makedirs(os.path.dirname(CONFIG), exist_ok=True)
            with open(CONFIG, "w") as f:
                json.dump(self.cfg, f, indent=1)
        except OSError:
            pass

    # --------------------------------------------------------------------------------------------------------------- loop
    def loop(self):
        count = ""
        while True:
            self.settle()
            if self.notes.reload():            # `gloss build` runs beside us
                self.cache.clear()
            self.draw()
            k = self.key(250 if self.busy() else None)
            if k is None or k == curses.KEY_RESIZE:
                continue
            self.msg = ""
            if isinstance(k, str) and k.isdigit() and (count or k != "0"):
                count += k
                self.msg = count
                continue
            n, had, count = int(count or 1), bool(count), ""
            if self.act(k, n, had) == "quit":
                return

    def act(self, k, n, had):
        rows, line = self.rows(), self.f.lines[self.y] if self.f.lines else ""
        if k in ("j", curses.KEY_DOWN):
            self.move(self.y + n)
        elif k in ("k", curses.KEY_UP):
            self.move(self.y - n)
        elif k in ("h", curses.KEY_LEFT):
            self.x = max(0, min(self.x, max(len(line) - 1, 0)) - n)
        elif k in ("l", curses.KEY_RIGHT):
            self.x = min(max(len(line) - 1, 0), self.x + n)
        elif k in ("w", "b"):
            for _ in range(n):
                self.word(1 if k == "w" else -1)
        elif k == "0":
            self.x = 0
        elif k == "^":
            self.x = len(line) - len(line.lstrip())
        elif k == "$":
            self.x = max(len(line) - 1, 0)
        elif k in ("\x04", "\x15"):
            d = (rows // 2) * (1 if k == "\x04" else -1)
            self.top += d
            self.move(self.y + d)
        elif k in ("\x06", "\x02", curses.KEY_NPAGE, curses.KEY_PPAGE):
            d = (rows - 2) * (1 if k in ("\x06", curses.KEY_NPAGE) else -1)
            self.top += d
            self.move(self.y + d)
        elif k == "G":
            self.go(self.f, n if had else len(self.f.lines))
        elif k == "g":
            q = self.second(("d", "into the function"), ("r", "who calls it"), ("g", "start of the file"), ("t T", "next, previous file"), ("*", "this word everywhere"))
            if q == "g":
                self.go(self.f, n)
            elif q == "d":
                self.follow()
            elif q == "r":
                self.callers()
            elif q in ("t", "T"):
                self.next_file(n if q == "t" else -n)
            elif q in ("*", "#"):
                w = self.word_here()
                if w:
                    self.everywhere(rf"\b{w}\b")
                else:
                    self.msg = "no word here"
        elif k == "z":
            q = self.second(("z", "line to the middle"), ("t", "to the top"), ("b", "to the bottom"))
            self.top = max(0, {"z": self.y - rows // 2, "t": self.y - min(3, rows // 4), "b": self.y - rows + 1 + min(3, rows // 4)}.get(q, self.top))
        elif k in ("?", "H", curses.KEY_F1):
            self.help()
        elif k in ("M", "L"):
            self.move(self.top + (rows // 2 if k == "M" else rows - 4))
        elif k in ("]", "["):
            self.next_block(1 if k == "]" else -1, n)
        elif k in ("}", "{"):
            self.next_block(1 if k == "}" else -1, n, unit=True)
        elif k in (")", "("):
            self.next_call(1 if k == ")" else -1)
        elif k == "ENTER":
            self.follow()
        elif k == "\x0f":
            self.jump(self.back, self.fwd)
        elif k == "TAB":
            self.jump(self.fwd, self.back)
        elif k == "\x1e":                       # Ctrl-^
            if self.other:
                self.open(self.other)
            else:
                self.msg = "no file before this one: e shows all, gt the next"
        elif k == "'":
            self.second(("'", "where you were"))
            if self.back or self.mark:
                f, y, x = self.mark or self.back[-1]
                self.mark = None
                self.go(f, y + 1, x)
        elif k == "/":
            t = self.prompt("/")
            if t:
                self.pattern, self.hits, self.way = pattern(t), [], 1
                self.search(1, True)
                if self.msg.startswith("not"):
                    self.msg += "   (S searches the whole project)"
        elif k in ("n", "N"):
            if self.hits:
                self.to_hit(self.hit + (n if k == "n" else -n), keep=False)
            else:
                for _ in range(n):
                    self.search(self.way if k == "n" else -self.way)
        elif k == self.cfg["leader"]:
            if self.second(("Space", "highlighting off")) == " ":
                self.lit = False
        elif k == "S":
            if self.hits:
                self.list_hits()
            else:
                t = self.prompt("search everywhere: ")
                if t:
                    self.everywhere(t)
        elif k in ("*", "#"):
            self.star(1 if k == "*" else -1)
        elif k == "p":
            self.functions()
        elif k == "o":
            self.functions(self.f)
        elif k == "e":
            self.files()
        elif k == "t":
            self.tours()
        elif k == " ":
            self.take(n)
        elif k == "BACK":
            self.take(-n)
        elif k == "c":
            self.chapters()
        elif k == "v":
            ledger.show(self)
        elif k in ("+", "=", "-", "_") and self.tour:
            self.deeper(1 if k in ("+", "=") else -1)
        elif k == "x" and self.boxed():
            if self.more or self.extras(self.tour["steps"][self.step]):
                self.more, self.scroll = not self.more, 0
            else:
                self.msg = "there is nothing more about this step"
        elif k == ".":
            self.step_here()
        elif k == "T":
            if self.tour:
                self.kept, self.tour = (self.tour, self.step), None
            elif getattr(self, "kept", None):
                self.tour, self.step = self.kept
                self.at_step()
            else:
                self.msg = "t starts a guided tour"
        elif k == "f":
            self.pane, self.scroll = "note" if self.pane == "flow" else "flow", 0
        elif k == "a":
            self.question()
        elif k == "A":
            self.earlier()
        elif k == "\x03":
            if self.ask and self.ask["q"] is not None:
                self.ask["q"].stop()
                self.ask["q"], self.pane = None, "note"
                self.msg = "stopped"
            else:
                self.msg = ":q leaves gloss"
        elif k == "E":
            self.explain()
        elif k == "m":
            self.set_mark()
        elif k == "U":
            self.unread()
        elif k in ("J", "K"):
            if self.pane == "ask":
                self.ask["follow"] = False
            self.scroll = max(0, self.scroll + (3 if k == "J" else -3))
        elif k == "i":
            w = next((m.group() for m in re.finditer(r"\w+", line) if m.start() <= self.x < m.end()), "")
            ids = [t for c in self.calls_here() if c.text == w for t in c.targets] or [i for i in self.p.units if i.split(":")[-1].split(".")[-1] == w]
            self.msg = "; ".join(self.p.units[i].name + ": " + ((self.notes.get(self.p.units[i]) or {}).get("summary") or self.p.units[i].doc or "not explained yet") for i in ids[:2]) or f"{w!r} is not a function of this project"
        elif k == "s" and self.boxed():
            self.cfg["tour"] = "beside" if self.cfg.get("tour", "under") == "under" else "under"
            self.save_config()
            if not self.away():
                more = self.more
                self.at_step()
                self.more = more
        elif k == "s":
            self.cfg["side"] = "right" if self.cfg["side"] == "left" else "left"
            self.save_config()
        elif k in ("<", ">"):
            self.cfg["notes"] = round(max(0.2, min(0.75, self.cfg["notes"] + (0.04 if k == ">" else -0.04))), 2)
            self.save_config()
        elif k in ("ESC", "q"):
            if self.pane != "note":
                self.pane, self.scroll = "note", 0
            elif self.pattern:
                self.pattern, self.hits = "", []
            elif k == "q":
                self.msg = ":q leaves gloss"
        elif k == ":":
            t = (self.prompt(":") or "").strip()
            if t in ("q", "q!", "qa", "wq", "x"):
                return "quit"
            if t.isdigit():
                self.go(self.f, int(t))
            elif t in ("set nonu", "set nonumber", "set nu", "set number"):
                self.cfg["numbers"] = "no" not in t
                self.save_config()
            elif t.split(" ")[0] in ("e", "edit") and len(t.split()) == 2:
                got = [f for f in self.p.files if t.split()[1] in f.rel]
                if got:
                    self.open(got[0])
                else:
                    self.msg = "no such file"
            elif t.split(" ")[0] in ("grep", "s") and len(t.split(" ", 1)) == 2:
                self.everywhere(t.split(" ", 1)[1].strip())
            elif t in ("noh", "nohl", "nohlsearch"):
                self.lit = False
            elif t in ("h", "help"):
                self.help()
            elif t:
                self.msg = f"unknown: {t}   (:q  :12  :e file  :grep word  :set nonu)"
        return None


def run(p, notes, at=None, model=None):
    locale.setlocale(locale.LC_ALL, "")
    os.environ.setdefault("ESCDELAY", "25")

    def main(win):
        style.start()
        win.keypad(True)
        curses.raw()
        r = Reader(win, p, notes, model)
        if at:
            m = re.match(r"(.+\.py):(\d+)$", at)
            f = next((f for f in p.files if m and f.rel.endswith(m.group(1))), None)
            ids = [] if m else [i for i in p.find(at) if p.units[i].kind != "code"] or p.find(at)
            if f:
                r.go(f, int(m.group(2)), keep=False)
            elif ids:
                r.goto(ids[0])
                r.back = []
            else:
                r.msg = f"nothing called {at!r}"
            r.places, r.other = {}, None        # the first file was not really visited
        elif notes.tours:
            r.msg = "t for a guided tour, e for the files, ? for all keys"
        r.loop()
    curses.wrapper(main)
    return 0
