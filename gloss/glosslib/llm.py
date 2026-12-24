"""Claude, through the `claude` command: explanations and tours as JSON, questions as a stream of text.

It never gets more than reading: explaining runs without any tool, questions may read files of the project folder and nothing else.
"""
import json
import os
import shutil
import subprocess
import threading
import time

READER = """The reader is a physicist and an experienced programmer who did not write this code (an AI did) and now reviews all of it, line by line. They want to
understand what every part does, why it is there, and how the data flows, and to notice mistakes. Write for that reader:
- Plain, short sentences. Explain the idea first, then the mechanics. No filler, no praise, no "this code".
- Say what the data is: shapes such as [particles, 7], types, units (cm, ns, GeV), and what one row or one entry means.
- Explain tricks: indexing, broadcasting, cumulative sums, masks, random-number streams, anything that a reader would stop at. Name the reason if the code or its comments give one; if you
  infer it, say "probably".
- Never invent. If something cannot be known from what you see, say so. Do not restate a line that is obvious.
- Text only: no Markdown, no LaTeX. Write formulas in one line with plain characters, e.g. R = |sum exp(i phi)| / k."""

FLOW = {"type": "array", "items": {"type": "object", "properties": {"name": {"type": "string"}, "what": {"type": "string"}}, "required": ["name", "what"]}}
UNITS = {"type": "object", "required": ["units"], "properties": {"units": {"type": "array", "items": {"type": "object", "required": ["id", "summary", "why", "in", "out", "blocks"], "properties": {
    "id": {"type": "string"}, "summary": {"type": "string"}, "why": {"type": "string"}, "in": FLOW, "out": FLOW,
    "blocks": {"type": "array", "items": {"type": "object", "required": ["start", "title", "text"], "properties": {
        "start": {"type": "integer"}, "title": {"type": "string"}, "text": {"type": "string"}, "in": FLOW, "out": FLOW, "watch": {"type": "string"},
        "goes_to": {"type": "array", "items": {"type": "string"}}}}}}}}}}
TOUR = {"type": "object", "required": ["title", "intro", "steps"], "properties": {"title": {"type": "string"}, "intro": {"type": "string"}, "steps": {"type": "array", "items": {
    "type": "object", "required": ["unit", "line", "head", "text", "data"], "properties": {"unit": {"type": "string"}, "line": {"type": "integer"}, "head": {"type": "string"},
                                                                                    "text": {"type": "string"}, "data": {"type": "string"}}}}}}


class ClaudeError(RuntimeError):
    pass


def available():
    return shutil.which("claude") is not None


def _command(model, system, *more):
    exe = shutil.which("claude")
    if exe is None:
        raise ClaudeError("the `claude` command is not installed here")
    return [exe, "-p", "--restricted", "--strict-mcp-config", "--system-prompt", system, *(("--model", model) if model else ()), *more]


def _env():
    """Without the variables of a Claude session that gloss may have been started from."""
    return {k: v for k, v in os.environ.items() if not (k == "CLAUDECODE" or k.startswith("CLAUDE_CODE_") or k in ("CLAUDE_PID", "CLAUDE_JOB_DIR"))}


def ask_json(prompt, schema, model=None, cwd=None, timeout=1500):
    """-> (object, dollars at list price)."""
    cmd = _command(model, "You explain source code to its reviewer.\n" + READER, "--tools", "", "--no-session-persistence", "--output-format", "json", "--json-schema", json.dumps(schema))
    try:
        r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=timeout, cwd=cwd, env=_env())
    except subprocess.TimeoutExpired:
        raise ClaudeError(f"no answer within {timeout} s")
    try:
        o = json.loads(r.stdout)
    except ValueError:
        raise ClaudeError((r.stderr or r.stdout).strip()[-400:] or f"claude ended with code {r.returncode}")
    if o.get("is_error") or not isinstance(o.get("structured_output"), dict):
        raise ClaudeError(str(o.get("result") or o.get("subtype"))[:400])
    return o["structured_output"], o.get("total_cost_usd") or 0.0


# ------------------------------------------------------------------------------------------------------------------- prompts
def numbered(f, a, b):
    return "\n".join(f"{i:5d}  {f.lines[i - 1]}" for i in range(a, b + 1))


def about(p, limit=5000):
    for name in ("README.md", "README.rst", "README.txt", "README"):
        q = os.path.join(p.root, name)
        if os.path.isfile(q):
            with open(q, encoding="utf8", errors="replace") as f:
                return f.read()[:limit]
    return "(no README)"


def symbols(p):
    return "\n".join(f"{u.id}" + (f"  - {u.doc[:110]}" if u.doc else "") for u in p.units.values() if u.kind != "code")


def explain_prompt(p, f, units):
    ids = "\n".join(f"- {u.id}   lines {u.start}-{u.end}" for u in units)
    return f"""<about_the_project>
{about(p)}
</about_the_project>

<functions_of_the_project>
{symbols(p)}
</functions_of_the_project>

<file path="{f.rel}">
{numbered(f, 1, len(f.lines))}
</file>

Explain these units of the file, all of them, each with exactly the id given:
{ids}

For each unit:
- summary: one sentence, what it does.
- why: 2 to 5 sentences: its role in the whole program, who needs it and when it runs, and the idea behind it.
- in, out: the data that goes in and comes out (arguments, attributes read, files; return values, things changed in place), each with its shape, unit and meaning in a few words. Empty for plain
  imports or constants.
- blocks: cut the unit into consecutive blocks that each do one thing, usually 2 to 12 lines, so that the reader can follow with one glance per block. A one-line block is right for a dense or
  tricky line; do not pack several ideas into one block. `start` is the line number (as shown) of the block's first line; a block ends where the next one starts, and the first one starts at the
  unit's first line. For each block: a title of 2 to 7 words; text of 1 to 6 sentences; in and out only where they help to follow the data; watch: one sentence about something a reviewer
  should check or could misread (a possible bug, a hidden assumption, a unit, an edge case), and leave it out if there is nothing; goes_to: ids, from the list above, of functions that the block
  calls or hands over to, above all those that are hard to see (calls through an attribute, __call__, callbacks, threads)."""


def tour_prompt(p, notes, question, starts, units):
    show = []
    for i in units:
        u, n = p.units[i], notes.get(p.units[i])
        if n is None:
            show.append(f"## {i}  ({u.file.rel}, lines {u.start}-{u.end}) {u.doc}")
            continue
        show.append(f"## {i}  ({u.file.rel}, lines {u.start}-{u.end}): {n['summary']}\n" + "\n".join(
            f"   {u.start + b['start']}-{u.start + b['end']}: {b['title']}" + (f"  -> {', '.join(b['goes_to'])}" if b["goes_to"] else "") for b in n["blocks"]))
    code, room = [], 4000                       # lines of source that go along, nearest to the start first
    for i in units:
        u = p.units[i]
        room -= u.end - u.start + 1
        if room < 0:
            break
        code.append(f"<code unit=\"{i}\">\n{numbered(u.file, u.start, u.end)}\n</code>")
    code = "\n\n".join(code)
    return f"""<about_the_project>
{about(p, 3000)}
</about_the_project>

<units>
{chr(10).join(show)}
</units>

{code}

Make a guided tour through this code that answers: {question}
It starts at: {', '.join(starts)}

The steps follow the order in which things happen when the program runs, going into a function where that matters and coming back out, as a debugger would, but stopping only where the reader learns
something: 10 to 25 steps. The same function may come up several times at different lines. For each step:
- unit: an id from the list; line: the line number (as shown) where the reader should look, inside that unit.
- head: 3 to 8 words. text: 2 to 5 sentences: what happens here at this moment of the run, and how we got here from the step before.
- data: the state of the data at this moment, one item per line, in the form `name [shape] meaning`, only what matters for the story. Follow one small example through the whole tour if that helps; you
  have not run the code, so say in the intro that its numbers are made up.
title: a few words. intro: 2 or 3 sentences on what the tour shows."""


# --------------------------------------------------------------------------------------------------------------------- work
def batches(units, size=230):
    """Units of one file, in groups of about `size` lines."""
    out, n = [[]], 0
    for u in units:
        k = u.end - u.start + 1
        if out[-1] and n + k > size:
            out.append([])
            n = 0
        out[-1].append(u)
        n += k
    return [b for b in out if b]


def explain(p, notes, f, units, model=None):
    """Explain units of one file and save them -> (units that came back, dollars)."""
    o, usd = ask_json(explain_prompt(p, f, units), UNITS, model)
    want, done = {u.id: u for u in units}, []
    for raw in o.get("units") or []:
        u = want.pop(str(raw.get("id")).split("   ")[0].strip(), None)
        if u is not None:
            notes.save(u, raw)
            done.append(u)
    return done, usd


def make_tour(p, notes, question, starts, model=None):
    units = p.reach(starts, notes.links())[:140]
    o, usd = ask_json(tour_prompt(p, notes, question, starts, units), TOUR, model)
    steps = []
    for s in o["steps"]:
        u = p.units.get(s["unit"])
        if u is not None:
            steps.append({"unit": u.id, "line": min(max(int(s["line"]), u.start), u.end) - u.start, "head": s["head"], "text": s["text"], "data": s["data"]})
    if not steps:
        raise ClaudeError("the tour that came back had no usable step")
    t = {"title": o["title"], "question": question, "intro": o["intro"], "steps": steps, "when": time.strftime("%Y-%m-%d %H:%M")}
    notes.add_tour(t)
    return t, usd


class Question(threading.Thread):
    """A question to Claude about a place in the code; the answer grows in .text while it runs."""

    def __init__(self, p, prompt, model=None, session=None):
        super().__init__(daemon=True)
        self.p, self.prompt, self.model, self.session = p, prompt, model, session
        self.text, self.doing, self.error, self.done, self.proc = "", "thinking", None, False, None

    def run(self):
        try:
            self._run()
        except (ClaudeError, OSError) as e:
            self.error = str(e)
        self.done = True

    def _run(self):
        system = ("You answer questions about a code base while its reviewer reads it in a terminal. You may read and search the files of the project to be sure; check rather than guess. Answer the question "
                  "first, briefly, then what else they need. Refer to code as file.py:line.\n" + READER)
        cmd = _command(self.model, system, "--tools", "Read,Grep,Glob", "--allowedTools", "Read,Grep,Glob", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
                       *(("--resume", self.session) if self.session else ()))
        self.proc = q = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=self.p.root, env=_env())
        errors = []
        threading.Thread(target=lambda: errors.extend(q.stderr.read().splitlines()), daemon=True).start()
        q.stdin.write(self.prompt)
        q.stdin.close()
        final = None
        for line in q.stdout:
            try:
                o = json.loads(line)
            except ValueError:
                continue
            self.session = o.get("session_id") or self.session
            if o.get("type") == "stream_event":
                e = o["event"]
                if e.get("type") == "content_block_start" and e["content_block"].get("type") == "text" and self.text:
                    self.text += "\n\n"
                d = e.get("delta") or {}
                if d.get("type") == "text_delta":
                    self.text += d["text"]
                    self.doing = "answering"
            elif o.get("type") == "assistant":
                for c in o["message"].get("content", []):
                    if c.get("type") == "tool_use":
                        i = c.get("input", {})
                        self.doing = f"reading {os.path.basename(str(i.get('file_path') or i.get('pattern') or ''))}"
            elif o.get("type") == "result":
                final = o
        q.wait()
        if final is None or final.get("is_error"):
            raise ClaudeError(str((final or {}).get("result") or " ".join(errors)[-300:] or f"claude ended with code {q.returncode}"))
        self.text = self.text.strip() or str(final.get("result") or "").strip()

    def stop(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()


def question_prompt(p, notes, unit, a, b, question):
    n = notes.get(unit)
    block = next((q for q in (n or {}).get("blocks", []) if unit.start + q["start"] == a), None)
    who = "\n".join(f"- {i} calls it at line {l}{'' if sure else ' (perhaps)'}" for i, l, sure in p.callers.get(unit.id, [])[:20])
    return f"""I am reading {unit.file.rel}, in {unit.id}, lines {a}-{b}:

{numbered(unit.file, a, b)}

The whole unit (lines {unit.start}-{unit.end}):
{numbered(unit.file, unit.start, unit.end)}

Its callers:
{who or '- none that the parser can see'}

The explanation I see beside it: {(n or {}).get('summary', '(none yet)')} {block['title'] + ': ' + block['text'] if block else ''}

My question: {question}"""
