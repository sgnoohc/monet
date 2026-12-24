"""The code itself, read by Python's parser: files, functions, and who calls whom. No LLM here, so jumps are exact or marked as guesses.

A file is cut into units: each function or method, and the pieces of module or class code between them. Every line that is not blank
belongs to one unit. A nested function belongs to the function around it.
"""
import ast
import hashlib
import os
import re

SKIP_DIRS = {"__pycache__", "build", "dist", "node_modules", "venv", "env", "site-packages", "tests", "test"}
PLAIN = set(dir(str)) | set(dir(list)) | set(dir(dict)) | set(dir(set)) | {"sum", "mean", "min", "max", "to", "close", "flush", "size", "reshape", "astype"}      # methods of everyday objects
MAX_GUESSES = 5                                 # a method name that more classes than this share is not offered as a jump


class Call:
    __slots__ = ("line", "col", "text", "targets", "sure")

    def __init__(self, line, col, text, targets, sure):
        self.line, self.col, self.text, self.targets, self.sure = line, col, text, targets, sure


class Unit:
    """One function, or one piece of code between functions. Lines count from 1, both ends included."""

    def __init__(self, id, name, kind, file, start, end, doc="", cls=None):
        self.id, self.name, self.kind, self.file, self.start, self.end, self.doc, self.cls = id, name, kind, file, start, end, doc, cls
        self.calls = []

    @property
    def lines(self):
        return self.file.lines[self.start - 1:self.end]

    @property
    def hash(self):
        return hashlib.sha1("\n".join(self.lines).encode()).hexdigest()[:16]

    def __repr__(self):
        return f"{self.id} ({self.file.rel}:{self.start}-{self.end})"


class File:
    def __init__(self, path, rel, module):
        self.path, self.rel, self.module, self.error = path, rel, module, None
        with open(path, encoding="utf8", errors="replace") as f:
            self.text = f.read()
        self.lines = self.text.expandtabs(4).split("\n")
        if self.lines and not self.lines[-1]:
            self.lines.pop()
        self.units, self.tree = [], None

    def unit_at(self, line):
        """The unit that holds a line; for a blank line between units, the one before it."""
        best = None
        for u in self.units:
            if u.start <= line:
                best = u
        return best or (self.units[0] if self.units else None)


def find_root(path):
    """The project folder: the nearest one upward with a pyproject.toml, setup.py or .git."""
    p = os.path.abspath(path if os.path.isdir(path) else os.path.dirname(path))
    q = p
    while True:
        if any(os.path.exists(os.path.join(q, f)) for f in ("pyproject.toml", "setup.py", "setup.cfg", ".git")):
            return q
        up = os.path.dirname(q)
        if up == q:
            return p
        q = up


class Project:
    def __init__(self, path, tests=False):
        self.root = find_root(path)
        top = os.path.abspath(path)
        src = os.path.join(self.root, "src")
        self.top = src if top == self.root and os.path.isdir(src) else top
        self.files, self.units, self.by_name = [], {}, {}
        for p in self._paths(tests):
            rel = os.path.relpath(p, self.root)
            mod = os.path.relpath(p, src if p.startswith(src + os.sep) else self._import_root(p))[:-3].replace(os.sep, ".")
            f = File(p, rel, mod[:-9] if mod.endswith(".__init__") else mod)
            self._cut(f)
            self.files.append(f)
        self.modules = {f.module: f for f in self.files}
        for f in self.files:
            for u in f.units:
                self.units[u.id] = u
                if u.kind in ("function", "method"):
                    self.by_name.setdefault(u.name.split(".")[-1], []).append(u.id)
        self.classes = {}                       # "module:Class" -> [ids of base classes in the project]
        for f in self.files:
            self._classes(f)
        for f in self.files:
            self._calls(f)
        self.callers = {}
        for u in self.units.values():
            for c in u.calls:
                for t in c.targets:
                    self.callers.setdefault(t, []).append((u.id, c.line, c.sure))

    # -------------------------------------------------------------------------------------------------------------- files
    def _paths(self, tests):
        if os.path.isfile(self.top):
            return [self.top]
        out, skip = [], SKIP_DIRS - ({"tests", "test"} if tests else set())
        for d, dirs, files in os.walk(self.top):
            dirs[:] = sorted(x for x in dirs if x not in skip and not x.startswith(".") and not x.endswith(".egg-info"))
            out += [os.path.join(d, x) for x in sorted(files) if x.endswith(".py")]
        return out

    def _import_root(self, p):
        """The folder that an import starts from: the first one upward without an __init__.py."""
        d = os.path.dirname(p)
        while os.path.exists(os.path.join(d, "__init__.py")) and d != self.root:
            d = os.path.dirname(d)
        return d

    # -------------------------------------------------------------------------------------------------------------- units
    def _cut(self, f):
        try:
            f.tree = ast.parse(f.text)
        except (SyntaxError, ValueError) as e:
            f.error = f"this Python cannot parse the file ({e}); run gloss with a newer python3"
            if f.lines:
                f.units = [Unit(f"{f.module}:<file>", "<file>", "code", f, 1, len(f.lines))]
            return
        n = len(f.lines)
        self._between(f, f.tree.body, 1, n, None)
        f.units = [u for u in f.units if any(s.strip() for s in u.lines)]
        for u in f.units:                       # no blank lines at the ends
            while not f.lines[u.start - 1].strip():
                u.start += 1
            while not f.lines[u.end - 1].strip():
                u.end -= 1

    def _between(self, f, body, start, end, cls):
        """Units of a module's or class's body that fill the lines start .. end."""
        at, k = start, 0
        pre = f"{cls}." if cls else ""

        def code(a, b):
            nonlocal k
            if a <= b and any(s.strip() for s in f.lines[a - 1:b]):
                k += 1
                name = f"{pre}<{'class' if cls else 'top'} {k}>"
                f.units.append(Unit(f"{f.module}:{name}", name, "code", f, a, b, cls=cls))
        for node in body:
            if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                continue
            first = min([node.lineno] + [d.lineno for d in node.decorator_list])
            while first > at and f.lines[first - 2].lstrip().startswith("#"):         # comments right above belong to it
                first -= 1
            code(at, first - 1)
            if isinstance(node, ast.ClassDef):
                name = pre + node.name
                self._between(f, node.body, first, node.end_lineno, name)
            else:
                name = pre + node.name
                doc = (ast.get_docstring(node) or "").strip().split("\n\n")[0].replace("\n", " ")
                f.units.append(Unit(f"{f.module}:{name}", name, "method" if cls else "function", f, first, node.end_lineno, doc, cls))
            at = node.end_lineno + 1
        code(at, end)

    # -------------------------------------------------------------------------------------------------------------- calls
    def _imports(self, f, nodes):
        """Local name -> ("module", name) or ("symbol", module, name) for things of this project."""
        out = {}
        package = f.module if os.path.basename(f.path) == "__init__.py" else f.module.rpartition(".")[0]
        for n in nodes:
            if isinstance(n, ast.Import):
                for a in n.names:
                    m = a.name if a.asname else a.name.split(".")[0]
                    if a.name in self.modules or m in self.modules:
                        out[a.asname or m] = ("module", a.name if a.asname else m)
            elif isinstance(n, ast.ImportFrom):
                base = n.module or ""
                if n.level:
                    up = package.split(".")
                    up = up[:len(up) - (n.level - 1)] if n.level > 1 else up
                    base = ".".join([p for p in up if p] + ([n.module] if n.module else []))
                for a in n.names:
                    full = f"{base}.{a.name}" if base else a.name
                    if full in self.modules:
                        out[a.asname or a.name] = ("module", full)
                    elif base in self.modules:
                        out[a.asname or a.name] = ("symbol", base, a.name)
        return out

    def _symbol(self, module, name, depth=0):
        """The unit that `module.name` stands for: a function, or a class's constructor or first lines."""
        f = self.modules.get(module)
        if f is None or depth > 4:
            return None
        for id in (f"{module}:{name}", f"{module}:{name}.__init__", f"{module}:{name}.<class 1>"):
            if id in self.units:
                return id
        if f.tree is not None:                  # imported there from elsewhere
            im = self._imports(f, f.tree.body).get(name)
            if im and im[0] == "symbol":
                return self._symbol(im[1], im[2], depth + 1)
        return None

    def _classes(self, f):
        if f.tree is None:
            return
        im = self._imports(f, f.tree.body)
        for n in f.tree.body:
            if isinstance(n, ast.ClassDef):
                bases = []
                for b in n.bases:
                    if isinstance(b, ast.Name):
                        i = im.get(b.id)
                        bases.append(f"{i[1]}:{i[2]}" if i and i[0] == "symbol" else f"{f.module}:{b.id}")
                    elif isinstance(b, ast.Attribute) and isinstance(b.value, ast.Name) and im.get(b.value.id, ("",))[0] == "module":
                        bases.append(f"{im[b.value.id][1]}:{b.attr}")
                self.classes[f"{f.module}:{n.name}"] = bases

    def _method(self, cls, name, seen=()):
        if cls in seen or cls not in self.classes:
            return None
        if f"{cls}.{name}" in self.units:
            return f"{cls}.{name}"
        for b in self.classes[cls]:
            r = self._method(b, name, (*seen, cls))
            if r:
                return r
        return None

    def _calls(self, f):
        if f.tree is None:
            return
        top = self._imports(f, f.tree.body)
        every = [n for n in ast.walk(f.tree) if isinstance(n, ast.Call)]
        inner = {}
        for n in ast.walk(f.tree):
            if isinstance(n, (ast.Import, ast.ImportFrom)):
                u = f.unit_at(n.lineno)
                if u is not None and u.kind != "code":
                    inner.setdefault(u.id, []).append(n)
        for n in sorted(every, key=lambda n: (n.lineno, n.col_offset)):
            u = f.unit_at(n.lineno)
            if u is None:
                continue
            names = {**top, **self._imports(f, inner.get(u.id, ()))}
            line, col, text, targets, sure = self._target(f, u, n.func, names)
            if targets:
                u.calls.append(Call(line, col, text, targets, sure))

    def _target(self, f, u, fn, names):
        """(line, column of the name, text, [unit ids], certain)"""
        if isinstance(fn, ast.Name):
            here = (fn.lineno, fn.col_offset, fn.id)
            i = names.get(fn.id)
            if i:
                t = self._symbol(i[1], i[2]) if i[0] == "symbol" else None
            else:
                t = self._symbol(f.module, fn.id)
            return (*here, [t] if t else [], True)
        if not isinstance(fn, ast.Attribute):
            return (fn.lineno, fn.col_offset, "", [], False)
        here = (fn.end_lineno, max(fn.end_col_offset - len(fn.attr), 0), fn.attr)
        chain, v = [fn.attr], fn.value
        while isinstance(v, ast.Attribute):
            chain.append(v.attr)
            v = v.value
        if isinstance(v, ast.Name):
            i = names.get(v.id)
            if i and i[0] == "module":
                path = list(reversed(chain))
                m = i[1]
                while len(path) > 1 and f"{m}.{path[0]}" in self.modules:
                    m = f"{m}.{path.pop(0)}"
                t = self._symbol(m, path[0]) if len(path) == 1 else self.units.get(f"{m}:{'.'.join(path)}") and f"{m}:{'.'.join(path)}"
                return (*here, [t] if t else [], True)
            if i and i[0] == "symbol" and len(chain) == 1:
                t = self._method(f"{i[1]}:{i[2]}", fn.attr)
                if t:
                    return (*here, [t], True)
            if v.id in ("self", "cls") and u.cls and len(chain) == 1:
                t = self._method(f"{f.module}:{u.cls}", fn.attr)
                if t:
                    return (*here, [t], True)
            if len(chain) == 1 and f"{f.module}:{v.id}" in self.classes:
                t = self._method(f"{f.module}:{v.id}", fn.attr)
                if t:
                    return (*here, [t], True)
        guess = [i for i in self.by_name.get(fn.attr, ()) if self.units[i].kind == "method"]      # an object of unknown class: by the method's name
        return (*here, guess if 0 < len(guess) <= MAX_GUESSES and fn.attr not in PLAIN else [], False)

    # ------------------------------------------------------------------------------------------------------------- lookup
    def find(self, text):
        """Units whose id matches what someone typed: exact, then by the end of the name, then anywhere."""
        if text in self.units:
            return [text]
        t = text.replace("/", ".")
        ends = [i for i in self.units if re.search(r"(^|[.:])" + re.escape(t) + "$", i)]
        return ends or [i for i in self.units if t.lower() in i.lower()]

    def reach(self, starts, links=None, depth=99):
        """Units that can run after `starts`, nearest first. links: extra {id: [ids]}, e.g. those that Claude found."""
        seen, now = list(starts), list(starts)
        known = set(seen)
        for _ in range(depth):
            new = []
            for i in now:
                nxt = [t for c in self.units[i].calls if c.sure for t in c.targets] + list((links or {}).get(i, ()))
                for t in nxt:
                    if t in self.units and t not in known:
                        known.add(t)
                        new.append(t)
            if not new:
                break
            seen += new
            now = new
        return seen
