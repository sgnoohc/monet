import unittest

from scansort.match import THRESHOLD, assign, similarity, unclaimed
from scansort.names import NameRead
from scansort.roster import Roster, Student


def roster(*names):
    return Roster([Student(first=n.split()[0], last=n.split()[1]) for n in names])


def read(document, text, page=None):
    return NameRead(document=document, page=page or document * 2 - 1,
                    lines=[{"text": text, "confidence": 1.0, "alternates": []}])


class SimilarityTest(unittest.TestCase):
    def test_exact_name_scores_one(self):
        self.assertEqual(similarity("Jane Doe", Student("Jane", "Doe")), 1.0)

    def test_survives_a_mangled_letter(self):
        self.assertGreater(similarity("Jane Doa", Student("Jane", "Doe")), 0.8)

    def test_survives_a_mangled_surname(self):
        self.assertGreater(similarity("John Smilh", Student("John", "Smith")), THRESHOLD)

    def test_first_name_only_is_weaker_but_usable(self):
        score = similarity("Jane", Student("Jane", "Doe"))
        self.assertGreater(score, THRESHOLD)
        self.assertLess(score, 1.0)

    def test_a_different_person_scores_low(self):
        self.assertLess(similarity("Richard Roe", Student("Jane", "Doe")), THRESHOLD)


class AssignTest(unittest.TestCase):
    def setUp(self):
        self.roster = roster("Jane Doe", "Richard Roe", "John Smith")

    def test_clean_stack(self):
        matches = assign([read(1, "Jane Doe"), read(2, "Richard Roe")], self.roster)
        self.assertEqual([m.student.display for m in matches], ["Jane Doe", "Richard Roe"])
        self.assertTrue(all(m.status == "matched" for m in matches))

    def test_a_student_is_claimed_only_once(self):
        # The confident page keeps the name; the smudged one is left for review.
        matches = assign([read(1, "Jane Doe"), read(2, "Jane Doa")], self.roster)
        self.assertEqual(matches[0].student.display, "Jane Doe")
        self.assertIsNone(matches[1].student)
        self.assertTrue(matches[1].needs_review)

    def test_duplicates_allowed_on_request(self):
        matches = assign([read(1, "Jane Doe"), read(2, "Jane Doe")],
                         self.roster, allow_duplicates=True)
        self.assertEqual(matches[1].student.display, "Jane Doe")

    def test_nothing_read_is_blank_not_a_guess(self):
        matches = assign([NameRead(1, 1, [])], self.roster)
        self.assertEqual(matches[0].status, "blank")
        self.assertIsNone(matches[0].student)

    def test_a_stranger_stays_unmatched(self):
        matches = assign([read(1, "Unknown Person")], self.roster)
        self.assertEqual(matches[0].status, "unmatched")
        self.assertIsNotNone(matches[0].runner_up)     # still offers the best free guess

    def test_unclaimed_lists_the_absentees(self):
        matches = assign([read(1, "Jane Doe")], self.roster)
        self.assertEqual([s.display for s in unclaimed(matches, self.roster)],
                         ["Richard Roe", "John Smith"])


class CandidateTest(unittest.TestCase):
    def test_the_name_label_is_stripped(self):
        self.assertEqual(read(1, "Name: Richard Roe").candidates[0], "Richard Roe")

    def test_printed_furniture_is_ignored(self):
        self.assertEqual(read(1, "PHYS1000 Worksheet 8").candidates, [])

    def test_prose_filter_drops_body_copy(self):
        line = {"text": "A block of mass m = 2 kg is placed on an incline", "alternates": []}
        self.assertEqual(NameRead(1, 1, [line], prose_filter=True).candidates, [])
        self.assertTrue(NameRead(1, 1, [line]).candidates)


if __name__ == "__main__":
    unittest.main()
