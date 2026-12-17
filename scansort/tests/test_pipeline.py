"""End to end, on a synthetic scan: group, read, match, write.

Needs macOS -- rendering and text recognition are CoreGraphics and Vision --
so the whole case is skipped elsewhere rather than failing.
"""

import csv
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from scansort import load_profile, process, render, split
from scansort.roster import Roster
from tests import fixture

NAMES = ["Jane Doe", "John Smith", "Richard Roe"]


def shim_available() -> bool:
    if sys.platform != "darwin":
        return False
    try:
        render.shim_path()
        return True
    except render.ShimError:
        return False


@unittest.skipUnless(shim_available(), "needs macOS with the Xcode command line tools")
class PipelineTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = TemporaryDirectory()
        root = Path(cls.tmp.name)
        cls.pdf = fixture.build(root / "bulk.pdf", NAMES)
        cls.roster = Roster.from_csv(fixture.roster_csv(root / "roster.csv"))
        cls.result = process(cls.pdf, cls.roster, "Worksheet 8",
                             outdir=root / "Worksheet8", write_files=True)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_structure_is_found_without_being_told(self):
        self.assertEqual(self.result.structure.pages_per_doc, 2)
        self.assertEqual(len(self.result.structure.documents), len(NAMES))
        self.assertTrue(self.result.structure.clean)

    def test_every_name_is_matched(self):
        self.assertEqual([m.student.display for m in self.result.matches], NAMES)
        self.assertTrue(all(m.status == "matched" for m in self.result.matches))

    def test_files_are_named_for_the_students(self):
        written = sorted(p.name for p in self.result.written.values())
        self.assertEqual(written, ["Worksheet8_JaneDoe.pdf",
                                   "Worksheet8_JohnSmith.pdf",
                                   "Worksheet8_RichardRoe.pdf"])

    def test_each_file_holds_that_student_s_pages(self):
        from pypdf import PdfReader
        for path in self.result.written.values():
            self.assertEqual(len(PdfReader(str(path)).pages), 2)

    def test_absentees_are_reported(self):
        self.assertEqual([s.display for s in self.result.absent], ["Zo\u00eb Doe"])

    def test_manifest_records_the_run(self):
        path = split.manifest(self.result)
        with path.open() as fh:
            rows = list(csv.DictReader(fh))
        self.assertEqual(len(rows), len(NAMES))
        self.assertEqual(rows[0]["student"], "Jane Doe")
        self.assertEqual(rows[0]["pages"], "1 2")
        self.assertEqual(rows[0]["status"], "matched")

    def test_writing_twice_refuses_without_force(self):
        with self.assertRaises(SystemExit):
            split.write(self.pdf, self.result, force=False)
        split.write(self.pdf, self.result, force=True)     # and allows it with

    def test_a_profile_can_override_the_bands(self):
        profile = load_profile("single")
        self.assertEqual(profile.pages_per_doc, 1)
        self.assertEqual(profile.replace(pages_per_doc=3).pages_per_doc, 3)
        self.assertEqual(profile.replace(pages_per_doc=None).pages_per_doc, 1)


if __name__ == "__main__":
    unittest.main()
