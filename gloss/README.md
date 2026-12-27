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

A tour explains the code. `v` follows the **numbers** of one run: where each one comes from, how it is made, and in which line.

**The map** shows all of them on one page, from what goes in at the top to what is saved at the bottom. Go to one with the arrow keys: `●` marks what goes into it, `◆` what is made from it. Enter shows how it is made.

```
 THE DECAY                                                      how it is made
   z   where the muon decays          ● -92.45 m                dice ▸ table of FLUKA's decays
   N   how many particles arrive        3                       z ▸ network 1 ▸ dice

 ITS PARTICLES, ONE AFTER THE OTHER     particle 1   particle 2
   what is known before               ◆ z, N         z, N, 1 particle
```

**A number** is a chain of small steps. They stand on the left; the page of each one always has the same parts:

```
  7 Throw two random numbers     │  8  See which piece the first one hits
  │   ◂ Random numbers           │ Count the pieces that end before it. The next one is hit.
  ▼ u1 = 0.556, u2 = 0.442       │
  8 See which piece ...          │ THE CODE   src/bibim/fast.py   generate ▸ sample ▸ _batch ▸ _inputs ▸ multiplicity
  ▼ piece 3: N = 3               │ 372 ▶ b = (u[:, :1] > c / c[:, -1:]).sum(1)
  9 Read N off the piece         │       A    B━━━━━━━   C━━━━━━━━━━━━
  │   ◂ Pieces of N              │
  ▼ N = 3                        │    in the code    what it is                     in this run             comes from
 → where it goes next            │  A b              how many pieces end before u1  2                       made here
                                 │  B u[:, :1]       the first random number, u1    0.55596                 step 7
                                 │  C c / c[:, -1:]  where the pieces end           0.3388, 0.4943, ...     step 6
                                 │
                                 │ WITH THE NUMBERS
                                 │    0.55596 > 0.49426 ?   yes   end of piece 2, N = 2
                                 │    0.55596 > 0.58395 ?   no    end of piece 3, N = 3
                                 │
                                 │    ▼   piece 3: N = 3
                                 │ ✓ calculated again with NumPy from the model's files and the seed: the same
```

Space goes to the next step, and after the last one to the next number, so that the whole run can be read from start to end. A letter goes to where that part comes from, down to the dataset and the training; Backspace comes back. `x` shows all values of the arrays, `m` the map, Enter leaves
at the line of code. On a line of code, `v` opens the step that it does. `?` has the rest.

gloss only shows these numbers. A program of the project works them out and writes `.gloss/numbers.json`, because only the project knows what its numbers mean:

```
{"title": "...", "command": "...",
 "map": [{"head": "THE DECAY", "cols": ["particle 1"]}, {"name": "a row", "cells": ["id of a number"], "how": [["dice | table | net | calc", "in a word or two"]]}],
 "numbers": [{"id": "N", "name": "Number of particles", "what": "a sentence", "value": "3", "symbol": "N", "unit": "", "brief": "3 (on the map)", "steps": [
     {"key": "b", "do": "See which piece it hits", "why": "a sentence or two", "file": "src/file.py", "lines": [[372, "the text of that line"]], "way": ["the", "functions", "that", "led", "here"], "when": "run | load | training",
      "parts": [{"line": 372, "col": 5, "code": "u[:, :1]", "is": "what it is", "value": "0.556", "from": "#key of a step | id of a number | here | fixed: why", "values": [0.1, 0.2]}],
      "sums": ["{B} > 0.494 ?   yes"], "pic": {...}, "late": false, "gives": "piece 3", "note": "",
      "checks": [{"kind": "redo | data | fluka", "how": "...", "run": "3", "redo": "3", "n": 1, "diff": 0.0, "limit": 0.0, "ok": true}]}]}]}
```

Only `numbers` with an `id` each is needed, and `do` in each step. The parts get the letters A to G in their order; `{B}` in a sum is the value of part B in its colour, `{B:text}` a text in its colour. `late` puts the sums under the picture. A picture (or a list of them) is one of:

| Picture | Data |
|---|---|
| chances end to end, and where a random number falls | `{"ruler": [[name, from, to]], "at": u}` |
| a distribution, and a value in it | `{"hist": [...], "from": a, "to": b, "at": value, "axis": "...", "head": "..."}` |
| a share read off a rising curve | `{"curve": [...], "from": a, "to": b, "x": value, "y": share, "axis": "...", "head": "..."}` |
| the part of a bell curve below a value | `{"bell": value, "share": 0.48}` |
| a place on a line made of pieces | `{"line": [[name, from, to]], "at": value, "axis": "...", "head": "..."}` |
| the layers of a network, those from `on` to `to` at work | `{"net": [1, 128, 40], "on": 0, "to": 0}` |
| bars, with a reference beside them | `{"head": ["...", "..."], "rows": [[name, share, reference or null, its error, is it this one]]}` |
| a table | `{"table": ["head", ...], "rows": [[...]], "on": [rows to light up]}` |

A comparison is worth as much as the second calculation is independent: it should not call the code that it checks.

## What comes from where

- **Structure** (functions, calls, callers) comes from Python's own parser. A call on an object whose class the parser cannot know is found by the method's name; if there are several, you choose.
- **Explanations** come from Claude, and can be wrong. The code is what counts.
- Everything is kept in `.gloss/` in the project, which git ignores. Delete `.gloss/.gitignore` to keep it in git.
- **What Claude gets:** `build` sends the source files that it explains and the start of the README, and gives Claude no tools. `tour --run` also sends the recorded values: the first numbers of
  arrays, and strings up to 80 characters. Do not record a run on data that must stay private. For a question, Claude may also read and search files of the project
  folder. It cannot change anything, run anything, or read elsewhere.

## Files

`glosslib/index.py` parser · `notes.py` storage · `llm.py` Claude · `lesson.py` tours · `record.py` runs a program and writes down its values · `pic.py` draws them · `route.py` the way of the run between the steps · `ui.py` reader · `style.py` colours · `cli.py` commands · `test_gloss.py` tests: `python3 test_gloss.py`
