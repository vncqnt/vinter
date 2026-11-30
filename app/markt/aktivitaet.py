"""Ungewöhnliche Aktivität (To-do K6): Welche großen US-Aktien handeln heute auffällig?

Für alle Mitglieder von S&P 500 und Nasdaq 100 (rund 520 Werte, ein gebündelter Tagesabruf bei Yahoo):
- Volumen heute gegen den Median der letzten 20 Tage, angepasst an die Uhrzeit: Wie viel eines Tagesvolumens
  um diese Zeit üblicherweise schon gehandelt ist, steht im Volumenprofil des SPY der letzten Tage (5-Minuten-Kerzen).
- Bewegung heute geteilt durch die übliche Tagesspanne (ATR 14 in Prozent).
Score 0–100: 70 % Volumen (log2 des Verhältnisses, ab 8-fach voll), 30 % Bewegung (ab 3 ATR voll).
Ungewöhnliches Volumen ist kein Richtungssignal. Yahoo, etwa 15 Minuten verzögert, 5 Minuten im Cache.
"""
import math
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import yfinance as yf

from .abruf import gecacht

NY = "America/New_York"
ANZAHL = 40


def anteil_bis_jetzt(spy5m: pd.DataFrame, jetzt: pd.Timestamp) -> float:
    """Anteil des Tagesvolumens, der bis zur Uhrzeit `jetzt` (New York) üblicherweise gehandelt ist,
    aus den abgeschlossenen Tagen der 5-Minuten-Kerzen. Reine Funktion."""
    v = spy5m["Volume"].dropna()
    v.index = pd.DatetimeIndex(v.index).tz_convert(NY)
    tage = sorted(set(v.index.date))
    fertig = [t for t in tage if t < jetzt.date()] or tage
    minute = jetzt.hour * 60 + jetzt.minute
    anteile = []
    for t in fertig[-5:]:
        d = v[v.index.date == t]
        if d.sum() <= 0:
            continue
        bis = d[[i.hour * 60 + i.minute + 5 <= minute for i in d.index]].sum()
        anteile.append(bis / d.sum())
    if not anteile:
        return 1.0
    return float(min(1.0, max(0.03, np.median(anteile))))


def score(rvol: float | None, bewegung_atr: float | None) -> float:
    s_vol = min(1.0, max(0.0, math.log2(rvol) / 3)) if rvol and rvol > 0 else 0.0
    s_bew = min(1.0, max(0.0, (bewegung_atr or 0) / 3))
    return round(100 * (0.7 * s_vol + 0.3 * s_bew), 1)


def bewerten(daten: pd.DataFrame, anteil: float, heute_offen: bool) -> list[dict]:
    """Je Ticker aus Tagesdaten (MultiIndex-Spalten Feld/Ticker): Volumenverhältnis, Bewegung, ATR, Score. Reine Funktion."""
    aus = []
    for t in daten["Close"].columns:
        c, h, l, v = (daten[f][t].dropna() for f in ("Close", "High", "Low", "Volume"))
        if len(c) < 22 or len(v) < 22:
            continue
        vor = c.iloc[-2]
        tr = pd.concat([h - l, (h - c.shift()).abs(), (l - c.shift()).abs()], axis=1).max(axis=1).iloc[-15:-1]
        atr = float(tr.mean() / vor * 100) if vor else None
        schnitt = float(v.iloc[-21:-1].median())   # Median: ein einzelner Zahlentag verzerrt den Normalwert nicht
        erwartet = schnitt * (anteil if heute_offen else 1.0)
        rvol = float(v.iloc[-1] / erwartet) if erwartet else None
        bew = float((c.iloc[-1] / vor - 1) * 100)
        bew_atr = abs(bew) / atr if atr else None
        aus.append({"ticker": t, "rvol": round(rvol, 2) if rvol else None, "bewegung": round(bew, 2), "atr": round(atr, 2) if atr else None,
                    "bewegung_atr": round(bew_atr, 2) if bew_atr is not None else None, "score": score(rvol, bew_atr)})
    return sorted(aus, key=lambda x: -x["score"])


def rangliste() -> dict:
    def holen():
        from ..cache import markt_lesen
        from .indizes import mitglieder
        namen, sektoren = {}, {}
        for idx in ("sp500", "ndx"):
            for m in mitglieder(idx):
                namen.setdefault(m["ticker"], m.get("name") or m["ticker"])
            for t, w in (markt_lesen(f"kennzahlen:{idx}")[0] or {}).items():
                sektoren.setdefault(t, w.get("yahoo_sektor"))
        tickers = sorted(namen)
        daten = yf.download(tickers, period="3mo", interval="1d", progress=False, auto_adjust=False, group_by="column", threads=True)
        spy = yf.download("SPY", period="7d", interval="5m", progress=False, auto_adjust=False)
        if isinstance(spy.columns, pd.MultiIndex):
            spy.columns = spy.columns.get_level_values(0)
        jetzt = pd.Timestamp.now(tz=NY) - pd.Timedelta(minutes=15)   # Yahoo ist etwa 15 Minuten verzögert
        letzter = pd.DatetimeIndex(daten.index)[-1].date()
        heute_offen = letzter == jetzt.date() and (9 * 60 + 30) <= jetzt.hour * 60 + jetzt.minute < 16 * 60
        anteil = anteil_bis_jetzt(spy, jetzt) if heute_offen else 1.0
        liste = bewerten(daten, anteil, heute_offen)
        for x in liste:
            x["name"] = namen.get(x["ticker"], x["ticker"])
            x["sektor"] = sektoren.get(x["ticker"])
        return {"werte": liste[:ANZAHL], "anzahl": len(liste), "tag": letzter.isoformat(), "laufend": heute_offen,
                "anteil_tag": round(anteil, 2), "stand": datetime.now(timezone.utc).isoformat()}
    try:
        return gecacht("aktivitaet:rangliste", 300, holen)
    except Exception as f:  # noqa: BLE001
        return {"fehler": f"Die Daten sind gerade nicht abrufbar ({type(f).__name__})."}
