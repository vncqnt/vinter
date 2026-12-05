"""Tests für die Live-Rechnungen (app/markt/live.py), ohne Netz."""
import unittest

from app.markt import live


class TestLive(unittest.TestCase):
    def test_kerzen_delta(self):
        self.assertEqual(live.kerzen_delta({"o": 10, "h": 11, "l": 10, "c": 11, "v": 100}), 100)
        self.assertEqual(live.kerzen_delta({"o": 11, "h": 11, "l": 10, "c": 10, "v": 100}), -100)
        self.assertEqual(live.kerzen_delta({"o": 10, "h": 10, "l": 10, "c": 10, "v": 100}), 0)
        self.assertAlmostEqual(live.kerzen_delta({"o": 10, "h": 12, "l": 10, "c": 11, "v": 100}), 50)

    def test_volumenprofil(self):
        k = [{"h": 10.1, "l": 10.0, "v": 1000}] * 5 + [{"h": 11.0, "l": 10.9, "v": 10}]
        p = live.volumenprofil(k, 20)
        self.assertLess(p["poc"], 10.2)
        self.assertLessEqual(p["val"], p["poc"])
        self.assertGreaterEqual(p["vah"], p["poc"])
        self.assertAlmostEqual(sum(p["volumen"]), 5010, delta=2)

    def test_breite(self):
        minuten = [570, 571, 572, 573]
        kurse = {"A": [10, 11, 12, 13], "B": [10, 9, 8, 7], "C": [10, 10, 11, 11]}
        vor = {"A": 10, "B": 10, "C": 10}
        aus = live.breite_rechnen(kurse, vor, minuten, {"A": "X", "B": "Y", "C": "X"}, {"A": 2, "B": 1, "C": 1})
        self.assertEqual(aus["oben"][-1], 2)
        self.assertEqual(aus["unten"][-1], 1)
        self.assertEqual(aus["tick"][1], 0)        # A hoch, B runter, C gleich
        self.assertEqual(aus["tick"][2], 1)        # A, C hoch, B runter
        self.assertEqual(aus["beitraege_tag"]["oben"][0]["ticker"], "A")
        self.assertEqual({s["name"] for s in aus["sektoren"]}, {"X", "Y"})

    def test_buch(self):
        b = live.buch_rechnen([(99.95, 10), (99.0, 100)], [(100.05, 10)], 100)
        self.assertAlmostEqual(b["0.1"]["ungleich"], 0.0, delta=0.2)
        self.assertGreater(b["1.0"]["ungleich"], 80)


if __name__ == "__main__":
    unittest.main()


class Sitzung23x5Test(unittest.TestCase):
    """23/5-Handel ab 06.12.2026: Overnight 21–4, Vorbörse 4–9:30, Kern 9:30–16, Nachbörse 16–20, Pause 20–21 (New York)."""

    def _ts(self, text):
        from datetime import datetime
        from zoneinfo import ZoneInfo
        return int(datetime.fromisoformat(text).replace(tzinfo=ZoneInfo("America/New_York")).timestamp())

    def setUp(self):
        from datetime import date
        self.frei = {date(2026, 12, 25)}   # Weihnachten
        self.ist = lambda t: t.weekday() < 5 and t not in self.frei

    def test_sitzungen_an_einem_dienstag(self):
        p = lambda z: live.phase(self._ts(z), self.ist)  # noqa: E731
        self.assertEqual(p("2026-12-08T03:59"), "nacht")
        self.assertEqual(p("2026-12-08T04:00"), "vor")
        self.assertEqual(p("2026-12-08T09:30"), "offen")
        self.assertEqual(p("2026-12-08T16:00"), "nach")
        self.assertEqual(p("2026-12-08T20:30"), "pause")
        self.assertEqual(p("2026-12-08T21:00"), "nacht")

    def test_wochenende_und_feiertag(self):
        p = lambda z: live.phase(self._ts(z), self.ist)  # noqa: E731
        self.assertEqual(p("2026-12-11T20:00"), "zu")       # Freitag nach 20 Uhr
        self.assertEqual(p("2026-12-13T20:59"), "zu")       # Sonntag vor 21 Uhr
        self.assertEqual(p("2026-12-13T21:00"), "nacht")    # Sonntag 21 Uhr: Overnight für Montag
        self.assertEqual(p("2026-12-24T20:30"), "zu")       # vor Weihnachten keine Nachtsitzung
        self.assertEqual(p("2026-12-24T22:00"), "zu")

    def test_overnight_gehoert_zum_naechsten_tag(self):
        self.assertEqual(live.handelstag(self._ts("2026-12-13T21:30")), "2026-12-14")
        self.assertEqual(live.handelstag(self._ts("2026-12-14T19:59")), "2026-12-14")

    def test_verkuerzter_tag(self):
        p = live.phase(self._ts("2026-11-27T14:00"), self.ist, lambda t: 13 * 60)
        self.assertEqual(p, "nach")


class DochteTest(unittest.TestCase):
    def test_fehldruck_wird_gekappt(self):
        k = [{"o": 100, "h": 100.05, "l": 99.95, "c": 100.02} for _ in range(20)] + [{"o": 100, "h": 100.1, "l": 95.0, "c": 100.01}]
        aus = live.dochte_kappen(k)
        self.assertGreater(aus[-1]["l"], 99.4)
        self.assertEqual(aus[0]["h"], 100.05)


class AusreisserTest(unittest.TestCase):
    def test_einzelner_fehldruck_weg_sprung_bleibt(self):
        import pandas as pd
        from app.markt.kurse import ohne_ausreisser
        werte = [100.0] * 20 + [120.0] + [100.0] * 20 + [105.0] * 20
        reihe = ohne_ausreisser(pd.Series(werte, index=pd.date_range("2026-12-07 10:00", periods=len(werte), freq="1min")))
        self.assertNotIn(120.0, reihe.values)
        self.assertEqual(len(reihe), len(werte) - 1)
