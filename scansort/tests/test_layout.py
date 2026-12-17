import unittest

from scansort.layout import correlation, detect_period


def vectors(pattern, repeats):
    """Build {page: raster} from a list of per-slot patterns."""
    out, page = {}, 1
    for _ in range(repeats):
        for slot in pattern:
            out[page] = list(slot)
            page += 1
    return out


class CorrelationTest(unittest.TestCase):
    def test_identical_rasters(self):
        self.assertAlmostEqual(correlation([0.1, 0.9, 0.5], [0.1, 0.9, 0.5]), 1.0)

    def test_flat_rasters_do_not_divide_by_zero(self):
        self.assertEqual(correlation([0.5, 0.5], [0.5, 0.5]), 0.0)


class PeriodTest(unittest.TestCase):
    def test_two_page_documents(self):
        period, _ = detect_period(vectors([[0.0, 1.0, 0.2], [1.0, 0.0, 0.8]], 6))
        self.assertEqual(period, 2)

    def test_one_page_documents(self):
        period, _ = detect_period(vectors([[0.0, 1.0, 0.3]], 8))
        self.assertEqual(period, 1)

    def test_three_page_documents(self):
        period, _ = detect_period(
            vectors([[0.0, 1.0, 0.1], [1.0, 0.0, 0.9], [0.4, 0.4, 0.05]], 5))
        self.assertEqual(period, 3)

    def test_prefers_the_shortest_explanation(self):
        # A 2-page repeat also repeats at 4 and 6; 2 is the answer.
        _, scores = detect_period(vectors([[0.0, 1.0, 0.2], [1.0, 0.0, 0.8]], 6))
        self.assertGreater(scores[2], scores[1])


if __name__ == "__main__":
    unittest.main()
