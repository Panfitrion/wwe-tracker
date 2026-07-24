#!/usr/bin/env python3
"""Cruza netflix-dump.json (generado por extract.js) con data/events.json.

Uso: python3 merge_netflix.py ~/Downloads/netflix-dump.json

Formato del dump: {episodes: [{show, showTitle, season, id, ep, title, live}]}
- show: raw | raw-vault | smackdown | smackdown-vault | ple:<franquicia>
- title de episodios semanales: fecha en español ("29 de diciembre de 2025")
- live: epoch ms del evento en vivo (hora del este de EE.UU.), si aplica

Matching:
- Semanales: fecha parseada del título del episodio.
- PPVs: franquicia (derivada del nombre del evento) + año; las noches de
  WrestleMania/SummerSlam se distinguen por "Sábado"/"Domingo".
Los eventos matcheados quedan con type="episode" (link /watch/ directo).
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

EVENTS_PATH = Path(__file__).resolve().parent.parent / "data" / "events.json"

MONTHS = {m: i + 1 for i, m in enumerate([
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"])}
MONTHS.update({m: i + 1 for i, m in enumerate([
    "january", "february", "march", "april", "may", "june",
    "july", "august", "september", "october", "november", "december"])})

DATE_ES = re.compile(r"(\d{1,2})\s+de\s+([a-záé]+)\s+de\s+(20\d\d)", re.I)
DATE_EN = re.compile(r"([a-z]+)\s+(\d{1,2}),?\s+(20\d\d)", re.I)

# nombre de evento en events.json -> franquicia del dump
FRANCHISES = [
    (re.compile(r"^Royal Rumble", re.I), "ple:royal-rumble"),
    (re.compile(r"^Elimination Chamber", re.I), "ple:elimination-chamber"),
    (re.compile(r"^WrestleMania", re.I), "ple:wrestlemania"),
    (re.compile(r"^Backlash", re.I), "ple:backlash"),
    (re.compile(r"^Night of Champions", re.I), "ple:night-of-champions"),
    (re.compile(r"^Money in the Bank", re.I), "ple:money-in-the-bank"),
    (re.compile(r"^SummerSlam", re.I), "ple:summerslam"),
    (re.compile(r"^Payback", re.I), "ple:payback"),
    (re.compile(r"^Fastlane", re.I), "ple:fastlane"),
    (re.compile(r"^Crown Jewel", re.I), "ple:crown-jewel"),
    (re.compile(r"^Survivor Series", re.I), "ple:survivor-series"),
    (re.compile(r"^King and Queen of the Ring", re.I), "ple:king-of-the-ring"),
    (re.compile(r"^Clash (at the Castle|in Paris|in Italy)", re.I), "ple:clash-at-the-castle"),
    (re.compile(r"^Bash in Berlin", re.I), "ple:bash-in-berlin"),
    (re.compile(r"^Bad Blood", re.I), "ple:bad-blood"),
    (re.compile(r"^Evolution", re.I), "ple:evolution"),
    (re.compile(r"^Wrestlepalooza", re.I), "ple:wrestlepalooza"),
]


def clean(s):
    return unicodedata.normalize("NFKC", s or "").replace("\xa0", " ")


def parse_date(text):
    text = clean(text).lower()
    m = DATE_ES.search(text)
    if m:
        month = MONTHS.get(m.group(2))
        if month:
            return f"{m.group(3)}-{month:02d}-{int(m.group(1)):02d}"
    m = DATE_EN.search(text)
    if m:
        month = MONTHS.get(m.group(1))
        if month:
            return f"{m.group(3)}-{month:02d}-{int(m.group(2)):02d}"
    return None


def merge_weekly(events, episodes):
    by_key = {(e["show"], e["date"]): e for e in events if e["type"] == "episode"}
    matched, unmatched = 0, []
    for ep in episodes:
        show = "raw" if ep["show"].startswith("raw") else "smackdown"
        d = parse_date(ep["title"])
        ev = by_key.get((show, d)) if d else None
        if ev:
            ev["netflixId"] = ep["id"]
            matched += 1
        else:
            unmatched.append(f"{ep['show']} | {clean(ep['title'])}")
    future = sum(1 for u in unmatched if "2026" in u)
    print(f"Semanales: {matched} con match, {len(unmatched)} sin match "
          f"({future} de ellos son fechas futuras aún no emitidas)")
    for u in unmatched:
        if "2026" not in u:
            print("  sin match:", u)


def night_of(ev_title, ep_title):
    """True si el episodio corresponde a la noche del evento (o no hay noches)."""
    m = re.search(r"Noche (\d)", ev_title)
    if not m:
        return True
    ep_title = clean(ep_title).lower()
    if m.group(1) == "1":
        return "domingo" not in ep_title and "night 2" not in ep_title
    return "domingo" in ep_title or "night 2" in ep_title


def merge_ppvs(events, episodes):
    ples = {}
    for ep in episodes:
        if ep["show"].startswith("ple:"):
            ples.setdefault(ep["show"], []).append(ep)

    matched = 0
    for ev in (e for e in events if e["show"] == "ppv"):
        franchise = next((f for rx, f in FRANCHISES if rx.match(ev["title"])), None)
        if not franchise:
            print(f"  sin franquicia en Netflix: {ev['title']}")
            continue
        year = ev["date"][:4]
        candidates = [ep for ep in ples.get(franchise, [])
                      if str(ep.get("season")) == year and night_of(ev["title"], ep["title"])]
        if len(candidates) == 1:
            ev["netflixId"] = candidates[0]["id"]
            ev["type"] = "episode"  # id de episodio -> /watch/ directo
            matched += 1
        elif not candidates:
            if not ev.get("upcoming"):
                print(f"  sin match PPV: {ev['title']}")
        else:
            print(f"  ambiguo ({len(candidates)}): {ev['title']}")
    total = sum(1 for e in events if e["show"] == "ppv")
    print(f"PPVs: {matched}/{total} con match")


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    dump = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    data = json.loads(EVENTS_PATH.read_text(encoding="utf-8"))

    weekly = [e for e in dump["episodes"] if not e["show"].startswith("ple")]
    merge_weekly(data["events"], weekly)
    merge_ppvs(data["events"], dump["episodes"])

    EVENTS_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
    # Mantener data/events.js en sync (la app lo usa para abrir sin servidor).
    banner = ("/* Autogenerado desde events.json para poder abrir la app sin "
              "servidor (file://).\n   No editar a mano: lo reescriben "
              "build_events.py y merge_netflix.py. */\n")
    EVENTS_PATH.with_suffix(".js").write_text(
        f"{banner}window.__WWE_DATA = {json.dumps(data, ensure_ascii=False, indent=1)};\n",
        encoding="utf-8")
    total = sum(1 for e in data["events"] if e.get("netflixId"))
    print(f"Guardado {EVENTS_PATH.name}: {total}/{len(data['events'])} eventos con link directo")


if __name__ == "__main__":
    main()
