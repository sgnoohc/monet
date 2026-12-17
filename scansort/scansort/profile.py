"""Where the name is on the page, and how the stack is put together.

A profile is the small bundle of scanner- and worksheet-specific facts that
scansort cannot guess: which rectangle holds the handwritten name, which holds
the printed title, and how many pages each student's document takes. Rectangles
are fractions of the *displayed* page (origin top-left, /Rotate already applied)
so a profile survives a change of scan resolution or paper size.

Built-in profiles can be overridden per machine in ~/.config/scansort/profiles.json
or per directory in .scansort.json, both of which are {name: {field: value}}.
"""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, replace
from pathlib import Path

Rect = "tuple[float, float, float, float]"


@dataclass(frozen=True)
class Profile:
    name: str = "default"
    #: x0, y0, x1, y1 -- the band holding the handwritten name.
    name_rect: tuple = (0.42, 0.08, 0.98, 0.16)
    #: The band holding the printed assignment title, used as a cross-check.
    title_rect: tuple = (0.20, 0.05, 0.85, 0.12)
    #: Pages per student document; None means work it out from the scan.
    pages_per_doc: int | None = None
    #: Pixels per point when rasterising for OCR (4 reads handwriting well).
    ocr_scale: float = 4.0
    #: Pixels per point for contact sheets a human will look at.
    render_scale: float = 2.2
    #: Widened band retried when the name band reads as nothing or as nobody.
    wide_rect: tuple = (0.25, 0.0, 1.0, 0.22)

    def replace(self, **kw) -> "Profile":
        return replace(self, **{k: v for k, v in kw.items() if v is not None})


BUILTIN: dict[str, dict] = {
    # A US-Letter worksheet with "Name: ______" on the top right of page 1.
    "default": {},
    # PHY2060: landscape scans, /Rotate applied, two pages per student.
    "phy2060": {"name_rect": (0.42, 0.085, 0.98, 0.155),
                "title_rect": (0.28, 0.06, 0.80, 0.115),
                "wide_rect": (0.30, 0.03, 1.0, 0.20),
                "pages_per_doc": 2},
    # One page per student, name written anywhere along the top.
    "single": {"name_rect": (0.0, 0.0, 1.0, 0.25), "pages_per_doc": 1},
}


def config_files() -> list[Path]:
    home = Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config"))
    return [home / "scansort" / "profiles.json", Path.cwd() / ".scansort.json"]


def _overrides() -> dict[str, dict]:
    merged: dict[str, dict] = {}
    for path in config_files():
        if path.exists():
            try:
                data = json.loads(path.read_text())
            except json.JSONDecodeError as exc:
                raise SystemExit(f"{path}: {exc}")
            for key, value in data.items():
                merged.setdefault(key, {}).update(value)
    return merged


def names() -> list[str]:
    return sorted(set(BUILTIN) | set(_overrides()))


def load(name: str = "default") -> Profile:
    overrides = _overrides()
    if name not in BUILTIN and name not in overrides:
        raise SystemExit(f"unknown profile '{name}' -- have: {', '.join(names())}")
    fields = {**BUILTIN.get(name, {}), **overrides.get(name, {})}
    fields = {k: (tuple(v) if isinstance(v, list) else v) for k, v in fields.items()}
    return Profile(name=name, **fields)


def dump(profile: Profile) -> str:
    return json.dumps(asdict(profile), indent=2)
