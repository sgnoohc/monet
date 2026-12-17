"""scansort -- turn a bulk scan of paper into per-student PDFs, locally.

Nothing leaves the machine: pages are rasterised with CoreGraphics and the
handwritten names are read with Apple's Vision framework, both through a small
Swift helper that is compiled on first use.

As a library:

    from scansort import Roster, process, load_profile

    roster = Roster.from_csv("gradebook.csv")
    result = process("bulk.pdf", roster, "Worksheet 8", profile=load_profile("phy2060"))
    for match in result.matches:
        print(match.page, match.student, match.status)

The pieces are usable on their own too -- `layout.analyse` to group a stack into
documents, `names.read_names` to OCR a band on each page, `match.assign` to map
readings onto a roster.
"""

from .layout import Document, Structure, analyse
from .match import Match, assign, similarity, unclaimed
from .names import NameRead, read_names, read_titles
from .profile import Profile, load as load_profile, names as profile_names
from .roster import Roster, Student, flatten
from .split import Result, manifest, process, read, slug, write

__version__ = "0.1.0"

__all__ = [
    "Document", "Structure", "analyse",
    "Match", "assign", "similarity", "unclaimed",
    "NameRead", "read_names", "read_titles",
    "Profile", "load_profile", "profile_names",
    "Roster", "Student", "flatten",
    "Result", "manifest", "process", "read", "slug", "write",
    "__version__",
]
