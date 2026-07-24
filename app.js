/* WWE Tracker — lista cronológica con progreso local.
   El almacenamiento está aislado en `store` para poder cambiar a Supabase
   sin tocar el resto de la app. */

const NETFLIX = {
  watch: (id) => `https://www.netflix.com/watch/${id}`,
  title: (id) => `https://www.netflix.com/title/${id}`,
  search: (q) => `https://www.netflix.com/search?q=${encodeURIComponent(q)}`,
  // Show pages conocidas, usadas como fallback cuando el evento aún no tiene ID directo.
  RAW_SHOW_ID: 81788927,
};

const store = {
  KEY: "wwe-tracker-watched-v1",
  load() {
    try { return new Set(JSON.parse(localStorage.getItem(this.KEY)) || []); }
    catch { return new Set(); }
  },
  save(set) { localStorage.setItem(this.KEY, JSON.stringify([...set])); },
};

/* Filtros + scroll viven en sessionStorage: sobreviven ir a Netflix y volver
   con "atrás" en la misma pestaña, pero no ensucian sesiones nuevas. */
const view = {
  KEY: "wwe-tracker-view-v1",
  load() {
    try { return JSON.parse(sessionStorage.getItem(this.KEY)) || {}; }
    catch { return {}; }
  },
  save(data) {
    try { sessionStorage.setItem(this.KEY, JSON.stringify(data)); }
    catch { /* modo privado / cuota: los filtros simplemente no se recuerdan */ }
  },
};

const state = {
  events: [],
  watched: store.load(),
  show: "all",
  year: "all",
  query: "",
  hideWatched: false,
  scrollY: 0,
};

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

function linkFor(ev) {
  if (ev.netflixId) {
    return { url: ev.type === "episode" ? NETFLIX.watch(ev.netflixId) : NETFLIX.title(ev.netflixId), direct: true };
  }
  // Fallbacks hasta que extract.js rellene los IDs:
  if (ev.show === "ppv") {
    return { url: NETFLIX.search(ev.title.replace(/ — Noche \d$/, "")), direct: false };
  }
  if (ev.show === "raw" && ev.date >= "2025-01-06") {
    return { url: NETFLIX.title(NETFLIX.RAW_SHOW_ID), direct: false };
  }
  const q = ev.show === "raw" ? "WWE Raw" : "WWE SmackDown";
  return { url: NETFLIX.search(q), direct: false };
}

function fmtDate(iso) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function visibleEvents() {
  const q = state.query.toLowerCase();
  return state.events.filter((ev) => {
    if (state.show !== "all" && ev.show !== state.show) return false;
    if (state.year !== "all" && !ev.date.startsWith(state.year)) return false;
    if (state.hideWatched && state.watched.has(ev.id)) return false;
    if (q && !(`${ev.title} ${ev.date} ${fmtDate(ev.date)}`.toLowerCase().includes(q))) return false;
    return true;
  });
}

function render() {
  const list = document.getElementById("eventList");
  const events = visibleEvents();
  list.innerHTML = "";

  if (!events.length) {
    list.innerHTML = `<p class="empty-msg">No hay eventos con estos filtros.</p>`;
    updateProgress();
    return;
  }

  let currentMonth = "";
  const frag = document.createDocumentFragment();

  for (const ev of events) {
    const monthKey = ev.date.slice(0, 7);
    if (monthKey !== currentMonth) {
      currentMonth = monthKey;
      const h = document.createElement("h2");
      h.className = "month-header";
      const [y, m] = monthKey.split("-");
      h.textContent = `${MONTHS[+m - 1]} ${y}`;
      frag.appendChild(h);
    }
    frag.appendChild(cardFor(ev));
  }
  list.appendChild(frag);
  updateProgress();
}

function cardFor(ev) {
  const card = document.createElement("div");
  const watched = state.watched.has(ev.id);
  card.className = `event-card is-${ev.show}${watched ? " watched" : ""}${ev.upcoming ? " upcoming" : ""}`;
  card.dataset.id = ev.id;

  const check = document.createElement("input");
  check.type = "checkbox";
  check.className = "watch-check";
  check.checked = watched;
  check.title = "Vi esto";
  check.addEventListener("change", () => toggleWatched(ev.id, card, check.checked));

  const date = document.createElement("span");
  date.className = "event-date";
  date.textContent = fmtDate(ev.date);

  const badge = document.createElement("span");
  badge.className = `badge badge-${ev.show}`;
  badge.textContent = ev.show === "ppv" ? "PPV" : ev.show === "raw" ? "Raw" : "SmackDown";

  const { url, direct } = linkFor(ev);
  const title = document.createElement("a");
  title.className = "event-title";
  title.href = url;
  // Se abre en la misma pestaña: al volver con "atrás" se recupera el listado.
  title.rel = "noopener";
  title.textContent = ev.title;
  // Abrir el link marca el evento como visto (los próximamente no cuentan aún).
  title.addEventListener("click", () => {
    if (ev.upcoming || state.watched.has(ev.id)) return;
    check.checked = true;
    toggleWatched(ev.id, card, true);
  });

  card.append(check, date, badge, title);

  if (ev.upcoming) {
    const tag = document.createElement("span");
    tag.className = "upcoming-tag";
    tag.textContent = "Próximamente";
    card.appendChild(tag);
  } else {
    const tag = document.createElement("span");
    tag.className = `link-tag${direct ? " direct" : ""}`;
    tag.textContent = direct ? "▶ directo" : "🔎 búsqueda";
    tag.title = direct
      ? "Abre el episodio directamente en Netflix"
      : "Link aproximado: todavía no se cargó el ID exacto de Netflix para este evento";
    card.appendChild(tag);
  }
  return card;
}

function toggleWatched(id, card, isWatched) {
  if (isWatched) state.watched.add(id);
  else state.watched.delete(id);
  store.save(state.watched);
  card.classList.toggle("watched", isWatched);
  if (state.hideWatched && isWatched) render();
  else updateProgress();
}

function updateProgress() {
  const aired = state.events.filter((e) => !e.upcoming);
  const done = aired.filter((e) => state.watched.has(e.id)).length;
  const pct = aired.length ? Math.round((done / aired.length) * 100) : 0;
  document.getElementById("progressFill").style.width = `${pct}%`;
  document.getElementById("progressLabel").textContent =
    `${done} de ${aired.length} vistos (${pct}%)`;

  const parts = ["raw", "smackdown", "ppv"].map((s) => {
    const all = aired.filter((e) => e.show === s);
    const seen = all.filter((e) => state.watched.has(e.id)).length;
    const label = s === "ppv" ? "PPV" : s === "raw" ? "Raw" : "SD";
    return `${label} <b>${seen}/${all.length}</b>`;
  });
  document.getElementById("showCounters").innerHTML = parts.join(" · ");
}

function jumpToNextUnwatched() {
  const next = visibleEvents().find((e) => !e.upcoming && !state.watched.has(e.id));
  if (!next) return;
  const card = document.querySelector(`.event-card[data-id="${next.id}"]`);
  if (card) {
    card.scrollIntoView({ behavior: "smooth", block: "center" });
    card.classList.remove("flash");
    void card.offsetWidth;
    card.classList.add("flash");
  }
}

function exportProgress() {
  const blob = new Blob(
    [JSON.stringify({ app: "wwe-tracker", exportedAt: new Date().toISOString(), watched: [...state.watched] }, null, 2)],
    { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `wwe-tracker-progreso-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function importProgress(file) {
  file.text().then((text) => {
    const data = JSON.parse(text);
    if (!Array.isArray(data.watched)) throw new Error("Formato inválido");
    data.watched.forEach((id) => state.watched.add(id));
    store.save(state.watched);
    render();
  }).catch(() => alert("No se pudo leer el archivo: tiene que ser un JSON exportado por esta app."));
}

function saveView() {
  const { show, year, query, hideWatched } = state;
  view.save({ show, year, query, hideWatched, scrollY: window.scrollY });
}

/* Vuelca los filtros guardados en `state` y en los controles del DOM.
   Devuelve el scroll a restaurar una vez que la lista esté pintada. */
function restoreView() {
  const saved = view.load();
  if (saved.show) state.show = saved.show;
  if (saved.year) state.year = saved.year;
  if (saved.query) state.query = saved.query;
  state.hideWatched = !!saved.hideWatched;

  document.querySelectorAll(".chip").forEach((c) =>
    c.classList.toggle("active", c.dataset.show === state.show));
  const yearSel = document.getElementById("yearFilter");
  // Si el año guardado ya no existe en el <select>, volvemos a "todos".
  if ([...yearSel.options].some((o) => o.value === state.year)) yearSel.value = state.year;
  else state.year = "all";
  document.getElementById("hideWatched").checked = state.hideWatched;
  document.getElementById("searchBox").value = state.query;

  return saved.scrollY || 0;
}

function bindControls() {
  document.getElementById("showFilter").addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    document.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
    btn.classList.add("active");
    state.show = btn.dataset.show;
    render();
    saveView();
  });
  document.getElementById("yearFilter").addEventListener("change", (e) => {
    state.year = e.target.value;
    render();
    saveView();
  });
  document.getElementById("hideWatched").addEventListener("change", (e) => {
    state.hideWatched = e.target.checked;
    render();
    saveView();
  });
  let debounce;
  document.getElementById("searchBox").addEventListener("input", (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { state.query = e.target.value.trim(); render(); saveView(); }, 150);
  });
  // El scroll se guarda al salir de la página (incluye ir a Netflix y cerrar).
  window.addEventListener("pagehide", saveView);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveView();
  });
  document.getElementById("jumpNext").addEventListener("click", jumpToNextUnwatched);
  document.getElementById("exportBtn").addEventListener("click", exportProgress);
  document.getElementById("importBtn").addEventListener("click", () =>
    document.getElementById("importFile").click());
  document.getElementById("importFile").addEventListener("change", (e) => {
    if (e.target.files[0]) importProgress(e.target.files[0]);
    e.target.value = "";
  });
}

async function loadData() {
  // Preferimos la global de data/events.js (funciona con file://, sin servidor).
  // Si no está (p.ej. sirviendo solo el JSON), caemos al fetch.
  if (window.__WWE_DATA) return window.__WWE_DATA;
  const res = await fetch("data/events.json");
  return res.json();
}

async function init() {
  const data = await loadData();
  state.events = data.events;
  const direct = data.events.filter((e) => e.netflixId).length;
  document.getElementById("dataInfo").textContent =
    `Catálogo: ${data.events.length} eventos (actualizado ${fmtDate(data.generatedAt)}) · ${direct} con link directo a Netflix.`;
  bindControls();
  // Nos encargamos nosotros del scroll: el nativo se aplica antes de que la
  // lista exista (loadData es async) y acabaría en el sitio equivocado.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  const scrollY = restoreView();
  render();
  if (scrollY) window.scrollTo(0, scrollY);
}

init();
