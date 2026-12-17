#!/usr/bin/env python3
"""Record meetings from the Mac's microphone and transcribe them locally, live.

  meeting_rec.py start [--name NAME]    record now (sox, 60 s chunks) + rolling transcript
  meeting_rec.py stop                   stop; the last chunk is transcribed, then it exits
  meeting_rec.py status                 what is recording, where, how long
  meeting_rec.py latest [--minutes N]   transcript of the last N minutes (default 5), incl. the chunk in progress
  meeting_rec.py note "TEXT"            add a time-stamped side note to the current recording
  meeting_rec.py skip SUBJECT [--date YYYY-MM-DD]   don't prompt for that meeting that day
  meeting_rec.py watch                  calendar watcher: asks Record/Skip as each meeting starts
                                        (run it inside a terminal that has microphone permission)

Files: ~/voice-notes/<YYYYMMDD-HHMMSS>-<name>/ holds rec-NNN.wav, rec-NNN.txt, transcript-live.md
and side-notes.md; after stop, diarize.py adds transcript-speakers.md (who said what). Rules for the watcher come from the JSON file named by $LORI_MEETING_RULES, else
~/.lori/meeting_rules.json:
  {"never_record": ["subject substring", ...], "ask_timeout_s": 120, "grace_min": 5, "max_overrun_min": 60}
Needs: sox (rec), whisper-cli, ggml-large-v3-turbo.bin and ggml-silero-v5.1.2.bin in ~/.cache/whisper-models.
"""

import argparse
import ctypes
import datetime as dt
import json
import os
import re
import signal
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
LORI = os.path.expanduser("~/.lori")
STATE = os.path.join(LORI, "meeting_rec.json")
SKIPS = os.path.join(LORI, "meeting_rec_skips.json")
NOTES_ROOT = os.path.expanduser("~/voice-notes")
MODELS = os.path.expanduser("~/.cache/whisper-models")
WHISPER = ["whisper-cli", "-m", f"{MODELS}/ggml-large-v3-turbo.bin",
           "--vad", "-vm", f"{MODELS}/ggml-silero-v5.1.2.bin", "-l", "auto"]
CHUNK_S = 60


# ── small helpers ──────────────────────────────────────────────────────────
def now():
    return dt.datetime.now().astimezone()


def load_json(path, default):
    try:
        try:  # OneDrive online-only files need this to download on open
            ctypes.CDLL("libc.dylib").setiopolicy_np(3, 0, 2)
        except Exception:
            pass
        with open(path) as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def save_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, indent=1, default=str)
    os.replace(tmp, path)


def alive(pid):
    try:
        os.kill(int(pid), 0)
        return True
    except (OSError, TypeError, ValueError):
        return False


def notify(msg):
    subprocess.run(["osascript", "-e", 'on run argv\ndisplay notification (item 1 of argv) with title "lori"\nend run', msg],
                   capture_output=True)


def ask(msg, buttons, timeout_s):
    """Dialog; returns the button pressed, or None if nobody answered in time."""
    script = ('on run argv\nset r to display dialog (item 1 of argv) buttons {"%s", "%s"} default button "%s" '
              'with title "lori" giving up after (item 2 of argv as integer)\n'
              'if gave up of r then return ""\nreturn button returned of r\nend run') % (buttons[0], buttons[1], buttons[1])
    r = subprocess.run(["osascript", "-e", script, msg, str(timeout_s)], capture_output=True, text=True)
    return r.stdout.strip() or None


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:40] or "meeting"


def reap():
    """Collect exited children (sox started by the watcher), so they don't linger as 'alive' zombies."""
    try:
        while os.waitpid(-1, os.WNOHANG)[0]:
            pass
    except ChildProcessError:
        pass


def current():
    reap()
    st = load_json(STATE, None)
    return st if st and alive(st.get("sox_pid")) else None


def birth(path):
    return dt.datetime.fromtimestamp(os.stat(path).st_birthtime).astimezone()


# ── recording ──────────────────────────────────────────────────────────────
def start(name, event=None):
    if current():
        stop()
    d = os.path.join(NOTES_ROOT, f"{now():%Y%m%d-%H%M%S}-{slug(name)}")
    os.makedirs(d)
    with open(os.path.join(d, "side-notes.md"), "w") as f:
        f.write(f"# {name}: side notes (recording started {now():%H:%M})\n\n")
    log = open(os.path.join(d, "recorder.log"), "a")
    sox = subprocess.Popen(["rec", "-q", "-c", "1", "-r", "16000", "-b", "16", os.path.join(d, "rec-.wav"),
                            "trim", "0", str(CHUNK_S), ":", "newfile", ":", "restart"],
                           stdout=log, stderr=log, start_new_session=True)
    worker = subprocess.Popen([sys.executable, os.path.abspath(__file__), "_worker", d, str(sox.pid), name],
                              stdout=log, stderr=log, start_new_session=True)
    save_json(STATE, {"dir": d, "name": name, "sox_pid": sox.pid, "worker_pid": worker.pid,
                      "started": now().isoformat(), "event": event})
    print(d)
    return d


def stop():
    st = load_json(STATE, None)
    if not st or not alive(st.get("sox_pid")):
        print("Not recording.")
        return None
    os.kill(st["sox_pid"], signal.SIGINT)  # sox closes the WAV cleanly; the worker transcribes the rest
    print(f"Stopped {st['name']} at {now():%H:%M:%S}. Transcript: {st['dir']}/transcript-live.md")
    return st


def transcribe(wav):
    txt = wav[:-4] + ".txt"
    r = subprocess.run(WHISPER + ["-f", wav, "-otxt", "-of", wav[:-4]], capture_output=True)
    if r.returncode != 0 or not os.path.exists(txt):
        open(txt, "w").close()
    return open(txt).read().strip()


def worker(d, sox_pid, name="meeting"):
    out = os.path.join(d, "transcript-live.md")
    with open(out, "a") as f:
        f.write(f"# Live transcript: {os.path.basename(d)}\n")
    checked_level = False
    while True:
        running = alive(sox_pid)
        wavs = sorted(x for x in os.listdir(d) if re.fullmatch(r"rec-\d+\.wav", x))
        if not checked_level and wavs and time.time() - os.stat(os.path.join(d, wavs[0])).st_birthtime > 15:
            checked_level = True
            lvl = subprocess.run(["sox", os.path.join(d, wavs[0]), "-n", "stat"], capture_output=True, text=True).stderr
            m = re.search(r"Maximum amplitude:\s+([\d.]+)", lvl)
            if m and float(m.group(1)) == 0.0:
                notify("Recording is silent: does this terminal have microphone permission?")
        for i, w in enumerate(wavs):
            p = os.path.join(d, w)
            if os.path.exists(p[:-4] + ".txt") or (running and i == len(wavs) - 1):
                continue
            text = transcribe(p)
            with open(out, "a") as f:
                f.write(f"\n## {birth(p):%H:%M:%S} ({w})\n{text}\n")
        if not running:
            with open(out, "a") as f:
                f.write(f"\n_(recording stopped {now():%H:%M:%S})_\n")
            # who said what: voices grouped locally, named from context ($LORI_SPEAKER_HINTS adds hints)
            r = subprocess.run([sys.executable, "-W", "ignore", os.path.join(HERE, "diarize.py"), d, "--auto-name",
                                "--hint", f"Meeting: {name}. The Mac's owner is the one recording."],
                               capture_output=True, text=True)
            notify(f"Notes ready: {name}" if r.returncode == 0 else f"Transcript ready: {name} (speaker labels failed)")
            return
        time.sleep(5)


def latest(minutes):
    st = load_json(STATE, None)
    if not st:
        sys.exit("No recording found.")
    d, cutoff = st["dir"], now() - dt.timedelta(minutes=minutes)
    wavs = sorted(x for x in os.listdir(d) if re.fullmatch(r"rec-\d+\.wav", x))
    for w in wavs:
        p = os.path.join(d, w)
        t0 = birth(p)
        if t0 + dt.timedelta(seconds=CHUNK_S) < cutoff:
            continue
        txt = p[:-4] + ".txt"
        if os.path.exists(txt):
            text = open(txt).read().strip()
        else:  # chunk still being written: transcribe a snapshot of it
            snap = os.path.join(LORI, "partial.wav")
            subprocess.run(["sox", "--ignore-length", p, snap], capture_output=True)
            r = subprocess.run(WHISPER + ["-f", snap, "-nt"], capture_output=True, text=True)
            text = r.stdout.strip() + "  [in progress]"
        print(f"## {t0:%H:%M:%S}\n{text}\n")


def note(text):
    st = current() or sys.exit("Not recording.")
    with open(os.path.join(st["dir"], "side-notes.md"), "a") as f:
        f.write(f"- {now():%H:%M}: {text}\n")


def status():
    st = current()
    if not st:
        print("Not recording.")
        return
    mins = (now() - dt.datetime.fromisoformat(st["started"])).total_seconds() / 60
    print(f"Recording '{st['name']}' for {mins:.0f} min -> {st['dir']}")


def skip(subject, date):
    skips = load_json(SKIPS, [])
    skips.append({"subject": subject, "date": date})
    save_json(SKIPS, skips)
    print(f"Won't ask about '{subject}' on {date}.")


# ── calendar watcher ───────────────────────────────────────────────────────
def watch():
    sys.path.insert(0, HERE)
    import fetch_calendar
    rules_path = os.environ.get("LORI_MEETING_RULES", os.path.join(LORI, "meeting_rules.json"))
    asked, events, fetched = set(), [], 0.0
    print(f"Watching the calendar (rules: {rules_path}). Ctrl-C to quit.", flush=True)
    while True:
        rules = load_json(rules_path, {})
        timeout, grace = rules.get("ask_timeout_s", 120), rules.get("grace_min", 5)
        never = [s.lower() for s in rules.get("never_record", [])]
        t = now()
        if time.time() - fetched > 300:
            try:
                day0 = t.replace(hour=0, minute=0, second=0, microsecond=0)
                events = fetch_calendar.fetch_events(day0, day0 + dt.timedelta(days=1))
                fetched = time.time()
            except (Exception, SystemExit) as e:  # fetch_calendar exits on auth problems
                print(f"{t:%H:%M} calendar fetch failed: {e}", flush=True)
                fetched = time.time() - 240
        skips = load_json(SKIPS, [])
        for e in events:
            key = f"{e['subject']}|{e['start']:%Y-%m-%dT%H:%M}"
            if key in asked or e["all_day"] or e["cancelled"] or e["response"] == "Decline":
                continue
            if not (e["start"] - dt.timedelta(minutes=1) <= t <= e["start"] + dt.timedelta(minutes=10)):
                continue
            asked.add(key)
            if any(n in e["subject"].lower() for n in never) or any(
                    s["subject"].lower() == e["subject"].lower() and s["date"] == f"{e['start']:%Y-%m-%d}" for s in skips):
                print(f"{t:%H:%M} skipped by rule: {e['subject']}", flush=True)
                continue
            msg = f"Record \u201c{e['subject']}\u201d ({e['start']:%H:%M}\u2013{e['end']:%H:%M})?"
            if (cur := current()):
                msg += f"\n\nThis stops the current recording ({cur['name']})."
            ans = ask(msg, ["Skip", "Record"], timeout)
            print(f"{now():%H:%M} {e['subject']}: {ans or 'no answer'}", flush=True)
            if ans == "Record":
                start(e["subject"], {"subject": e["subject"], "end": e["end"].isoformat(), "next_ask": None})
        # meeting over? ask, re-ask every 10 min, stop automatically after max_overrun_min
        cur = current()
        if cur and cur.get("event"):
            end = dt.datetime.fromisoformat(cur["event"]["end"])
            next_ask = dt.datetime.fromisoformat(cur["event"]["next_ask"]) if cur["event"].get("next_ask") else end + dt.timedelta(minutes=grace)
            if t >= end + dt.timedelta(minutes=rules.get("max_overrun_min", 60)):
                stop()
                notify(f"Stopped recording {cur['name']} (an hour past its end).")
            elif t >= next_ask:
                ans = ask(f"\u201c{cur['name']}\u201d was scheduled to end at {end:%H:%M}. Stop recording?",
                          ["Keep recording", "Stop"], timeout)
                if ans == "Stop":
                    stop()
                else:
                    cur["event"]["next_ask"] = (now() + dt.timedelta(minutes=10)).isoformat()
                    save_json(STATE, cur)
        time.sleep(20)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("start"); p.add_argument("--name", default="meeting")
    sub.add_parser("stop"); sub.add_parser("status"); sub.add_parser("watch")
    p = sub.add_parser("latest"); p.add_argument("--minutes", type=float, default=5)
    p = sub.add_parser("note"); p.add_argument("text")
    p = sub.add_parser("skip"); p.add_argument("subject"); p.add_argument("--date", default=f"{dt.date.today()}")
    p = sub.add_parser("_worker"); p.add_argument("dir"); p.add_argument("sox_pid", type=int); p.add_argument("name", nargs="?", default="meeting")
    a = ap.parse_args()
    {"start": lambda: start(a.name), "stop": stop, "status": status, "watch": watch,
     "latest": lambda: latest(a.minutes), "note": lambda: note(a.text),
     "skip": lambda: skip(a.subject, a.date), "_worker": lambda: worker(a.dir, a.sox_pid, a.name)}[a.cmd]()


if __name__ == "__main__":
    main()
