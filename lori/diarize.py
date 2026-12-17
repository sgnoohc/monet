#!/usr/bin/env python3
"""Who said what: speaker-labelled transcript of a meeting_rec recording, by voice (local, offline).

  diarize.py DIR [--from HH:MM] [--to HH:MM] [--speakers N] [--threshold T]
      writes DIR/transcript-speakers.md ("Speaker 1", ... or names when a saved voice matches)
  diarize.py DIR --auto-name [--hint "Sam (student), Robin (postdoc); I am the one recording"]
      asks Claude (claude -p) to name each voice from context: who is addressed and answers,
      introductions, roles. Confident names are applied, unsure ones shown as "Speaker 3 (Robin?)".
      Hints can also come from the file named by $LORI_SPEAKER_HINTS.
  diarize.py DIR [--tag NAME] ...   separate output files when one folder holds several meetings
  diarize.py DIR --name "Speaker 2=Sam" --name "Speaker 1=Me"
      names speakers by hand (confirms guesses), saves their voice signatures, rewrites the transcript

DIR holds rec-NNN.wav (sox) or chunk-NNN.wav (ffmpeg) chunks, 16 kHz mono; each chunk's file
creation time is its wall-clock start. Whisper output with timestamps is cached as <chunk>.json.
Voice signatures (speaker embeddings, i.e. biometric data) stay on this Mac in
~/.lori/voiceprints.json. Models: pyannote segmentation 3.0 + 3D-Speaker CAM++ via sherpa-onnx,
in ~/.cache/sherpa-onnx; whisper large-v3-turbo + silero VAD in ~/.cache/whisper-models.
"""

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
import time
import wave

import numpy as np
import sherpa_onnx

SR = 16000
SHERPA = os.path.expanduser("~/.cache/sherpa-onnx")
SEG_MODEL = f"{SHERPA}/sherpa-onnx-pyannote-segmentation-3-0/model.onnx"
EMB_MODEL = f"{SHERPA}/3dspeaker_speech_campplus_sv_zh_en_16k-common_advanced.onnx"
WM = os.path.expanduser("~/.cache/whisper-models")
WHISPER = ["whisper-cli", "-m", f"{WM}/ggml-large-v3-turbo.bin", "--vad", "-vm", f"{WM}/ggml-silero-v5.1.2.bin", "-l", "auto"]
VOICEPRINTS = os.path.expanduser("~/.lori/voiceprints.json")
MATCH = 0.55  # cosine similarity needed to put a saved name on a voice
TAG = ""  # --tag NAME: keep separate files for several meetings in one folder


def chunks(d, t_from=None, t_to=None):
    out = []
    for f in os.listdir(d):
        if re.fullmatch(r"(rec|chunk)-\d+\.wav", f):
            p = os.path.join(d, f)
            t0 = dt.datetime.fromtimestamp(os.stat(p).st_birthtime)
            length = dt.timedelta(minutes=1 if f.startswith("rec-") else 5)
            if (t_from and t0 + length <= t_from) or (t_to and t0 >= t_to):
                continue
            out.append((t0, p))
    # when sox (rec-*) took over from ffmpeg (chunk-*), drop ffmpeg chunks that start after sox began
    first_rec = min((t for t, p in out if os.path.basename(p).startswith("rec-")), default=None)
    if first_rec:
        out = [(t, p) for t, p in out if os.path.basename(p).startswith("rec-") or t < first_rec]
    return sorted(out)


def read_wav(p):
    with wave.open(p) as w:
        assert w.getframerate() == SR and w.getnchannels() == 1 and w.getsampwidth() == 2, p
    raw = open(p, "rb").read()  # read past the header ourselves: a chunk still being written has no final length
    start = raw.find(b"data") + 8
    raw = raw[start:len(raw) - (len(raw) - start) % 2]
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768


def whisper_segments(p, final=True):
    js = p[:-4] + ".json"
    if not final:  # chunk still being written: transcribe a snapshot, don't cache
        snap = os.path.expanduser("~/.lori/partial-diarize.wav")
        subprocess.run(["sox", "--ignore-length", p, snap], capture_output=True)
        subprocess.run(WHISPER + ["-f", snap, "-oj", "-of", snap[:-4]], capture_output=True)
        js = snap[:-4] + ".json"
    elif not os.path.exists(js):
        subprocess.run(WHISPER + ["-f", p, "-oj", "-of", p[:-4]], capture_output=True)
    try:
        data = json.load(open(js))
    except (FileNotFoundError, json.JSONDecodeError):
        return []
    return [(s["offsets"]["from"] / 1000, s["offsets"]["to"] / 1000, s["text"].strip())
            for s in data.get("transcription", []) if s["text"].strip()]


def embedder():
    return sherpa_onnx.SpeakerEmbeddingExtractor(
        sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=EMB_MODEL, num_threads=4))


def embed(ext, audio):
    s = ext.create_stream()
    s.accept_waveform(SR, audio)
    s.input_finished()
    v = np.array(ext.compute(s))
    return v / (np.linalg.norm(v) + 1e-9)


def load_prints():
    try:
        return json.load(open(VOICEPRINTS))
    except FileNotFoundError:
        return {}


def run(d, t_from, t_to, n_speakers, threshold):
    cl = chunks(d, t_from, t_to)
    if not cl:
        sys.exit("No audio chunks in that range.")
    audio, starts, words = [], [], []
    offset = 0.0
    for i, (t0, p) in enumerate(cl):
        a = read_wav(p)
        final = i < len(cl) - 1 or time.time() - os.stat(p).st_mtime > 10
        print(f"  {os.path.basename(p)} {t0:%H:%M:%S} {len(a)/SR:.0f}s", file=sys.stderr, flush=True)
        for s0, s1, text in whisper_segments(p, final):
            words.append((offset + s0, offset + s1, t0 + dt.timedelta(seconds=s0), text))
        audio.append(a)
        starts.append(offset)
        offset += len(a) / SR
    audio = np.concatenate(audio)

    cfg = sherpa_onnx.OfflineSpeakerDiarizationConfig(
        segmentation=sherpa_onnx.OfflineSpeakerSegmentationModelConfig(
            pyannote=sherpa_onnx.OfflineSpeakerSegmentationPyannoteModelConfig(model=SEG_MODEL), num_threads=4),
        embedding=sherpa_onnx.SpeakerEmbeddingExtractorConfig(model=EMB_MODEL, num_threads=4),
        clustering=sherpa_onnx.FastClusteringConfig(num_clusters=n_speakers or -1, threshold=threshold),
        min_duration_on=0.3, min_duration_off=0.5)
    turns = [(r.start, r.end, r.speaker) for r in sherpa_onnx.OfflineSpeakerDiarization(cfg).process(audio).sort_by_start_time()]

    # one voice signature per speaker, from up to ~60 s of their longest turns
    ext, sig = embedder(), {}
    for spk in sorted({t[2] for t in turns}):
        mine = sorted((t for t in turns if t[2] == spk), key=lambda t: t[0] - t[1])[:20]
        clip = np.concatenate([audio[int(a * SR):int(b * SR)] for a, b, _ in mine])[:60 * SR]
        if len(clip) > SR:
            sig[spk] = embed(ext, clip)
    # fold tiny clusters (< 20 s of speech: coughs, crosstalk) into the most similar real voice
    talk = {k: sum(b - a for a, b, j in turns if j == k) for k in {t[2] for t in turns}}
    major = [k for k in sig if talk[k] >= 20]
    if major:
        remap = {k: (k if k in major else max(major, key=lambda m: float(np.dot(sig[k], sig[m]))) if k in sig
                     else max(major, key=lambda m: talk[m])) for k in talk}
        turns = [(a, b, remap[k]) for a, b, k in turns]
        sig = {k: sig[k] for k in major}
    prints, names = load_prints(), {}
    order = sorted(sig, key=lambda s: -sum(b - a for a, b, k in turns if k == s))  # most talkative first
    for i, spk in enumerate(order, 1):
        label, best = f"Speaker {i}", (None, MATCH)
        for name, v in prints.items():
            sim = float(np.dot(sig[spk], np.array(v)))
            if sim > best[1]:
                best = (name, sim)
        names[spk] = {"label": label, "name": best[0], "sim": round(best[1], 2) if best[0] else None,
                      "talk_s": round(sum(b - a for a, b, k in turns if k == spk)), "sig": sig[spk].tolist()}

    lines = []
    for g0, g1, wall, text in words:
        ov = {}
        for a, b, k in turns:
            o = min(g1, b) - max(g0, a)
            if o > 0:
                ov[k] = ov.get(k, 0) + o
        spk = max(ov, key=ov.get) if ov else min(turns, key=lambda t: min(abs(t[0] - g1), abs(t[1] - g0)))[2] if turns else None
        lines.append({"t": f"{wall:%H:%M:%S}", "spk": spk, "text": text})
    json.dump({"speakers": {str(k): v for k, v in names.items()}, "lines": lines},
              open(os.path.join(d, f"speakers{TAG}.json"), "w"))
    render(d)


def render(d):
    data = json.load(open(os.path.join(d, f"speakers{TAG}.json")))
    sp = data["speakers"]
    def who(k):
        v = sp.get(str(k))
        if not v:
            return "?"
        if v["name"]:
            return v["name"]
        g = v.get("guess") or {}
        return f"{v['label']} ({g['name']}?)" if g.get("name") else v["label"]
    out = [f"# Who said what: {os.path.basename(d)}", "",
           "Speakers (by voice; names come from saved voice signatures or were set by hand):"]
    for k, v in sorted(sp.items(), key=lambda kv: int(kv[1]["label"].split()[-1])):
        g = v.get("guess") or {}
        if v["name"]:
            how = (f"voice match {v['sim']}" if v.get("sim") else
                   f"from context, {g.get('confidence', 0):.0%}: {g.get('evidence', '')}" if v.get("auto") else "set by hand")
            extra = f" = {v['name']} ({how})"
        elif g.get("name"):
            extra = f" = {g['name']}? (unsure, {g.get('confidence', 0):.0%}: {g.get('evidence', '')})"
        else:
            extra = ""
        out.append(f"- {v['label']}{extra}: talks {v['talk_s'] // 60} min {v['talk_s'] % 60} s")
    out.append("")
    cur, buf, t = None, [], None
    for ln in data["lines"] + [{"spk": "__end__", "t": "", "text": ""}]:
        if ln["spk"] != cur:
            if buf:
                out.append(f"**[{t}] {who(cur)}:** {' '.join(buf)}\n")
            cur, buf, t = ln["spk"], [], ln["t"]
        buf.append(ln["text"])
    path = os.path.join(d, f"transcript-speakers{TAG}.md")
    open(path, "w").write("\n".join(out))
    print(path)


AUTO_PROMPT = """You are labelling speakers in a meeting transcript. Speaker labels come from voice
clustering, so they are consistent but unnamed (a label may occasionally mix two people).
Work out who each label is from context: people addressed by name and who answers next,
introductions, "thanks X", people referring to their own work, roles, and the hints.
Only name someone when the transcript supports it. Reply with JSON only, no prose:
{"Speaker 1": {"name": "...", "confidence": 0.0-1.0, "evidence": "short quote or reason"}, ...}
Use "name": null when you cannot tell.

Hints about who may be present:
%s

Speakers (talk time):
%s

Transcript:
%s
"""


def auto_name(d, hint):
    data = json.load(open(os.path.join(d, f"speakers{TAG}.json")))
    sp = data["speakers"]
    hints = hint or ""
    if os.environ.get("LORI_SPEAKER_HINTS") and os.path.exists(os.environ["LORI_SPEAKER_HINTS"]):
        hints += "\n" + open(os.environ["LORI_SPEAKER_HINTS"]).read()
    stats = "\n".join(f"- {v['label']}: {v['talk_s']} s" + (f" (voice matches saved signature of {v['name']})" if v["name"] else "")
                      for v in sp.values())
    body = "\n".join(f"[{ln['t']}] {sp[str(ln['spk'])]['label'] if str(ln['spk']) in sp else '?'}: {ln['text']}"
                     for ln in data["lines"])[-120000:]
    r = subprocess.run(["claude", "-p", "--model", "sonnet", "--output-format", "json", "--no-session-persistence",
                        "--tools", ""], input=AUTO_PROMPT % (hints or "(none)", stats, body),
                       capture_output=True, text=True, timeout=600)
    try:
        reply = json.loads(r.stdout)["result"]
        guesses = json.loads(reply[reply.index("{"):reply.rindex("}") + 1])
    except (ValueError, KeyError, json.JSONDecodeError):
        sys.exit(f"Could not read Claude's answer:\n{r.stdout[:2000]}\n{r.stderr[:500]}")
    for v in sp.values():
        g = guesses.get(v["label"]) or {}
        if v["name"] and v.get("sim"):  # a saved voice signature already matched: keep it
            continue
        v["guess"] = {"name": g.get("name"), "confidence": g.get("confidence", 0), "evidence": g.get("evidence", "")}
        if g.get("name") and g.get("confidence", 0) >= 0.7:
            v["name"], v["sim"], v["auto"] = g["name"], None, True
    json.dump(data, open(os.path.join(d, f"speakers{TAG}.json"), "w"))
    render(d)


def set_names(d, pairs):
    data = json.load(open(os.path.join(d, f"speakers{TAG}.json")))
    prints = load_prints()
    for pair in pairs:
        label, name = [x.strip() for x in pair.split("=", 1)]
        for k, v in data["speakers"].items():
            if v["label"].lower() == label.lower() or (v["name"] or "").lower() == label.lower():
                v["name"], v["sim"], v["auto"] = name, None, False
                new = np.array(v["sig"])
                old = np.array(prints[name]) if name in prints else None
                avg = new if old is None else (old + new) / 2
                prints[name] = (avg / np.linalg.norm(avg)).tolist()
                break
        else:
            print(f"No speaker called {label!r}", file=sys.stderr)
    json.dump(data, open(os.path.join(d, f"speakers{TAG}.json"), "w"))
    os.makedirs(os.path.dirname(VOICEPRINTS), exist_ok=True)
    json.dump(prints, open(VOICEPRINTS, "w"))
    os.chmod(VOICEPRINTS, 0o600)
    render(d)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dir")
    ap.add_argument("--from", dest="t_from", help="HH:MM (by chunk start)")
    ap.add_argument("--to", dest="t_to", help="HH:MM")
    ap.add_argument("--speakers", type=int, help="number of people, if known")
    ap.add_argument("--threshold", type=float, default=1.0, help="clustering threshold when the count is unknown")
    ap.add_argument("--name", action="append", help='"Speaker 2=Sam" (repeatable)')
    ap.add_argument("--auto-name", action="store_true", help="name voices from context with Claude")
    ap.add_argument("--hint", help="who may be present (names, roles)")
    ap.add_argument("--tag", help="suffix for output files, for several meetings in one folder (use the same tag with --name)")
    a = ap.parse_args()
    d = os.path.abspath(os.path.expanduser(a.dir))
    global TAG
    TAG = f"_{a.tag}" if a.tag else ""
    if a.name:
        return set_names(d, a.name)
    if a.auto_name and os.path.exists(os.path.join(d, f"speakers{TAG}.json")) and not (a.t_from or a.t_to or a.speakers):
        return auto_name(d, a.hint)
    day = dt.datetime.fromtimestamp(os.stat(d).st_birthtime).date()
    hm = lambda s: dt.datetime.combine(day, dt.time(*map(int, s.split(":")))) if s else None
    run(d, hm(a.t_from), hm(a.t_to), a.speakers, a.threshold)
    if a.auto_name:
        auto_name(d, a.hint)


if __name__ == "__main__":
    main()
