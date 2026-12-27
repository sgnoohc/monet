"""Colours and highlighting: Python's tokenizer cut into (column, length, style) for each line."""
import builtins
import curses
import io
import keyword
import tokenize

STYLES = {}                                     # name -> curses attribute, set by start()
COLOURS = {                                     # name: (colour of 256, colour of 8, attribute)
    "code": (-1, -1, 0), "keyword": (68, curses.COLOR_BLUE, curses.A_BOLD), "string": (107, curses.COLOR_GREEN, 0), "comment": (102, curses.COLOR_CYAN, 0), "number": (173, curses.COLOR_YELLOW, 0),
    "def": (180, curses.COLOR_YELLOW, curses.A_BOLD), "builtin": (139, curses.COLOR_MAGENTA, 0), "link": (74, curses.COLOR_CYAN, curses.A_UNDERLINE), "lineno": (240, -1, curses.A_DIM),
    "bar": (180, curses.COLOR_YELLOW, curses.A_BOLD), "rule": (238, -1, curses.A_DIM), "title": (180, curses.COLOR_YELLOW, curses.A_BOLD), "text": (252, -1, 0), "dim": (244, -1, curses.A_DIM),
    "in": (74, curses.COLOR_CYAN, curses.A_BOLD), "out": (107, curses.COLOR_GREEN, curses.A_BOLD), "watch": (173, curses.COLOR_RED, curses.A_BOLD), "ok": (107, curses.COLOR_GREEN, curses.A_BOLD),
    "fix": (167, curses.COLOR_RED, curses.A_BOLD), "pic": (152, curses.COLOR_CYAN, 0), "tour": (139, curses.COLOR_MAGENTA, curses.A_BOLD), "status": (-1, -1, curses.A_REVERSE), "found": (-1, -1, curses.A_REVERSE),
    # the parts of a line of code and their explanations (follow.py): one colour each
    "A": (215, curses.COLOR_YELLOW, curses.A_BOLD), "B": (81, curses.COLOR_CYAN, curses.A_BOLD), "C": (120, curses.COLOR_GREEN, curses.A_BOLD), "D": (213, curses.COLOR_MAGENTA, curses.A_BOLD), "E": (229, curses.COLOR_WHITE, curses.A_BOLD),
    "F": (105, curses.COLOR_BLUE, curses.A_BOLD), "G": (203, curses.COLOR_RED, curses.A_BOLD)}
BUILTINS = {n for n in dir(builtins) if not n.startswith("_")} | {"self", "cls"}


def start():
    curses.start_color()
    try:
        curses.use_default_colors()
        back = -1
    except curses.error:
        back = curses.COLOR_BLACK
    for i, (name, (c256, c8, attr)) in enumerate(COLOURS.items(), 1):
        c = c256 if curses.COLORS >= 256 else c8
        if back != -1 and c == -1:
            c = curses.COLOR_WHITE
        if c == -1:
            STYLES[name] = attr
        elif i < curses.COLOR_PAIRS:
            curses.init_pair(i, c, back)
            STYLES[name] = curses.color_pair(i) | (attr & ~curses.A_DIM if curses.COLORS >= 256 else attr)
    for name in COLOURS:
        STYLES.setdefault(name, 0)


def spans(text, n):
    """[[(column, length, style), ...] for each of n lines]"""
    out = [[] for _ in range(n + 2)]
    before = ""
    try:
        for t in tokenize.generate_tokens(io.StringIO(text).readline):
            s = None
            if t.type == tokenize.COMMENT:
                s = "comment"
            elif t.type == tokenize.STRING or tokenize.tok_name[t.type].startswith("FSTRING"):
                s = "string"
            elif t.type == tokenize.NUMBER:
                s = "number"
            elif t.type == tokenize.NAME:
                s = "keyword" if keyword.iskeyword(t.string) else "def" if before in ("def", "class") else "builtin" if t.string in BUILTINS else None
            if t.type not in (tokenize.NL, tokenize.NEWLINE, tokenize.INDENT, tokenize.DEDENT):
                before = t.string
            if s:
                (a, ca), (b, cb) = t.start, t.end
                for l in range(a, min(b, n) + 1):
                    out[l - 1].append((ca if l == a else 0, (cb if l == b else 10 ** 6) - (ca if l == a else 0), s))
    except (tokenize.TokenError, IndentationError, SyntaxError):
        pass
    return out[:n]
