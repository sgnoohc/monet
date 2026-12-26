"""What gloss knows about a project beyond the code: explanations, tours, questions, review marks. All in <project>/.gloss, which git ignores.

notes/<module>.json   {unit id: {"hash", "summary", "why", "in", "out", "blocks": [...]}}; block lines count from the unit's first line (0)
tours.json            [{"title", "question", "intro", "run", "chapters", "hashes", "steps": [{"unit", "line", "end", "kind", "head", "text", "pic", "values", ...}]}]; line as above, the rest: lesson.py
marks.json            {"unit id|first line of the block": {"state", "remark", "hash", "when", "code"}}
asks.jsonl            one question and its answer per line
"""
import json
import os
import threading
import time

LOCK = threading.RLock()


def _read(path, default):
    try:
        with open(path, encoding="utf8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


class Notes:
    def __init__(self, project):
        self.p = project
        self.dir = os.path.join(project.root, ".gloss")
        self.notes, self.tours, self.seen = {}, [], None
        self.reload()
        self.marks = _read(self._path("marks.json"), {})
        self.asks = []
        try:
            with open(self._path("asks.jsonl"), encoding="utf8") as f:
                self.asks = [json.loads(l) for l in f if l.strip()]
        except (OSError, ValueError):
            pass

    def _stamp(self):
        out = []
        for q in (self._path("notes"), self._path("tours.json")):
            try:
                out.append(os.stat(q).st_mtime_ns)
            except OSError:
                out.append(0)
        return out

    def reload(self):
        """Read explanations and tours again if another gloss has written some. -> whether it did"""
        with LOCK:
            now = self._stamp()
            if now == self.seen:
                return False
            d = self._path("notes")
            for name in sorted(os.listdir(d)) if os.path.isdir(d) else ():
                if name.endswith(".json"):
                    self.notes.update(_read(os.path.join(d, name), {}))
            self.tours, self.seen = _read(self._path("tours.json"), []), now
            return True

    def _path(self, *p):
        return os.path.join(self.dir, *p)

    def _write(self, obj, *p):
        path = self._path(*p)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        ignore = self._path(".gitignore")
        if not os.path.exists(ignore):
            with open(ignore, "w") as f:
                f.write("# made by gloss; delete this file to keep the explanations in git\n*\n")
        with open(path + ".tmp", "w", encoding="utf8") as f:
            json.dump(obj, f, indent=1, ensure_ascii=False)
        os.replace(path + ".tmp", path)

    # ------------------------------------------------------------------------------------------------------- explanations
    def get(self, unit):
        """The explanation of a unit, or None. One of older code is marked with stale = True."""
        n = self.notes.get(unit.id)
        return None if n is None else dict(n, stale=n["hash"] != unit.hash)

    def missing(self, units):
        return [u for u in units if u.id not in self.notes or self.notes[u.id]["hash"] != u.hash]

    def save(self, unit, raw):
        """Store Claude's explanation of a unit, with its blocks made to cover the unit without gaps or overlaps."""
        with LOCK:
            mod = unit.file.module
            self.notes.update(_read(self._path("notes", (mod or "top") + ".json"), {}))       # another gloss may have added some
            self.notes[unit.id] = clean(self.p, unit, raw)
            self._write({k: v for k, v in self.notes.items() if k.partition(":")[0] == mod}, "notes", (mod or "top") + ".json")

    def links(self):
        """{unit id: [unit ids]}: where the code goes, as far as the parser could not see it."""
        return {k: [t for b in n["blocks"] for t in b["goes_to"]] for k, n in self.notes.items()}

    def blocks(self, f):
        """[(first line, last line, unit, number in the unit, block or None)] of a file, in order."""
        out = []
        for u in f.units:
            n = self.get(u)
            if n is None or n["stale"]:
                out.append((u.start, u.end, u, 0, None))
                continue
            for i, b in enumerate(n["blocks"]):
                out.append((u.start + b["start"], u.start + b["end"], u, i, b))
        return out

    # ------------------------------------------------------------------------------------------------------------- tours
    def add_tour(self, tour):
        with LOCK:
            self.tours = [t for t in self.tours if t["title"] != tour["title"]] + [tour]
            self._write(self.tours, "tours.json")

    # ------------------------------------------------------------------------------------------------------------- marks
    def key(self, unit, first):
        return f"{unit.id}|{first - unit.start}"

    def mark(self, unit, first, state, remark=None):
        """state: "ok", "fix", or None to clear."""
        with LOCK:
            k = self.key(unit, first)
            if state is None:
                self.marks.pop(k, None)
            else:
                self.marks[k] = {"state": state, "remark": remark or "", "hash": unit.hash, "when": time.strftime("%Y-%m-%d %H:%M"),
                                 "code": unit.file.lines[first - 1].strip()}
            self._write(self.marks, "marks.json")

    def marked(self, unit, first):
        """The mark of a block; an "ok" of older code counts as "changed"."""
        m = self.marks.get(self.key(unit, first))
        if m and m["hash"] != unit.hash:
            return dict(m, state="changed" if m["state"] == "ok" else m["state"])
        return m

    # ------------------------------------------------------------------------------------------------------------- asks
    def add_ask(self, a):
        with LOCK:
            self.asks.append(a)
            os.makedirs(self.dir, exist_ok=True)
            with open(self._path("asks.jsonl"), "a", encoding="utf8") as f:
                f.write(json.dumps(a, ensure_ascii=False) + "\n")

    def asked(self, unit, first=None):
        return [a for a in self.asks if a["unit"] == unit.id and (first is None or a["line"] == first - unit.start)]


def clean(p, unit, raw):
    text = lambda v: " ".join(str(v or "").split())
    flow = lambda v: [{"name": text(q.get("name")), "what": text(q.get("what"))} for q in (v or []) if isinstance(q, dict) and q.get("name")]
    n = unit.end - unit.start
    got = []
    for b in raw.get("blocks") or []:
        try:
            a = int(b["start"]) - unit.start
        except (KeyError, TypeError, ValueError):
            continue
        if 0 <= a <= n and a not in [q["start"] for q in got]:
            got.append({"start": a, "end": a, "title": text(b.get("title")), "text": str(b.get("text") or "").strip(), "in": flow(b.get("in")), "out": flow(b.get("out")),
                        "watch": text(b.get("watch")), "goes_to": [t for t in b.get("goes_to") or [] if t in p.units and t != unit.id]})
    got.sort(key=lambda b: b["start"])
    if not got:
        got = [{"start": 0, "end": n, "title": text(raw.get("summary")), "text": "", "in": [], "out": [], "watch": "", "goes_to": []}]
    got[0]["start"] = 0                         # the blocks cover the unit
    for a, b in zip(got, got[1:] + [None]):
        a["end"] = n if b is None else b["start"] - 1
    return {"hash": unit.hash, "summary": text(raw.get("summary")), "why": str(raw.get("why") or "").strip(), "in": flow(raw.get("in")), "out": flow(raw.get("out")), "blocks": got}
