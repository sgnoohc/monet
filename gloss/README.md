# gloss

Read a Python project with explanations in the margin. The code is on one side; on the other, level with it, stands what each block does, what data
goes in and out, and what to check. Moving is as in vim. You can follow calls, take guided tours through a run, ask Claude about the block you are on,
and keep track of what you have reviewed.

A *gloss* is an explanation written in the margin of a text.

## Start

```bash
ln -s ~/monet/gloss/gloss ~/bin/gloss             # once

gloss build ~/work/mypackage --from main          # Claude explains what runs after main(), and makes a tour of it
gloss build ~/work/mypackage                      # ... or everything
gloss ~/work/mypackage                            # read (H: keys, t: tours, e: files)
gloss ~/work/mypackage --at Generator.generate    # start at a function or at file.py:120
```

Needs Python 3.8 or newer and nothing else. `build`, `tour` and questions need the `claude` command (Claude Code), signed in. Reading does not.

`build` only asks about what is new or has changed, so it can be stopped and started again at any time, also while you read.
In the reader, `E` explains the function you are in. `--dry-run` lists what would be asked, `--model sonnet` takes a cheaper model, `--jobs` sets how many questions run at once.

## Keys

**`?` shows all keys, at any point,** those for what you are doing first. The last row of the window always shows the most useful ones for the moment, also after the first key of a pair such as `g` or `m`.

| | |
|---|---|
| `j k h l w b 0 $ gg G 12G Ctrl-d Ctrl-u zz / n N * #` | as in vim |
| `S` | search a keyword in all code and all explanations: a list of the hits, Enter goes there, then `n` `N` jump from hit to hit across files. `S` again: the list; Esc: done |
| `g*` | the same for the word under the cursor |
| `,` Space | highlighting off, until the next search or `n` (also `:noh`). Another leader: `"leader"` in `~/.config/gloss.json` |
| `]` `[` and `}` `{` | next, previous block; next, previous function |
| `gd` or Enter | go into the function under the cursor (`)` `(`: next, previous call) |
| `gr` | who calls this function |
| `Ctrl-o` Tab | back, forward |
| `t`, then Space and Backspace | a guided tour, line by line (below); `T` leaves it and comes back |
| `c` `.` `x` `s` | in a tour: its chapters; the step that teaches the cursor's line; more about this step; the box under or beside the code |
| `f` | how the data changes: along the tour, or along the way you came |
| `a` | ask Claude about this block; again to ask further. `A`: earlier questions here |
| `mu` `mx` `mm` | block understood; to fix, with a remark; clear. `U`: next block without a mark |
| `e` | the files by folder, beside the code, which shows the one you are on: arrows move, typing narrows, Enter opens, Esc goes back. `3/18`: blocks understood, `✗`: some to fix, `-`: not explained |
| `gt` `gT` | next, previous file |
| `Ctrl-^` | the file you were in before; again: back. A file opens where you left it |
| `p` `o` | find a function; a function of this file |
| `s` `<` `>` | swap the sides, change their widths (remembered in `~/.config/gloss.json`) |
| `:q` | quit |

In the margin of the code: `·` a block starts, `✓` understood, `✗` to fix, `~` understood, but the code has changed since. Underlined names can be followed.

## Reviewing

```bash
gloss status ~/work/mypackage        # explained and understood, file by file
gloss todo ~/work/mypackage          # your remarks as a Markdown list
```

## Tours

A tour teaches one run of the program, line by line, with the values that the variables really had:

```bash
gloss tour ~/work/mypackage --from train --run "python3 train.py --small"      # or a command that the project's pyproject.toml defines
gloss tour ~/work/mypackage --from train --question "Where do the random numbers come from?"      # without running it: no real values
```

`--run` runs the command once and writes down what each line does. **The recording decides what the tour contains:** every statement after `--from` that ran, once, in the order in which it ran first.
Claude groups them into chapters and explains them, and can leave none out; a line that it gives no explanation for says so. Take a small case, and run it where the program may run (on a cluster:
in a job, `srun ... gloss tour ...`). A line taken again in a loop shows its values in the next rounds too.

**You choose how deep to go** when you start a tour, and change it on the way with `+` and `-`:

| depth | |
|---|---|
| 1 Big picture | the stages of the run, in everyday words |
| 2 Chapters | what each piece of the code achieves, and where it gets to |
| 3 Key lines | also the few lines in each chapter that do the work |
| 4 Every line | everything that ran, with every way in, out and around |

A strip under the box shows the levels side by side, with more detail to the right. The bright frame is the level you are on; `-` and `+` point to where they lead:

```
┌─ ▂ Big picture ────────┐       ┏━ ▄ Chapters ━━━━━━━━━━━┓       ┌─ ▆ Key lines ──────────┐       ┌─ █ Every line ─────────┐
│ Part 4/9               │   -   ┃ Chapter 26/49          ┃   +   │ 3 key lines            │       │ 20 steps               │
│ Draw how many          │ ◀━━━━ ┃ Seed and enter the     ┃ ━━━━▶ │ Turn the seed into a   │       │ Enter the sampler      │
│ particles arrive       │       ┃ sampler                ┃       │ generator              │       │                        │
└────────────────────────┘       ┗━━━━━━━━━━━━━━━━━━━━━━━━┛       └────────────────────────┘       └────────────────────────┘
```

Each `+` or `-` moves one frame, at the same place in the run; `-` and then `+` come back to the same step. Space goes on at the level you are on. A key line holds the steps that lead to it. In a low
window the strip is one row. gloss remembers the level.

Long lines of code go on in the next row, and the box uses the width of the window. A diagram that Claude drew has a fixed width: in a window too narrow for it, the recorded values stand in its place.

On a tour the window has two parts. At the top is the code, dimmed except for the line that the step is about (`▶`). Under it is **one box, and it is all there is to read:** what the line does, and a
diagram of what happens to the data. Space goes on. Everything else is kept back: `x` shows the recorded values (drawn from the recording, not by Claude), why the line is there, new words, a question
with its answer, and where the chapter has got to; the lower edge of the box says what there is. `s` puts the box beside the code instead. The box stays while you move around in the code: Space
goes back to the step, and `.` goes to the step of the line that you are on.

Between the lines that it explains, a tour follows the run literally. An arrow beside the code leads from the line before to this one, and the box has the arrow's colour:

| | |
|---|---|
| `┏━━━ ┃ ┗━━▶` | the run goes on, down or back up; `◀ from line 529`: from a place that the window does not show; `═══▶`: from another file. The upper edge of the box says it in words: `line 26 ━━ jumps ━━▶ line 28` |
| `→ Into f` | a stop of its own when the run enters a function: who called it, and what it is given |
| `← Back in f` | ... when it comes back: what the function gave back, and what the waiting line makes of it |
| `↻` | lines that were explained before run again, such as the other rounds of a loop: which, how often and in what order |
| `┊` | lines that the run passes, with the reason, such as ``passed: `a.threads` was false`` |
| `⋯` | lines that run but that this tour leaves out, such as the options of the other commands: which |
| `•` `×` | explained already; never ran |

These stops come from the recording alone. Every line that the run took is either explained or inside such a stop. Not in it: what runs while a file is imported, and code outside the project.

A tour asks Claude once per chapter. For bibim, one decay is about 530 different statements (8,000 with the repeats) in 49 chapters: 7 minutes, and 11 dollars at list price. One more request writes the big picture and picks the key lines. If the code changes, the tour says so at the steps concerned; make it again with the same command.

## The numbers

A tour explains the code. `v` follows the **numbers** of one run through it: the function that is running, what each of its lines gave, and under the line that computes a number, the formula with the values in it.

```
 3/8 How many particles reach the boundary  9 of 13        src/bibim/fast.py   generate ▸ sample ▸ _batch ▸ multiplicity

 369       p = torch.softmax(_mlp((z / Z_SCALE_CM).float()...      ▏ p = [0.338815, 0.155443, 0.0896895, …]  1 × 40
 370 ▶     c = torch.cumsum(p, 1)                                  ▏ c = [0.338815, 0.494258, 0.583947, …]  1 × 40
 371       u = torch.rand((z.shape[0], 2), ...                     ▏ u = [0.55596, 0.442023]  1 × 2
 372 ▶     b = (u[:, :1] > c / c[:, -1:]).sum(1)                   ▏ b = 2
 ┏━ = Bin of N computed ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓
 ┃ b = the first bin with C_b ≥ u1                      │ made from                      ┃
 ┃   C[1] = 0.494258  <  u1 = 0.55596  ≤  C[2] = 0.584  │  1  =  Chances of N   line 369 ┃
 ┃ in the code                                          │  2  R  Random number  line 371 ┃
 ┃   u1   u[:, :1] = 0.55596                            │                                ┃
 ┃ ✓ redone: the same                                                                    ┃
 ┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛
 373       lo, hi = self.n_lo[b], self.n_hi[b]
```

Lines that have not run yet have no value. `↓` goes to the next number, and so through the code. `m` shows only the maths, `o` the code of the training that made a table or weights, `l` a list of all numbers.

The letters say where a number comes from: `R` random, `D` a dataset, `W` trained weights, `S` a setting, `=` computed. `1` to `9` go to what it is made from, `u` to where it is used, Backspace back. `x` shows
all values of an array, Enter leaves at the line of code, `!` the next comparison that does not agree. `?` has the rest. On a line of code, `v` opens the number that the line computes.

gloss only shows these numbers. A program of the project works them out and writes `.gloss/numbers.json`, because only the project knows its formulas:

```
{"title": "...", "stages": [{"name": "..."}],
 "items": [{"id": "b", "stage": 0, "name": "Bin of N", "kind": "random | data | weight | setting | result", "symbol": "b", "value": "3", "unit": "",
            "math": ["the formula"], "put": ["the formula with its numbers"], "say": "a sentence", "of": [["id of an input", "how it is used"]],
            "at": ["src/file.py", 372, "the text of that line"], "values": [0.1, 0.2], "shape": [2],
            "checks": [{"kind": "redo | data | fluka", "how": "...", "run": "3", "redo": "3", "n": 1, "diff": 0.0, "limit": 0.0, "ok": true}]}]}
```

Only `id` is needed. To show a number in the code, the file also holds the run, written while it happens:

```
"calls":  [{"fn": "multiplicity", "file": "src/file.py", "from": 366, "by": index of the calling one or null, "line": the line there}],
"events": [[begin, end, index of the call, line, [["name", "value before"]], [["name", "value after"]]]],
```

`begin` and `end` count upwards through the run. An item then has `"runs": [indices of the events that compute it]`, `"begin": true` if it is what goes into the last of them, `"code": [["symbol", "what the code calls it", "value"]]`, and `"made": [file,
line, text]` for the code outside the run that made it. `chart` may hold bars (`{"head": [...], "rows": [[name, share, reference or null, its error, is it this one]]}`), a ruler from 0 to 1 (`{"ruler": [[name, from, to]], "at": u}`) or a distribution
(`{"hist": [...], "from": a, "to": b, "at": value, "axis": "...", "head": "..."}`). A comparison is worth as much as the second calculation is independent: it should not call the code that it checks.

## What comes from where

- **Structure** (functions, calls, callers) comes from Python's own parser. A call on an object whose class the parser cannot know is found by the method's name; if there are several, you choose.
- **Explanations** come from Claude, and can be wrong. The code is what counts.
- Everything is kept in `.gloss/` in the project, which git ignores. Delete `.gloss/.gitignore` to keep it in git.
- **What Claude gets:** `build` sends the source files that it explains and the start of the README, and gives Claude no tools. `tour --run` also sends the recorded values: the first numbers of
  arrays, and strings up to 80 characters. Do not record a run on data that must stay private. For a question, Claude may also read and search files of the project
  folder. It cannot change anything, run anything, or read elsewhere.

## Files

`glosslib/index.py` parser · `notes.py` storage · `llm.py` Claude · `lesson.py` tours · `record.py` runs a program and writes down its values · `pic.py` draws them · `route.py` the way of the run between the steps · `ui.py` reader · `style.py` colours · `cli.py` commands · `test_gloss.py` tests: `python3 test_gloss.py`
