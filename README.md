# WWE Tracker

Lista cronológica de WWE Raw, SmackDown y PPVs/PLEs (2023–2026) con links a
Netflix y checkbox de "vi esto" que se guarda en el navegador.

## Usar la app

```bash
cd wwe-tracker
python3 -m http.server 8080
# abrir http://localhost:8080
```

(Hace falta un servidor local porque la app carga `data/events.json` con fetch;
también se puede subir tal cual a GitHub Pages / Netlify.)

- **Checkbox** = vi esto (se guarda en localStorage de ese navegador).
- **Exportar / Importar** = pasar el progreso a otro dispositivo (archivo JSON).
- **▶ directo** = el link abre el episodio exacto en Netflix.
  **🔎 búsqueda** = todavía no está cargado el ID de Netflix de ese evento y el
  link es aproximado (búsqueda o página del show).

## Cargar / refrescar los links de Netflix

Los IDs de episodios de Netflix no son públicos (requieren sesión iniciada),
así que se extraen desde tu propio Chrome logueado:

1. Abrí netflix.com logueado, DevTools (Cmd+Opt+J), pegá `extractor/extract.js`.
2. Corré `await findWweTitles()` para descubrir los IDs de *Raw Vault*,
   *SmackDown Vault*, etc. y completalos en `SHOW_TITLE_IDS` del script.
3. Corré `await dumpAll()` → descarga `netflix-dump.json`.
4. `python3 extractor/merge_netflix.py ~/Downloads/netflix-dump.json`
   → rellena los `netflixId` en `data/events.json`.

Repetí esto cada tanto para sumar los episodios nuevos de cada semana
(antes regenerá el calendario con `python3 extractor/build_events.py`,
que extiende Raw/SmackDown hasta la fecha de hoy; no pisa el progreso,
que vive solo en el navegador).

## Datos

- PPVs 2023–2026: lista main-roster de Wikipedia (se excluyen eventos NXT y los
  exclusivos de YouTube/AAA, que no van a Netflix).
- Raw/SmackDown: calendario semanal (lunes/viernes) validado contra el catálogo
  de Netflix al hacer el merge.
- Progreso: solo en localStorage (clave `wwe-tracker-watched-v1`). El módulo
  `store` en `app.js` está aislado para poder migrar a Supabase sin tocar la UI.
