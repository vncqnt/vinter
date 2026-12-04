"""Implied Move mit Richtung (To-do K17): Größe aus den Optionen, Richtung als eigene Wahrscheinlichkeit.

Idee: Wie weit sich eine Aktie bis morgen bzw. über die nächsten Quartalszahlen bewegen dürfte, preist der
Optionsmarkt recht genau ein (Straddle). Die Richtung dagegen kennt niemand verlässlich. Vinter füllt deshalb
den Szenario-Rechner mit zwei Szenarien ±Move, der Nutzer gibt nur P(steigt) vor:
  Erwartungswert ≈ P(steigt) × Move − (1 − P(steigt)) × Move = (2p − 1) × Move.
Daneben drei Hinweise zur Richtung, jeweils mit Stichprobe und Einordnung:
  1. Schiefe des Optionsmarkts: risikoneutrale Wahrscheinlichkeit für steigt, für mehr als +Move und für mehr als
     −Move (aus der Verteilung des Szenario-Rechners). Enthält eine Absicherungsprämie, ist keine Prognose.
  2. Frühere Termine: wie oft die Aktie nach Zahlen (bzw. an normalen Tagen) gestiegen ist, mit Binomialtest
     gegen 50 %.
  3. Die eigene Einschätzung (Regler im Browser).
"""
from datetime import date

import numpy as np

UNSICHER_ZAHLEN = 0.4  # Breite je Szenario bei Zahlen als Anteil des Moves (Reaktionen streuen stark)


def trefferquote(werte: list[float]) -> dict | None:
    """Anteil der Anstiege unter den früheren Bewegungen mit zweiseitigem Binomialtest gegen 50 %. Reine Funktion."""
    w = [float(x) for x in werte if x is not None and x == x and x != 0]
    if not w:
        return None
    from scipy.stats import binomtest
    hoch = sum(1 for x in w if x > 0)
    p = binomtest(hoch, len(w), 0.5).pvalue
    oben = [x for x in w if x > 0]
    unten = [x for x in w if x < 0]
    return {"n": len(w), "hoch": hoch, "anteil": round(hoch / len(w) * 100, 1), "p_wert": round(float(p), 3),
            "auffaellig": bool(p < 0.1 and len(w) >= 8),
            "schnitt_hoch": round(float(np.mean(oben)), 2) if oben else None,
            "schnitt_runter": round(float(np.mean(unten)), 2) if unten else None}


def markt_schiefe(x: list[float], cdf: list[float], move_prozent: float) -> dict:
    """Risikoneutrale Wahrscheinlichkeiten aus der Verteilungsfunktion über log-Renditen. Reine Funktion."""
    xa, ca = np.asarray(x, dtype=float), np.asarray(cdf, dtype=float)
    m = move_prozent / 100

    def unter(r):  # P(Rendite < r)
        return float(np.clip(np.interp(np.log1p(r), xa, ca), 0, 1))
    p_hoch = 1 - unter(0.0)
    p_ueber = 1 - unter(m)
    p_unter = unter(-m)
    return {"p_hoch": round(p_hoch * 100, 1), "p_ueber_move": round(p_ueber * 100, 1), "p_unter_move": round(p_unter * 100, 1),
            # > 1: der Markt bezahlt Absicherung nach unten stärker (üblich), < 1: eher Spekulation nach oben
            "verhaeltnis": round(p_unter / p_ueber, 2) if p_ueber > 0.001 else None}


def szenarien(move_prozent: float, p_hoch: float, art: str) -> list[dict]:
    """Zwei Szenarien ±Move für den Szenario-Rechner (Prozent-Angaben wie im Formular). Reine Funktion."""
    m = round(abs(move_prozent), 2)
    u = round(m * UNSICHER_ZAHLEN, 1) if art == "zahlen" else 0.0
    anlass = "nach den Zahlen" if art == "zahlen" else "bis morgen"
    p = round(min(100.0, max(0.0, p_hoch)))
    return [{"name": f"Steigt {anlass}", "p": p, "bewegung": m, "unsicherheit": u},
            {"name": f"Fällt {anlass}", "p": 100 - p, "bewegung": -m, "unsicherheit": u}]


def naechster_handelstag(von: date, tage: int = 1) -> str:
    return str(np.busday_offset(np.datetime64(von.isoformat()), tage, roll="forward"))


def vorschlag(ticker: str) -> dict:
    """Move, Stichtag und Richtungs-Hinweise für einen Wert (nur US-Werte mit Optionen)."""
    from .abruf import schlusskurse
    from .earnings_moves import reaktionen
    from .erwartet import mit_zahlen
    from .szenario import markt_verteilung
    ticker = ticker.strip().upper()
    e = mit_zahlen(ticker, ticker)
    if e.get("fehler"):
        return {"fehler": e["fehler"]}
    z = e.get("zahlen") or {}
    if z.get("prozent"):
        art, move = "zahlen", float(z["prozent"])
        # Reaktion zeigt sich am Termin (vor Börse) bzw. am Tag danach (nach Börse): Stichtag = Handelstag nach dem Termin
        stichtag = naechster_handelstag(date.fromisoformat(z["datum"]), 1)
        frueher = [x.get("prozent") for x in reaktionen(ticker).get("reaktionen") or []]
        quelle_frueher = "Kursreaktion an den letzten Quartalszahlen (Yahoo)"
        anlass = {"datum": z["datum"], "sitzung": z.get("sitzung"), "hist_mittel": z.get("hist_mittel"), "hist_n": z.get("hist_n")}
    else:
        morgen = e.get("morgen") or {}
        if not morgen.get("prozent"):
            return {"fehler": "Keine eingepreiste Bewegung für morgen gefunden."}
        art, move = "morgen", float(morgen["prozent"])
        stichtag = naechster_handelstag(date.today(), 1)
        s = schlusskurse(ticker, "5y").to_numpy(dtype=float)
        frueher = list(np.diff(s[-757:]) / s[-757:-1] * 100)
        quelle_frueher = "alle Handelstage der letzten 3 Jahre (Yahoo)"
        anlass = {"verfall": morgen.get("verfall"), "genau": morgen.get("genau"), "hist": morgen.get("hist")}
        if z.get("datum"):
            anlass["zahlen_am"] = z["datum"]
            anlass["zahlen_in_tagen"] = z.get("tage")
    # Ist Yahoo gerade gesperrt, liefert der Speicher den letzten Stand; ein Verfall in der Vergangenheit verrät das
    erster = (e.get("kurve") or [{}])[0].get("verfall")
    aus = {"ticker": ticker, "art": art, "move": round(move, 2), "stichtag": stichtag, "kurs": e.get("kurs"),
           "aus_letzten": e.get("aus_letzten"), "anlass": anlass, "stand": e.get("stand"),
           "veraltet": bool(erster and erster < date.today().isoformat()),
           "frueher": trefferquote(frueher), "frueher_quelle": quelle_frueher, "szenarien": szenarien(move, 50, art)}
    try:
        m = markt_verteilung(ticker, stichtag)
    except Exception as f:  # noqa: BLE001
        m = {"fehler": f"Optionsdaten nicht verfügbar ({type(f).__name__})."}
    aus["markt"] = {"fehler": m["fehler"]} if m.get("fehler") else {
        **markt_schiefe(m["x"], m["cdf"], move), "verfall": m["verfall"], "abweichung_tage": m["abweichung_tage"]}
    return aus
