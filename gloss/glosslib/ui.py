"""The reader: code on one side, its explanation level with it on the other. Curses only."""
import curses
import json
import locale
import os
import re
import textwrap
import threading
import time

from . import llm, style
from .style import STYLES as S

CONFIG = os.path.expanduser("~/.config/gloss.json")
WORD = re.compile(r"\w+|[^\w\s]+")
KEYS = """MOVE                                       FOLLOW THE CODE
 j k h l w b 0 $   as in vim, with counts    gd or Enter  go to the function under the cursor
 Ctrl-d Ctrl-u     half a page               ) (          next, previous call that can be followed
 Ctrl-f Ctrl-b     a page                    gr           who calls this function
 gg G 12G M L      start, end, line, screen  Ctrl-o Tab   back, forward
 zz zt zb          put the line there        f            the data on the way here (again: back)
 ] [               next, previous block      t            guided tours; Space Backspace: step
 } {               next, previous function   T            leave the tour, come back to it
 / n N             search                  FIND
 '' (twice ')      where you were            p            any function, by name
ASK AND REVIEW                               e            files, with your progress
 ? or a            ask Claude about block    o            functions of this file
 A                 earlier questions here  LOOK
 E                 explain with Claude now   s            swap the sides
 mu                understood, on to next    < >          narrower, wider explanation
 mx                to fix, with a remark     J K          scroll the explanation
 mm                clear the mark            i            explanation of the name under the cursor
 U                 next block not yet read   :12  :q      line, quit      H  these keys

The code never moves for the text: a block's explanation starts level with its first line. Blocks that you are not in
show as much as fits beside them."""


def config():
    c = {"side": "left", "notes": 0.48, "numbers": True}
    try:
        with open(CONFIG) as f:
            c.update(json.load(f))
    except (OSError, ValueError):
        pass
    return c


def wrap(text, width, indent="", first=None):
    out = []
    for para in str(text).split("\n"):
        first_ = indent if first is None or out else first
        out += textwrap.wrap(para, max(width, 8), initial_indent=first_, subsequent_indent=indent, break_long_words=True, break_on_hyphens=False) or [""]
    return out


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
        self.ask, self.ask_at = None, None      # the running or shown conversation: {"q": Question or None, "log": [(question, answer)], ...}
        self.msg, self.pattern, self.work = "", "", {}
        self.cache = {}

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
        self.f, self.y = f, max(0, min(line - 1, len(f.lines) - 1))
        text = f.lines[self.y] if f.lines else ""
        self.x = len(text) - len(text.lstrip()) if col is None else col
        self.scroll = 0
        if far:
            self.top = max(0, self.y - self.rows() // 4)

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
        return max(self.size()[0] - 2, 1)

    def columns(self):
        """x and width of the code, x and width of the notes, x of the line between them"""
        w = self.size()[1]
        n = max(20, min(int(w * self.cfg["notes"]), w - 24))
        c = w - n - 3
        return (0, c, c + 3, n, c + 1) if self.cfg["side"] == "left" else (n + 3, c, 0, n, n + 1)

    def draw(self):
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
        cur = self.block()
        for r in range(rows):
            i = self.top + r
            here = cur is not None and cur[0] <= i + 1 <= cur[1]
            self.scr.put(r + 1, bar, "┃" if here else "│", S["bar"] if here else S["rule"])
            if i < self.f_lines:
                self.draw_code(r + 1, cx, cw, i, here)
        (self.draw_notes if self.pane == "note" else self.draw_flow if self.pane == "flow" else self.draw_ask)(nx, nw, rows, cur)
        self.draw_foot(h - 1, w)
        num = self.gutter()
        curses.curs_set(1)
        try:
            self.win.move(self.y - self.top + 1, min(cx + num + max(self.x - self.left, 0), cx + cw - 1))
        except curses.error:
            pass
        self.win.refresh()

    def gutter(self):
        return (len(str(max(len(self.f.lines), 1))) + 3) if self.cfg["numbers"] else 2

    def draw_head(self, w):
        u = self.unit
        left = f" {self.f.rel}  {u.name if u else ''}"
        right = f"tour: {self.tour['title']}  {self.step + 1}/{len(self.tour['steps'])} " if self.tour else ""
        self.scr.put(0, 0, left, S["status"], w)
        if right:
            self.scr.put(0, max(len(left) + 2, w - len(right)), right, S["status"])

    def draw_code(self, y, x, w, i, here):
        num, d = self.gutter(), self.data()
        text = self.f.lines[i]
        room = w - num
        self.left = max(0, self.x - room + 4) if i == self.y and self.x >= room - 2 else self.left if self.x >= room - 2 else 0
        start = [b for b in d["blocks"] if b[0] == i + 1]
        m = self.notes.marked(start[0][2], i + 1) if start else None
        sign, st = {"ok": ("✓", "ok"), "fix": ("✗", "fix"), "changed": ("~", "watch")}.get(m["state"], (" ", "dim")) if m else ("·" if start else " ", "dim")
        if self.cfg["numbers"]:
            self.scr.put(y, x, f"{i + 1:{num - 3}d}", S["title"] if i == self.y else S["lineno"])
        self.scr.put(y, x + num - 2, sign, S[st])
        x0, a = x + num, self.left
        self.scr.put(y, x0, text[a:a + room], S["code"])
        for c, n, s in d["spans"][i] if i < len(d["spans"]) else ():
            b, e = max(c, a), min(c + n, a + room, len(text))
            if e > b:
                self.scr.put(y, x0 + b - a, text[b:e], S[s])
        for c in d["links"].get(i + 1, ()):
            b, e = max(c.col, a), min(c.col + len(c.text), a + room)
            if e > b:
                self.scr.put(y, x0 + b - a, text[b:e], S["link"])
        if self.pattern:
            for q in re.finditer(self.pattern, text):
                b, e = max(q.start(), a), min(q.end(), a + room)
                if e > b:
                    self.scr.put(y, x0 + b - a, text[b:e], S["found"])

    # -- explanations: each a list of (style, text) rows
    def full(self, b, w):
        """The explanation of the block that the cursor is in."""
        first, last, u, i, q = b
        out = []
        if self.tour:
            s = self.tour["steps"][self.step]
            on = s["unit"] == u.id and first <= u.start + s["line"] <= last
            if on:
                out += [("tour", l) for l in wrap(f"▶ {self.step + 1}. {s['head']}", w)] + [("text", l) for l in wrap(s["text"], w)]
                out += [("in", l) for l in wrap(s["data"], w, "    ", "  ")] + [("rule", "─" * w)]
            else:
                out += [("tour", "▶ off the tour: Space goes on, T leaves it"), ("rule", "─" * w)]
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

    def rows_flow(self, w):
        """Tour: the data at each step. Otherwise: what goes in and out along the way here."""
        out, at = [], 0
        if self.tour:
            out += [("title", l) for l in wrap(self.tour["title"], w)] + [("text", l) for l in wrap(self.tour["intro"], w)] + [("text", "")]
            for i, s in enumerate(self.tour["steps"]):
                on = i == self.step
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
            out.append(("dim", "? asks further, q goes back to the explanation"))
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

    def draw_rows(self, out, x, w, rows):
        self.scroll = max(0, min(self.scroll, len(out) - rows))
        for r, (s, l) in enumerate(out[self.scroll:self.scroll + rows]):
            self.scr.put(r + 1, x, l[:w], S[s])
        if self.scroll + rows < len(out):
            self.scr.put(rows, x, f"… {len(out) - self.scroll - rows + 1} more lines: J", S["dim"], w)

    def draw_foot(self, y, w):
        b = self.data()["blocks"]
        m = [(self.notes.marked(u, a) or {}).get("state") for a, _, u, _, _ in b]
        right = f"{m.count('ok')}/{len(b)} understood" + (f", {m.count('fix')} to fix" if m.count("fix") else "") + f"   {self.line}/{len(self.f.lines)} "
        busy = f"Claude explains {len(self.work)} ... " if self.work else ""
        left = " " + (self.msg or busy or "H keys   ] block   gd follow   t tours   ? ask")
        self.scr.put(y, 0, left, S["status"], w)
        self.scr.put(y, max(w - len(right), 0), right, S["status"])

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
            self.scr.put(h - 1, 0, label + text[a:a + room], S["code"], w)
            try:
                self.win.move(h - 1, min(len(label) + at - a, w - 1))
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
            at = max(0, min(at, len(got) - 1))
            h, w = self.size()
            self.win.erase()
            curses.curs_set(0)
            self.scr.put(0, 0, f" {title}", S["status"], w)
            rows = h - 2
            a = max(0, min(at - rows // 2, len(got) - rows))
            for r, (t, _) in enumerate(got[a:a + rows]):
                self.scr.put(r + 1, 0, " " + t, S["found"] if a + r == at else S["text"], w)
            self.scr.put(h - 1, 0, f" {typed}▏   type to narrow, arrows or Ctrl-n Ctrl-p, Enter, Esc     {len(got)} of {len(items)}", S["status"], w)
            self.win.refresh()
            k = self.key()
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
            elif isinstance(k, str) and len(k) == 1 and k.isprintable():
                typed, at = typed + k, 0

    def page(self, title, text):
        top, lines = 0, text.split("\n")
        while True:
            h, w = self.size()
            self.win.erase()
            curses.curs_set(0)
            self.scr.put(0, 0, f" {title}", S["status"], w)
            for r, l in enumerate(lines[top:top + h - 2]):
                self.scr.put(r + 1, 1, l, S["title"] if l[:1].isupper() and l.isupper() else S["text"])
            self.scr.put(h - 1, 0, " j k scroll, any other key goes back", S["status"], w)
            self.win.refresh()
            k = self.key()
            if k in ("j", curses.KEY_DOWN, "J"):
                top = min(top + 1, max(len(lines) - h + 2, 0))
            elif k in ("k", curses.KEY_UP, "K"):
                top = max(0, top - 1)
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
        if self.block() is not b and self.pane == "note":
            self.scroll = 0

    def next_block(self, d, n=1, unit=False):
        for _ in range(n):
            starts = sorted({(b[2].start if unit else b[0]) for b in self.data()["blocks"] if not unit or b[2].kind != "code"})
            new = [s for s in starts if s > self.line] if d > 0 else [s for s in reversed(starts) if s < self.line]
            if not new:
                self.msg = "the last one in this file: e for the others" if d > 0 else "the first one in this file"
                return
            self.move(new[0] - 1)
            t = self.f.lines[self.y]
            self.x = len(t) - len(t.lstrip())

    def search(self, d, first=False):
        if not self.pattern:
            return
        n = len(self.f.lines)
        for k in range(0 if first else 1, n + 1):
            i = (self.y + d * k) % n
            m = [q.start() for q in re.finditer(self.pattern, self.f.lines[i])]
            m = [q for q in m if q > self.x] if first and k == 0 else m
            if m:
                self.mark = (self.f, self.y, self.x) if first else self.mark
                self.move(i)
                self.x = m[0]
                return
        self.msg = f"not in this file: {self.pattern}"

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
        from .cli import progress
        items, at = [], 0
        for i, f in enumerate(self.p.files):
            ok, fix, n, ex, us = progress(self.notes, f)
            at = i if f is self.f else at
            bar = "█" * round(10 * ok / max(n, 1))
            items.append((f"{f.rel:46s} {bar:10s} {ok:3d}/{n:<3d} understood" + (f"  {fix} to fix" if fix else "") + ("" if ex == us else f"  ({ex} of {us} explained)" if ex else "  (not explained)"), f))
        f = self.pick("Files", items, at)
        if f:
            self.go(f, 1)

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
        items = [(f"{t['title']}   ({len(t['steps'])} steps)  {t['question']}", t) for t in self.notes.tours]
        t = self.pick("Guided tours", items + [("+ a new tour that starts at this function ...", "new")])
        if t == "new":
            u = self.unit
            q = self.prompt("What should the tour answer? ", f"What happens, step by step, when {u.name} runs?")
            if q:
                self.later(("tour", u.id), lambda: llm.make_tour(self.p, self.notes, q, [u.id], self.model), "the tour is ready: t")
        elif t:
            self.tour, self.step, self.kept = t, 0, None
            self.at_step()

    def at_step(self):
        s = self.tour["steps"][self.step]
        self.pane = "flow" if self.pane == "flow" else "note"
        if s["unit"] in self.p.units:
            u = self.p.units[s["unit"]]
            self.go(u.file, min(u.start + s["line"], u.end))
        else:
            self.msg = f"{s['unit']} does not exist any more: gloss tour makes the tour again"

    def take(self, d):
        if not self.tour:
            self.msg = "t starts a guided tour"
        elif 0 <= self.step + d < len(self.tour["steps"]):
            self.step += d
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
            self.msg = "nothing asked here yet: ? asks"
            return
        a = got[-1] if len(got) == 1 else self.pick("Questions asked here", [(f"{q['when']}  {q['question']}", q) for q in reversed(got)])
        if a:
            same = [q for q in got if q["session"] == a["session"]]
            self.ask = {"log": [(q["question"], q["answer"]) for q in same], "unit": b[2], "first": b[0], "session": a["session"], "q": None, "follow": False}
            self.pane, self.scroll = "ask", 0

    # ------------------------------------------------------------------------------------------------------------- review
    def set_mark(self):
        k = self.key()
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
            q = self.key()
            if q == "g":
                self.go(self.f, n)
            elif q == "d":
                self.follow()
            elif q == "r":
                self.callers()
        elif k == "z":
            q = self.key()
            self.top = max(0, {"z": self.y - rows // 2, "t": self.y - min(3, rows // 4), "b": self.y - rows + 1 + min(3, rows // 4)}.get(q, self.top))
        elif k in ("H", curses.KEY_F1):
            self.page("gloss: keys", KEYS)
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
        elif k == "'":
            self.key()
            if self.back or self.mark:
                f, y, x = self.mark or self.back[-1]
                self.mark = None
                self.go(f, y + 1, x)
        elif k == "/":
            t = self.prompt("/")
            if t:
                try:
                    self.pattern = re.compile(t if t.lower() != t else f"(?i){t}")
                except re.error:
                    self.pattern = re.compile(re.escape(t))
                self.search(1, True)
        elif k in ("n", "N"):
            self.search(1 if k == "n" else -1)
        elif k == "p":
            self.functions()
        elif k == "o":
            self.functions(self.f)
        elif k == "e":
            self.files()
        elif k == "t":
            self.tours()
        elif k == " ":
            self.take(1)
        elif k == "BACK":
            self.take(-1)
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
        elif k in ("?", "a"):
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
                self.pattern = ""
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
                    self.go(got[0], 1)
                else:
                    self.msg = "no such file"
            elif t in ("h", "help"):
                self.page("gloss: keys", KEYS)
            elif t:
                self.msg = f"unknown: {t}   (:q  :12  :e file  :set nonu)"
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
        elif notes.tours:
            r.msg = "t for a guided tour, e for the files, H for the keys"
        r.loop()
    curses.wrapper(main)
    return 0
