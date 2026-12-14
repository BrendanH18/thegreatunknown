"""Run in Boat with python3 -B tools/catalogue_test.py."""

import unittest
from catalogue import build, select


def row(**changes):
    return dict({
        "id": "1", "hip": "1", "hd": "", "hr": "", "gl": "", "bf": "", "proper": "",
        "comp": "1", "comp_primary": "1", "base": "", "ra": "6", "dec": "0",
        "dist": "1", "spect": "", "absmag": "0",
    }, **changes)


class CatalogueTest(unittest.TestCase):
    def test_reject_archive_before_decompression(self):
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            build(b"wrong release")

    def test_reject_invalid_rows_and_duplicate_keys(self):
        for field, value in [("dist", "NaN"), ("dist", "-1"), ("dist", "0"),
                             ("ra", "24"), ("dec", "-91"), ("absmag", ""),
                             ("absmag", "inf"), ("proper", "Sol"), ("comp", "0")]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                list(select([row(**{field: value})]))
        with self.assertRaisesRegex(ValueError, "duplicate"):
            list(select([row(), row()]))

    def test_distance_cut_and_rotation(self):
        rows = [row(dist="30.6601"), row(id="2", dist="30.6602"), row(id="3", dist="100000")]
        [star] = select(rows)
        x, y, z = star[10:13]
        self.assertEqual(x, 0)
        self.assertGreater(y, 0)
        self.assertLess(z, 0)


if __name__ == "__main__":
    unittest.main()
