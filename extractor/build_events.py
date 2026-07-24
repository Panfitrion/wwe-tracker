#!/usr/bin/env python3
"""Genera data/events.json: calendario Raw/SmackDown 2023-hoy + PLEs 2023-2026.

Los episodios semanales se generan por calendario (Raw = lunes, SmackDown = viernes).
Los netflixId se rellenan después con extractor/extract.js corrido en Netflix
(sesión iniciada) y merge_netflix.py. Hasta entonces la app usa links de fallback.

Fuente PLEs: Wikipedia "List of WWE pay-per-view and livestreaming supercards"
(solo eventos main-roster que van a Netflix fuera de EE.UU.; se excluyen los
NXT-branded y los exclusivos de YouTube/AAA).
"""
import json
import os
from datetime import date, timedelta

TODAY = date.today()
START = date(2023, 1, 1)

# (fecha, nombre) — main roster 2023–2026
PLES = [
    ("2023-01-28", "Royal Rumble 2023"),
    ("2023-02-18", "Elimination Chamber 2023"),
    ("2023-04-01", "WrestleMania 39 — Noche 1"),
    ("2023-04-02", "WrestleMania 39 — Noche 2"),
    ("2023-05-06", "Backlash 2023"),
    ("2023-05-27", "Night of Champions 2023"),
    ("2023-07-01", "Money in the Bank 2023"),
    ("2023-08-05", "SummerSlam 2023"),
    ("2023-09-02", "Payback 2023"),
    ("2023-10-07", "Fastlane 2023"),
    ("2023-11-04", "Crown Jewel 2023"),
    ("2023-11-25", "Survivor Series: WarGames 2023"),
    ("2024-01-27", "Royal Rumble 2024"),
    ("2024-02-24", "Elimination Chamber 2024"),
    ("2024-04-06", "WrestleMania XL — Noche 1"),
    ("2024-04-07", "WrestleMania XL — Noche 2"),
    ("2024-05-04", "Backlash 2024"),
    ("2024-05-25", "King and Queen of the Ring 2024"),
    ("2024-06-15", "Clash at the Castle 2024"),
    ("2024-07-06", "Money in the Bank 2024"),
    ("2024-08-03", "SummerSlam 2024"),
    ("2024-08-31", "Bash in Berlin 2024"),
    ("2024-10-05", "Bad Blood 2024"),
    ("2024-11-02", "Crown Jewel 2024"),
    ("2024-11-30", "Survivor Series: WarGames 2024"),
    ("2024-12-14", "Saturday Night's Main Event XXXVII"),
    ("2025-01-25", "Saturday Night's Main Event XXXVIII"),
    ("2025-02-01", "Royal Rumble 2025"),
    ("2025-03-01", "Elimination Chamber 2025"),
    ("2025-04-19", "WrestleMania 41 — Noche 1"),
    ("2025-04-20", "WrestleMania 41 — Noche 2"),
    ("2025-05-10", "Backlash 2025"),
    ("2025-05-24", "Saturday Night's Main Event XXXIX"),
    ("2025-06-07", "Money in the Bank 2025"),
    ("2025-06-28", "Night of Champions 2025"),
    ("2025-07-12", "Saturday Night's Main Event XL"),
    ("2025-07-13", "Evolution 2025"),
    ("2025-08-02", "SummerSlam 2025 — Noche 1"),
    ("2025-08-03", "SummerSlam 2025 — Noche 2"),
    ("2025-08-31", "Clash in Paris 2025"),
    ("2025-09-20", "Wrestlepalooza 2025"),
    ("2025-10-11", "Crown Jewel 2025"),
    ("2025-11-01", "Saturday Night's Main Event XLI"),
    ("2025-11-29", "Survivor Series: WarGames 2025"),
    ("2025-12-13", "Saturday Night's Main Event XLII"),
    ("2026-01-24", "Saturday Night's Main Event XLIII"),
    ("2026-01-31", "Royal Rumble 2026"),
    ("2026-02-28", "Elimination Chamber 2026"),
    ("2026-04-18", "WrestleMania 42 — Noche 1"),
    ("2026-04-19", "WrestleMania 42 — Noche 2"),
    ("2026-05-09", "Backlash 2026"),
    ("2026-05-23", "Saturday Night's Main Event XLIV"),
    ("2026-05-31", "Clash in Italy 2026"),
    ("2026-06-27", "Night of Champions 2026"),
    ("2026-07-18", "Saturday Night's Main Event XLV"),
    ("2026-08-01", "SummerSlam 2026 — Noche 1"),
    ("2026-08-02", "SummerSlam 2026 — Noche 2"),
    ("2026-09-06", "Sunday Night's Main Event 2026"),
    ("2026-10-10", "Money in the Bank 2026"),
]

# Episodios semanales con nombre propio
SPECIAL_EPISODES = {
    "2023-01-23": "Raw is XXX (30.º aniversario)",
    "2024-01-01": "Raw: Day 1 2024",
    "2025-01-06": "Raw: Estreno en Netflix",
}


def weekly(show, weekday, label):
    events = []
    d = START
    while d.weekday() != weekday:
        d += timedelta(days=1)
    while d <= TODAY:
        iso = d.isoformat()
        title = SPECIAL_EPISODES.get(iso) if show == "raw" else None
        events.append({
            "id": f"{show}-{iso}",
            "date": iso,
            "show": show,
            "title": title or f"{label} — {d.strftime('%d/%m/%Y')}",
            "netflixId": None,
            "type": "episode",
        })
        d += timedelta(days=7)
    return events


def write_events_js(json_path, payload):
    """Emite data/events.js (misma data como global) para abrir la app sin servidor."""
    js_path = os.path.splitext(json_path)[0] + ".js"
    banner = ("/* Autogenerado desde events.json para poder abrir la app sin "
              "servidor (file://).\n   No editar a mano: lo reescriben "
              "build_events.py y merge_netflix.py. */\n")
    body = json.dumps(payload, ensure_ascii=False, indent=1)
    with open(js_path, "w", encoding="utf-8") as f:
        f.write(f"{banner}window.__WWE_DATA = {body};\n")


def main():
    events = weekly("raw", 0, "Raw") + weekly("smackdown", 4, "SmackDown")
    for iso, name in PLES:
        ev = {
            "id": f"ppv-{iso}",
            "date": iso,
            "show": "ppv",
            "title": name,
            "netflixId": None,
            "type": "title",
        }
        if date.fromisoformat(iso) > TODAY:
            ev["upcoming"] = True
        events.append(ev)
    events.sort(key=lambda e: (e["date"], {"raw": 1, "smackdown": 2, "ppv": 0}[e["show"]]))

    out = os.path.join(os.path.dirname(__file__), "..", "data", "events.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    payload = {"generatedAt": TODAY.isoformat(), "events": events}
    with open(out, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=1)
    write_events_js(out, payload)
    counts = {}
    for e in events:
        counts[e["show"]] = counts.get(e["show"], 0) + 1
    print(f"{len(events)} eventos -> {os.path.normpath(out)} | {counts}")


if __name__ == "__main__":
    main()
