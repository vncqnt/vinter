"""Prüft den 23/5-Handel mit echten Daten (gedacht für Montag, 07.12.2026, und die Tage danach).

Start:  .venv\\Scripts\\python.exe scripts\\pruefe_23x5.py

Zeigt:
1. welche US-Sitzung laut Vinter gerade läuft (Overnight, vorbörslich, Kernhandel, nachbörslich, Pause),
2. ob Yahoo Kerzen für jede Sitzung liefert, vor allem Overnight (21–4 Uhr New York),
3. welchen Kurs und welche Beschriftung Vinter bei Positionen zeigt,
4. was das Terminal-Fenster LIVE bekommt (Kurs aus welcher Sitzung, Alter).
Es wird nichts gespeichert außer dem normalen Kurs-Cache.
"""
import sys
import time
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.markt import live  # noqa: E402
from app.markt.kurse import kurs_eur  # noqa: E402

WERTE = ["SPY", "QQQ", "NVDA", "MU", "UBER"]
NY, DE = ZoneInfo("America/New_York"), ZoneInfo("Europe/Berlin")


def zeit(ts: int) -> str:
    return f"{datetime.fromtimestamp(ts, DE):%a %H:%M} DE / {datetime.fromtimestamp(ts, NY):%H:%M} NY"


def main() -> None:
    s = live.sitzung_jetzt()
    print(f"Jetzt: {datetime.now(DE):%a %d.%m. %H:%M} deutsche Zeit")
    print(f"Sitzung laut Vinter: {s['name']} (Handelstag {s['handelstag']}), nächste: {s['naechste_name']} ab "
          f"{zeit(s['ab']) if s['ab'] else '–'}\n")

    print("1) Kerzen von Yahoo je Sitzung (letzte 2 Tage)")
    for t in WERTE:
        try:
            res = live._chart(t, "2d", True)
            ts = res.get("timestamp") or []
            schluss = ((res.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
            paare = [(x, c) for x, c in zip(ts, schluss) if c is not None]
            je = Counter(live.sitzung_art(live._minute(x)) for x, _ in paare)
            letzte = paare[-1][0] if paare else None
            print(f"   {t:5} " + ", ".join(f"{k}: {je.get(k, 0)}" for k in ("nacht", "vor", "offen", "nach"))
                  + (f" | letzte Kerze {zeit(letzte)}, {int(time.time() - letzte) // 60} Min. alt" if letzte else ""))
        except Exception as e:
            print(f"   {t:5} Fehler: {e}")

    print("\n2) Kurs bei Positionen (wie Vinter ihn zeigt)")
    for t in WERTE:
        k, ny = kurs_eur(t), kurs_eur(t, False)
        print(f"   {t:5} {k.get('preis')} $ | {k.get('handelsplatz') or 'normal'} | {k.get('aktualitaet')} | "
              f"Stand {k.get('stand')} || nur NY: {ny.get('preis')} $")

    print("\n3) Terminal LIVE")
    for t in WERTE[:3]:
        try:
            f = live.fokus(t)
            print(f"   {t:5} Kurs {f.get('preis')} aus {f.get('kurs_aus_name') or f.get('kurs_aus')}, Sitzung {f.get('sitzung_name')}, "
                  f"{f.get('alter')} s alt, Kerzen außerhalb: {len(f.get('erweitert') or [])}, "
                  f"davon Overnight: {sum(1 for x in f.get('erweitert') or [] if x.get('s') == 'nacht')}")
        except Exception as e:
            print(f"   {t:5} Fehler: {e}")

    print("\nWorauf achten: In der Overnight-Zeit (Montag 3–10 Uhr deutsche Zeit) sollte bei 'nacht' eine Zahl über 0 stehen."
          " Steht dort 0, liefert Yahoo die Nachtsitzung (noch) nicht – dann zeigt Vinter nachts den letzten Kurs davor.")


if __name__ == "__main__":
    main()
