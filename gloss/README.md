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

| | |
|---|---|
| `j k h l w b 0 $ gg G 12G Ctrl-d Ctrl-u zz / n N` | as in vim |
| `]` `[` and `}` `{` | next, previous block; next, previous function |
| `gd` or Enter | go into the function under the cursor (`)` `(`: next, previous call) |
| `gr` | who calls this function |
| `Ctrl-o` Tab | back, forward |
| `t`, then Space and Backspace | a guided tour, step by step; `T` leaves it and comes back |
| `f` | how the data changes: along the tour, or along the way you came |
| `?` | ask Claude about this block; again to ask further. `A`: earlier questions here |
| `mu` `mx` `mm` | block understood; to fix, with a remark; clear. `U`: next block without a mark |
| `p` `e` `o` | find a function, a file, a function of this file |
| `s` `<` `>` | swap the sides, change their widths (remembered in `~/.config/gloss.json`) |
| `H` `:q` | all keys; quit |

In the margin of the code: `·` a block starts, `✓` understood, `✗` to fix, `~` understood, but the code has changed since. Underlined names can be followed.

## Reviewing

```bash
gloss status ~/work/mypackage        # explained and understood, file by file
gloss todo ~/work/mypackage          # your remarks as a Markdown list
gloss tour ~/work/mypackage --from train --question "Where do the random numbers come from?"
```

## What comes from where

- **Structure** (functions, calls, callers) comes from Python's own parser. A call on an object whose class the parser cannot know is found by the method's name; if there are several, you choose.
- **Explanations** come from Claude, and can be wrong. The code is what counts.
- Everything is kept in `.gloss/` in the project, which git ignores. Delete `.gloss/.gitignore` to keep it in git.
- **What Claude gets:** `build` sends the source files that it explains and the start of the README, and gives Claude no tools. For a question, Claude may also read and search files of the project
  folder. It cannot change anything, run anything, or read elsewhere.

## Files

`glosslib/index.py` parser · `notes.py` storage · `llm.py` Claude · `ui.py` reader · `style.py` colours · `cli.py` commands · `test_gloss.py` tests: `python3 test_gloss.py`
