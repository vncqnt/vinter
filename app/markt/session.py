"""Session-Briefing (To-do K5): Was ist seit dem letzten US-Schluss passiert?

Je Index-ETF (SPY, QQQ, DIA, IWM): Veränderung heute (gegen den Vortagesschluss) getrennt von der Veränderung
seit der Eröffnung, die Eröffnungslücke und wo der Kurs in der Tagesspanne steht, dazu der Tagesverlauf in
5-Minuten-Kerzen. Ein Satz beschreibt den Charakter der Sitzung nach festen Regeln (keine Ursachen).
Yahoo, etwa 15 Minuten verzögert, 2 Minuten im Cache.
"""
from datetime import datetime, timezone

import pandas as pd
import yfinance as yf

from .abruf import gecacht

INDIZES = [("SPY", "S&P 500"), ("QQQ", "Nasdaq 100"), ("DIA", "Dow Jones"), ("IWM", "Russell 2000")]
NY = "America/New_York"


def karte(kerzen: pd.DataFrame, vortag: float) -> dict | None:
    """Kennzahlen einer Sitzung aus den 5-Minuten-Kerzen des Tages (Spalten Open/High/Low/Close). Reine Funktion."""
    k = kerzen.dropna(subset=["Close"])
    if k.empty or not vortag:
        return None
    auf, letzt = float(k["Open"].iloc[0]), float(k["Close"].iloc[-1])
    hoch, tief = float(k["High"].max()), float(k["Low"].min())
    return {"kurs": round(letzt, 2), "vortag": round(vortag, 2), "eroeffnung": round(auf, 2), "hoch": round(hoch, 2), "tief": round(tief, 2),
            "tag": round((letzt / vortag - 1) * 100, 2), "seit_eroeffnung": round((letzt / auf - 1) * 100, 2),
            "luecke": round((auf / vortag - 1) * 100, 2), "lage": round((letzt - tief) / (hoch - tief), 2) if hoch > tief else 0.5,
            "verlauf": [round(float(v), 2) for v in k["Close"]], "letzte": k.index[-1].isoformat()}


def charakter(k: dict) -> str:
    """Ein Satz zur Sitzung, nur aus den Zahlen. Reine Funktion."""
    luecke, seit, lage = k["luecke"], k["seit_eroeffnung"], k["lage"]
    if abs(luecke) >= 0.3 and luecke * seit < 0:
        ganz = abs(seit) >= abs(luecke) * 0.5
        teil = ("Lücke nach oben, " + ("seitdem abgegeben" if ganz else "teilweise abgegeben")) if luecke > 0 else ("Lücke nach unten, " + ("seitdem aufgeholt" if ganz else "teilweise aufgeholt"))
    elif abs(luecke) >= 0.3 and luecke * seit > 0:
        teil = "Lücke nach oben und weiter gestiegen" if luecke > 0 else "Lücke nach unten und weiter gefallen"
    elif abs(seit) < 0.2 and abs(luecke) < 0.3:
        teil = "ruhige Sitzung ohne klare Richtung"
    else:
        teil = "im Handel gestiegen" if seit > 0 else "im Handel gefallen"
    rand = " Der Kurs steht am Tageshoch." if lage >= 0.9 else " Der Kurs steht am Tagestief." if lage <= 0.1 else ""
    return teil[0].upper() + teil[1:] + "." + rand


def sitzung() -> dict:
    def holen():
        tickers = [t for t, _ in INDIZES]
        roh = yf.download(tickers, period="5d", interval="5m", prepost=False, progress=False, auto_adjust=False, group_by="ticker", threads=True)
        tag = yf.download(tickers, period="10d", interval="1d", progress=False, auto_adjust=False, group_by="ticker", threads=True)
        karten = []
        for t, name in INDIZES:
            try:
                k = roh[t].copy()
                k.index = pd.DatetimeIndex(k.index).tz_convert(NY)
                letzter = k.dropna(subset=["Close"]).index[-1].date()
                heute = k[k.index.date == letzter]
                d = tag[t]["Close"].dropna()
                d.index = pd.DatetimeIndex(d.index).date
                vortag = float(d[[x < letzter for x in d.index]].iloc[-1])
                kk = karte(heute, vortag)
                if kk:
                    kk.update(ticker=t, name=name, datum=letzter.isoformat(), satz=charakter(kk))
                    karten.append(kk)
            except Exception:  # noqa: BLE001  (ein fehlender Index soll die anderen nicht verhindern)
                continue
        return {"karten": karten, "stand": datetime.now(timezone.utc).isoformat()}
    try:
        return gecacht("session:karten", 120, holen)
    except Exception as f:  # noqa: BLE001
        return {"fehler": f"Die Kurse sind gerade nicht abrufbar ({type(f).__name__})."}
