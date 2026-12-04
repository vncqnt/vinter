"""Morgen: Wie weit und wohin bewegt sich ein Wert am nächsten Handelstag?

Größe: eingepreiste Bewegung bis zum nächsten Verfall (Straddle, `erwartet.py`), für SPY zusätzlich VIX1D.
  Verlauf der letzten 60 Tage: Band ±1 Standardabweichung aus dem Vola-Index des Vortags (SPY: VIX, QQQ: VXN,
  σ_Tag = Index / √252), sonst aus der Schwankung der letzten 20 Tage; dazu die echte Bewegung als Punkt.
Richtung: sechs bekannte Effekte, jeweils mit Anstiegs-Quote im heutigen Zustand gegen die normale Quote
  (Binomialtest), und eine logistische Regression darüber. Ehrlich geprüft mit Walk-Forward: Jedes Testjahr
  wird nur mit den Jahren davor trainiert; gezeigt werden Trefferquote und Brier-Skill gegen „immer die normale
  Quote“. Die Wahrscheinlichkeit von heute kommt aus dem Modell mit allen Daten, Spanne aus 100 Bootstrap-Fits.
Jede Vorhersage wird in historie.sqlite (`morgen:<Ticker>`) gespeichert und am Folgetag mit dem Ergebnis verglichen.
Information, kein Signal.
"""
import math
from datetime import date, datetime, timezone

import numpy as np
import pandas as pd

VOLA_INDEX = {"SPY": "^VIX", "QQQ": "^VXN", "IWM": "^RVX", "DIA": "^VXD", "^GSPC": "^VIX", "^NDX": "^VXN"}
TEST_AB = 2005
BAND_TAGE = 60
MERKMALE = ["rueckpraller", "rsi2", "trend", "vix_sprung", "monatswechsel", "montag"]
NAMEN = {"rueckpraller": "Bewegung heute (in Schwankungen)", "rsi2": "RSI 2 Tage", "trend": "Über der 200-Tage-Linie",
         "vix_sprung": "VIX gegen eigenen 20-Tage-Schnitt", "monatswechsel": "Monatswechsel (letzter + erste 3 Tage)",
         "montag": "Morgen ist Montag"}


def rsi(schluss: pd.Series, n: int = 2) -> pd.Series:
    d = schluss.diff()
    auf = d.clip(lower=0).ewm(alpha=1 / n, adjust=False).mean()
    ab = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False).mean()
    # = 100 − 100 / (1 + auf/ab); so geschrieben, dass reine Anstiege 100 ergeben statt „nicht definiert“
    return (100 * auf / (auf + ab)).fillna(50)


def merkmale(schluss: pd.Series, vix: pd.Series | None) -> pd.DataFrame:
    """Merkmale am Schluss von Tag t und Ziel = Rendite t+1. Reine Funktion."""
    s = schluss.dropna().astype(float)
    r = s.pct_change()
    df = pd.DataFrame(index=s.index)
    df["rendite"] = r
    df["morgen"] = r.shift(-1)
    df["rueckpraller"] = r / r.rolling(20).std()
    df["rsi2"] = rsi(s, 2)
    df["trend"] = (s > s.rolling(200).mean()).astype(float)
    if vix is not None and len(vix):
        v = vix.reindex(s.index).ffill()
        df["vix_sprung"] = v / v.rolling(20).mean() - 1
    else:
        df["vix_sprung"] = np.nan
    idx = pd.DatetimeIndex(s.index)
    monat = idx.to_period("M")
    letzter = pd.Series(monat, index=idx) != pd.Series(monat, index=idx).shift(-1)
    rang = pd.Series(1, index=idx).groupby(monat).cumsum()
    # Merkmal gilt für den Folgetag: morgen ist der letzte oder einer der ersten 3 Handelstage des Monats
    morgen_rang = rang.shift(-1)
    morgen_letzter = letzter.shift(-1).astype(float)
    df["monatswechsel"] = ((morgen_rang <= 3) | (morgen_letzter == 1)).astype(float)
    df["montag"] = (pd.Series(idx, index=idx).shift(-1).dt.day_of_week == 0).astype(float)
    # Der letzte Tag hat kein „morgen“: Kalender-Merkmale aus dem nächsten Werktag nachtragen
    if len(idx):
        naechster = pd.Timestamp(np.busday_offset(idx[-1].date().isoformat(), 1, roll="forward"))
        df.iloc[-1, df.columns.get_loc("montag")] = float(naechster.day_of_week == 0)
        danach = pd.Timestamp(np.busday_offset(naechster.date().isoformat(), 1, roll="forward"))
        rang_morgen = 1 if naechster.month != idx[-1].month else int(rang.iloc[-1]) + 1
        df.iloc[-1, df.columns.get_loc("monatswechsel")] = float(rang_morgen <= 3 or danach.month != naechster.month)
    return df


STUFEN = {
    "rueckpraller": [(-99, -1.5, "stark gefallen (unter −1,5)"), (-1.5, -0.5, "gefallen"), (-0.5, 0.5, "ruhig"), (0.5, 1.5, "gestiegen"), (1.5, 99, "stark gestiegen (über +1,5)")],
    "rsi2": [(-1, 10, "unter 10 (überverkauft)"), (10, 90, "zwischen 10 und 90"), (90, 101, "über 90 (überkauft)")],
    "vix_sprung": [(-9, -0.1, "über 10 % unter dem Schnitt"), (-0.1, 0.1, "nahe am Schnitt"), (0.1, 0.25, "10–25 % darüber"), (0.25, 99, "über 25 % darüber (Sprung)")],
}


def _stufen(spalte: str) -> list[tuple[float, float, str]]:
    return STUFEN.get(spalte, [(-1, 0.5, "nein"), (0.5, 2, "ja")])


def _zustand(spalte: str, wert: float) -> tuple[str, callable]:
    """Stufe, in der der heutige Wert liegt: (Beschreibung, Filter-Funktion)."""
    for lo, hi, text in _stufen(spalte):
        if lo <= wert < hi:
            return text, (lambda x, lo=lo, hi=hi: (x >= lo) & (x < hi))
    return "–", (lambda x: x == x)


def bedingt(df: pd.DataFrame) -> dict:
    """Anstiegs-Quote im heutigen Zustand je Merkmal gegen die normale Quote. Reine Funktion."""
    from scipy.stats import binomtest
    daten = df.dropna(subset=["morgen"])
    basis = float((daten["morgen"] > 0).mean())
    heute = df.iloc[-1]
    zeilen = []
    for m in MERKMALE:
        if pd.isna(heute[m]) or daten[m].isna().all():
            continue
        text, filt = _zustand(m, float(heute[m]))
        teil_alle = daten[daten[m].notna()]
        teil = teil_alle[filt(teil_alle[m])]
        n = len(teil)
        if n < 20:
            continue
        hoch = int((teil["morgen"] > 0).sum())
        p = binomtest(hoch, n, basis).pvalue
        stufen = []
        for lo, hi, st in _stufen(m):
            sel = teil_alle[(teil_alle[m] >= lo) & (teil_alle[m] < hi)]
            if len(sel):
                stufen.append({"text": st, "n": len(sel), "quote": round(float((sel["morgen"] > 0).mean() * 100), 1),
                               "schnitt": round(float(sel["morgen"].mean() * 100), 3), "heute": st == text})
        zeilen.append({"merkmal": m, "name": NAMEN[m], "heute": round(float(heute[m]), 3), "zustand": text, "n": n, "stufen": stufen,
                       "quote": round(hoch / n * 100, 1), "schnitt": round(float(teil["morgen"].mean() * 100), 3),
                       "p_wert": round(float(p), 4), "auffaellig": bool(p < 0.05 and n >= 50)})
    return {"basis": round(basis * 100, 1), "basis_schnitt": round(float(daten["morgen"].mean() * 100), 3), "n": len(daten), "zeilen": zeilen}


# Eimer statt gerader Linien: die bekannten Effekte sind nicht linear (nur sehr tiefe RSI-Werte oder sehr starke
# Tage zählen); dazu überverkauft im Aufwärtstrend als eigener Fall. Gruppe = Merkmal, zu dem der Eimer gehört.
EIMER = [("rueckpraller", "z_stark_runter", lambda d: d["rueckpraller"] < -1.5), ("rueckpraller", "z_runter", lambda d: d["rueckpraller"].between(-1.5, -0.5, inclusive="left")),
         ("rueckpraller", "z_hoch", lambda d: d["rueckpraller"].between(0.5, 1.5, inclusive="left")), ("rueckpraller", "z_stark_hoch", lambda d: d["rueckpraller"] >= 1.5),
         ("rsi2", "rsi_tief", lambda d: d["rsi2"] < 10), ("rsi2", "rsi_hoch", lambda d: d["rsi2"] >= 90),
         ("trend", "trend", lambda d: d["trend"] >= 0.5), ("rsi2", "rsi_tief_im_trend", lambda d: (d["rsi2"] < 10) & (d["trend"] >= 0.5)),
         ("vix_sprung", "vix_hoch", lambda d: d["vix_sprung"].between(0.1, 0.25, inclusive="left")), ("vix_sprung", "vix_sprung", lambda d: d["vix_sprung"] >= 0.25),
         ("monatswechsel", "monatswechsel", lambda d: d["monatswechsel"] >= 0.5), ("montag", "montag", lambda d: d["montag"] >= 0.5)]


def _matrix(df: pd.DataFrame, spalten: list[str]) -> tuple[np.ndarray, list[str]]:
    eimer = [(g, n, f) for g, n, f in EIMER if g in spalten]
    return np.column_stack([f(df).to_numpy(dtype=float) for _, _, f in eimer]), [g for g, _, _ in eimer]


ZONEN = [(0, 10, "deutlich schwächer"), (10, 30, "schwächer"), (30, 70, "neutral"), (70, 90, "stärker"), (90, 100, "deutlich stärker")]


def zonen(p_test: np.ndarray, y_test: np.ndarray, r_test: np.ndarray) -> list[dict]:
    """Frühere Vorhersagen (nur ungesehene Jahre) in fünf Zonen nach ihrem Rang; je Zone, was danach wirklich geschah.
    Damit lässt sich eine Wahrscheinlichkeit von heute einordnen: 55 % ist im Rang vielleicht schon „stärker“. Reine Funktion."""
    from scipy.stats import binomtest
    basis = float(y_test.mean())
    grenzen = np.percentile(p_test, [0, 10, 30, 70, 90, 100]) * 100
    aus = []
    for k, (lo_q, hi_q, name) in enumerate(ZONEN):
        lo, hi = grenzen[k], grenzen[k + 1] + (1e-9 if k == len(ZONEN) - 1 else 0)
        sel = (p_test * 100 >= lo) & (p_test * 100 < hi)
        n = int(sel.sum())
        if not n:
            continue
        hoch = int(y_test[sel].sum())
        aus.append({"name": name, "rang": [lo_q, hi_q], "von": round(float(lo), 2), "bis": round(float(hi), 2), "n": n,
                    "vorhergesagt": round(float(p_test[sel].mean() * 100), 1), "eingetreten": round(hoch / n * 100, 1),
                    "schnitt": round(float(r_test[sel].mean()), 3), "basis": round(basis * 100, 1),
                    "p_wert": round(float(binomtest(hoch, n, basis).pvalue), 4)})
    return aus


def modell(df: pd.DataFrame, seed: int = 5) -> dict:
    """Walk-Forward-Prüfung und Wahrscheinlichkeit für morgen (logistische Regression). Reine Funktion."""
    from sklearn.linear_model import LogisticRegression
    spalten = [m for m in MERKMALE if df[m].notna().sum() > 500]
    daten = df.dropna(subset=spalten + ["morgen"])
    if len(daten) < 1000:
        return {"fehler": "Zu wenig Kursverlauf für das Modell."}
    (x, gruppen_x), y = _matrix(daten, spalten), (daten["morgen"] > 0).to_numpy(dtype=int)
    jahre = pd.DatetimeIndex(daten.index).year
    start = max(TEST_AB, int(jahre.min()) + 8)
    p_test, y_test, basis_test, r_test = [], [], [], []
    for jahr in range(start, int(jahre.max()) + 1):
        lern, test = jahre < jahr, jahre == jahr
        if test.sum() == 0 or lern.sum() < 1000:
            continue
        m = LogisticRegression(C=0.3, max_iter=500).fit(x[lern], y[lern])
        p_test.extend(m.predict_proba(x[test])[:, 1]); y_test.extend(y[test]); basis_test.extend([y[lern].mean()] * int(test.sum()))
        r_test.extend(daten["morgen"].to_numpy()[test] * 100)
    p_test, y_test, basis_test, r_test = np.array(p_test), np.array(y_test), np.array(basis_test), np.array(r_test)
    treffer = float(((p_test > 0.5) == (y_test == 1)).mean())
    immer_hoch = float(y_test.mean())
    brier = float(np.mean((p_test - y_test) ** 2))
    brier_basis = float(np.mean((basis_test - y_test) ** 2))
    gruppen = zonen(p_test, y_test, r_test)
    voll = LogisticRegression(C=0.3, max_iter=500).fit(x, y)
    heute = df.iloc[[-1]]
    if heute[spalten].isna().any(axis=None):
        return {"fehler": "Für heute fehlen Merkmale."}
    xh, _ = _matrix(heute, spalten)
    p = float(voll.predict_proba(xh)[0, 1])
    rng = np.random.default_rng(seed)
    boot = []
    for _ in range(100):
        i = rng.integers(0, len(x), len(x))
        boot.append(LogisticRegression(C=0.3, max_iter=300).fit(x[i], y[i]).predict_proba(xh)[0, 1])
    # Beitrag je Merkmal zur heutigen Abweichung vom Durchschnitt (Koeffizient × Abstand zum Mittel)
    mitte = x.mean(axis=0)
    beitrag = {s: 0.0 for s in spalten}
    for k, g in enumerate(gruppen_x):
        beitrag[g] = round(beitrag[g] + float(voll.coef_[0][k] * (xh[0][k] - mitte[k])), 4)
    zone = next((i for i, z in enumerate(gruppen) if z["von"] <= p * 100 < z["bis"]), 0 if p * 100 < gruppen[0]["von"] else len(gruppen) - 1)
    kanten = np.arange(math.floor(np.percentile(p_test, 0.5) * 200) / 2, math.ceil(np.percentile(p_test, 99.5) * 200) / 2 + 0.5, 0.5)
    zahl, _ = np.histogram(p_test * 100, bins=kanten)
    return {"p_hoch": round(p * 100, 1), "zone": zone, "perzentil": round(float((p_test < p).mean() * 100), 1),
            "verteilung": {"kanten": [float(k) for k in kanten], "anzahl": [int(z) for z in zahl]}, "spanne": [round(float(np.percentile(boot, 5)) * 100, 1), round(float(np.percentile(boot, 95)) * 100, 1)],
            "test": {"von": start, "n": int(len(y_test)), "treffer": round(treffer * 100, 1), "immer_hoch": round(immer_hoch * 100, 1),
                     "brier_skill": round((1 - brier / brier_basis) * 100, 2), "kalibrierung": gruppen},
            "merkmale": spalten, "beitrag": beitrag}


def band(schluss: pd.Series, vola_index: pd.Series | None, tage: int = BAND_TAGE) -> dict:
    """Eingepreistes Band (±1 σ vom Vortag) und echte Bewegung der letzten Tage. Reine Funktion."""
    s = schluss.dropna().astype(float)
    r = s.pct_change() * 100
    if vola_index is not None and len(vola_index):
        sigma = (vola_index.reindex(s.index).ffill() / math.sqrt(252)).shift(1)
        quelle = "Vola-Index des Vortags"
    else:
        sigma = (r.rolling(20).std()).shift(1)
        quelle = "Schwankung der 20 Tage davor (keine Optionshistorie)"
    t = pd.DataFrame({"r": r, "s": sigma}).dropna().iloc[-tage:]
    if t.empty:
        return {}
    drin = float((t["r"].abs() <= t["s"]).mean() * 100)
    return {"daten": [d.strftime("%Y-%m-%d") for d in t.index], "bewegung": [round(float(v), 3) for v in t["r"]],
            "sigma": [round(float(v), 3) for v in t["s"]], "im_band": round(drin, 1), "erwartet_im_band": 68.3,
            # Verhältnis echte zu erwarteter Bewegungsgröße (E|r| = σ·√(2/π) bei Normalverteilung)
            "verhaeltnis": round(float(t["r"].abs().mean() / (t["s"].mean() * math.sqrt(2 / math.pi))), 2), "quelle": quelle}


def _reihe(ticker: str, periode: str) -> pd.Series | None:
    from .abruf import schlusskurse
    try:
        return schlusskurse(ticker, periode)
    except Exception:  # noqa: BLE001
        return None


def rechnen(ticker: str = "SPY") -> dict:
    from ..cache import STUNDE, markt_lesen, markt_schreiben
    from .abruf import historie_eintragen, historie_lesen
    from .erwartet import rechnen as erwartet
    ticker = ticker.strip().upper()
    schluessel = f"morgen3:{ticker}"  # 2: mit Zonen und Sigma (alter Stand ohne Zonen ließ die Seite hängen)
    alt, alter = markt_lesen(schluessel)
    if alt and alter < 30 * 60:
        return alt
    schluss = _reihe(ticker, "max")
    if schluss is None or len(schluss) < 300:
        return alt or {"fehler": f"Keine Kurse für {ticker} bei Yahoo."}
    vix_name = VOLA_INDEX.get(ticker)
    vola = _reihe(vix_name, "max") if vix_name else None
    markt_vix = _reihe("^VIX", "max")
    df = merkmale(schluss, markt_vix)
    aus = {"ticker": ticker, "stand": datetime.now(timezone.utc).isoformat(), "letzter_tag": schluss.index[-1].strftime("%Y-%m-%d"),
           "kurs": round(float(schluss.iloc[-1]), 2), "naechster_tag": str(np.busday_offset(schluss.index[-1].date().isoformat(), 1, roll="forward"))}
    e = erwartet(ticker)
    if not e.get("fehler") and e.get("morgen"):
        aus["groesse"] = {"prozent": e["morgen"]["prozent"], "verfall": e["morgen"]["verfall"], "genau": e["morgen"]["genau"],
                          "hist": e["morgen"].get("hist"), "veraltet": e["morgen"]["verfall"] < date.today().isoformat()}
    if ticker in ("SPY", "^GSPC"):
        v1 = _reihe("^VIX1D", "1y")
        if v1 is not None and len(v1):
            sd = float(v1.iloc[-1]) / math.sqrt(252)
            aus["vix1d"] = {"wert": round(float(v1.iloc[-1]), 2), "sigma": round(sd, 3), "erwartet": round(sd * math.sqrt(2 / math.pi), 3),
                            "tag": v1.index[-1].strftime("%Y-%m-%d")}
    if aus.get("groesse"):
        aus["groesse"]["sigma"] = (aus.get("vix1d") or {}).get("sigma") or round(aus["groesse"]["prozent"] / math.sqrt(2 / math.pi), 3)
    if "groesse" not in aus and vola is not None and len(vola):
        sd = float(vola.iloc[-1]) / math.sqrt(252)
        aus["groesse"] = {"prozent": round(sd * math.sqrt(2 / math.pi), 2), "aus_index": vix_name, "veraltet": False, "sigma": round(sd, 3)}
        from .erwartet import anteil_groesser, historisch
        h1 = historisch(schluss, 1)
        if h1:
            aus["groesse"]["hist"] = {"mittel": h1["mittel"], "median": h1["median"], "n": h1["n"],
                                      "anteil_groesser": anteil_groesser(h1["werte"], aus["groesse"]["prozent"])}
    aus["band"] = band(schluss, vola)
    aus["richtung"] = bedingt(df)
    try:
        aus["modell"] = modell(df)
    except Exception as f:  # noqa: BLE001
        aus["modell"] = {"fehler": f"Modell nicht gerechnet ({type(f).__name__})."}
    # Vorhersage mitschreiben (je Tag der letzte Stand) und frühere mit dem Ergebnis vergleichen
    p = aus["modell"].get("p_hoch")
    g = (aus.get("groesse") or {}).get("prozent")
    if p is not None or g is not None:
        historie_eintragen(f"morgen:{ticker}", aus["naechster_tag"], {"p_hoch": p, "groesse": g, "am": aus["letzter_tag"]})
    r = (schluss.pct_change() * 100).dropna()
    protokoll = []
    for tag, v in sorted(historie_lesen(f"morgen:{ticker}").items())[-30:]:
        ts = pd.Timestamp(tag)
        echt = round(float(r.loc[ts]), 3) if ts in r.index else None
        protokoll.append({"tag": tag, **v, "echt": echt})
    aus["protokoll"] = protokoll
    markt_schreiben(schluessel, aus)
    return aus
