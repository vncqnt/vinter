"""Tests für Session-Briefing und Ungewöhnliche Aktivität (reine Funktionen, ohne Netz)."""
import unittest

import numpy as np
import pandas as pd

from app.markt import aktivitaet as ak
from app.markt import session as se


class Session(unittest.TestCase):
    def test_karte_und_charakter(self):
        idx = pd.date_range("2026-11-30 09:30", periods=4, freq="5min", tz="America/New_York")
        k = pd.DataFrame({"Open": [101, 101.5, 101, 100.5], "High": [102, 102, 101.5, 101], "Low": [100.8, 101, 100.4, 100.2], "Close": [101.5, 101, 100.5, 100.6]}, index=idx)
        c = se.karte(k, 100)
        self.assertAlmostEqual(c["luecke"], 1.0)
        self.assertAlmostEqual(c["tag"], 0.6)
        self.assertAlmostEqual(c["seit_eroeffnung"], round((100.6 / 101 - 1) * 100, 2))
        self.assertTrue(se.charakter(c).startswith("Lücke nach oben, teilweise abgegeben"))
        self.assertIsNone(se.karte(k, 0))


class Aktivitaet(unittest.TestCase):
    def test_score(self):
        self.assertEqual(ak.score(1.0, 0), 0.0)
        self.assertEqual(ak.score(8.0, 3.0), 100.0)
        self.assertAlmostEqual(ak.score(2.0, 0), 23.3, places=1)

    def test_anteil_und_bewerten(self):
        idx = pd.date_range("2026-11-27 09:30", periods=78, freq="5min", tz="America/New_York")
        spy = pd.DataFrame({"Volume": np.ones(78)}, index=idx)
        jetzt = pd.Timestamp("2026-11-30 12:45", tz="America/New_York")   # 39 von 78 Kerzen vorbei
        self.assertAlmostEqual(ak.anteil_bis_jetzt(spy, jetzt), 0.5, places=2)
        tage = pd.bdate_range("2026-10-01", periods=30)
        c = np.full(30, 100.0); c[-1] = 106
        felder = {"Close": c, "High": c + 1, "Low": c - 1, "Volume": np.r_[np.full(29, 1000.0), 1000.0]}
        df = pd.concat({f: pd.DataFrame({"X": v}, index=tage) for f, v in felder.items()}, axis=1)
        w = ak.bewerten(df, 0.5, True)[0]
        self.assertAlmostEqual(w["rvol"], 2.0)          # 1000 schon um die Mittagszeit = doppelt so viel wie üblich
        self.assertAlmostEqual(w["bewegung"], 6.0)
        self.assertGreater(w["score"], 40)


if __name__ == "__main__":
    unittest.main()
