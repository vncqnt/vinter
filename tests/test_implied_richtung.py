"""Tests für Implied Move mit Richtung (K17), ohne Netz."""
import math
import unittest
from datetime import date

import numpy as np
from scipy.stats import norm

from app.markt.implied_richtung import markt_schiefe, naechster_handelstag, szenarien, trefferquote


class TestTrefferquote(unittest.TestCase):
    def test_zaehlt_und_testet(self):
        r = trefferquote([5, -3, 2, -1, 4, 0, None])
        self.assertEqual((r["n"], r["hoch"]), (5, 3))  # 0 und None zählen nicht
        self.assertEqual(r["anteil"], 60.0)
        self.assertFalse(r["auffaellig"])
        self.assertAlmostEqual(r["schnitt_hoch"], 11 / 3, places=2)

    def test_auffaellig_nur_mit_genug_faellen(self):
        self.assertFalse(trefferquote([1] * 6)["auffaellig"])  # p = 0,03, aber nur 6 Fälle
        self.assertTrue(trefferquote([1] * 10 + [-1])["auffaellig"])

    def test_leer(self):
        self.assertIsNone(trefferquote([]))


class TestMarktSchiefe(unittest.TestCase):
    def test_symmetrisch(self):
        x = np.linspace(-0.5, 0.5, 2001)
        cdf = norm.cdf(x / 0.05)
        r = markt_schiefe(list(x), list(cdf), 5.0)
        self.assertAlmostEqual(r["p_hoch"], 50.0, delta=0.2)
        # P(r > +5 %) = P(x > ln 1,05), P(r < −5 %) = P(x < ln 0,95): leicht unterschiedlich wegen log
        self.assertAlmostEqual(r["p_ueber_move"], (1 - norm.cdf(math.log(1.05) / 0.05)) * 100, delta=0.2)
        self.assertAlmostEqual(r["p_unter_move"], norm.cdf(math.log(0.95) / 0.05) * 100, delta=0.2)

    def test_absicherung_nach_unten(self):
        x = np.linspace(-0.5, 0.5, 2001)
        cdf = norm.cdf((x - 0.005) / 0.05)  # Mitte leicht oben, aber linker Rand dicker
        cdf = 0.85 * cdf + 0.15 * norm.cdf((x + 0.08) / 0.05)
        self.assertGreater(markt_schiefe(list(x), list(cdf), 5.0)["verhaeltnis"], 1.15)


class TestSzenarien(unittest.TestCase):
    def test_zwei_szenarien(self):
        s = szenarien(-6.4, 62, "zahlen")
        self.assertEqual([x["p"] for x in s], [62, 38])
        self.assertEqual([x["bewegung"] for x in s], [6.4, -6.4])
        self.assertGreater(s[0]["unsicherheit"], 0)
        self.assertEqual(szenarien(1.2, 50, "morgen")[0]["unsicherheit"], 0)

    def test_erwartungswert(self):
        s = szenarien(5, 70, "morgen")
        ev = sum(x["p"] / 100 * x["bewegung"] for x in s)
        self.assertAlmostEqual(ev, (2 * 0.7 - 1) * 5)

    def test_handelstag(self):
        self.assertEqual(naechster_handelstag(date(2026, 12, 4)), "2026-12-07")  # Freitag → Montag
        self.assertEqual(naechster_handelstag(date(2026, 12, 3)), "2026-12-04")


if __name__ == "__main__":
    unittest.main()
