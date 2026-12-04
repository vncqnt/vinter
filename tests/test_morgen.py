"""Tests für „Morgen“ (eingepreiste Bewegung und Richtung), ohne Netz."""
import math
import unittest

import numpy as np
import pandas as pd

from app.markt.morgen import band, bedingt, merkmale, modell, rsi


def _kurse(n=3000, seed=1, drift=0.0003):
    rng = np.random.default_rng(seed)
    tage = pd.bdate_range("2010-01-04", periods=n)
    return pd.Series(100 * np.exp(np.cumsum(rng.normal(drift, 0.01, n))), index=tage)


class TestMerkmale(unittest.TestCase):
    def test_rsi_grenzen(self):
        auf = pd.Series(np.arange(1, 30, dtype=float))
        self.assertGreater(rsi(auf).iloc[-1], 99)
        self.assertLess(rsi(auf[::-1].reset_index(drop=True)).iloc[-1], 1)

    def test_ziel_ist_folgetag(self):
        s = _kurse(400)
        df = merkmale(s, None)
        self.assertAlmostEqual(df["morgen"].iloc[10], s.iloc[11] / s.iloc[10] - 1)
        self.assertTrue(np.isnan(df["morgen"].iloc[-1]))

    def test_monatswechsel_und_montag(self):
        s = _kurse(400)
        df = merkmale(s, None)
        # Freitag: morgen ist Montag
        freitag = df.index[(df.index.day_of_week == 4)][5]
        self.assertEqual(df.loc[freitag, "montag"], 1.0)
        # Tag vor dem ersten Handelstag eines Monats: morgen ist Monatswechsel
        i = next(k for k in range(1, len(df) - 1) if df.index[k + 1].month != df.index[k].month)
        self.assertEqual(df["monatswechsel"].iloc[i], 1.0)
        # Mitte des Monats: nein
        mitte = df.index[(df.index.day >= 12) & (df.index.day <= 16)][3]
        self.assertEqual(df.loc[mitte, "monatswechsel"], 0.0)


class TestRichtung(unittest.TestCase):
    def test_bedingt_findet_eingebauten_effekt(self):
        # Nach starken Minus-Tagen steigt der Wert künstlich fast immer: der Effekt muss auffallen
        s = _kurse(4000, seed=3)
        r = s.pct_change().to_numpy().copy()
        for i in range(25, len(r) - 1):
            if r[i] < -0.015:
                r[i + 1] = abs(r[i + 1]) + 0.002
        s2 = pd.Series(100 * np.cumprod(1 + np.nan_to_num(r)), index=s.index)
        df = merkmale(s2, None)
        df.iloc[-1, df.columns.get_loc("rueckpraller")] = -2.0  # heute stark gefallen
        z = next(z for z in bedingt(df)["zeilen"] if z["merkmal"] == "rueckpraller")
        self.assertGreater(z["quote"], 90)
        self.assertTrue(z["auffaellig"])

    def test_modell_ohne_effekt_nahe_basis(self):
        df = merkmale(_kurse(4000, seed=7), pd.Series(20.0, index=_kurse(4000, seed=7).index))
        m = modell(df)
        self.assertIn("test", m)
        self.assertLess(abs(m["p_hoch"] - 50), 6)
        self.assertLess(m["test"]["brier_skill"], 1.0)  # reiner Zufall lässt sich nicht vorhersagen


class TestBand(unittest.TestCase):
    def test_richtig_eingepreist(self):
        s = _kurse(800, seed=2, drift=0)
        vix = pd.Series(0.01 * math.sqrt(252) * 100, index=s.index)  # σ_Tag = 1 %, wie die Kurse
        b = band(s, vix, tage=600)
        self.assertAlmostEqual(b["im_band"], 68.3, delta=5)
        self.assertAlmostEqual(b["verhaeltnis"], 1.0, delta=0.08)


if __name__ == "__main__":
    unittest.main()
