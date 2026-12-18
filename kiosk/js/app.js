/* ==========================================================================
   Mein Sonntags-Kiosk — Application Controller (v1.0.0)
   ========================================================================== */

import { getDailyEdition, getRandomRound } from './data.js';
import {
  KioskCloud,
  createChallengeUrl,
  parseChallengeFromUrl,
  buildWhatsAppShareText,
  formatGermanDate,
  APPS_SCRIPT_TEMPLATE
} from './cloud.js';

const APP_VERSION = '1.0.4';
const STORAGE_KEY = 'sonntags_kiosk_state_v1';
const THEME_KEY = 'sonntags_kiosk_theme';

/* ---------- Helpers ---------- */
function getTodayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatPrettyGermanDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function scoreMapDistance(km, scope) {
  const perfect = scope === 'dach' ? 20 : scope === 'europa' ? 45 : 100;
  const scale = scope === 'dach' ? 260 : scope === 'europa' ? 780 : 2200;
  if (km <= perfect) return 200;
  const raw = 200 * Math.exp(-(km - perfect) / scale);
  return Math.max(0, Math.min(200, Math.round(raw)));
}

function scoreTimelineDiff(diffYears, span) {
  if (diffYears === 0) return 200;
  const scale = Math.max(10, span * 0.16);
  const raw = 200 * Math.exp(-diffYears / scale);
  return Math.max(0, Math.min(200, Math.round(raw)));
}

function evaluateWordGuess(guess, target) {
  const res = Array(5).fill('absent');
  const counts = {};
  for (let i = 0; i < 5; i++) {
    if (guess[i] === target[i]) {
      res[i] = 'correct';
    } else {
      counts[target[i]] = (counts[target[i]] || 0) + 1;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (res[i] === 'correct') continue;
    const ch = guess[i];
    if (counts[ch] > 0) {
      res[i] = 'present';
      counts[ch]--;
    }
  }
  return res;
}

function wordScoreForAttempts(attempts, won) {
  if (!won) return 0;
  const table = [1000, 1000, 880, 760, 620, 480];
  return table[Math.min(attempts - 1, 5)] || 480;
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('global-toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ---------- Persistent State ---------- */
function defaultState() {
  return {
    playerName: 'Johannes',
    updatedAt: Date.now(),
    days: {} // { 'YYYY-MM-DD': { map: { done, score, results }, timeline: { done, score, results }, word: { done, won, score, guesses } } }
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return { ...defaultState(), ...parsed, days: parsed.days || {} };
  } catch (e) {
    return defaultState();
  }
}

let appState = loadState();
let incomingChallenge = parseChallengeFromUrl();
let activeDate = incomingChallenge ? incomingChallenge.date : getTodayIso();
let edition = getDailyEdition(activeDate);
let currentView = 'home';

function ensureDayRecord(iso) {
  if (!appState.days[iso]) {
    appState.days[iso] = {
      map: { done: false, score: 0, results: [] },
      timeline: { done: false, score: 0, results: [] },
      word: { done: false, won: false, score: 0, guesses: [] }
    };
  }
  return appState.days[iso];
}

function saveState(triggerCloud = false) {
  appState.updatedAt = Date.now();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  renderHomeAndHeader();
  if (triggerCloud && KioskCloud.isConfigured()) {
    const day = ensureDayRecord(activeDate);
    const total = (day.map.score || 0) + (day.timeline.score || 0) + (day.word.score || 0);
    updateSyncUI('syncing');
    KioskCloud.push(appState, {
      date: activeDate,
      name: appState.playerName || 'Johannes',
      total,
      map: day.map.score || 0,
      timeline: day.timeline.score || 0,
      word: day.word.score || 0
    }).then(() => {
      updateSyncUI(KioskCloud.status);
      renderLeaderboard();
    });
  }
}

function computeStreak() {
  const playedDates = Object.keys(appState.days)
    .filter((d) => {
      const r = appState.days[d];
      return r && (r.map?.done || r.timeline?.done || r.word?.done);
    })
    .sort()
    .reverse();

  if (playedDates.length === 0) return { current: 0, best: 0 };

  const toDayNum = (iso) => Math.floor(new Date(iso + 'T12:00:00Z').getTime() / 86400000);
  const todayNum = toDayNum(getTodayIso());

  // Current streak
  let current = 0;
  let expected = playedDates[0] === getTodayIso() ? todayNum : todayNum - 1;
  for (const iso of playedDates) {
    const n = toDayNum(iso);
    if (n === expected) {
      current++;
      expected--;
    } else if (n < expected) {
      break;
    }
  }

  // Best streak
  const asc = playedDates.slice().reverse().map(toDayNum);
  let best = 1;
  let run = 1;
  for (let i = 1; i < asc.length; i++) {
    if (asc[i] === asc[i - 1] + 1) {
      run++;
      if (run > best) best = run;
    } else {
      run = 1;
    }
  }
  return { current, best };
}

/* ---------- Navigation & Theme ---------- */
function switchView(viewName) {
  currentView = viewName;
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${viewName}`));
  document.querySelectorAll('.nav-tab, .tabbar-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === viewName);
  });

  if (viewName === 'map') {
    initMapGameIfNeeded();
    setTimeout(() => {
      if (leafletMap) leafletMap.invalidateSize();
    }, 80);
  } else if (viewName === 'timeline') {
    renderTimelineView();
  } else if (viewName === 'word') {
    renderWordView();
  } else {
    renderHomeAndHeader();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
  document.getElementById('meta-theme-color')?.setAttribute('content', theme === 'light' ? '#f2f6f3' : '#070d0b');
  updateMapTilesForTheme();
}

/* ---------- Home & Header Rendering ---------- */
function renderHomeAndHeader() {
  const day = ensureDayRecord(activeDate);
  const mapScore = day.map.done ? day.map.score : 0;
  const timeScore = day.timeline.done ? day.timeline.score : 0;
  const wordScore = day.word.done ? day.word.score : 0;
  const total = mapScore + timeScore + wordScore;
  const doneCount = [day.map.done, day.timeline.done, day.word.done].filter(Boolean).length;

  // Header & Edition Date
  document.getElementById('edition-subtitle').textContent = `${formatPrettyGermanDate(activeDate)} · Werbefrei`;
  document.getElementById('masthead-date-title').textContent =
    activeDate === getTodayIso()
      ? `Ausgabe vom ${formatGermanDate(activeDate)}`
      : `Duell-Ausgabe vom ${formatGermanDate(activeDate)}`;
  document.getElementById('header-total-score').textContent = total.toLocaleString('de-DE');

  const streak = computeStreak();
  document.getElementById('header-streak').textContent = String(streak.current);

  // Ring progress (circumference = 2 * pi * 50 = 314.16)
  const pct = Math.min(1, total / 3000);
  document.getElementById('home-score-ring').style.strokeDashoffset = String(314.16 * (1 - pct));
  document.getElementById('home-ring-score').textContent = total.toLocaleString('de-DE');
  document.getElementById('home-completed-count').textContent = `${doneCount} von 3 Rätseln gelöst`;

  // Game Cards
  const updateCard = (id, rec) => {
    const badge = document.getElementById(`badge-status-${id}`);
    const scoreEl = document.getElementById(`card-score-${id}`);
    if (rec.done) {
      badge.textContent = '✓ Gelöst';
      badge.classList.add('done');
      scoreEl.textContent = `${rec.score.toLocaleString('de-DE')} / 1.000`;
    } else {
      badge.textContent = 'Offen';
      badge.classList.remove('done');
      scoreEl.textContent = '— / 1.000';
    }
  };
  updateCard('map', day.map);
  updateCard('timeline', day.timeline);
  updateCard('word', day.word);

  // Quick play button label
  const quickBtn = document.getElementById('btn-quick-play');
  if (!day.map.done) {
    quickBtn.textContent = '🗺️ „Wo liegt das?“ starten';
    quickBtn.dataset.next = 'map';
  } else if (!day.timeline.done) {
    quickBtn.textContent = '⏳ „Wann war das?“ starten';
    quickBtn.dataset.next = 'timeline';
  } else if (!day.word.done) {
    quickBtn.textContent = '🔤 Tages-Worträtsel starten';
    quickBtn.dataset.next = 'word';
  } else {
    quickBtn.textContent = '🎉 Alle 3 gelöst · Ergebnis teilen';
    quickBtn.dataset.next = 'share';
  }

  // Stats KPIs
  const allDays = Object.values(appState.days).filter((r) => r.map?.done || r.timeline?.done || r.word?.done);
  const totals = allDays.map((r) => (r.map?.score || 0) + (r.timeline?.score || 0) + (r.word?.score || 0));
  const bestScore = totals.length ? Math.max(...totals) : 0;
  const avgScore = totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) : 0;

  document.getElementById('stat-days-played').textContent = String(allDays.length);
  document.getElementById('stat-best-score').textContent = bestScore.toLocaleString('de-DE');
  document.getElementById('stat-best-streak').textContent = String(streak.best);
  document.getElementById('stat-avg-score').textContent = avgScore.toLocaleString('de-DE');

  const nameInput = document.getElementById('player-name-input');
  if (document.activeElement !== nameInput) {
    nameInput.value = appState.playerName || 'Johannes';
  }

  // Incoming Challenge Banner
  renderChallengeBanner(day, total);
}

function renderChallengeBanner(day, myTotal) {
  const banner = document.getElementById('incoming-challenge-banner');
  if (!incomingChallenge) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  const c = incomingChallenge;
  document.getElementById('challenge-headline').textContent = `${c.name} fordert dich heraus!`;
  const diff = myTotal - c.total;
  const allDone = day.map.done && day.timeline.done && day.word.done;
  if (allDone) {
    document.getElementById('challenge-sub').textContent =
      diff > 0
        ? `🏆 Du hast ${c.name} mit +${diff.toLocaleString('de-DE')} Punkten geschlagen! Schick direkt die Revanche.`
        : diff < 0
        ? `Knapp geschlagen (${diff.toLocaleString('de-DE')} Pkt) – morgen gibt’s die Revanche!`
        : `🤝 Exaktes Unentschieden (${myTotal.toLocaleString('de-DE')} Pkt)!`;
  } else {
    document.getElementById('challenge-sub').textContent =
      `Ziel: ${c.total.toLocaleString('de-DE')} Punkte in der Ausgabe vom ${formatGermanDate(c.date)} knacken.`;
  }

  const cells = [
    { label: '🗺️ Karte', mine: day.map.done ? day.map.score : null, theirs: c.map },
    { label: '⏳ Wann war das?', mine: day.timeline.done ? day.timeline.score : null, theirs: c.timeline },
    { label: '🔤 Worträtsel', mine: day.word.done ? day.word.score : null, theirs: c.word },
    { label: '🏆 Gesamt', mine: myTotal, theirs: c.total }
  ];

  document.getElementById('challenge-scoreboard').innerHTML = cells
    .map((cell) => {
      const mineText = cell.mine === null ? '—' : cell.mine.toLocaleString('de-DE');
      const cls =
        cell.mine === null ? '' : cell.mine >= cell.theirs ? 'cc-win' : 'cc-lose';
      return `
        <div class="challenge-cell">
          <span class="cc-label">${cell.label}</span>
          <div class="cc-vals">
            <span class="${cls}">Du: ${mineText}</span> · ${c.name}: ${cell.theirs.toLocaleString('de-DE')}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderLeaderboard() {
  const listEl = document.getElementById('leaderboard-list');
  const syncBtn = document.getElementById('btn-leaderboard-sync');
  if (!KioskCloud.isConfigured()) {
    syncBtn.textContent = 'Cloud einrichten';
    listEl.innerHTML = `<div class="empty-hint">Verbinde Google Apps Script über „Cloud-Sync“, um Punkte zwischen Mac &amp; iPhone zu synchronisieren und die Familien-Bestenliste zu aktivieren.</div>`;
    return;
  }
  syncBtn.textContent = 'Aktualisieren';
  const todaysEntries = KioskCloud.leaderboard
    .filter((e) => e.date === activeDate)
    .sort((a, b) => b.total - a.total);

  if (todaysEntries.length === 0) {
    listEl.innerHTML = `<div class="empty-hint">Noch keine Einträge für den ${formatGermanDate(activeDate)}. Spiele ein Rätsel, um den ersten Platz zu setzen!</div>`;
    return;
  }

  listEl.innerHTML = todaysEntries
    .slice(0, 8)
    .map(
      (entry, i) => `
      <div class="lb-row">
        <div class="lb-left">
          <span class="lb-rank">#${i + 1}</span>
          <span>${escapeHtml(entry.name)}</span>
        </div>
        <span class="lb-score">${Number(entry.total).toLocaleString('de-DE')} Pkt</span>
      </div>
    `
    )
    .join('');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ==========================================================================
   GAME 1: WO LIEGT DAS? (Interactive Leaflet Map)
   ========================================================================== */
let leafletMap = null;
let tileLayer = null;
let guessMarker = null;
let actualMarker = null;
let resultLine = null;

const mapSession = {
  mode: 'daily', // 'daily' | 'endless'
  roundIndex: 0,
  rounds: [],
  results: [],
  score: 0,
  guessedLatLng: null,
  revealed: false
};

function updateMapTilesForTheme() {
  if (!leafletMap || typeof L === 'undefined') return;
  const isLight = document.documentElement.dataset.theme === 'light';
  // Esri Canvas Base layers: 100% free, no API key, zero city/country labels!
  const url = isLight
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';

  if (tileLayer) leafletMap.removeLayer(tileLayer);
  tileLayer = L.tileLayer(url, {
    maxZoom: 13,
    minZoom: 2,
    attribution: '&copy; Esri, HERE, Garmin'
  }).addTo(leafletMap);
}

function initMapGameIfNeeded() {
  if (!leafletMap && typeof L !== 'undefined') {
    leafletMap = L.map('kiosk-leaflet-map', {
      center: [48.5, 11.5],
      zoom: 5,
      worldCopyJump: true,
      zoomControl: true
    });
    updateMapTilesForTheme();

    leafletMap.on('click', (e) => {
      if (mapSession.revealed) return;
      mapSession.guessedLatLng = e.latlng;
      if (guessMarker) leafletMap.removeLayer(guessMarker);
      guessMarker = L.circleMarker(e.latlng, {
        radius: 9,
        color: '#11151d',
        weight: 2.5,
        fillColor: '#f5b82e',
        fillOpacity: 1
      }).addTo(leafletMap);
      document.getElementById('btn-map-submit').disabled = false;
    });
  }

  startMapMode(mapSession.mode);
}

function startMapMode(mode) {
  mapSession.mode = mode;
  document.querySelectorAll('[data-map-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mapMode === mode);
  });

  const day = ensureDayRecord(activeDate);
  if (mode === 'daily' && day.map.done) {
    showMapSummary(day.map.score, day.map.results);
    return;
  }

  document.getElementById('map-summary-card').hidden = true;
  document.getElementById('map-prompt-card').hidden = false;
  document.querySelector('.map-stage').hidden = false;

  mapSession.roundIndex = 0;
  mapSession.score = 0;
  mapSession.results = [];
  mapSession.rounds = mode === 'daily' ? edition.mapRounds.slice() : [getRandomRound('map')];
  loadMapRound();
}

function loadMapRound() {
  const loc = mapSession.rounds[mapSession.roundIndex];
  mapSession.guessedLatLng = null;
  mapSession.revealed = false;

  if (guessMarker) { leafletMap?.removeLayer(guessMarker); guessMarker = null; }
  if (actualMarker) { leafletMap?.removeLayer(actualMarker); actualMarker = null; }
  if (resultLine) { leafletMap?.removeLayer(resultLine); resultLine = null; }

  document.getElementById('map-round-pill').textContent =
    mapSession.mode === 'daily' ? `Runde ${mapSession.roundIndex + 1} / 5` : `Training #${mapSession.roundIndex + 1}`;
  document.getElementById('map-points-pill').textContent = `${mapSession.score} Pkt`;

  const scopeLabel = loc.scope === 'dach' ? 'Bayern & DACH' : loc.scope === 'europa' ? 'Europa' : 'Weltweit';
  document.getElementById('map-region-tag').textContent = scopeLabel;
  document.getElementById('map-hint-text').textContent = loc.hint;
  document.getElementById('map-target-name').textContent = loc.name;

  document.getElementById('btn-map-submit').disabled = true;
  document.getElementById('btn-map-submit').hidden = false;
  document.getElementById('btn-map-next').hidden = true;
  document.getElementById('map-result-strip').hidden = true;

  if (leafletMap) {
    if (loc.scope === 'dach') leafletMap.setView([49.8, 10.5], 5);
    else if (loc.scope === 'europa') leafletMap.setView([48.0, 12.0], 4);
    else leafletMap.setView([20.0, 10.0], 2);
  }
}

function submitMapGuess() {
  if (!mapSession.guessedLatLng || mapSession.revealed) return;
  const loc = mapSession.rounds[mapSession.roundIndex];
  mapSession.revealed = true;

  const distKm = haversineKm(
    mapSession.guessedLatLng.lat,
    mapSession.guessedLatLng.lng,
    loc.lat,
    loc.lon
  );
  const pts = scoreMapDistance(distKm, loc.scope);
  mapSession.score += pts;
  mapSession.results.push({ name: loc.name, km: Math.round(distKm), pts });

  if (leafletMap && typeof L !== 'undefined') {
    actualMarker = L.circleMarker([loc.lat, loc.lon], {
      radius: 10,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#10b981',
      fillOpacity: 1
    })
      .bindPopup(`<strong>${escapeHtml(loc.name)}</strong><br/>${escapeHtml(loc.region)}`)
      .addTo(leafletMap)
      .openPopup();

    resultLine = L.polyline(
      [
        [mapSession.guessedLatLng.lat, mapSession.guessedLatLng.lng],
        [loc.lat, loc.lon]
      ],
      { color: '#f5b82e', weight: 3, dashArray: '6 6' }
    ).addTo(leafletMap);

    leafletMap.fitBounds(resultLine.getBounds().pad(0.35), { maxZoom: 9 });
  }

  document.getElementById('map-points-pill').textContent = `${mapSession.score} Pkt`;
  document.getElementById('map-result-badge').textContent = `+${pts} Pkt`;
  document.getElementById('map-result-dist').textContent =
    distKm < 1 ? 'Volltreffer! (< 1 km)' : `${Math.round(distKm).toLocaleString('de-DE')} km entfernt · ${loc.region}`;
  document.getElementById('map-result-fact').textContent = loc.fact;
  document.getElementById('map-result-strip').hidden = false;

  document.getElementById('btn-map-submit').hidden = true;
  const nextBtn = document.getElementById('btn-map-next');
  nextBtn.hidden = false;
  nextBtn.textContent =
    mapSession.mode === 'daily' && mapSession.roundIndex === 4
      ? 'Ergebnis ansehen 🏆'
      : 'Nächster Ort →';
}

function nextMapRound() {
  if (mapSession.mode === 'daily') {
    if (mapSession.roundIndex < 4) {
      mapSession.roundIndex++;
      loadMapRound();
    } else {
      const day = ensureDayRecord(activeDate);
      day.map = { done: true, score: mapSession.score, results: mapSession.results };
      saveState(true);
      showMapSummary(day.map.score, day.map.results);
    }
  } else {
    mapSession.roundIndex++;
    mapSession.rounds.push(getRandomRound('map'));
    loadMapRound();
  }
}

function showMapSummary(score, results) {
  document.getElementById('map-prompt-card').hidden = true;
  document.querySelector('.map-stage').hidden = true;
  document.getElementById('map-result-strip').hidden = true;
  document.getElementById('map-summary-card').hidden = false;

  document.getElementById('map-round-pill').textContent = '5 / 5 gelöst';
  document.getElementById('map-points-pill').textContent = `${score} Pkt`;
  document.getElementById('map-summary-score').textContent = `${score.toLocaleString('de-DE')} / 1.000 Pkt`;
  document.getElementById('map-summary-list').innerHTML = (results || [])
    .map(
      (r) => `
      <div class="summary-row">
        <span>${escapeHtml(r.name)} (${r.km.toLocaleString('de-DE')} km)</span>
        <strong>+${r.pts} Pkt</strong>
      </div>
    `
    )
    .join('');
}

/* ==========================================================================
   GAME 2: WANN WAR DAS? (Historical Timeline)
   ========================================================================== */
const timeSession = {
  mode: 'daily',
  roundIndex: 0,
  rounds: [],
  results: [],
  score: 0,
  revealed: false
};

function renderTimelineView() {
  startTimelineMode(timeSession.mode);
}

function startTimelineMode(mode) {
  timeSession.mode = mode;
  document.querySelectorAll('[data-time-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.timeMode === mode);
  });

  const day = ensureDayRecord(activeDate);
  if (mode === 'daily' && day.timeline.done) {
    showTimelineSummary(day.timeline.score, day.timeline.results);
    return;
  }

  document.getElementById('time-summary-card').hidden = true;
  document.getElementById('time-play-card').hidden = false;

  timeSession.roundIndex = 0;
  timeSession.score = 0;
  timeSession.results = [];
  timeSession.rounds = mode === 'daily' ? edition.timelineRounds.slice() : [getRandomRound('timeline')];
  loadTimelineRound();
}

function loadTimelineRound() {
  const ev = timeSession.rounds[timeSession.roundIndex];
  timeSession.revealed = false;

  document.getElementById('time-round-pill').textContent =
    timeSession.mode === 'daily' ? `Runde ${timeSession.roundIndex + 1} / 5` : `Training #${timeSession.roundIndex + 1}`;
  document.getElementById('time-points-pill').textContent = `${timeSession.score} Pkt`;

  document.getElementById('time-cat-tag').textContent = ev.category;
  document.getElementById('time-question-title').textContent = ev.title;

  const slider = document.getElementById('time-slider');
  const mid = Math.round((ev.min + ev.max) / 2);
  slider.min = String(ev.min);
  slider.max = String(ev.max);
  slider.value = String(mid);
  slider.disabled = false;

  document.getElementById('time-min-label').textContent = String(ev.min);
  document.getElementById('time-max-label').textContent = String(ev.max);
  document.getElementById('time-guess-value').textContent = String(mid);

  document.getElementById('time-feedback').hidden = true;
  document.getElementById('btn-time-submit').hidden = false;
  document.getElementById('btn-time-next').hidden = true;
}

function submitTimelineGuess() {
  if (timeSession.revealed) return;
  const ev = timeSession.rounds[timeSession.roundIndex];
  const slider = document.getElementById('time-slider');
  const guess = Number(slider.value);
  timeSession.revealed = true;
  slider.disabled = true;

  const diff = Math.abs(guess - ev.year);
  const pts = scoreTimelineDiff(diff, ev.max - ev.min);
  timeSession.score += pts;
  timeSession.results.push({ title: ev.title, year: ev.year, guess, diff, pts });

  const pct = (yr) => Math.max(0, Math.min(100, ((yr - ev.min) / (ev.max - ev.min)) * 100));
  document.getElementById('tl-marker-actual').style.left = `${pct(ev.year)}%`;
  document.getElementById('tl-label-actual').textContent = `${ev.year}`;
  document.getElementById('tl-marker-guess').style.left = `${pct(guess)}%`;
  document.getElementById('tl-label-guess').textContent = `${guess}`;

  document.getElementById('time-points-pill').textContent = `${timeSession.score} Pkt`;
  document.getElementById('time-result-badge').textContent = `+${pts} Pkt`;
  document.getElementById('time-result-diff').textContent =
    diff === 0
      ? `🎯 Punktlandung! Exakt ${ev.year}!`
      : `${diff} ${diff === 1 ? 'Jahr' : 'Jahre'} daneben · Exakt: ${ev.year}`;
  document.getElementById('time-result-detail').textContent = ev.detail;
  document.getElementById('time-feedback').hidden = false;

  document.getElementById('btn-time-submit').hidden = true;
  const nextBtn = document.getElementById('btn-time-next');
  nextBtn.hidden = false;
  nextBtn.textContent =
    timeSession.mode === 'daily' && timeSession.roundIndex === 4
      ? 'Ergebnis ansehen 🏆'
      : 'Nächstes Ereignis →';
}

function nextTimelineRound() {
  if (timeSession.mode === 'daily') {
    if (timeSession.roundIndex < 4) {
      timeSession.roundIndex++;
      loadTimelineRound();
    } else {
      const day = ensureDayRecord(activeDate);
      day.timeline = { done: true, score: timeSession.score, results: timeSession.results };
      saveState(true);
      showTimelineSummary(day.timeline.score, day.timeline.results);
    }
  } else {
    timeSession.roundIndex++;
    timeSession.rounds.push(getRandomRound('timeline'));
    loadTimelineRound();
  }
}

function showTimelineSummary(score, results) {
  document.getElementById('time-play-card').hidden = true;
  document.getElementById('time-summary-card').hidden = false;

  document.getElementById('time-round-pill').textContent = '5 / 5 gelöst';
  document.getElementById('time-points-pill').textContent = `${score} Pkt`;
  document.getElementById('time-summary-score').textContent = `${score.toLocaleString('de-DE')} / 1.000 Pkt`;
  document.getElementById('time-summary-list').innerHTML = (results || [])
    .map(
      (r) => `
      <div class="summary-row">
        <span><strong>${r.year}</strong> · ${escapeHtml(r.title)} (Tipp: ${r.guess})</span>
        <strong>+${r.pts} Pkt</strong>
      </div>
    `
    )
    .join('');
}

/* ==========================================================================
   GAME 3: TAGES-WORTRÄTSEL (German 5-Letter Wordle)
   ========================================================================== */
const QWERTZ_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Z', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Y', 'X', 'C', 'V', 'B', 'N', 'M', '⌫']
];

const wordSession = {
  mode: 'daily',
  target: '',
  guesses: [],
  current: '',
  done: false,
  won: false
};

function renderWordView() {
  startWordMode(wordSession.mode);
}

function startWordMode(mode) {
  wordSession.mode = mode;
  document.querySelectorAll('[data-word-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.wordMode === mode);
  });

  if (mode === 'daily') {
    const day = ensureDayRecord(activeDate);
    wordSession.target = edition.word;
    wordSession.guesses = (day.word.guesses || []).slice();
    wordSession.done = Boolean(day.word.done);
    wordSession.won = Boolean(day.word.won);
    wordSession.current = '';
  } else {
    wordSession.target = getRandomRound('word');
    wordSession.guesses = [];
    wordSession.done = false;
    wordSession.won = false;
    wordSession.current = '';
  }

  document.getElementById('word-toast').textContent = '';
  drawWordBoard();
  drawWordKeyboard();
  updateWordEndBanner();
}

function drawWordBoard() {
  const grid = document.getElementById('word-grid');
  let html = '';
  for (let r = 0; r < 6; r++) {
    html += `<div class="word-row" data-row="${r}">`;
    const isSubmitted = r < wordSession.guesses.length;
    const isCurrent = r === wordSession.guesses.length && !wordSession.done;
    const wordStr = isSubmitted ? wordSession.guesses[r] : isCurrent ? wordSession.current : '';
    const evals = isSubmitted ? evaluateWordGuess(wordStr, wordSession.target) : [];

    for (let c = 0; c < 5; c++) {
      const ch = wordStr[c] || '';
      const cls = isSubmitted ? evals[c] : ch ? 'filled' : '';
      html += `<div class="word-tile ${cls}">${ch}</div>`;
    }
    html += `</div>`;
  }
  grid.innerHTML = html;

  const pill = document.getElementById('word-points-pill');
  if (wordSession.done) {
    const pts = wordScoreForAttempts(wordSession.guesses.length, wordSession.won);
    pill.textContent = `${pts} Pkt`;
  } else {
    pill.textContent = `Versuch ${wordSession.guesses.length + 1} / 6`;
  }
}

function drawWordKeyboard() {
  const keyStatus = {};
  const priority = { absent: 1, present: 2, correct: 3 };
  wordSession.guesses.forEach((g) => {
    const ev = evaluateWordGuess(g, wordSession.target);
    for (let i = 0; i < 5; i++) {
      const ch = g[i];
      if (!keyStatus[ch] || priority[ev[i]] > priority[keyStatus[ch]]) {
        keyStatus[ch] = ev[i];
      }
    }
  });

  const kb = document.getElementById('word-keyboard');
  kb.innerHTML = QWERTZ_ROWS.map(
    (row) => `
    <div class="kb-row">
      ${row
        .map((k) => {
          const wide = k === 'ENTER' || k === '⌫' ? 'wide' : '';
          const st = keyStatus[k] || '';
          return `<button type="button" class="kb-key ${wide} ${st}" data-key="${k}">${k}</button>`;
        })
        .join('')}
    </div>
  `
  ).join('');
}

function updateWordEndBanner() {
  const banner = document.getElementById('word-end-banner');
  if (!wordSession.done) {
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  const pts = wordScoreForAttempts(wordSession.guesses.length, wordSession.won);
  document.getElementById('word-end-title').textContent = wordSession.won
    ? `🎉 Gelöst in ${wordSession.guesses.length} ${wordSession.guesses.length === 1 ? 'Versuch' : 'Versuchen'}! (+${pts} Pkt)`
    : `Schade! Das gesuchte Wort war „${wordSession.target}“.`;
  document.getElementById('word-end-sub').textContent =
    wordSession.mode === 'daily'
      ? 'Dein Ergebnis wurde in der heutigen Sonntags-Ausgabe gespeichert.'
      : 'Trainings-Runde beendet – Lust auf noch ein Wort?';
}

function handleWordKey(key) {
  if (wordSession.done) return;
  const toastEl = document.getElementById('word-toast');

  if (key === '⌫' || key === 'BACKSPACE') {
    wordSession.current = wordSession.current.slice(0, -1);
    drawWordBoard();
    return;
  }

  if (key === 'ENTER') {
    if (wordSession.current.length < 5) {
      toastEl.textContent = 'Bitte 5 Buchstaben eingeben.';
      const row = document.querySelector(`.word-row[data-row="${wordSession.guesses.length}"]`);
      row?.classList.remove('shake');
      void row?.offsetWidth;
      row?.classList.add('shake');
      return;
    }

    const guess = wordSession.current.toUpperCase();
    wordSession.guesses.push(guess);
    wordSession.current = '';
    toastEl.textContent = '';

    if (guess === wordSession.target) {
      wordSession.done = true;
      wordSession.won = true;
    } else if (wordSession.guesses.length >= 6) {
      wordSession.done = true;
      wordSession.won = false;
    }

    if (wordSession.mode === 'daily') {
      const day = ensureDayRecord(activeDate);
      const pts = wordSession.done ? wordScoreForAttempts(wordSession.guesses.length, wordSession.won) : 0;
      day.word = {
        done: wordSession.done,
        won: wordSession.won,
        score: pts,
        guesses: wordSession.guesses.slice()
      };
      saveState(wordSession.done);
    }

    drawWordBoard();
    drawWordKeyboard();
    updateWordEndBanner();
    return;
  }

  if (/^[A-Z]$/.test(key) && wordSession.current.length < 5) {
    wordSession.current += key;
    drawWordBoard();
  }
}

function buildWordEmojiGrid() {
  const day = ensureDayRecord(activeDate);
  if (!day.word.done || !day.word.guesses?.length) return '';
  return day.word.guesses
    .map((g) =>
      evaluateWordGuess(g, edition.word)
        .map((st) => (st === 'correct' ? '🟩' : st === 'present' ? '🟨' : '⬛'))
        .join('')
    )
    .join('\n');
}

/* ==========================================================================
   MODALS: WHATSAPP CHALLENGE & CLOUD SYNC
   ========================================================================== */
function openShareModal() {
  const modal = document.getElementById('modal-share');
  const input = document.getElementById('share-name-input');
  input.value = appState.playerName || 'Johannes';
  updateSharePreview();
  modal.hidden = false;
}

function updateSharePreview() {
  const name = document.getElementById('share-name-input').value.trim() || 'Johannes';
  appState.playerName = name;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));

  const day = ensureDayRecord(activeDate);
  const map = day.map.done ? day.map.score : 0;
  const timeline = day.timeline.done ? day.timeline.score : 0;
  const word = day.word.done ? day.word.score : 0;

  const url = createChallengeUrl({ name, date: activeDate, map, timeline, word });
  const text = buildWhatsAppShareText({
    name,
    date: activeDate,
    map,
    timeline,
    word,
    wordGrid: buildWordEmojiGrid(),
    url
  });

  document.getElementById('share-message-preview').textContent = text;
  const waBtn = document.getElementById('btn-send-whatsapp');
  waBtn.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  waBtn.dataset.shareUrl = url;
  waBtn.dataset.shareText = text;
}

function openCloudModal() {
  document.getElementById('cloud-url-input').value = KioskCloud.getUrl();
  document.getElementById('cloud-token-input').value = KioskCloud.getToken();
  updateSyncUI(KioskCloud.status);
  document.getElementById('modal-cloud').hidden = false;
}

function updateSyncUI(status) {
  const dot = document.getElementById('sync-dot');
  const modalDot = document.getElementById('modal-sync-dot');
  const label = document.getElementById('sync-label');
  const modalText = document.getElementById('modal-sync-text');

  [dot, modalDot].forEach((d) => {
    if (!d) return;
    d.classList.remove('synced', 'syncing', 'error');
    if (status === 'synced') d.classList.add('synced');
    else if (status === 'syncing') d.classList.add('syncing');
    else if (status === 'error') d.classList.add('error');
  });

  if (status === 'synced') label.textContent = 'Synchron';
  else if (status === 'syncing') label.textContent = 'Sync…';
  else if (status === 'error') label.textContent = 'Fehler';
  else label.textContent = 'Lokal';

  if (modalText) modalText.textContent = KioskCloud.lastSyncText;
}

async function performCloudPull(manual = false) {
  if (!KioskCloud.isConfigured()) {
    updateSyncUI('local');
    renderLeaderboard();
    return;
  }
  updateSyncUI('syncing');
  const res = await KioskCloud.pull();
  if (res.ok && res.state && res.state.days) {
    // Merge days keeping higher scores / done states
    const mergedDays = { ...appState.days };
    for (const [iso, remoteDay] of Object.entries(res.state.days)) {
      const localDay = mergedDays[iso] || {};
      mergedDays[iso] = {
        map: (remoteDay.map?.score || 0) >= (localDay.map?.score || 0) && remoteDay.map?.done ? remoteDay.map : (localDay.map || remoteDay.map),
        timeline: (remoteDay.timeline?.score || 0) >= (localDay.timeline?.score || 0) && remoteDay.timeline?.done ? remoteDay.timeline : (localDay.timeline || remoteDay.timeline),
        word: (remoteDay.word?.score || 0) >= (localDay.word?.score || 0) && remoteDay.word?.done ? remoteDay.word : (localDay.word || remoteDay.word)
      };
    }
    appState.days = mergedDays;
    if (res.state.playerName && !appState.playerName) appState.playerName = res.state.playerName;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
    renderHomeAndHeader();
    if (manual) showToast('☁️ Cloud-Daten synchronisiert!');
  } else if (manual && res.error) {
    showToast(`Sync-Fehler: ${res.error}`);
  }
  updateSyncUI(KioskCloud.status);
  renderLeaderboard();
}

/* ---------- Version & Update Check (1:1 wie Freizeit-Board) ---------- */
async function checkForAppUpdate(manual = false) {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data = await res.json();
    if (data.version && data.version !== APP_VERSION) {
      document.getElementById('update-version-label').textContent = `v${data.version}`;
      document.getElementById('update-banner').hidden = false;
      if (manual) {
        showToast(`🔄 Neue Version v${data.version} gefunden – wird geladen…`);
        setTimeout(applyAppUpdate, 450);
      }
    } else if (manual) {
      showToast(`✅ Mein Sonntags-Kiosk v${APP_VERSION} ist aktuell!`);
    }
  } catch (e) {
    if (manual) showToast('Update-Prüfung gerade nicht möglich (Offline).');
  }
}

async function applyAppUpdate() {
  try {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('sonntags-kiosk-') || k.startsWith('freizeit-dashboard-')).map((k) => caches.delete(k)));
    }
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {}
  const u = new URL(window.location.href);
  u.searchParams.set('_r', String(Date.now()));
  window.location.replace(u.toString());
}

/* ==========================================================================
   EVENT BINDINGS & BOOTSTRAP
   ========================================================================== */
function bindEvents() {
  // Navigation tabs (Desktop + Mobile)
  document.querySelectorAll('.nav-tab, .tabbar-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Home game cards & goto buttons
  document.querySelectorAll('.game-card').forEach((card) => {
    card.addEventListener('click', () => switchView(card.dataset.launch));
  });
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      switchView(btn.dataset.goto);
    });
  });

  document.getElementById('btn-quick-play').addEventListener('click', (e) => {
    const next = e.currentTarget.dataset.next;
    if (next === 'share') openShareModal();
    else switchView(next || 'map');
  });

  // Theme toggle
  document.getElementById('theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    applyTheme(next);
  });

  // Player name inline
  document.getElementById('player-name-input').addEventListener('change', (e) => {
    appState.playerName = e.target.value.trim() || 'Johannes';
    saveState(true);
    showToast(`Name gespeichert: ${appState.playerName}`);
  });

  // Dismiss incoming challenge
  document.getElementById('btn-clear-challenge').addEventListener('click', () => {
    incomingChallenge = null;
    activeDate = getTodayIso();
    edition = getDailyEdition(activeDate);
    window.history.replaceState({}, '', window.location.pathname);
    renderHomeAndHeader();
    showToast('Zur heutigen Ausgabe gewechselt.');
  });

  // Map Controls
  document.querySelectorAll('[data-map-mode]').forEach((b) => {
    b.addEventListener('click', () => startMapMode(b.dataset.mapMode));
  });
  document.getElementById('btn-map-submit').addEventListener('click', submitMapGuess);
  document.getElementById('btn-map-next').addEventListener('click', nextMapRound);
  document.getElementById('btn-map-endless').addEventListener('click', () => startMapMode('endless'));

  // Timeline Controls
  document.querySelectorAll('[data-time-mode]').forEach((b) => {
    b.addEventListener('click', () => startTimelineMode(b.dataset.timeMode));
  });
  const slider = document.getElementById('time-slider');
  slider.addEventListener('input', () => {
    document.getElementById('time-guess-value').textContent = slider.value;
  });
  document.querySelectorAll('.tune-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (timeSession.revealed) return;
      const delta = Number(btn.dataset.delta);
      const next = Math.max(Number(slider.min), Math.min(Number(slider.max), Number(slider.value) + delta));
      slider.value = String(next);
      document.getElementById('time-guess-value').textContent = String(next);
    });
  });
  document.getElementById('btn-time-submit').addEventListener('click', submitTimelineGuess);
  document.getElementById('btn-time-next').addEventListener('click', nextTimelineRound);
  document.getElementById('btn-time-endless').addEventListener('click', () => startTimelineMode('endless'));

  // Wordle Controls
  document.querySelectorAll('[data-word-mode]').forEach((b) => {
    b.addEventListener('click', () => startWordMode(b.dataset.wordMode));
  });
  document.getElementById('word-keyboard').addEventListener('click', (e) => {
    const btn = e.target.closest('.kb-key');
    if (btn) handleWordKey(btn.dataset.key);
  });
  document.getElementById('btn-word-new-training').addEventListener('click', () => startWordMode('endless'));

  // Physical Keyboard for Wordle
  window.addEventListener('keydown', (e) => {
    if (currentView !== 'word') return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      handleWordKey('ENTER');
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      handleWordKey('BACKSPACE');
    } else if (/^[a-zA-Z]$/.test(e.key)) {
      handleWordKey(e.key.toUpperCase());
    }
  });

  // Share Modal triggers
  document.getElementById('btn-open-share').addEventListener('click', openShareModal);
  document.getElementById('btn-home-whatsapp').addEventListener('click', openShareModal);
  document.querySelectorAll('[data-open-share]').forEach((b) => b.addEventListener('click', openShareModal));
  document.getElementById('share-name-input').addEventListener('input', updateSharePreview);

  document.getElementById('btn-copy-challenge-link').addEventListener('click', async () => {
    const url = document.getElementById('btn-send-whatsapp').dataset.shareUrl;
    try {
      await navigator.clipboard.writeText(url);
      showToast('🔗 Challenge-Link kopiert!');
    } catch {
      showToast('Link konnte nicht kopiert werden.');
    }
  });

  document.getElementById('btn-native-share').addEventListener('click', async () => {
    const waBtn = document.getElementById('btn-send-whatsapp');
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Mein Sonntags-Kiosk — Schlag meine Punkte!',
          text: waBtn.dataset.shareText,
          url: waBtn.dataset.shareUrl
        });
      } catch {}
    } else {
      await navigator.clipboard.writeText(waBtn.dataset.shareText);
      showToast('📋 Nachricht kopiert!');
    }
  });

  // Cloud Modal triggers
  document.getElementById('btn-cloud-sync').addEventListener('click', openCloudModal);
  document.getElementById('btn-leaderboard-sync').addEventListener('click', () => {
    if (KioskCloud.isConfigured()) performCloudPull(true);
    else openCloudModal();
  });

  document.getElementById('btn-save-cloud').addEventListener('click', async () => {
    const url = document.getElementById('cloud-url-input').value;
    const token = document.getElementById('cloud-token-input').value;
    KioskCloud.saveConfig(url, token);
    if (KioskCloud.isConfigured()) {
      await performCloudPull(false);
      saveState(true);
      showToast('☁️ Cloud-Sync verbunden & gespeichert!');
    } else {
      updateSyncUI('local');
      renderLeaderboard();
      showToast('Cloud-URL entfernt (lokaler Modus).');
    }
  });

  document.getElementById('btn-sync-now').addEventListener('click', () => performCloudPull(true));

  document.getElementById('btn-copy-gas').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE);
      showToast('📋 Apps-Script-Code kopiert!');
    } catch {
      showToast('Bitte aus cloud/google-apps-script.gs kopieren.');
    }
  });

  // JSON Backup Export/Import
  document.getElementById('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sonntags-kiosk-backup-${getTodayIso()}.json`;
    a.click();
    showToast('⬇️ Backup heruntergeladen.');
  });

  document.getElementById('input-import-json').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(String(reader.result));
        if (!imported || typeof imported.days !== 'object') throw new Error('Ungültige Datei');
        appState = { ...defaultState(), ...imported };
        saveState(true);
        showToast('⬆️ Backup erfolgreich importiert!');
      } catch {
        showToast('Ungültige Backup-Datei.');
      }
    };
    reader.readAsText(file);
  });

  // Close Modals
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.closest('.modal-backdrop').hidden = true;
    });
  });
  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) bg.hidden = true;
    });
  });

  // Version & Update checks (Header-Badge, Footer-Version, Update-Link & Visibility)
  document.getElementById('version-badge').addEventListener('click', () => checkForAppUpdate(true));
  document.getElementById('footer-version').addEventListener('click', () => checkForAppUpdate(true));
  document.getElementById('btn-footer-update').addEventListener('click', () => checkForAppUpdate(true));
  document.getElementById('update-banner').addEventListener('click', applyAppUpdate);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkForAppUpdate(false);
  });
}

/* ---------- Init ---------- */
function init() {
  // Stay Same-Origin when launched inside Freizeit-Board (/kiosk/)
  const boardLink = document.getElementById('board-back-link');
  if (boardLink) {
    if (window.location.pathname.includes('/kiosk')) {
      boardLink.setAttribute('href', '../');
    }
    if (window.self !== window.top) {
      boardLink.addEventListener('click', (e) => {
        e.preventDefault();
        try {
          const targetOrigin = window.location.pathname.includes('/kiosk')
            ? window.location.origin
            : 'https://freizeit.vjbackhaus.de';
          window.parent.postMessage({ type: 'board-close-cockpit' }, targetOrigin);
        } catch {
          window.top.location.href = boardLink.href;
        }
      });
    }
  }

  bindEvents();
  renderHomeAndHeader();
  renderLeaderboard();
  performCloudPull(false);
  checkForAppUpdate(false);

  // Register Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  // Deep-link support (?tab=map|timeline|word)
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab');
  if (tab && ['home', 'map', 'timeline', 'word'].includes(tab)) {
    switchView(tab);
  }
}

init();
