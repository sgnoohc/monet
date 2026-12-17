import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from scansort.roster import Roster, Student, flatten
from tests import fixture


class RosterTest(unittest.TestCase):
    def roster(self, tmp):
        return Roster.from_csv(fixture.roster_csv(Path(tmp) / "roster.csv"))

    def test_canvas_export_shape(self):
        with TemporaryDirectory() as tmp:
            roster = self.roster(tmp)
        self.assertEqual(len(roster), 4)
        self.assertEqual(roster.students[0].display, "Jane Doe")
        self.assertEqual(roster.students[0].student_id, "9000101")
        # The "Points Possible" row is not a student.
        self.assertNotIn("Points", [s.first for s in roster])

    def test_plain_name_column(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "names.csv"
            path.write_text("Name,Section\nJohn Smith,A\nRichard Roe,B\n")
            roster = Roster.from_csv(path)
        self.assertEqual([s.filename for s in roster], ["JohnSmith", "RichardRoe"])

    def test_first_last_columns(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "split.csv"
            path.write_text("First Name,Last Name\nRichard,Roe\n")
            roster = Roster.from_csv(path)
        self.assertEqual(roster.students[0].display, "Richard Roe")

    def test_accents_fold_rather_than_vanish(self):
        student = Student(first="Zoë", last="Doe")
        self.assertEqual(student.filename, "ZoeDoe")
        self.assertEqual(flatten("Doe, Zoë"), "doezoe")

    def test_find_accepts_either_order(self):
        with TemporaryDirectory() as tmp:
            roster = self.roster(tmp)
        self.assertEqual(roster.find("Doe Jane").first, "Jane")
        self.assertIsNone(roster.find("Nobody Here"))

    def test_words_feed_the_recogniser(self):
        with TemporaryDirectory() as tmp:
            roster = self.roster(tmp)
        self.assertIn("Jane Doe", roster.words())


if __name__ == "__main__":
    unittest.main()
