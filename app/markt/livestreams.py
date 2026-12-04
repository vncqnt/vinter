"""Livestreams von Finanz- und Nachrichtensendern (YouTube), zum Ansehen direkt im Terminal.

Je Kanal wird die öffentliche Seite youtube.com/channel/<id>/live gelesen: Sendet der Kanal
gerade, zeigt sie als kanonische Adresse das laufende Video. Abgerufen wird nur die Seite,
kein Video; angesehen wird über den eingebetteten Player von youtube-nocookie.com.
Kanal-Kennungen geprüft am 03.12.2026 über den offiziellen RSS-Feed bzw. die Kanalseite.
"""
from __future__ import annotations

import re
from concurrent.futures import ThreadPoolExecutor

import requests

from .abruf import BROWSER, gecacht

KANAELE = [
    {"id": "UCIALMKvObZNtJ6AmdCLP7Lg", "name": "Bloomberg TV", "art": "Markt"},
    {"id": "UCEAZeUIeJs0IjQiqTCdVSIg", "name": "Yahoo Finance", "art": "Markt"},
    {"id": "UCrp_UI8XtuYfpiqluWLD7Lw", "name": "CNBC TV", "art": "Markt"},
    {"id": "UChqUTb7kYRX8-EiaN3XFrSQ", "name": "Reuters", "art": "Nachrichten"},
    {"id": "UCknLrEdhRCp1aegoMqRaCZg", "name": "DW News", "art": "Nachrichten"},
    {"id": "UCYxRlFDqcWM4y7FfpiAN3KQ", "name": "Weißes Haus", "art": "Politik"},
    {"id": "UCAzhpt9DmG6PnHXjmJTvRGQ", "name": "Federal Reserve", "art": "Notenbank"},
]

_KANONISCH = re.compile(r'<link rel="canonical" href="https://www\.youtube\.com/watch\?v=([\w-]{11})"')
_TITEL = re.compile(r'<meta name="title" content="([^"]*)"')


def seite_auswerten(html: str) -> dict:
    """Liest aus der /live-Seite, ob gerade gesendet wird. Reine Funktion (testbar ohne Netz)."""
    m = _KANONISCH.search(html)
    live = bool(m) and '"isLive":true' in html and '"isUpcoming":true' not in html
    if not live:
        return {"live": False}
    t = _TITEL.search(html)
    titel = t.group(1) if t else ""
    titel = (titel.replace("&amp;", "&").replace("&quot;", '"').replace("&#39;", "'"))
    return {"live": True, "video": m.group(1), "titel": titel,
            "einbettbar": '"playableInEmbed":false' not in html}


def _kanal(k: dict) -> dict:
    try:
        r = requests.get(f"https://www.youtube.com/channel/{k['id']}/live", timeout=15,
                         headers={**BROWSER, "Accept-Language": "en"},
                         cookies={"SOCS": "CAI", "CONSENT": "YES+1"})
        r.raise_for_status()
        return {**k, **seite_auswerten(r.text)}
    except Exception as e:  # ein Kanal fällt aus, die anderen bleiben
        return {**k, "live": False, "fehler": str(e)[:120]}


def livestreams() -> dict:
    """Alle Kanäle mit Live-Zustand, 3 Minuten gemerkt."""
    def holen():
        with ThreadPoolExecutor(4) as pool:
            return {"kanaele": list(pool.map(_kanal, KANAELE))}
    return gecacht("livestreams", 180, holen)
