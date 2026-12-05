"""Live-Daten für die Terminal-Bildschirme LIVE und FLOW (K24).

Quellen, geprüft am 04.12.2026:
- Yahoo Chart (v8, 1-Minuten-Kerzen mit Volumen): nur Sekunden alt. Für einen Fokus-Wert alle 5 Sekunden.
- Yahoo Spark (v7, 1-Minuten-Schlusskurse, 20 Werte je Anfrage): ganzer S&P 500 in 26 Anfragen, alle 45 Sekunden.
- Binance (öffentlich, ohne Key): jeder Bitcoin-Trade mit Seite des Käufers (echter Orderflow), Orderbuch,
  Funding, Open Interest, Long/Short-Verhältnis der Futures.
Finnhub liefert kostenlos nur eine kleine Stichprobe der Aktien-Trades (NVDA: 8 Trades in 20 Sekunden), deshalb
gibt es kein Time & Sales je Trade; das Minuten-Tape mit Volumen ersetzt es.

Alles, was „Delta“ heißt, ist bei Aktien eine Schätzung aus der Minutenkerze (Volumen × Lage des Schlusses in
der Spanne). Bei Bitcoin ist es echt (Binance meldet, ob der Käufer oder der Verkäufer aggressiv war).
Abfragen laufen nur, solange jemand den Bildschirm offen hat.

23/5-Handel (ab Sonntag, 6.12.2026): NYSE Arca und Nasdaq handeln US-Aktien 23 Stunden je Werktag.
Sitzungen in New Yorker Zeit: Overnight 21:00–4:00, Vorbörse 4:00–9:30, Kernhandel 9:30–16:00, Nachbörse
16:00–20:00, Pause 20:00–21:00 (Montag bis Donnerstag); Sonntag 21:00 bis Freitag 20:00. Overnight-Trades
ab 21:00 gehören zum nächsten Handelstag (Morgan Lewis, 04.12.2026; NYSE „Extended Trading Hours“).
Die NYSE selbst bleibt bei ihren Zeiten, Eröffnungs- und Schlussauktion bleiben 9:30 und 16:00.
"""
import json
import math
import threading
import time
from collections import deque
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache

import numpy as np
import requests

NY = "America/New_York"
_SITZUNG = requests.Session()
_SITZUNG.headers["User-Agent"] = "Mozilla/5.0"
_speicher: dict[str, tuple[float, object]] = {}
_sperren: dict[str, threading.Lock] = {}


def _gemerkt(schluessel: str, sekunden: float, holen):
    """Kleiner Zwischenspeicher im Arbeitsspeicher; je Schlüssel rechnet nur ein Aufruf gleichzeitig."""
    t, wert = _speicher.get(schluessel, (0, None))
    if time.time() - t < sekunden:
        return wert
    sperre = _sperren.setdefault(schluessel, threading.Lock())
    with sperre:
        t, wert = _speicher.get(schluessel, (0, None))
        if time.time() - t < sekunden:
            return wert
        wert = holen()
        _speicher[schluessel] = (time.time(), wert)
        return wert


def _ny(ts: int) -> datetime:
    from zoneinfo import ZoneInfo
    return datetime.fromtimestamp(ts, ZoneInfo(NY))


def _minute(ts: int) -> int:
    d = _ny(ts)
    return d.hour * 60 + d.minute


AUF, ZU = 9 * 60 + 30, 16 * 60
NACHT_AB, VOR_AB, NACH_BIS = 21 * 60, 4 * 60, 20 * 60   # 23/5-Handel, New Yorker Zeit
PHASEN = {"nacht": "Overnight", "vor": "vorbörslich", "offen": "Kernhandel", "nach": "nachbörslich",
          "pause": "Pause", "zu": "geschlossen"}


def handelstag(ts: int) -> str:
    """Handelstag einer Minute: Overnight ab 21:00 gehört schon zum nächsten Tag."""
    return (_ny(ts) + timedelta(hours=3)).date().isoformat()


def sitzung_art(m: int, schluss: int = ZU) -> str:
    """Sitzung einer Minute des Tages (New Yorker Zeit), ohne Feiertage. Reine Funktion."""
    if m >= NACHT_AB or m < VOR_AB:
        return "nacht"
    if m < AUF:
        return "vor"
    if m < schluss:
        return "offen"
    if m < NACH_BIS:
        return "nach"
    return "pause"


def phase(ts: int, ist_handelstag, schluss_min=lambda tag: ZU) -> str:
    """Welche Sitzung läuft zu einem Zeitpunkt? ist_handelstag(date) und schluss_min(date) kommen vom
    Börsenkalender (Feiertage, verkürzte Tage). Reine Funktion."""
    d = _ny(ts)
    m = d.hour * 60 + d.minute
    tag = (d + timedelta(hours=3)).date()
    if not ist_handelstag(tag):
        return "zu"
    art = sitzung_art(m, schluss_min(tag))
    if art == "pause" and not ist_handelstag(tag + timedelta(days=1)):
        return "zu"   # Freitag oder vor einem Feiertag: nach 20:00 keine Nachtsitzung
    return art


@lru_cache(maxsize=64)
def _ist_handelstag(tag: date) -> bool:
    try:
        from app.markt.boersen import US, _kalender
        return bool(_kalender(US).is_session(tag.isoformat()))
    except Exception:
        return tag.weekday() < 5


@lru_cache(maxsize=64)
def _schluss(tag: date) -> int:
    try:
        from app.markt.boersen import US, _kalender
        z = _kalender(US).session_close(tag.isoformat()).tz_convert(NY)
        return z.hour * 60 + z.minute
    except Exception:
        return ZU


def sitzung_jetzt() -> dict:
    """Laufende US-Sitzung und wann die nächste beginnt (für Uhr und Fenster im Terminal)."""
    def holen():
        jetzt = int(time.time()) // 60 * 60
        art = phase(jetzt, _ist_handelstag, _schluss)
        naechste, ab = None, None
        for i in range(1, 4 * 1440):
            a = phase(jetzt + i * 60, _ist_handelstag, _schluss)
            if a != art:
                naechste, ab = a, jetzt + i * 60
                break
        d = _ny(jetzt)
        tag = (d + timedelta(hours=3)).date()
        return {"art": art, "name": PHASEN[art], "naechste": naechste, "naechste_name": PHASEN.get(naechste),
                "ab": ab, "handelstag": tag.isoformat() if art != "zu" else None,
                "schluss": _schluss(tag) if _ist_handelstag(tag) else None,
                "zeiten": {"nacht": "21:00–4:00", "vor": "4:00–9:30", "offen": "9:30–16:00", "nach": "16:00–20:00", "pause": "20:00–21:00"}}
    return _gemerkt("sitzung", 20, holen)


# =====================================================================
# Fokus-Wert: 1-Minuten-Kerzen mit Volumen
# =====================================================================

def _chart(ticker: str, spanne: str, prepost: bool) -> dict:
    r = _SITZUNG.get(f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}",
                     params={"range": spanne, "interval": "1m", "includePrePost": str(prepost).lower()}, timeout=10)
    r.raise_for_status()
    res = (r.json().get("chart") or {}).get("result") or []
    if not res or not res[0].get("timestamp"):
        raise ValueError("keine Minutenkurse")
    return res[0]


def _kerzen(res: dict) -> list[dict]:
    q = res["indicators"]["quote"][0]
    aus = []
    for i, ts in enumerate(res["timestamp"]):
        o, h, l, c, v = (q[k][i] for k in ("open", "high", "low", "close", "volume"))
        if c is None or o is None:
            continue
        aus.append({"t": ts, "m": _minute(ts), "tag": handelstag(ts), "o": o, "h": h if h is not None else max(o, c),
                    "l": l if l is not None else min(o, c), "c": c, "v": v or 0})
    return aus


def kerzen_delta(k: dict) -> float:
    """Geschätztes Delta einer Minutenkerze: Volumen × (Schluss − Eröffnung) / Spanne, zwischen −Volumen und +Volumen.
    Reine Funktion. Schluss am Hoch = Käufer bestimmten die Minute, am Tief = Verkäufer."""
    spanne = (k["h"] - k["l"]) or 0
    if spanne <= 0:
        return 0.0
    return float(k["v"] * max(-1.0, min(1.0, (k["c"] - k["o"]) / spanne)))


def dochte_kappen(kerzen: list[dict]) -> list[dict]:
    """Außerhalb des Kernhandels meldet Yahoo einzelne Fehldrucke (SPY am 04.12.2026: Docht bis 691 bei Kurs 727).
    Hoch und Tief werden auf höchstens 5 typische Spannen (Median) bzw. 0,3 % über/unter dem Körper begrenzt.
    Reine Funktion, gibt neue Kerzen zurück."""
    if not kerzen:
        return []
    spannen = sorted(k["h"] - k["l"] for k in kerzen)
    typisch = spannen[len(spannen) // 2]
    aus = []
    for k in kerzen:
        oben, unten = max(k["o"], k["c"]), min(k["o"], k["c"])
        g = max(5 * typisch, oben * 0.003)
        aus.append({**k, "h": min(k["h"], oben + g), "l": max(k["l"], unten - g)})
    return aus


def volumenprofil(kerzen: list[dict], stufen: int = 40) -> dict:
    """Volumen je Preisstufe (Volumen jeder Kerze gleichmäßig über ihre Spanne verteilt), POC und Value Area 70 %.
    Reine Funktion."""
    if not kerzen:
        return {}
    lo, hi = min(k["l"] for k in kerzen), max(k["h"] for k in kerzen)
    if hi <= lo:
        hi = lo + 0.01
    breite = (hi - lo) / stufen
    vol = np.zeros(stufen)
    for k in kerzen:
        a = int(min(stufen - 1, (k["l"] - lo) / breite))
        b = int(min(stufen - 1, (k["h"] - lo) / breite))
        vol[a:b + 1] += k["v"] / (b - a + 1)
    poc = int(vol.argmax())
    ziel, summe, a, b = vol.sum() * 0.7, vol[poc], poc, poc
    while summe < ziel and (a > 0 or b < stufen - 1):
        unten = vol[a - 1] if a > 0 else -1
        oben = vol[b + 1] if b < stufen - 1 else -1
        if oben >= unten:
            b += 1; summe += vol[b]
        else:
            a -= 1; summe += vol[a]
    mitte = lambda i: lo + (i + 0.5) * breite  # noqa: E731
    return {"preise": [round(mitte(i), 4) for i in range(stufen)], "volumen": [round(float(x)) for x in vol],
            "poc": round(mitte(poc), 4), "vah": round(lo + (b + 1) * breite, 4), "val": round(lo + a * breite, 4)}


def _ueblich(ticker: str) -> dict:
    """Aus den letzten Handelstagen (1-Minuten-Kerzen): Median-Volumen je Minute des Tages und Schwankung einer Minute.
    Einmal je Stunde neu."""
    def holen():
        k = [x for x in _kerzen(_chart(ticker, "8d", False)) if AUF <= x["m"] < ZU]
        heute = handelstag(int(time.time()))
        alt = [x for x in k if x["tag"] != heute]
        tage = sorted({x["tag"] for x in alt})[-5:]
        je_min: dict[int, list] = {}
        renditen = []
        vorher = None
        for x in alt:
            if x["tag"] not in tage:
                continue
            je_min.setdefault(x["m"], []).append(x["v"])
            if vorher and vorher["tag"] == x["tag"] and vorher["c"]:
                renditen.append(math.log(x["c"] / vorher["c"]))
            vorher = x
        r = np.array(renditen)
        sigma = float(1.4826 * np.median(np.abs(r - np.median(r)))) if len(r) > 50 else None
        return {"vol": {m: float(np.median(v)) for m, v in je_min.items()}, "sigma_1m": sigma, "tage": len(tage)}
    return _gemerkt(f"ueblich:{ticker}", 3600, holen)


def fokus(ticker: str) -> dict:
    ticker = ticker.upper().strip()

    def holen():
        # 2 Tage, damit die Overnight-Sitzung ab 21:00 des Vortags mitkommt (gehört zum heutigen Handelstag)
        res = _chart(ticker, "2d", True)
        meta = res.get("meta") or {}
        alle = _kerzen(res)
        heute = alle[-1]["tag"] if alle else None
        alle = [k for k in alle if k["tag"] == heute]
        reg = [k for k in alle if AUF <= k["m"] < ZU]
        vor = [k for k in alle if VOR_AB <= k["m"] < AUF]
        nach = [k for k in alle if ZU <= k["m"] < NACH_BIS]
        nacht = [k for k in alle if k["m"] >= NACHT_AB or k["m"] < VOR_AB]
        vor, nach, nacht = dochte_kappen(vor), dochte_kappen(nach), dochte_kappen(nacht)
        sj = sitzung_jetzt()
        try:
            ue = _ueblich(ticker)
        except Exception:
            ue = {"vol": {}, "sigma_1m": None, "tage": 0}
        # Bezug „Vortag“ = letzter regulärer Schluss vor dem heutigen Handelstag. Yahoo-previousClose ist der Schluss
        # vor der letzten regulären Sitzung; liegt die schon vor dem heutigen Handelstag (Overnight, Vorbörse),
        # ist der Bezug ihr Schluss (regularMarketPrice).
        rm_zeit = meta.get("regularMarketTime")
        if heute and rm_zeit and _ny(rm_zeit).date().isoformat() < heute and not reg:
            vortag = meta.get("regularMarketPrice")
        else:
            vortag = meta.get("previousClose") or meta.get("chartPreviousClose")
        # VWAP mit Bändern (volumengewichtete Standardabweichung) über die reguläre Sitzung
        pv = vv = pv2 = 0.0
        cum_delta, cum_v, cum_ue = 0.0, 0.0, 0.0
        zeilen = []
        for k in reg:
            typ = (k["h"] + k["l"] + k["c"]) / 3
            pv += typ * k["v"]; vv += k["v"]; pv2 += typ * typ * k["v"]
            vwap = pv / vv if vv else typ
            sd = math.sqrt(max(0.0, pv2 / vv - vwap * vwap)) if vv else 0.0
            d = kerzen_delta(k)
            cum_delta += d
            u = ue["vol"].get(k["m"])
            cum_v += k["v"]; cum_ue += u or 0
            zeilen.append({**k, "vwap": round(vwap, 4), "sd": round(sd, 4), "delta": round(d), "cum_delta": round(cum_delta),
                           "ueblich": round(u) if u else None, "rvol": round(k["v"] / u, 2) if u else None})
        # Eröffnungsspanne (erste 30 Minuten)
        er = [k for k in reg if k["m"] < AUF + 30]
        letzte = (reg or alle or [None])[-1]
        preis = meta.get("regularMarketPrice") or (letzte["c"] if letzte else None)
        # außerhalb des Kernhandels: letzter Kurs aus Overnight, Vor- oder Nachbörse
        jung = alle[-1] if alle else None
        erw_art = sitzung_art(jung["m"]) if jung else None
        if jung and erw_art != "offen" and (not reg or jung["t"] > reg[-1]["t"]):
            preis = jung["c"]
        else:
            erw_art = "offen" if reg else erw_art
        sig = ue.get("sigma_1m")
        def tempo(n):
            if len(reg) <= n or not sig:
                return None
            r = math.log(reg[-1]["c"] / reg[-1 - n]["c"])
            return {"prozent": round(r * 100, 3), "sigma": round(r / (sig * math.sqrt(n)), 2)}
        vw = zeilen[-1] if zeilen else None
        ausreisser = [z for z in zeilen if z["rvol"] and z["rvol"] >= 4 and z["v"] > 0]
        ausreisser = sorted(ausreisser, key=lambda z: -z["rvol"])[:25]
        letzte_zeit = res["timestamp"][-1]
        return {
            "ticker": ticker, "name": meta.get("shortName") or meta.get("longName") or ticker, "waehrung": meta.get("currency"),
            "preis": preis, "vortag": vortag, "tag": heute,
            "veraenderung": round((preis / vortag - 1) * 100, 3) if preis and vortag else None,
            "sitzung": sj["art"], "sitzung_name": sj["name"], "kurs_aus": erw_art, "kurs_aus_name": PHASEN.get(erw_art),
            "schluss": meta.get("regularMarketPrice") if reg else None,
            "alter": round(time.time() - (meta.get("regularMarketTime") if erw_art == "offen" and meta.get("regularMarketTime") else jung["t"] if jung else letzte_zeit)),
            "erweitert": [{**{k: x[k] for k in ("t", "m", "o", "h", "l", "c", "v")}, "delta": round(kerzen_delta(x)), "s": sitzung_art(x["m"])}
                          for x in nacht + vor + nach],
            "erw_volumen": sum(k["v"] for k in nacht + vor + nach if k["m"] != ZU) > 0,
            "nacht": {"hoch": max((k["h"] for k in nacht), default=None), "tief": min((k["l"] for k in nacht), default=None),
                      "volumen": round(sum(k["v"] for k in nacht)), "n": len(nacht)},
            "kerzen": zeilen, "vor": [{k: x[k] for k in ("t", "o", "h", "l", "c", "v")} for x in vor[-120:]],
            "nach": [{k: x[k] for k in ("t", "o", "h", "l", "c", "v")} for x in nach],
            "vorboerse": {"hoch": max((k["h"] for k in vor), default=None), "tief": min((k["l"] for k in vor), default=None)},
            "eroeffnung": {"hoch": max((k["h"] for k in er), default=None), "tief": min((k["l"] for k in er), default=None), "fertig": len(er) >= 30},
            "vwap": vw["vwap"] if vw else None, "vwap_sd": vw["sd"] if vw else None,
            "abstand_vwap_sd": round((preis - vw["vwap"]) / vw["sd"], 2) if vw and vw["sd"] and preis else None,
            "rvol_tag": round(cum_v / cum_ue, 2) if cum_ue else None,
            "delta": round(cum_delta), "volumen": round(cum_v),
            "delta_15": round(sum(z["delta"] for z in zeilen[-15:])), "volumen_15": round(sum(z["v"] for z in zeilen[-15:])),
            "tempo": {"1": tempo(1), "5": tempo(5), "15": tempo(15)}, "sigma_1m": sig,
            "profil": volumenprofil(reg), "ausreisser": ausreisser,
            "hoch": max((k["h"] for k in reg), default=None), "tief": min((k["l"] for k in reg), default=None),
            "stand": datetime.now(timezone.utc).isoformat(), "quelle": "Yahoo, 1-Minuten-Kerzen, wenige Sekunden alt",
        }
    return _gemerkt(f"fokus:{ticker}", 4, holen)


# =====================================================================
# Ganzer Markt: alle S&P-500-Werte jede Minute
# =====================================================================

def _spark(tickers: list[str]) -> dict:
    aus = {}
    for i in range(0, len(tickers), 20):
        teil = tickers[i:i + 20]
        try:
            r = _SITZUNG.get("https://query1.finance.yahoo.com/v7/finance/spark", params={"symbols": ",".join(teil), "range": "1d", "interval": "1m"}, timeout=10)
            r.raise_for_status()
            for x in r.json()["spark"]["result"]:
                q = (x.get("response") or [{}])[0]
                ts, c = q.get("timestamp") or [], ((q.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
                vor = (q.get("meta") or {}).get("chartPreviousClose")
                if ts and vor:
                    aus[x["symbol"]] = {"t": ts, "c": c, "vor": vor}
        except Exception:
            continue
    return aus


def _gitter(reihe: dict, minuten: list[int]) -> list:
    """Schlusskurse auf ein gemeinsames Minutengitter legen, Lücken mit dem letzten Kurs füllen. Reine Funktion."""
    m = {}
    for ts, c in zip(reihe["t"], reihe["c"]):
        if c is not None:
            m[_minute(ts)] = c
    aus, letzter = [], None
    for x in minuten:
        letzter = m.get(x, letzter)
        aus.append(letzter)
    return aus


def breite_rechnen(kurse: dict, vor: dict, minuten: list[int], sektor: dict, gewicht: dict) -> dict:
    """Breite, Minuten-TICK, neue Tageshochs/-tiefs, Beiträge und Sektoren aus Minutenkursen. Reine Funktion.
    kurse = {Ticker: [Kurs je Minute]}, vor = Vortagesschluss."""
    tk = [t for t in kurse if vor.get(t)]
    n = len(minuten)
    M = np.array([[np.nan if v is None else v for v in kurse[t]] for t in tk], dtype=float)
    V = np.array([vor[t] for t in tk])[:, None]
    ret = M / V - 1
    oben = (ret > 0).sum(0); unten = (ret < 0).sum(0)
    dif = np.diff(M, axis=1, prepend=np.nan)
    tick = (dif > 0).sum(0) - (dif < 0).sum(0)
    eroeff = M[:, [0]]
    ueber_eroeff = ((M > eroeff).sum(0) / np.maximum(1, (~np.isnan(M)).sum(0)) * 100)
    hoch = np.fmax.accumulate(np.nan_to_num(M, nan=-np.inf), axis=1)
    tief = np.fmin.accumulate(np.nan_to_num(M, nan=np.inf), axis=1)
    neu_hoch = np.zeros(n, int); neu_tief = np.zeros(n, int)
    for j in range(15, n):  # erst ab 15 Minuten nach Eröffnung zählen neue Tageshochs
        neu_hoch[j] = int(((M[:, j] >= hoch[:, j - 1]) & (dif[:, j] > 0)).sum())
        neu_tief[j] = int(((M[:, j] <= tief[:, j - 1]) & (dif[:, j] < 0)).sum())
    w = np.array([gewicht.get(t, 0.0) for t in tk]); w = w / (w.sum() or 1)
    letzte = np.where(np.isnan(M[:, -1]), np.nan, ret[:, -1])

    def seit(minuten_zurueck):
        j = max(0, n - 1 - minuten_zurueck)
        return M[:, -1] / M[:, j] - 1

    r15, r5 = seit(15), seit(5)
    index_tag = float(np.nansum(w * letzte) * 100)
    index_15 = float(np.nansum(w * r15) * 100)
    # Gleichlauf: Anteil der Werte, die in den letzten 15 Minuten in Richtung des Index liefen
    gleich = float(np.nanmean(np.sign(r15) == np.sign(index_15)) * 100) if index_15 else None

    def beitraege(r, k=8):
        b = [(tk[i], float(w[i] * r[i] * 100)) for i in range(len(tk)) if not np.isnan(r[i])]
        b.sort(key=lambda x: x[1])
        return {"unten": [{"ticker": t, "bp": round(x * 100, 2), "prozent": round(float(r[tk.index(t)]) * 100, 2)} for t, x in b[:k]],
                "oben": [{"ticker": t, "bp": round(x * 100, 2), "prozent": round(float(r[tk.index(t)]) * 100, 2)} for t, x in b[::-1][:k]]}

    sek = {}
    for i, t in enumerate(tk):
        s = sektor.get(t) or "Sonstige"
        e = sek.setdefault(s, {"w": 0.0, "tag": 0.0, "m15": 0.0, "auf": 0, "n": 0})
        if np.isnan(letzte[i]):
            continue
        e["w"] += w[i]; e["tag"] += w[i] * letzte[i]; e["m15"] += w[i] * (0 if np.isnan(r15[i]) else r15[i])
        e["auf"] += int(letzte[i] > 0); e["n"] += 1
    sektoren = sorted([{"name": s, "tag": round(e["tag"] / e["w"] * 100, 2), "m15": round(e["m15"] / e["w"] * 100, 2),
                        "anteil_auf": round(e["auf"] / e["n"] * 100), "n": e["n"], "gewicht": round(e["w"] * 100, 1)}
                       for s, e in sek.items() if e["w"] > 0 and e["n"]], key=lambda x: -x["tag"])
    beweger = sorted([{"ticker": tk[i], "m15": round(float(r15[i]) * 100, 2), "m5": round(float(r5[i]) * 100, 2), "tag": round(float(letzte[i]) * 100, 2), "sektor": sektor.get(tk[i])}
                      for i in range(len(tk)) if not np.isnan(r15[i])], key=lambda x: -abs(x["m15"]))[:30]
    return {
        "minuten": minuten, "oben": oben.tolist(), "unten": unten.tolist(), "tick": tick.tolist(),
        "ueber_eroeffnung": [round(float(x), 1) for x in ueber_eroeff], "neu_hoch": neu_hoch.tolist(), "neu_tief": neu_tief.tolist(),
        "index_tag": round(index_tag, 3), "index_15": round(index_15, 3), "gleichlauf": round(gleich) if gleich is not None else None,
        "beitraege_tag": beitraege(letzte), "beitraege_15": beitraege(r15), "sektoren": sektoren, "beweger": beweger, "n": len(tk),
    }


_spruenge: dict[str, list] = {}


def _spruenge_finden(kurse: dict, minuten: list[int], tag: str) -> list[dict]:
    """Werte, die in 5 Minuten mehr als 4-mal so stark liefen wie ihre übliche 5-Minuten-Schwankung heute
    (robust aus den 1-Minuten-Renditen) und mindestens 0,6 %. Jeder Wert höchstens einmal je 15 Minuten."""
    liste = _spruenge.setdefault(tag, [])
    if len(minuten) < 35:
        return liste
    for t, k in kurse.items():
        c = np.array([np.nan if v is None else v for v in k], dtype=float)
        r = np.diff(np.log(c))
        r = r[~np.isnan(r)]
        if len(r) < 30:
            continue
        s1 = 1.4826 * np.median(np.abs(r - np.median(r)))
        if not s1 or np.isnan(c[-1]) or np.isnan(c[-6]):
            continue
        r5 = math.log(c[-1] / c[-6])
        s5 = s1 * math.sqrt(5)
        if abs(r5) < 0.006 or abs(r5) < 4 * s5:
            continue
        if any(x["ticker"] == t and minuten[-1] - x["minute"] < 15 for x in liste):
            continue
        liste.append({"ticker": t, "minute": minuten[-1], "zeit": f"{minuten[-1] // 60:02d}:{minuten[-1] % 60:02d}",
                      "prozent": round(r5 * 100, 2), "sigma": round(r5 / s5, 1), "kurs": round(float(c[-1]), 2)})
    return liste[-60:]


def markt() -> dict:
    def holen():
        from .bewegung import _gewichte, _mitglieder
        mg = _mitglieder()["sp500"]
        sektor = {m["ticker"]: m["sektor"] for m in mg}
        gewicht = _gemerkt("live:gewichte", 6 * 3600, lambda: _gewichte("sp500", mg))
        roh = _spark([m["ticker"] for m in mg] + ["^GSPC", "SPY"])
        if len(roh) < 100:
            raise ValueError("zu wenige Kurse")
        alle_min = sorted({_minute(ts) for r in roh.values() for ts in r["t"] if AUF <= _minute(ts) < ZU})
        if not alle_min:
            raise ValueError("heute noch kein Handel")
        tag = _ny(next(iter(roh.values()))["t"][-1]).date().isoformat()
        kurse = {t: _gitter(r, alle_min) for t, r in roh.items() if t in sektor}
        aus = breite_rechnen(kurse, {t: roh[t]["vor"] for t in kurse}, alle_min, sektor, gewicht)
        idx = roh.get("^GSPC")
        aus["sp500"] = {"verlauf": _gitter(idx, alle_min), "vortag": idx["vor"]} if idx else None
        aus["spruenge"] = _spruenge_finden(kurse, alle_min, tag)
        aus["tag"] = tag
        aus["stand"] = datetime.now(timezone.utc).isoformat()
        aus["abgefragt"] = len(roh)
        return aus
    return _gemerkt("live:markt", 45, holen)


# =====================================================================
# Bitcoin: echter Orderflow von Binance
# =====================================================================

class _Krypto:
    """Hält eine Verbindung zum öffentlichen Trade-Strom von Binance, solange jemand zuschaut (plus 10 Minuten)."""

    def __init__(self, symbol="btcusdt"):
        self.symbol = symbol
        self.minuten: dict[int, dict] = {}   # Minute (Unix/60) -> Kauf, Verkauf, o, h, l, c, n
        self.gross = deque(maxlen=80)        # große Trades
        self.sperre = threading.Lock()
        self.thread = None
        self.angefragt = 0.0
        self.verbunden = False
        self.fehler = None
        self.letzter = None

    def _laufen(self):
        from websockets.sync.client import connect
        while time.time() - self.angefragt < 600:
            try:
                with connect(f"wss://stream.binance.com:9443/ws/{self.symbol}@aggTrade", open_timeout=10, close_timeout=3) as ws:
                    self.verbunden, self.fehler = True, None
                    while time.time() - self.angefragt < 600:
                        try:
                            m = json.loads(ws.recv(timeout=20))
                        except TimeoutError:
                            continue
                        self._trade(m)
            except Exception as fehler:  # noqa: BLE001
                self.verbunden, self.fehler = False, type(fehler).__name__
                time.sleep(10)
        self.verbunden = False

    def _trade(self, m: dict):
        p, q, t = float(m["p"]), float(m["q"]), int(m["T"])
        verkauf = bool(m.get("m"))  # Käufer war Maker -> der Verkäufer hat aggressiv verkauft
        wert = p * q
        mi = t // 60000
        with self.sperre:
            x = self.minuten.get(mi)
            if not x:
                x = self.minuten[mi] = {"kauf": 0.0, "verkauf": 0.0, "o": p, "h": p, "l": p, "c": p, "n": 0}
                for alt in [k for k in self.minuten if k < mi - 240]:
                    del self.minuten[alt]
            x["verkauf" if verkauf else "kauf"] += wert
            x["h"] = max(x["h"], p); x["l"] = min(x["l"], p); x["c"] = p; x["n"] += 1
            if wert >= 250_000:
                self.gross.append({"t": t, "preis": p, "wert": round(wert), "seite": "verkauf" if verkauf else "kauf"})
            self.letzter = {"preis": p, "t": t}

    def stand(self) -> dict:
        self.angefragt = time.time()
        if not self.thread or not self.thread.is_alive():
            self.thread = threading.Thread(target=self._laufen, daemon=True, name="krypto-live")
            self.thread.start()
        with self.sperre:
            gross = list(self.gross)[::-1]
            letzter = self.letzter
        # Minuten aus den 1-Minuten-Kerzen von Binance: enthalten das Volumen der aggressiven Käufer, damit reicht
        # der Verlauf auch vor den Start der Verbindung zurück (4 Stunden)
        minuten = _gemerkt("krypto:kerzen", 5, _kerzen_binance)
        cvd, kum = 0.0, []
        for x in minuten:
            cvd += x["kauf"] - x["verkauf"]
            kum.append(round(cvd))
        return {"verbunden": self.verbunden, "fehler": self.fehler, "letzter": letzter, "minuten": minuten, "cvd": kum, "gross": gross,
                "buch": _gemerkt("krypto:buch", 4, _buch), "futures": _gemerkt("krypto:futures", 60, _futures)}


def _kerzen_binance() -> list[dict]:
    r = _SITZUNG.get("https://api.binance.com/api/v3/klines", params={"symbol": "BTCUSDT", "interval": "1m", "limit": 240}, timeout=8)
    r.raise_for_status()
    aus = []
    for k in r.json():
        gesamt, kauf = float(k[7]), float(k[10])
        aus.append({"t": int(k[0]) // 1000, "o": float(k[1]), "h": float(k[2]), "l": float(k[3]), "c": float(k[4]),
                    "kauf": round(kauf), "verkauf": round(gesamt - kauf), "n": int(k[8])})
    return aus


def buch_rechnen(bids: list, asks: list, mitte: float) -> dict:
    """Ungleichgewicht im Orderbuch in Bändern um die Mitte: (Kaufseite − Verkaufsseite) / Summe. Reine Funktion."""
    aus = {}
    for pr in (0.1, 0.25, 0.5, 1.0):
        b = sum(p * q for p, q in bids if p >= mitte * (1 - pr / 100))
        a = sum(p * q for p, q in asks if p <= mitte * (1 + pr / 100))
        aus[str(pr)] = {"kauf": round(b), "verkauf": round(a), "ungleich": round((b - a) / (b + a) * 100, 1) if b + a else None}
    return aus


def _buch() -> dict:
    try:
        r = _SITZUNG.get("https://api.binance.com/api/v3/depth", params={"symbol": "BTCUSDT", "limit": 1000}, timeout=8)
        r.raise_for_status()
        d = r.json()
        bids = [(float(p), float(q)) for p, q in d["bids"]]
        asks = [(float(p), float(q)) for p, q in d["asks"]]
        mitte = (bids[0][0] + asks[0][0]) / 2
        # Treppen für die Tiefe (kumuliert, ±1 %), in 40 Stufen
        def treppe(seite, richtung):
            grenze = mitte * (1 + richtung * 0.01)
            pts, s = [], 0.0
            for p, q in seite:
                if (p - grenze) * richtung > 0:
                    break
                s += p * q
                pts.append((p, s))
            schritt = max(1, len(pts) // 40)
            return [[round(p, 1), round(v)] for p, v in pts[::schritt]]
        groesste = sorted([(p, p * q, "kauf") for p, q in bids if p >= mitte * 0.98] + [(p, p * q, "verkauf") for p, q in asks if p <= mitte * 1.02], key=lambda x: -x[1])[:8]
        return {"mitte": mitte, "spread": round(asks[0][0] - bids[0][0], 2), "baender": buch_rechnen(bids, asks, mitte),
                "tiefe": {"kauf": treppe(bids, -1), "verkauf": treppe(asks, 1)},
                "waende": [{"preis": round(p, 1), "wert": round(w), "seite": s, "abstand": round((p / mitte - 1) * 100, 2)} for p, w, s in groesste]}
    except Exception as f:  # noqa: BLE001
        return {"fehler": type(f).__name__}


def _futures() -> dict:
    aus = {}
    basis = "https://fapi.binance.com"
    teile = {
        "premium": ("/fapi/v1/premiumIndex", {"symbol": "BTCUSDT"}),
        "oi": ("/futures/data/openInterestHist", {"symbol": "BTCUSDT", "period": "5m", "limit": 288}),
        "longshort": ("/futures/data/globalLongShortAccountRatio", {"symbol": "BTCUSDT", "period": "5m", "limit": 288}),
        "taker": ("/futures/data/takerlongshortRatio", {"symbol": "BTCUSDT", "period": "5m", "limit": 288}),
    }
    for name, (pfad, par) in teile.items():
        try:
            r = _SITZUNG.get(basis + pfad, params=par, timeout=8)
            r.raise_for_status()
            aus[name] = r.json()
        except Exception:
            aus[name] = None
    p = aus.get("premium") or {}
    oi = aus.get("oi") or []
    ls = aus.get("longshort") or []
    tk = aus.get("taker") or []
    return {
        "funding": float(p["lastFundingRate"]) * 100 if p.get("lastFundingRate") else None,
        "naechste_funding": p.get("nextFundingTime"), "mark": float(p["markPrice"]) if p.get("markPrice") else None,
        "oi": {"t": [x["timestamp"] for x in oi], "wert": [float(x["sumOpenInterestValue"]) for x in oi]},
        "longshort": {"t": [x["timestamp"] for x in ls], "anteil_long": [float(x["longAccount"]) * 100 for x in ls]},
        "taker": {"t": [x["timestamp"] for x in tk], "verhaeltnis": [float(x["buySellRatio"]) for x in tk]},
    }


KRYPTO = _Krypto()
