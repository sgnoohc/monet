"""The bridge to scanshim, the Swift back end.

scanshim is compiled on first use into a cache directory and reused until its
source changes, so nothing here needs a toolchain at runtime beyond the Swift
compiler that ships with the Xcode command line tools.
"""

from __future__ import annotations

import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Iterable, Sequence

SOURCE = Path(__file__).resolve().parent / "swift" / "scanshim.swift"


class ShimError(RuntimeError):
    """scanshim could not be built or refused to run."""


def cache_dir() -> Path:
    root = os.environ.get("SCANSORT_CACHE")
    if root:
        return Path(root).expanduser()
    return Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache")) / "scansort"


def shim_path(rebuild: bool = False) -> Path:
    """Path to a compiled scanshim, building it if the source has changed."""
    digest = hashlib.sha256(SOURCE.read_bytes()).hexdigest()[:12]
    binary = cache_dir() / f"scanshim-{digest}"
    if binary.exists() and not rebuild:
        return binary

    if sys.platform != "darwin":
        raise ShimError("scansort's rendering and OCR need macOS (CoreGraphics + Vision)")
    swiftc = shutil.which("swiftc") or "/usr/bin/swiftc"
    if not Path(swiftc).exists():
        raise ShimError("swiftc not found -- install the Xcode command line tools: "
                        "xcode-select --install")

    binary.parent.mkdir(parents=True, exist_ok=True)
    tmp = binary.with_suffix(".tmp")
    proc = subprocess.run([swiftc, "-O", str(SOURCE), "-o", str(tmp)],
                          capture_output=True, text=True)
    if proc.returncode != 0:
        raise ShimError("building scanshim failed:\n" + proc.stderr.strip())
    tmp.replace(binary)
    for stale in binary.parent.glob("scanshim-*"):
        if stale != binary:
            stale.unlink(missing_ok=True)
    return binary


def run(command: str, *args: str) -> dict:
    binary = shim_path()
    proc = subprocess.run([str(binary), command, *args], capture_output=True, text=True)
    if proc.returncode != 0:
        raise ShimError(proc.stderr.strip() or f"scanshim {command} failed")
    return json.loads(proc.stdout)


def _pages_arg(pages: Iterable[int] | None) -> list[str]:
    if pages is None:
        return ["--pages", "all"]
    return ["--pages", ",".join(str(p) for p in pages)]


def _rect_arg(rect: Sequence[float] | None) -> list[str]:
    if rect is None:
        return []
    return ["--rect", ",".join(f"{v:g}" for v in rect)]


def page_info(pdf: Path) -> list[dict]:
    """[{page, width, height, rotate}] in display (post-/Rotate) space."""
    return run("pages", "--pdf", str(pdf))["pages"]


def render_png(pdf: Path, out: Path, pages: Iterable[int] | None = None,
               rect: Sequence[float] | None = None, scale: float = 2.2) -> Path:
    """Render page crops to `out`; several pages stack into one contact sheet."""
    out.parent.mkdir(parents=True, exist_ok=True)
    run("render", "--pdf", str(pdf), "--out", str(out), "--scale", f"{scale:g}",
        *_pages_arg(pages), *_rect_arg(rect))
    return out


def ocr(pdf: Path, pages: Iterable[int] | None = None,
        rect: Sequence[float] | None = None, scale: float = 4.0,
        words: Sequence[str] = (), fast: bool = False) -> list[dict]:
    """Vision text recognition over a crop of each page.

    `words` biases the recogniser -- pass the roster, it measurably helps on
    handwriting. Returns [{page, lines: [{text, confidence, alternates, box}]}].
    """
    extra: list[str] = []
    handle = None
    if words:
        # A roster is student data: it goes to a temporary file that is deleted
        # as soon as the call returns, never into the cache directory.
        handle = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False)
        handle.write("\n".join(words) + "\n")
        handle.close()
        extra += ["--words", handle.name]
    if fast:
        extra.append("--fast")
    try:
        return run("ocr", "--pdf", str(pdf), "--scale", f"{scale:g}",
                   *_pages_arg(pages), *_rect_arg(rect), *extra)["results"]
    finally:
        if handle is not None:
            Path(handle.name).unlink(missing_ok=True)


def thumbs(pdf: Path, pages: Iterable[int] | None = None, cols: int = 24) -> dict[int, list[float]]:
    """{page: normalised grayscale vector} -- small rasters for comparing layouts."""
    out: dict[int, list[float]] = {}
    for entry in run("thumbs", "--pdf", str(pdf), "--cols", str(cols), *_pages_arg(pages))["thumbs"]:
        raw = base64.b64decode(entry["pixels"])
        width, height, stride = entry["width"], entry["height"], entry["stride"]
        pixels = [raw[row * stride + col] / 255.0
                  for row in range(height) for col in range(width)]
        out[entry["page"]] = pixels
    return out
