/* Extractor de catálogo WWE en Netflix.
 *
 * Cómo usarlo (con sesión iniciada en netflix.com):
 *  1. Abrí netflix.com en Chrome y entrá a cualquier página (home sirve).
 *  2. Abrí DevTools (Cmd+Opt+J) y pegá este archivo entero en la consola.
 *  3. Corré:  await dumpAll()
 *     → descarga netflix-dump.json con episodios de Raw/SmackDown (y Vaults)
 *       y los títulos de PPVs que encuentre.
 *  4. Después:  python3 extractor/merge_netflix.py netflix-dump.json
 *
 * Usa la API interna de Netflix (la misma que usa la web) con tu propia
 * sesión. Solo lectura de metadata; nada se modifica en tu cuenta.
 */

const SHOW_TITLE_IDS = {
  // showId de Netflix -> etiqueta usada por merge_netflix.py
  // (descubiertos 2026-07-02 en Netflix México con sesión iniciada)
  81788927: "raw",             // WWE Raw
  81990480: "raw-vault",       // WWE Raw Vault
  81788930: "smackdown",       // WWE SmackDown
  81990482: "smackdown-vault", // WWE SmackDown Vault
};

function buildId() {
  return netflix.reactContext.models.serverDefs.data.BUILD_IDENTIFIER;
}

async function metadata(titleId) {
  // OJO (2026-07): la API shakti /metadata ahora devuelve HTTP 421 en el build
  // web actual. Para extraer episodios usá el método DOM de más abajo
  // (harvestSeasonEpisodes) sobre la página /title/<id>, que no depende de esta API.
  const url = `/api/shakti/${buildId()}/metadata?movieid=${titleId}&drmSystem=widevine`;
  const res = await fetch(url, { credentials: "include" });
  if (!res.ok) throw new Error(`metadata ${titleId}: HTTP ${res.status}`);
  return (await res.json()).video;
}

/* Método DOM que funciona con el build web actual (2026-07).
 * En la página /title/<showId> con una temporada/año seleccionado, cada fila de
 * episodio lleva su videoId dentro de data-ui-tracking-context (JSON URL-encoded).
 * Devuelve [{date, title, id}] de los episodios renderizados en pantalla.
 * Flujo manual: abrí /title/<showId>, elegí el año en el desplegable, tocá el
 * chevron para expandir toda la temporada, y recién ahí corré esta función. */
function harvestSeasonEpisodes() {
  const decode = (s) => { try { return JSON.parse(decodeURIComponent(s)); } catch { return null; } };
  const out = [];
  document.querySelectorAll('.episode-item, [data-uia="titleCard--container"]').forEach((row) => {
    const label = (row.getAttribute("aria-label") || "").trim();
    const ctxEl = row.querySelector("[data-ui-tracking-context]");
    const ctx = ctxEl ? decode(ctxEl.getAttribute("data-ui-tracking-context")) : null;
    if (label && ctx && ctx.video_id) out.push({ date: label, id: ctx.video_id });
  });
  return out;
}

async function dumpShow(titleId, label) {
  const video = await metadata(titleId);
  const episodes = [];
  for (const season of video.seasons || []) {
    for (const ep of season.episodes || []) {
      episodes.push({
        show: label,
        showTitle: video.title,
        season: season.title || season.seq,
        seasonSeq: season.seq,
        episodeSeq: ep.seq,
        episodeId: ep.episodeId || ep.id,
        title: ep.title,
        synopsis: ep.synopsis,
      });
    }
  }
  console.log(`${video.title}: ${episodes.length} episodios`);
  return episodes;
}

/* Busca títulos WWE (PPVs, Vaults) vía la búsqueda interna. */
async function searchTitles(term) {
  const path = `/api/shakti/${buildId()}/search?term=${encodeURIComponent(term)}`;
  const res = await fetch(path, { credentials: "include" });
  if (!res.ok) { console.warn(`search "${term}": HTTP ${res.status}`); return []; }
  const json = await res.json();
  const out = [];
  // La forma de la respuesta varía; recolectamos todo lo que parezca un título.
  JSON.stringify(json, (k, v) => {
    if (v && typeof v === "object" && v.title && (v.id || v.videoId) && v.summary !== undefined) {
      out.push({ id: v.id || v.videoId, title: v.title });
    }
    return v;
  });
  return out;
}

/* Alternativa sin API: en una página de browse/género/búsqueda ya cargada,
 * junta todos los links /title/ y /watch/ visibles en el DOM.
 * Útil scrolleando netflix.com/browse/genre/81921064 (fila WWE). */
function harvestTitleLinksFromDOM() {
  const seen = new Map();
  document.querySelectorAll('a[href*="/title/"], a[href*="/watch/"]').forEach((a) => {
    const m = a.href.match(/\/(?:title|watch)\/(\d+)/);
    if (m) seen.set(m[1], (a.getAttribute("aria-label") || a.textContent || "").trim());
  });
  return [...seen].map(([id, title]) => ({ id: +id, title }));
}

const PPV_SEARCH_TERMS = [
  "WWE Royal Rumble", "WWE Elimination Chamber", "WrestleMania", "WWE Backlash",
  "WWE Night of Champions", "WWE Money in the Bank", "WWE SummerSlam", "WWE Payback",
  "WWE Fastlane", "WWE Crown Jewel", "WWE Survivor Series", "King and Queen of the Ring",
  "Clash at the Castle", "Bash in Berlin", "WWE Bad Blood", "Saturday Night's Main Event",
  "WWE Evolution", "Clash in Paris", "Wrestlepalooza", "Clash in Italy", "WWE Vault",
  "WWE SmackDown", "WWE Raw",
];

async function dumpAll() {
  const dump = { extractedAt: new Date().toISOString(), episodes: [], titles: [] };

  for (const [id, label] of Object.entries(SHOW_TITLE_IDS)) {
    try { dump.episodes.push(...await dumpShow(+id, label)); }
    catch (e) { console.warn(`No pude extraer ${label} (${id}):`, e.message); }
  }

  const found = new Map();
  for (const term of PPV_SEARCH_TERMS) {
    for (const t of await searchTitles(term)) found.set(t.id, t.title);
    await new Promise((r) => setTimeout(r, 400)); // no spamear la API
  }
  dump.titles = [...found].map(([id, title]) => ({ id, title }));

  console.log(`Total: ${dump.episodes.length} episodios, ${dump.titles.length} títulos`);
  download(dump, "netflix-dump.json");
  return dump;
}

function download(obj, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: "application/json" }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

console.log("Extractor cargado. Corré:  await dumpAll()  — o findWweTitles()/harvestTitleLinksFromDOM() para descubrir IDs.");

async function findWweTitles() {
  const res = await searchTitles("WWE");
  console.table(res);
  return res;
}
