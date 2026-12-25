/* ==========================================================================
   Freizeit-Board · App-Dashboard II — Application Logic
   Analog zum 1. App-Dashboard (Board), mit eigenem localStorage-Namespace
   ========================================================================== */

const APP_VERSION = '1.8.45';
const APP_BUILD_DATE = '25.12.2026';

const STRAVA_VAULT_KEY = 'board_vault_strava_pulse_auth';
const STRAVA_CHRONIK_KEY = 'zwift_chronik_strava_auth_v1';
const STRAVA_IDB_NAME = 'zwift_chronik_vault_v1';
const STRAVA_IDB_STORE = 'kv';
const STRAVA_IDB_KEY = 'strava_auth';

function parseStravaAuthJson(raw) {
  if (!raw) return null;
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (obj && typeof obj === 'object' && obj.accessToken) return obj;
  } catch {}
  return null;
}

function pickBestStravaAuth(a, b) {
  if (a && !b) return a;
  if (!a && b) return b;
  if (!a || !b) return null;
  const aComplete = Boolean(a.refreshToken && a.clientSecret);
  const bComplete = Boolean(b.refreshToken && b.clientSecret);
  if (aComplete !== bComplete) return aComplete ? a : b;
  return (b.expiresAt || 0) > (a.expiresAt || 0) ? b : a;
}

function openStravaVaultDb() {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(STRAVA_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STRAVA_IDB_STORE)) {
          db.createObjectStore(STRAVA_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSaveStravaAuth(authObj) {
  const db = await openStravaVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STRAVA_IDB_STORE, 'readwrite');
      tx.objectStore(STRAVA_IDB_STORE).put(authObj, STRAVA_IDB_KEY);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbLoadStravaAuth() {
  const db = await openStravaVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STRAVA_IDB_STORE, 'readonly');
      const req = tx.objectStore(STRAVA_IDB_STORE).get(STRAVA_IDB_KEY);
      req.onsuccess = () => {
        const val = parseStravaAuthJson(req.result);
        db.close();
        resolve(val);
      };
      req.onerror = () => { db.close(); resolve(null); };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbClearStravaAuth() {
  const db = await openStravaVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STRAVA_IDB_STORE, 'readwrite');
      tx.objectStore(STRAVA_IDB_STORE).delete(STRAVA_IDB_KEY);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}

function requestPersistentBoardStorage() {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      void navigator.storage.persist().catch(() => {});
    }
  } catch {}
}

function getBestStravaVaultRawSync() {
  try {
    const a = parseStravaAuthJson(localStorage.getItem(STRAVA_VAULT_KEY));
    const b = parseStravaAuthJson(localStorage.getItem(STRAVA_CHRONIK_KEY));
    const best = pickBestStravaAuth(a, b);
    if (!best) return null;
    const raw = JSON.stringify(best);
    if (best !== a) {
      try { localStorage.setItem(STRAVA_VAULT_KEY, raw); } catch {}
    }
    return raw;
  } catch {
    return null;
  }
}

function saveStravaVault(rawOrObj) {
  const parsed = parseStravaAuthJson(rawOrObj);
  if (!parsed) return false;
  const raw = JSON.stringify(parsed);
  try {
    localStorage.setItem(STRAVA_VAULT_KEY, raw);
    localStorage.setItem(STRAVA_CHRONIK_KEY, raw);
  } catch {}
  void idbSaveStravaAuth(parsed);
  requestPersistentBoardStorage();
  return true;
}

function clearStravaVault() {
  try {
    localStorage.removeItem(STRAVA_VAULT_KEY);
    localStorage.removeItem(STRAVA_CHRONIK_KEY);
  } catch {}
  void idbClearStravaAuth();
}

async function restoreStravaVaultOnStartup() {
  requestPersistentBoardStorage();
  try {
    const lsVault = parseStravaAuthJson(localStorage.getItem(STRAVA_VAULT_KEY));
    const lsChronik = parseStravaAuthJson(localStorage.getItem(STRAVA_CHRONIK_KEY));
    const idbAuth = await idbLoadStravaAuth();
    const best = pickBestStravaAuth(pickBestStravaAuth(lsVault, lsChronik), idbAuth);
    if (best) {
      const raw = JSON.stringify(best);
      try {
        if (!lsVault || (best.expiresAt || 0) > (lsVault.expiresAt || 0)) {
          localStorage.setItem(STRAVA_VAULT_KEY, raw);
        }
        if (!lsChronik || (best.expiresAt || 0) > (lsChronik.expiresAt || 0)) {
          localStorage.setItem(STRAVA_CHRONIK_KEY, raw);
        }
      } catch {}
      if (!idbAuth || (best.expiresAt || 0) > (idbAuth.expiresAt || 0)) {
        void idbSaveStravaAuth(best);
      }
    }
  } catch {}
}

function appendBoardStravaHash(url, { includeStandalone = false } = {}) {
  let finalUrl = url;
  try {
    if (!finalUrl.includes('board_strava=')) {
      const stravaRaw = getBestStravaVaultRawSync();
      if (stravaRaw) {
        const b64 = btoa(unescape(encodeURIComponent(stravaRaw)));
        finalUrl += (finalUrl.includes('#') ? '&' : '#') + 'board_strava=' + encodeURIComponent(b64);
      }
    }
    if (includeStandalone && isStandalonePWA() && !finalUrl.includes('board_standalone=')) {
      finalUrl += (finalUrl.includes('#') ? '&' : '#') + 'board_standalone=1';
    }
  } catch {}
  return finalUrl;
}

const STORAGE = {
  theme: 'freizeit_board_theme',
  launchMode: 'freizeit_board_launch_mode',
  order: 'freizeit_board_app_order',
  visible: 'freizeit_board_visible_apps',
  usage: 'freizeit_board_usage',
  customApps: 'freizeit_board_custom_apps',
  overrides: 'freizeit_board_app_overrides',
  ideas: 'freizeit_board_ideas',
  ideasUpdatedAt: 'freizeit_board_ideas_updated_at',
  weatherCity: 'freizeit_board_weather_city'
};

const IDEAS_CLOUD_BASE = 'https://script.google.com/macros/s/AKfycbyy7tpNK1lErlgQfKZr4NZSxN8WfpLfLBeLKdbkBL40LqCXMOrl83r1tgZZxWiVwoWPWA/exec?token=KC-QcYAktLGcnft8AN6bnxlKa8r3YcK';

const DEFAULT_APPS = [
  {
    id: 'entdecker',
    title: 'Wohin heute?',
    domain: 'freizeit.vjbackhaus.de/entdecker',
    url: './entdecker/',
    icon: 'icons/entdecker.svg',
    category: 'unterwegs',
    categoryLabel: 'Ausflug · Entdecker-Karte',
    accent: '#10b981',
    glow: 'rgba(16, 185, 129, 0.24)',
    border: 'rgba(16, 185, 129, 0.5)',
    description: 'Spontan-Ausflugs-Glücksrad & „Nebel des Krieges“-Entdecker-Karte mit Live-Wetter, Apple/Google Maps Direkt-Start und Sammelbuch.',
    telemetry: 'freizeit.vjbackhaus.de/entdecker · Live-Wetter · Glücksrad',
    quickActions: [
      { label: '🧭 Spontan-Planer', url: './entdecker/' },
      { label: '🎡 Glücksrad', url: './entdecker/?tab=gluecksrad' },
      { label: '🗺️ Entdecker-Karte', url: './entdecker/?tab=karte' }
    ]
  },
  {
    id: 'mopped',
    title: 'Mopped',
    domain: 'tagebuch.vjbackhaus.de',
    url: 'https://tagebuch.vjbackhaus.de/',
    icon: 'icons/mopped.png',
    category: 'unterwegs',
    categoryLabel: 'Bike · Tagebuch',
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.22)',
    border: 'rgba(56, 189, 248, 0.48)',
    description: 'Digitales Motorrad-Logbuch für Touren, Wartungsintervalle, HU/AU, Tankstopps, Reifenverschleiß und Fahrzeug-Telemetrie.',
    telemetry: 'Touren-, Tank-, Service- & HU/AU-Historie',
    quickActions: [
      { label: '⛽ KM & Tanken', url: 'https://tagebuch.vjbackhaus.de/?quick=1' },
      { label: '🔧 Service & HU/AU', url: 'https://tagebuch.vjbackhaus.de/service' }
    ]
  },
  {
    id: 'analytics',
    title: 'Analytics & Rad',
    domain: 'analytics.vjbackhaus.de',
    url: 'https://analytics.vjbackhaus.de/',
    icon: 'icons/analytics.png',
    category: 'sport',
    categoryLabel: 'Sport · Zwift & Strava',
    accent: '#fb923c',
    glow: 'rgba(251, 146, 60, 0.24)',
    border: 'rgba(251, 146, 60, 0.48)',
    description: 'Smarte Trainingsanalyse, KI-Coaching, Zwift Custom-Workouts und integrierte Wahoo KICKR Headwind Vollbild-Steuerung.',
    telemetry: 'Strava Sync · Zwift Workouts · Headwind BLE',
    quickActions: [
      { label: '🌬️ KICKR Headwind', url: 'https://analytics.vjbackhaus.de/?headwind=1' }
    ]
  },
  {
    id: 'rennrad-chronik',
    title: 'Rennrad-Chronik',
    domain: 'freizeit.vjbackhaus.de/rennrad-chronik',
    url: './rennrad-chronik/',
    icon: 'icons/rennrad-chronik.png',
    category: 'sport',
    categoryLabel: 'Sport · Parameter & Kadenz',
    accent: '#22d3ee',
    glow: 'rgba(34, 211, 238, 0.24)',
    border: 'rgba(34, 211, 238, 0.48)',
    description: 'Parameter- & Statistik-Chronik für alle Strava-Rennrad- & Zwift-Fahrten: Kurbelumdrehungen (pro Training/Woche/Monat/Jahr), Kadenz, Watt, Drehmoment, Puls, Bestwerte & CSV-Export.',
    telemetry: 'freizeit.vjbackhaus.de/rennrad-chronik · Umdrehungen · Watt · Puls'
  },
  {
    id: 'apexroute',
    title: 'ApexRoute · Routenplaner',
    domain: 'freizeit.vjbackhaus.de/routing',
    url: './routing/',
    icon: 'icons/apexroute.png?v=2',
    category: 'unterwegs',
    categoryLabel: 'Rennrad · Motorrad · Auto',
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.24)',
    border: 'rgba(56, 189, 248, 0.5)',
    description: 'Präzise Routenplanung für Rennrad, Motorrad & Auto mit Baustellen-/Sperrungs-Check, 1-Klick-Umleitungen, Höhenprofil, GPX/TCX/FIT & Wahoo ELEMNT Sync sowie Firebase Cloud-Sync.',
    telemetry: 'freizeit.vjbackhaus.de/routing · GPX/FIT · Wahoo · Baustellen',
    quickActions: [
      { label: '🚴 Rennrad', url: './routing/?mode=roadbike' },
      { label: '🏍️ Motorrad', url: './routing/?mode=motorcycle' },
      { label: '🚗 Auto', url: './routing/?mode=car' }
    ]
  },
  {
    id: 'kurvenchronik',
    title: 'Kurvenchronik',
    domain: 'freizeit.vjbackhaus.de/kurvenchronik',
    url: './kurvenchronik/',
    planned: false,
    icon: 'icons/kurvenchronik.svg',
    category: 'unterwegs',
    categoryLabel: 'Telemetrie · 3D & Coach',
    accent: '#f5b82e',
    glow: 'rgba(245, 184, 46, 0.24)',
    border: 'rgba(245, 184, 46, 0.5)',
    description: 'Ausführliche Kurvenstatistik über alle 97 RideLink-Touren (7.433 km · 5.574 Kurven), Kammscher Kreis, interaktives 3D-Schräglagen- & Streckenmodell sowie datenbasierter Trainingscoach.',
    telemetry: '97 Touren · 5.574 Kurven · 3D-Modell & Coach',
    quickActions: [
      { label: '📊 Statistik', url: './kurvenchronik/?tab=overview' },
      { label: '🏍️ 3D-Modell', url: './kurvenchronik/?tab=model3d' },
      { label: '🎯 Coach', url: './kurvenchronik/?tab=coach' }
    ]
  },
  {
    id: 'personal-tv',
    title: 'Personal-TV',
    domain: 'tv.vjbackhaus.de',
    url: 'https://tv.vjbackhaus.de/',
    icon: 'icons/personal-tv.png',
    category: 'sport',
    categoryLabel: 'TV · Fußball & Netflix',
    accent: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.24)',
    border: 'rgba(245, 158, 11, 0.5)',
    description: 'Persönlicher 14-Tage TV-Kurator mit Stichwort-Radar, Free-TV, Sky Bundesliga, Champions League, Amazon Prime Fußball & Netflix Top 10.',
    telemetry: 'tv.vjbackhaus.de · 14 Tage EPG · Fußball & Netflix'
  },
  {
    id: 'smarthome',
    title: 'SmartHome',
    domain: 'freizeit.vjbackhaus.de/smarthome',
    url: './smarthome/',
    icon: 'icons/smarthome.png',
    category: 'freizeit',
    categoryLabel: 'Alexa · SwitchBot & Räume',
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.24)',
    border: 'rgba(56, 189, 248, 0.5)',
    description: 'Übersicht aller 77 Alexa-Sprachbefehle, SwitchBot Hub 2 & Hub Mini Szenen und 9 IR-Fernbedienungen nach Räumen – inkl. kompakter Listenansicht.',
    telemetry: 'freizeit.vjbackhaus.de/smarthome · 77 Routinen · 9 Fernbedienungen'
  },
  {
    id: 'sonntags-kiosk',
    title: 'Mein Sonntags-Kiosk',
    domain: 'freizeit.vjbackhaus.de/kiosk',
    url: './kiosk/',
    icon: 'icons/sonntags-kiosk.svg',
    category: 'freizeit',
    categoryLabel: 'Rätsel · Kopf-Fit & Fun',
    accent: '#f5b82e',
    glow: 'rgba(245, 184, 46, 0.24)',
    border: 'rgba(245, 184, 46, 0.5)',
    description: 'Werbefreies Rätsel- & Kopf-Fit-Pult: „Wo liegt das?“-Karte, „Wann war das?“, Tages-Worträtsel & WhatsApp-Herausforderungs-Link („Schlag meine Punkte!“).',
    telemetry: 'freizeit.vjbackhaus.de/kiosk · 3 Tages-Rätsel · WhatsApp-Duell',
    quickActions: [
      { label: '🗺️ Wo liegt das?', url: './kiosk/?tab=map' },
      { label: '⏳ Wann war das?', url: './kiosk/?tab=timeline' },
      { label: '🔤 Worträtsel', url: './kiosk/?tab=word' }
    ]
  }
];

const DEFAULT_CITY = {
  name: '85579 Neubiberg',
  lat: 48.0771,
  lon: 11.65812
};

function loadInitialWeatherCity() {
  const saved = safeJsonParse(localStorage.getItem(STORAGE.weatherCity), null);
  if (!saved || saved.name === 'Freiburg im Breisgau') {
    localStorage.setItem(STORAGE.weatherCity, JSON.stringify(DEFAULT_CITY));
    return DEFAULT_CITY;
  }
  return saved;
}

const state = {
  launchMode: localStorage.getItem(STORAGE.launchMode) || 'tab',
  activeCategory: 'all',
  sortMode: false,
  draggedAppId: null,
  usageCounts: safeJsonParse(localStorage.getItem(STORAGE.usage), {}),
  customApps: safeJsonParse(localStorage.getItem(STORAGE.customApps), []),
  overrides: safeJsonParse(localStorage.getItem(STORAGE.overrides), {}),
  ideas: safeJsonParse(localStorage.getItem(STORAGE.ideas), [
    { id: 'i1', text: 'Dienstags um 10 Uhr einfach losfahren', done: false },
    { id: 'i2', text: 'Neues Hofcafé im Nachbar-Landkreis testen', done: false }
  ]),
  weatherCity: loadInitialWeatherCity(),
  appOrder: [],
  visibleApps: [],
  activeCockpitAppId: null
};

function safeJsonParse(raw, fallback) {
  try {
    const parsed = JSON.parse(raw);
    return parsed !== null && parsed !== undefined ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getAllApps() {
  const base = DEFAULT_APPS.map((a) => {
    const ov = state.overrides[a.id];
    if (!ov) return a;
    let mergedUrl = typeof ov.url === 'string' ? ov.url.trim() : a.url;
    // Alte externe Entdecker- & Rennrad-Chronik-URLs automatisch auf die integrierten Same-Origin-Web-Apps migrieren
    if (a.id === 'entdecker' && /^https?:\/\/entdeckung\.vjbackhaus\.de\/?$/i.test(mergedUrl)) {
      mergedUrl = a.url;
    }
    if (a.id === 'rennrad-chronik' && /^https?:\/\/zwift\.vjbackhaus\.de\/?$/i.test(mergedUrl)) {
      mergedUrl = a.url;
    }
    return {
      ...a,
      ...ov,
      url: mergedUrl,
      planned: !mergedUrl,
      domain: mergedUrl ? (mergedUrl.startsWith('./') || mergedUrl.startsWith('/') ? a.domain : extractHost(mergedUrl)) : 'In Vorbereitung'
    };
  });
  return [...base, ...state.customApps];
}

function extractHost(url) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function syncOrderAndVisibility() {
  const allIds = getAllApps().map((a) => a.id);
  const savedOrder = safeJsonParse(localStorage.getItem(STORAGE.order), null);
  if (Array.isArray(savedOrder) && savedOrder.length > 0) {
    const valid = savedOrder.filter((id) => allIds.includes(id));
    allIds.forEach((id) => {
      if (!valid.includes(id)) valid.push(id);
    });
    state.appOrder = valid;
  } else {
    state.appOrder = [...allIds];
  }

  const savedVis = safeJsonParse(localStorage.getItem(STORAGE.visible), null);
  if (Array.isArray(savedVis) && savedVis.length > 0) {
    const valid = savedVis.filter((id) => allIds.includes(id));
    allIds.forEach((id) => {
      // Newly added custom apps should appear immediately
      if (!savedOrder?.includes(id) && !valid.includes(id)) valid.push(id);
    });
    state.visibleApps = valid.length ? valid : [...allIds];
  } else {
    state.visibleApps = [...allIds];
  }
}

function getOrderedApps() {
  const all = getAllApps();
  return state.appOrder
    .map((id, idx) => {
      const app = all.find((a) => a.id === id);
      return app ? { ...app, key: String(idx + 1) } : null;
    })
    .filter(Boolean);
}

/* ==========================================================================
   Init
   ========================================================================== */
document.addEventListener('DOMContentLoaded', () => {
  syncOrderAndVisibility();
  initClock();
  initLaunchModeControl();
  initThemeToggle();
  initCategoryTabs();
  initSortButton();
  initFilterPopover();
  initCockpitControls();
  initIdeasWidget();
  initAppModal();
  initCityModal();
  initLivePingButton();
  initVersionAndUpdateCheck();
  initGlobalShortcuts();

  renderAll();
  loadAusflugsWetter();
  document.getElementById('lage-open-entdecker')?.addEventListener('click', (e) => {
    e.stopPropagation();
    triggerAppLaunch('entdecker');
  });
  const lageCard = document.getElementById('ausflugs-lage-card');
  if (lageCard) {
    lageCard.title = 'Klicken für ausführlichen 7-Tage-Ausflugs-Wetterbericht';
    lageCard.addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, select')) return;
      const city = state.weatherCity || DEFAULT_CITY;
      const qs = `weather=1&lat=${encodeURIComponent(city.lat)}&lon=${encodeURIComponent(city.lon)}&city=${encodeURIComponent(city.name)}`;
      triggerAppLaunch('entdecker', `./entdecker/?${qs}`);
    });
  }
  registerServiceWorker();
  void restoreStravaVaultOnStartup();

  /* Falls Strava OAuth ans Freizeit-Board zurückkehrt (#strava_auth=...), Token dauerhaft im Tresor + IndexedDB sichern & Analytics im Cockpit öffnen */
  try {
    if (window.location.hash && window.location.hash.includes('strava_auth=')) {
      const m = window.location.hash.match(/strava_auth=([^&]+)/);
      if (m && m[1]) {
        const rawJson = decodeURIComponent(escape(atob(decodeURIComponent(m[1]))));
        saveStravaVault(rawJson);
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        setTimeout(() => {
          const analyticsApp = getOrderedApps().find((a) => a.id === 'analytics');
          if (analyticsApp) {
            openCockpit(analyticsApp, analyticsApp.url);
            showToast('Strava dauerhaft mit Analytics im Freizeit-Board verbunden!');
          }
        }, 120);
      }
    }
  } catch (e) {
    console.warn('Strava Handoff Fehler:', e);
  }
});

/* ==========================================================================
   Clock & Calendar Week
   ========================================================================== */
function getISOWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
}

function initClock() {
  const timeEl = document.getElementById('live-time');
  const secEl = document.getElementById('live-seconds');
  const dateEl = document.getElementById('live-date');
  const kwEl = document.getElementById('kw-badge');

  function tick() {
    const now = new Date();
    if (timeEl) timeEl.textContent = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (secEl) secEl.textContent = `:${String(now.getSeconds()).padStart(2, '0')}`;
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString('de-DE', {
        weekday: 'long',
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    }
    if (kwEl) kwEl.textContent = `KW ${getISOWeek(now)}`;
  }

  tick();
  setInterval(tick, 1000);
}

/* ==========================================================================
   Live Ausflugs-Lage (Open-Meteo)
   ========================================================================== */
function decodeWeather(code) {
  if (code === 0) return 'Klar & sonnig';
  if (code === 1) return 'Überwiegend sonnig';
  if (code === 2) return 'Leicht bewölkt';
  if (code === 3) return 'Bewölkt';
  if (code === 45 || code === 48) return 'Neblig';
  if (code >= 51 && code <= 57) return 'Nieselregen';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'Regen';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'Schneefall';
  if (code >= 95) return 'Gewitter';
  return 'Wechselhaft';
}

async function loadAusflugsWetter() {
  const city = state.weatherCity || DEFAULT_CITY;
  const cityNameEl = document.getElementById('lage-city-name');
  const ampelEl = document.getElementById('lage-ampel');
  const tempEl = document.getElementById('lage-temp');
  const descEl = document.getElementById('lage-desc');
  const rainEl = document.getElementById('lage-rain');
  const windEl = document.getElementById('lage-wind');
  const sunsetEl = document.getElementById('lage-sunset');
  const tipEl = document.getElementById('lage-tip');

  if (cityNameEl) cityNameEl.textContent = city.name;

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${city.lat.toFixed(4)}&longitude=${city.lon.toFixed(4)}` +
      `&current=temperature_2m,weather_code,wind_speed_10m&hourly=precipitation_probability&daily=sunset&forecast_days=1&timezone=auto`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Wetterfehler');
    const data = await res.json();

    const cur = data.current || {};
    const temp = Math.round(Number(cur.temperature_2m ?? 12));
    const wind = Math.round(Number(cur.wind_speed_10m ?? 6));
    const desc = decodeWeather(Number(cur.weather_code ?? 2));
    const hourNow = new Date().getHours();
    const probs = Array.isArray(data.hourly?.precipitation_probability)
      ? data.hourly.precipitation_probability.slice(hourNow, hourNow + 5)
      : [];
    const maxRain = probs.length ? Math.max(...probs.map((n) => Number(n) || 0)) : 0;
    const sunsetRaw = data.daily?.sunset?.[0] || '';
    const sunset = sunsetRaw.includes('T') ? sunsetRaw.split('T')[1].slice(0, 5) : '--:--';

    if (tempEl) tempEl.textContent = `${temp}°C`;
    if (descEl) descEl.textContent = desc;
    if (rainEl) rainEl.textContent = `${maxRain}%`;
    if (windEl) windEl.textContent = `${wind} km/h`;
    if (sunsetEl) sunsetEl.textContent = `${sunset} Uhr`;

    if (ampelEl && tipEl) {
      ampelEl.className = 'lage-ampel';
      if (maxRain >= 55) {
        ampelEl.classList.add('rain');
        ampelEl.textContent = 'Lieber Indoor & Café';
        tipEl.textContent = `Regenrisiko ${maxRain}% – perfekt für ein gemütliches Café oder Museum in „Wohin heute?“.`;
      } else if (maxRain >= 30 || wind >= 30) {
        ampelEl.classList.add('caution');
        ampelEl.textContent = 'Wechselhaft';
        tipEl.textContent = 'Jacke einpacken – ein spontaner Halbtags-Ausflug lohnt sich trotzdem!';
      } else {
        ampelEl.textContent = 'Top Ausflugswetter!';
        tipEl.textContent = `Trocken bis zum Abend (Sonnenuntergang ${sunset} Uhr) – Mopped, Rad oder Wanderschuhe warten!`;
      }
    }
  } catch {
    if (ampelEl) ampelEl.textContent = 'Offline';
    if (descEl) descEl.textContent = 'Wetter gerade nicht erreichbar';
  }
}

/* ==========================================================================
   Ideas Merkliste Widget (with 2-Way Google Apps Script Cloud Sync)
   ========================================================================== */
let ideasSyncState = 'local'; // 'local' | 'syncing' | 'synced'
let ideasSyncBusy = false;

function ideasJsonp(url, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const cb = `__fzIdeasCb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const cleanup = () => {
      clearTimeout(timer);
      delete window[cb];
      if (script.parentNode) script.parentNode.removeChild(script);
    };
    const timer = setTimeout(() => { cleanup(); reject(new Error('timeout')); }, timeoutMs);
    window[cb] = (data) => { cleanup(); resolve(data); };
    script.onerror = () => { cleanup(); reject(new Error('jsonp_error')); };
    script.src = `${url}&callback=${encodeURIComponent(cb)}`;
    document.head.appendChild(script);
  });
}

async function ideasCloudCall(queryParams) {
  const url = `${IDEAS_CLOUD_BASE}&${queryParams}&t=${Date.now()}`;
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) return await res.json();
  } catch (_) {}
  try {
    return await ideasJsonp(url);
  } catch (_) {
    return null;
  }
}

async function pushIdeasToCloud(ts = Date.now()) {
  localStorage.setItem(STORAGE.ideasUpdatedAt, String(ts));
  ideasSyncState = 'syncing';
  renderIdeasCount();
  const payload = encodeURIComponent(JSON.stringify(state.ideas));
  const data = await ideasCloudCall(`action=save_ideas&updatedAt=${ts}&payload=${payload}`);
  if (data && data.ok) {
    if (data.updatedAt) localStorage.setItem(STORAGE.ideasUpdatedAt, String(data.updatedAt));
    ideasSyncState = 'synced';
  } else {
    ideasSyncState = 'local';
  }
  renderIdeasCount();
}

async function syncIdeasFromCloud(manual = false, silent = false) {
  if (ideasSyncBusy) return;
  ideasSyncBusy = true;
  if (!silent) {
    ideasSyncState = 'syncing';
    renderIdeasCount();
  }
  try {
    const data = await ideasCloudCall('action=get_ideas');
    if (!data || !data.ok || !Array.isArray(data.ideas)) {
      if (!silent) ideasSyncState = 'local';
      if (manual) showToast('Ideen-Sync noch nicht im Google Script aktiv');
      return;
    }
    const cloudTs = Number(data.updatedAt || 0);
    const localTs = Number(localStorage.getItem(STORAGE.ideasUpdatedAt) || 0);

    if (cloudTs === 0 && data.ideas.length === 0 && state.ideas.length > 0) {
      // First-time sync: upload existing local ideas (e.g. from Mac) to Cloud
      await pushIdeasToCloud(Date.now());
      if (manual) showToast('☁️ Ideen in die Cloud hochgeladen');
      return;
    }

    if (cloudTs > localTs) {
      state.ideas = data.ideas;
      localStorage.setItem(STORAGE.ideas, JSON.stringify(state.ideas));
      localStorage.setItem(STORAGE.ideasUpdatedAt, String(cloudTs));
      ideasSyncState = 'synced';
      renderIdeas();
      if (manual) showToast('☁️ Ideen synchronisiert');
    } else if (localTs > cloudTs) {
      await pushIdeasToCloud(localTs);
      if (manual) showToast('☁️ Lokale Ideen in die Cloud gesichert');
    } else {
      ideasSyncState = 'synced';
      if (manual) showToast('☁️ Ideen sind aktuell');
    }
  } finally {
    ideasSyncBusy = false;
    renderIdeasCount();
  }
}

function initIdeasWidget() {
  const form = document.getElementById('ideas-form');
  const input = document.getElementById('ideas-input');
  const countEl = document.getElementById('ideas-count');
  renderIdeas();

  if (countEl) {
    countEl.style.cursor = 'pointer';
    countEl.title = 'Automatischer Cloud-Sync (alle 20s) · Tippen für Sofort-Sync';
    countEl.addEventListener('click', () => syncIdeasFromCloud(true, false));
  }

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input?.value.trim();
    if (!text) return;
    state.ideas.unshift({ id: `idea-${Date.now()}`, text, done: false });
    saveIdeas();
    if (input) input.value = '';
    renderIdeas();
  });

  syncIdeasFromCloud(false, false);

  // Fully automatic background sync: on focus, tab return, reconnect, and every 20s while visible
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) syncIdeasFromCloud(false, true);
  });
  window.addEventListener('focus', () => syncIdeasFromCloud(false, true));
  window.addEventListener('pageshow', () => syncIdeasFromCloud(false, true));
  window.addEventListener('online', () => syncIdeasFromCloud(false, true));
  setInterval(() => {
    if (!document.hidden && navigator.onLine !== false) {
      syncIdeasFromCloud(false, true);
    }
  }, 20000);
}

function saveIdeas() {
  localStorage.setItem(STORAGE.ideas, JSON.stringify(state.ideas));
  pushIdeasToCloud(Date.now());
}

function renderIdeasCount() {
  const countEl = document.getElementById('ideas-count');
  if (!countEl) return;
  const openCount = state.ideas.filter((i) => !i.done).length;
  const baseText = openCount === 0 ? 'Alles erledigt' : `${openCount} ${openCount === 1 ? 'Idee' : 'Ideen'} offen`;
  const prefix = ideasSyncState === 'synced' ? '☁️ ' : ideasSyncState === 'syncing' ? '↻ ' : '';
  countEl.textContent = `${prefix}${baseText}`;
}

function renderIdeas() {
  const wrap = document.getElementById('ideas-chips');
  if (!wrap) return;
  renderIdeasCount();

  if (state.ideas.length === 0) {
    wrap.innerHTML = '<span style="font-size:0.78rem;color:var(--text-muted);">Noch keine Ideen gemerkt – trag oben spontan etwas ein.</span>';
    return;
  }

  wrap.innerHTML = state.ideas.map((item) => `
    <span class="idea-chip ${item.done ? 'done' : ''}">
      <button type="button" class="idea-chip-toggle" data-idea-toggle="${item.id}" title="Abhaken">
        <span>${item.done ? '✓' : '○'}</span>
        <span>${escapeHtml(item.text)}</span>
      </button>
      <button type="button" class="idea-chip-del" data-idea-del="${item.id}" title="Löschen" aria-label="Löschen">✕</button>
    </span>
  `).join('');

  wrap.querySelectorAll('[data-idea-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = state.ideas.find((i) => i.id === btn.dataset.ideaToggle);
      if (target) {
        target.done = !target.done;
        saveIdeas();
        renderIdeas();
      }
    });
  });

  wrap.querySelectorAll('[data-idea-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ideas = state.ideas.filter((i) => i.id !== btn.dataset.ideaDel);
      saveIdeas();
      renderIdeas();
    });
  });
}

/* ==========================================================================
   Rendering: Bento Grid, Floating Dock & Filter List
   ========================================================================== */
function renderAll() {
  renderAppsGrid();
  renderDock();
  renderFilterPopoverList();
  updateStatusPillCount();
}

function updateStatusPillCount() {
  const all = getOrderedApps();
  const activeCount = all.filter((a) => !a.planned && a.url).length;
  const textEl = document.getElementById('global-status-text');
  if (textEl) {
    textEl.textContent = `${activeCount} ${activeCount === 1 ? 'App' : 'Apps'} Aktiv`;
  }
}

function renderAppsGrid() {
  const grid = document.getElementById('apps-grid');
  if (!grid) return;

  const ordered = getOrderedApps().filter((app) => {
    if (!state.visibleApps.includes(app.id)) return false;
    if (state.activeCategory !== 'all' && app.category !== state.activeCategory) return false;
    return true;
  });

  grid.classList.toggle('is-sorting', state.sortMode);

  if (ordered.length === 0) {
    grid.innerHTML = `
      <div class="glass-panel" style="grid-column:1 / -1; padding:28px; text-align:center;">
        <p style="font-weight:700; margin-bottom:6px;">Keine Freizeit-Apps in dieser Ansicht</p>
        <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:14px;">Wähle „Alle“ oder füge direkt eine neue Freizeit-App hinzu.</p>
        <button type="button" class="btn-primary" id="empty-show-all">Alle Apps anzeigen</button>
      </div>
    `;
    document.getElementById('empty-show-all')?.addEventListener('click', () => {
      state.activeCategory = 'all';
      state.visibleApps = getAllApps().map((a) => a.id);
      localStorage.setItem(STORAGE.visible, JSON.stringify(state.visibleApps));
      document.querySelectorAll('.apps-cat-tab').forEach((t) => t.classList.toggle('active', t.dataset.barCat === 'all'));
      renderAll();
    });
    return;
  }

  grid.innerHTML = ordered.map((app, idx) => {
    const opens = state.usageCounts[app.id] || 0;
    const usageText = app.planned ? 'In Vorbereitung' : (opens > 0 ? `${opens}× genutzt` : 'Bereit');
    const isFirst = idx === 0;
    const isLast = idx === ordered.length - 1;

    return `
      <article class="app-card ${app.planned ? 'is-planned' : ''}"
               draggable="true"
               data-app-id="${app.id}"
               style="--app-accent:${app.accent}; --app-glow:${app.glow}; --app-border:${app.border};">
        <div class="card-top">
          <div class="app-identity">
            <div class="app-icon-box">
              <img src="${app.icon}" alt="${escapeHtml(app.title)}" class="app-icon-img" loading="lazy" />
            </div>
            <div class="app-title-group">
              <span class="app-category-tag">${escapeHtml(app.categoryLabel)}</span>
              <h2 class="app-title">${escapeHtml(app.title)}</h2>
              <span class="app-usage-line">
                <span class="domain-status-dot ${app.planned ? 'planned' : ''}" data-status-dot="${app.id}"></span>
                <span>${usageText}</span>
              </span>
            </div>
          </div>

          <div class="card-meta-actions">
            <div class="move-controls">
              <button type="button" class="move-btn" data-action="move-prev" data-app-id="${app.id}" ${isFirst ? 'disabled' : ''} aria-label="Nach vorne">◀</button>
              <button type="button" class="move-btn" data-action="move-next" data-app-id="${app.id}" ${isLast ? 'disabled' : ''} aria-label="Nach hinten">▶</button>
            </div>
            <button type="button" class="edit-card-btn" data-edit-app="${app.id}" title="App-URL oder Beschreibung anpassen" aria-label="Bearbeiten">✎</button>
            <span class="shortcut-badge" title="Taste ${app.key}">${app.key}</span>
            ${app.planned ? '' : `
              <a href="${app.url}" ${app.url.startsWith('./') || app.url.startsWith('/') ? '' : 'target="_blank" rel="noopener"'} class="launch-arrow-btn" data-launch-btn="${app.id}" title="${escapeHtml(app.title)} starten">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/>
                </svg>
              </a>
            `}
          </div>
        </div>

        <p class="app-desc">${escapeHtml(app.description)}</p>
        <div class="app-telemetry">
          <span>●</span>
          <span>${escapeHtml(app.telemetry || app.domain)}</span>
        </div>

        <div class="card-quick-chips">
          ${app.planned ? `
            <button type="button" class="quick-chip quick-chip-planned" data-edit-app="${app.id}">
              🛠️ URL hinterlegen, sobald bereit
            </button>
          ` : (app.quickActions || []).map((qa) => `
            <a href="${qa.url}" ${qa.url.startsWith('./') || qa.url.startsWith('/') ? '' : 'target="_blank" rel="noopener"'} class="quick-chip" data-quick-link="${app.id}" data-quick-url="${qa.url}">
              ${escapeHtml(qa.label)}
            </a>
          `).join('')}
        </div>
      </article>
    `;
  }).join('');

  attachCardListeners();
}

function attachCardListeners() {
  document.querySelectorAll('.app-card').forEach((card) => {
    const appId = card.dataset.appId;

    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mouse-x', `${e.clientX - rect.left}px`);
      card.style.setProperty('--mouse-y', `${e.clientY - rect.top}px`);
    });

    card.addEventListener('dragstart', (e) => {
      state.draggedAppId = appId;
      card.classList.add('dragging');
      e.dataTransfer?.setData('text/plain', appId);
    });

    card.addEventListener('dragend', () => {
      state.draggedAppId = null;
      card.classList.remove('dragging');
      document.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });

    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (state.draggedAppId && state.draggedAppId !== appId) card.classList.add('drag-over');
    });

    card.addEventListener('dragleave', () => card.classList.remove('drag-over'));

    card.addEventListener('drop', (e) => {
      e.preventDefault();
      card.classList.remove('drag-over');
      const src = state.draggedAppId || e.dataTransfer?.getData('text/plain');
      if (src && src !== appId) {
        reorderBefore(src, appId);
        showToast('Reihenfolge im Freizeit-Board & Dock gespeichert');
      }
    });

    card.addEventListener('click', (e) => {
      if (state.sortMode) return;
      if (e.target.closest('[data-action]') || e.target.closest('[data-edit-app]') || e.target.closest('[data-quick-link]') || e.target.closest('[data-launch-btn]')) {
        return;
      }
      triggerAppLaunch(appId);
    });
  });

  document.querySelectorAll('[data-action="move-prev"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      moveApp(btn.dataset.appId, -1);
    });
  });

  document.querySelectorAll('[data-action="move-next"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      moveApp(btn.dataset.appId, 1);
    });
  });

  document.querySelectorAll('[data-launch-btn]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerAppLaunch(btn.dataset.launchBtn);
    });
  });

  document.querySelectorAll('[data-quick-link]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerAppLaunch(link.dataset.quickLink, link.dataset.quickUrl);
    });
  });

  document.querySelectorAll('[data-edit-app]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditAppModal(btn.dataset.editApp);
    });
  });
}

function moveApp(appId, dir) {
  const idx = state.appOrder.indexOf(appId);
  const target = idx + dir;
  if (idx < 0 || target < 0 || target >= state.appOrder.length) return;
  const copy = [...state.appOrder];
  const [moved] = copy.splice(idx, 1);
  copy.splice(target, 0, moved);
  state.appOrder = copy;
  localStorage.setItem(STORAGE.order, JSON.stringify(copy));
  renderAll();
}

function reorderBefore(srcId, targetId) {
  const from = state.appOrder.indexOf(srcId);
  const to = state.appOrder.indexOf(targetId);
  if (from < 0 || to < 0) return;
  const copy = [...state.appOrder];
  const [moved] = copy.splice(from, 1);
  copy.splice(to, 0, moved);
  state.appOrder = copy;
  localStorage.setItem(STORAGE.order, JSON.stringify(copy));
  renderAll();
}

function renderDock() {
  const dock = document.getElementById('dock-inner');
  if (!dock) return;
  const apps = getOrderedApps().filter((a) => state.visibleApps.includes(a.id));

  dock.innerHTML = apps.map((app) => `
    <button type="button" class="dock-item" data-dock-app="${app.id}" title="${escapeHtml(app.title)} (${app.planned ? 'In Vorbereitung' : 'Taste ' + app.key})">
      <img src="${app.icon}" alt="${escapeHtml(app.title)}" />
    </button>
  `).join('');

  dock.querySelectorAll('[data-dock-app]').forEach((btn) => {
    btn.addEventListener('click', () => triggerAppLaunch(btn.dataset.dockApp));
  });
}

/* ==========================================================================
   Launch & Split-Cockpit Drawer
   ========================================================================== */
function triggerAppLaunch(appId, customUrl) {
  const app = getOrderedApps().find((a) => a.id === appId);
  if (!app) return;

  const url = customUrl || app.url;
  if (app.planned || !url) {
    openEditAppModal(app.id);
    showToast(`${app.title}: Hinterlege hier die URL, sobald die App online ist.`);
    return;
  }

  state.usageCounts[app.id] = (state.usageCounts[app.id] || 0) + 1;
  localStorage.setItem(STORAGE.usage, JSON.stringify(state.usageCounts));
  renderAppsGrid();

  if (state.launchMode === 'cockpit') {
    openCockpit(app, url);
  } else if (app.id === 'kurvenchronik' || app.id === 'entdecker' || url.startsWith('./') || url.startsWith('/')) {
    // Integrierte Same-Origin-Apps (Kurvenchronik, Wohin heute?, Rennrad-Chronik): direkt im App-Fenster öffnen
    // (funktioniert nahtlos in Freizeit-Board.app, Freizeit.app, iPhone-PWA & Desktop ohne Safari-Overlay)
    window.location.href = url;
  } else {
    const launchUrl = app.id === 'analytics' ? appendBoardStravaHash(url) : url;
    window.open(launchUrl, '_blank', 'noopener');
  }
}

function isStandalonePWA() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  } catch {
    return false;
  }
}

function openCockpit(app, url) {
  const drawer = document.getElementById('cockpit-drawer');
  const backdrop = document.getElementById('cockpit-backdrop');
  const iframe = document.getElementById('cockpit-iframe');
  const loader = document.getElementById('cockpit-loader');
  const titleEl = document.getElementById('cockpit-title');
  const urlEl = document.getElementById('cockpit-url');
  const iconEl = document.getElementById('cockpit-icon');
  const extBtn = document.getElementById('cockpit-open-external');

  const finalUrl = app.id === 'analytics'
    ? appendBoardStravaHash(url, { includeStandalone: true })
    : url;

  state.activeCockpitAppId = app.id;
  if (titleEl) titleEl.textContent = app.title;
  if (urlEl) urlEl.textContent = url;
  if (iconEl) iconEl.src = app.icon;
  if (extBtn) extBtn.href = url;
  if (loader) loader.hidden = false;

  if (iframe) {
    iframe.onload = () => {
      if (loader) loader.hidden = true;
    };
    iframe.src = finalUrl;
  }

  if (backdrop) backdrop.hidden = false;
  drawer?.classList.add('open');
  drawer?.setAttribute('aria-hidden', 'false');
}

function closeCockpit() {
  const drawer = document.getElementById('cockpit-drawer');
  const backdrop = document.getElementById('cockpit-backdrop');
  drawer?.classList.remove('open');
  drawer?.setAttribute('aria-hidden', 'true');
  if (backdrop) backdrop.hidden = true;
  state.activeCockpitAppId = null;
}

function initCockpitControls() {
  document.getElementById('cockpit-back-board')?.addEventListener('click', closeCockpit);
  document.getElementById('cockpit-backdrop')?.addEventListener('click', closeCockpit);
  document.getElementById('cockpit-reload')?.addEventListener('click', () => {
    const iframe = document.getElementById('cockpit-iframe');
    if (iframe && iframe.src) iframe.src = iframe.src;
  });
  document.getElementById('cockpit-expand')?.addEventListener('click', () => {
    document.getElementById('cockpit-drawer')?.classList.toggle('expanded');
  });

  const TRUSTED_ORIGINS = new Set([
    window.location.origin,
    'https://freizeit.vjbackhaus.de',
    'https://analytics.vjbackhaus.de',
    'https://zwift.vjbackhaus.de',
    'https://tagebuch.vjbackhaus.de',
    'https://entdeckung.vjbackhaus.de',
    'https://kurven.vjbackhaus.de',
    'https://kiosk.vjbackhaus.de'
  ]);
  window.addEventListener('message', (e) => {
    if (!TRUSTED_ORIGINS.has(e.origin)) return;
    if (!e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'zna-open-url' && e.data.url) {
      window.location.href = e.data.url;
    } else if (e.data.type === 'board-close-cockpit') {
      closeCockpit();
    } else if (e.data.type === 'board-storage-set' && e.data.key && e.data.value !== undefined) {
      try {
        if (e.data.key === 'strava_pulse_auth') {
          saveStravaVault(String(e.data.value));
        } else {
          localStorage.setItem('board_vault_' + e.data.key, String(e.data.value));
        }
      } catch {}
    } else if (e.data.type === 'board-storage-remove' && e.data.key) {
      try {
        if (e.data.key === 'strava_pulse_auth') {
          clearStravaVault();
        } else {
          localStorage.removeItem('board_vault_' + e.data.key);
        }
      } catch {}
    } else if (e.data.type === 'board-storage-get' && e.data.key) {
      try {
        const replySource = e.source;
        const replyOrigin = e.origin;
        if (e.data.key === 'strava_pulse_auth') {
          const syncVal = getBestStravaVaultRawSync();
          if (syncVal && replySource && typeof replySource.postMessage === 'function') {
            replySource.postMessage({ type: 'board-storage-value', key: e.data.key, value: syncVal }, replyOrigin);
          } else {
            void idbLoadStravaAuth().then((idbVal) => {
              if (!idbVal) return;
              saveStravaVault(idbVal);
              if (replySource && typeof replySource.postMessage === 'function') {
                replySource.postMessage(
                  { type: 'board-storage-value', key: e.data.key, value: JSON.stringify(idbVal) },
                  replyOrigin
                );
              }
            });
          }
        } else {
          const val = localStorage.getItem('board_vault_' + e.data.key);
          if (val && replySource && typeof replySource.postMessage === 'function') {
            replySource.postMessage({ type: 'board-storage-value', key: e.data.key, value: val }, replyOrigin);
          }
        }
      } catch {}
    }
  });
}

/* ==========================================================================
   Controls: Launch Mode, Theme, Category Tabs, Sort, Filter, Live Ping
   ========================================================================== */
function initLaunchModeControl() {
  const buttons = document.querySelectorAll('[data-launch-mode]');
  function updateBtns() {
    buttons.forEach((b) => b.classList.toggle('active', b.dataset.launchMode === state.launchMode));
  }
  updateBtns();
  buttons.forEach((b) => {
    b.addEventListener('click', () => {
      state.launchMode = b.dataset.launchMode;
      localStorage.setItem(STORAGE.launchMode, state.launchMode);
      updateBtns();
      showToast(state.launchMode === 'cockpit' ? 'Cockpit-Modus: Apps öffnen direkt im Board' : 'Tab-Modus: Apps öffnen in neuem Tab');
    });
  });
}

function initThemeToggle() {
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
    const next = cur === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem(STORAGE.theme, next);
    const bg = next === 'light' ? '#f2f6f3' : '#070d0b';
    document.getElementById('meta-theme-color')?.setAttribute('content', bg);
    if (window.self !== window.top) {
      try { window.parent.postMessage({ type: 'board-switch-theme', bg }, '*'); } catch (_) {}
    }
  });
}

function initCategoryTabs() {
  document.querySelectorAll('.apps-cat-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.activeCategory = tab.dataset.barCat || 'all';
      document.querySelectorAll('.apps-cat-tab').forEach((t) => t.classList.toggle('active', t === tab));
      renderAppsGrid();
    });
  });
}

function initSortButton() {
  const btn = document.getElementById('toggle-reorder-btn');
  btn?.addEventListener('click', () => {
    state.sortMode = !state.sortMode;
    btn.setAttribute('aria-pressed', String(state.sortMode));
    renderAppsGrid();
    showToast(state.sortMode ? 'Sortier-Modus aktiv: Kacheln mit ◀/▶ oder Ziehen ordnen' : 'Sortierung gespeichert');
  });
}

function initFilterPopover() {
  const btn = document.getElementById('filter-popover-btn');
  const pop = document.getElementById('filter-popover');
  const allBtn = document.getElementById('filter-select-all');

  btn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = pop?.hidden;
    if (pop) pop.hidden = !isHidden;
    btn.setAttribute('aria-expanded', String(isHidden));
  });

  document.addEventListener('click', (e) => {
    if (pop && !pop.hidden && !e.target.closest('#filter-popover-wrap')) {
      pop.hidden = true;
      btn?.setAttribute('aria-expanded', 'false');
    }
  });

  allBtn?.addEventListener('click', () => {
    state.visibleApps = getAllApps().map((a) => a.id);
    localStorage.setItem(STORAGE.visible, JSON.stringify(state.visibleApps));
    renderAll();
  });
}

function renderFilterPopoverList() {
  const list = document.getElementById('filter-popover-list');
  const count = document.getElementById('filter-trigger-count');
  const all = getOrderedApps();
  if (count) count.textContent = `${state.visibleApps.length}/${all.length}`;
  if (!list) return;

  list.innerHTML = all.map((app) => `
    <label class="filter-item-label">
      <input type="checkbox" data-filter-id="${app.id}" ${state.visibleApps.includes(app.id) ? 'checked' : ''} />
      <span>${escapeHtml(app.title)}</span>
    </label>
  `).join('');

  list.querySelectorAll('[data-filter-id]').forEach((cb) => {
    cb.addEventListener('change', () => {
      const id = cb.dataset.filterId;
      if (cb.checked) {
        if (!state.visibleApps.includes(id)) state.visibleApps.push(id);
      } else {
        state.visibleApps = state.visibleApps.filter((x) => x !== id);
      }
      localStorage.setItem(STORAGE.visible, JSON.stringify(state.visibleApps));
      renderAll();
    });
  });
}

function initLivePingButton() {
  const btn = document.getElementById('ping-all-btn');
  const dot = document.getElementById('global-status-dot');
  const text = document.getElementById('global-status-text');

  btn?.addEventListener('click', async () => {
    dot?.classList.add('checking');
    if (text) text.textContent = 'Prüfe…';
    const activeApps = getOrderedApps().filter((a) => !a.planned && a.url);
    let ok = 0;

    await Promise.all(activeApps.map(async (app) => {
      const appDot = document.querySelector(`[data-status-dot="${app.id}"]`);
      try {
        await fetch(app.url, { mode: 'no-cors', cache: 'no-cache' });
        ok++;
        appDot?.classList.remove('offline');
      } catch {
        appDot?.classList.add('offline');
      }
    }));

    dot?.classList.remove('checking');
    if (text) text.textContent = `${ok}/${activeApps.length} Online`;
    showToast(`Live-Check abgeschlossen: ${ok} von ${activeApps.length} Apps erreichbar`);
  });
}

/* ==========================================================================
   Modal: Add & Edit Freizeit-Apps
   ========================================================================== */
function initAppModal() {
  document.getElementById('add-app-btn')?.addEventListener('click', openAddAppModal);
  document.getElementById('app-modal-close')?.addEventListener('click', closeAppModal);
  document.getElementById('app-modal-cancel')?.addEventListener('click', closeAppModal);
  document.getElementById('app-modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target.id === 'app-modal-backdrop') closeAppModal();
  });

  document.getElementById('app-modal-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const editId = document.getElementById('app-edit-id').value;
    const title = document.getElementById('app-field-title').value.trim();
    const url = document.getElementById('app-field-url').value.trim();
    const category = document.getElementById('app-field-category').value;
    const desc = document.getElementById('app-field-desc').value.trim();
    if (!title) return;

    const catLabelMap = {
      unterwegs: 'Unterwegs · Freizeit',
      sport: 'Sport · Outdoor',
      ideen: 'In Planung'
    };

    if (editId) {
      const isDefault = DEFAULT_APPS.some((a) => a.id === editId);
      if (isDefault) {
        state.overrides[editId] = {
          title,
          url,
          category,
          description: desc
        };
        localStorage.setItem(STORAGE.overrides, JSON.stringify(state.overrides));
      } else {
        const idx = state.customApps.findIndex((a) => a.id === editId);
        if (idx >= 0) {
          state.customApps[idx] = {
            ...state.customApps[idx],
            title,
            url,
            planned: !url,
            domain: url ? extractHost(url) : 'In Vorbereitung',
            category,
            categoryLabel: catLabelMap[category] || 'Freizeit',
            description: desc
          };
          localStorage.setItem(STORAGE.customApps, JSON.stringify(state.customApps));
        }
      }
      showToast(`„${title}“ aktualisiert`);
    } else {
      const id = `custom-${Date.now()}`;
      state.customApps.push({
        id,
        title,
        domain: url ? extractHost(url) : 'In Vorbereitung',
        url,
        planned: !url,
        icon: 'icons/custom-app.svg',
        category,
        categoryLabel: catLabelMap[category] || 'Freizeit',
        accent: '#a78bfa',
        glow: 'rgba(167, 139, 250, 0.24)',
        border: 'rgba(167, 139, 250, 0.48)',
        description: desc || 'Eigene Freizeit-App oder persönlicher Schnellzugriff.',
        telemetry: url ? extractHost(url) : 'In Vorbereitung',
        quickActions: []
      });
      localStorage.setItem(STORAGE.customApps, JSON.stringify(state.customApps));
      state.appOrder.push(id);
      state.visibleApps.push(id);
      localStorage.setItem(STORAGE.order, JSON.stringify(state.appOrder));
      localStorage.setItem(STORAGE.visible, JSON.stringify(state.visibleApps));
      showToast(`„${title}“ zum Freizeit-Board hinzugefügt!`);
    }

    syncOrderAndVisibility();
    renderAll();
    closeAppModal();
  });

  document.getElementById('app-modal-delete')?.addEventListener('click', () => {
    const editId = document.getElementById('app-edit-id').value;
    if (!editId) return;
    state.customApps = state.customApps.filter((a) => a.id !== editId);
    localStorage.setItem(STORAGE.customApps, JSON.stringify(state.customApps));
    state.appOrder = state.appOrder.filter((id) => id !== editId);
    state.visibleApps = state.visibleApps.filter((id) => id !== editId);
    localStorage.setItem(STORAGE.order, JSON.stringify(state.appOrder));
    localStorage.setItem(STORAGE.visible, JSON.stringify(state.visibleApps));
    renderAll();
    closeAppModal();
    showToast('App entfernt');
  });
}

function openAddAppModal() {
  document.getElementById('app-modal-title').textContent = 'Neue Freizeit-App hinzufügen';
  document.getElementById('app-edit-id').value = '';
  document.getElementById('app-field-title').value = '';
  document.getElementById('app-field-url').value = '';
  document.getElementById('app-field-category').value = 'unterwegs';
  document.getElementById('app-field-desc').value = '';
  document.getElementById('app-modal-delete').hidden = true;
  document.getElementById('app-modal-backdrop').hidden = false;
}

function openEditAppModal(appId) {
  const app = getAllApps().find((a) => a.id === appId);
  if (!app) return;
  const isCustom = state.customApps.some((a) => a.id === appId);
  document.getElementById('app-modal-title').textContent = `${app.title} bearbeiten`;
  document.getElementById('app-edit-id').value = app.id;
  document.getElementById('app-field-title').value = app.title;
  document.getElementById('app-field-url').value = app.url || '';
  document.getElementById('app-field-category').value = app.category || 'unterwegs';
  document.getElementById('app-field-desc').value = app.description || '';
  document.getElementById('app-modal-delete').hidden = !isCustom;
  document.getElementById('app-modal-backdrop').hidden = false;
}

function closeAppModal() {
  document.getElementById('app-modal-backdrop').hidden = true;
}

/* ==========================================================================
   Modal: Weather City Selector
   ========================================================================== */
function initCityModal() {
  const openBtn = document.getElementById('lage-city-btn');
  const backdrop = document.getElementById('city-modal-backdrop');
  const closeBtn = document.getElementById('city-modal-close');
  const gpsBtn = document.getElementById('city-gps-btn');
  const form = document.getElementById('city-search-form');
  const input = document.getElementById('city-search-input');
  const resultsEl = document.getElementById('city-results');

  const close = () => { if (backdrop) backdrop.hidden = true; };

  openBtn?.addEventListener('click', () => {
    if (backdrop) backdrop.hidden = false;
    if (resultsEl) resultsEl.innerHTML = '';
    input?.focus();
  });
  closeBtn?.addEventListener('click', close);
  backdrop?.addEventListener('click', (e) => { if (e.target === backdrop) close(); });

  gpsBtn?.addEventListener('click', () => {
    if (!navigator.geolocation) {
      showToast('GPS wird in diesem Browser nicht unterstützt.');
      return;
    }
    gpsBtn.textContent = 'Ermittle Standort…';
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        let name = 'Mein Standort';
        try {
          const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&accept-language=de`);
          const j = await r.json();
          name = j.address?.city || j.address?.town || j.address?.village || name;
        } catch {}
        state.weatherCity = { name, lat: pos.coords.latitude, lon: pos.coords.longitude };
        localStorage.setItem(STORAGE.weatherCity, JSON.stringify(state.weatherCity));
        gpsBtn.textContent = '🎯 Aktuellen GPS-Standort verwenden';
        close();
        loadAusflugsWetter();
        showToast(`Ausflugs-Lage auf ${name} umgestellt`);
      },
      () => {
        gpsBtn.textContent = '🎯 Aktuellen GPS-Standort verwenden';
        showToast('Standortzugriff nicht erlaubt – bitte Ort eintippen.');
      },
      { timeout: 8000 }
    );
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = input?.value.trim();
    if (!q || q.length < 2) return;
    if (resultsEl) resultsEl.innerHTML = '<span style="font-size:0.8rem;color:var(--text-secondary);">Suche…</span>';
    try {
      const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=6&language=de&format=json`);
      const data = await res.json();
      const list = Array.isArray(data.results) ? data.results : [];
      if (!list.length) {
        if (resultsEl) resultsEl.innerHTML = '<span style="font-size:0.8rem;color:var(--text-secondary);">Kein Ort gefunden.</span>';
        return;
      }
      if (resultsEl) {
        resultsEl.innerHTML = list.map((c, idx) => `
          <button type="button" class="city-result-btn" data-city-idx="${idx}">
            <strong>${escapeHtml(c.name)}</strong>
            <span style="color:var(--text-secondary);font-size:0.76rem;"> ${escapeHtml([c.admin1, c.country].filter(Boolean).join(', '))}</span>
          </button>
        `).join('');
        resultsEl.querySelectorAll('[data-city-idx]').forEach((b) => {
          b.addEventListener('click', () => {
            const picked = list[Number(b.dataset.cityIdx)];
            state.weatherCity = { name: picked.name, lat: picked.latitude, lon: picked.longitude };
            localStorage.setItem(STORAGE.weatherCity, JSON.stringify(state.weatherCity));
            close();
            loadAusflugsWetter();
            showToast(`Ausflugs-Lage auf ${picked.name} umgestellt`);
          });
        });
      }
    } catch {
      if (resultsEl) resultsEl.innerHTML = '<span style="font-size:0.8rem;color:#fb7185;">Ortssuche fehlgeschlagen.</span>';
    }
  });
}

/* ==========================================================================
   Keyboard Shortcuts, Version Check, Service Worker & Toasts
   ========================================================================== */
function initGlobalShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeCockpit();
      closeAppModal();
      const cityBackdrop = document.getElementById('city-modal-backdrop');
      if (cityBackdrop) cityBackdrop.hidden = true;
      return;
    }
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
    if (/^[1-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const app = getOrderedApps().find((a) => a.key === e.key);
      if (app) triggerAppLaunch(app.id);
    }
  });
}

function initVersionAndUpdateCheck() {
  const badge = document.getElementById('app-version-badge');
  const footerVer = document.getElementById('footer-version');
  const footerDate = document.getElementById('footer-date');
  if (badge) badge.textContent = `v${APP_VERSION}`;
  if (footerVer) footerVer.textContent = `Version ${APP_VERSION}`;
  if (footerDate) footerDate.textContent = `Stand ${APP_BUILD_DATE}`;

  async function applyUpdateAndReload() {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => !k.includes('gpx-dl')).map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister().catch(() => {})));
      }
    } catch {}
    const u = new URL(window.location.href);
    u.searchParams.set('_r', String(Date.now()));
    window.location.replace(u.toString());
  }

  async function checkUpdate(manual = false) {
    try {
      const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.version && data.version !== APP_VERSION) {
        const banner = document.getElementById('update-banner');
        const vEl = document.getElementById('update-version-text');
        const nEl = document.getElementById('update-notes-text');
        if (vEl) vEl.textContent = `v${data.version}`;
        if (nEl) nEl.textContent = data.notes || '';
        if (banner) {
          banner.hidden = false;
          banner.onclick = applyUpdateAndReload;
        }
        if (manual) {
          showToast(`Neue Version v${data.version} gefunden – wird geladen…`);
          setTimeout(applyUpdateAndReload, 500);
        }
      } else if (manual) {
        showToast(`Freizeit-Board v${APP_VERSION} ist aktuell!`);
      }
    } catch {
      if (manual) showToast('Update-Prüfung gerade nicht möglich.');
    }
  }

  badge?.addEventListener('click', () => checkUpdate(true));
  badge?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); checkUpdate(true); }
  });
  footerVer?.addEventListener('click', () => checkUpdate(true));
  if (footerVer) { footerVer.style.cursor = 'pointer'; footerVer.title = 'Tippen zum Prüfen & Laden neuer Versionen'; }
  document.getElementById('footer-update-check')?.addEventListener('click', () => checkUpdate(true));
  checkUpdate(false);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) checkUpdate(false);
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function showToast(msg) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

/* ==========================================================================
   Global Helpers für Chronograph Pro & Stadionuhr (Mobile PiP Button)
   ========================================================================== */
window.getISOWeek = getISOWeek;
window.showToast = showToast;
document.addEventListener('DOMContentLoaded', () => {
  const link = document.getElementById('aufgaben-switch-pill');
  if (!link) return;
  const ua = navigator.userAgent || '';
  const plat = navigator.platform || '';
  const isTouchMac = /Macintosh/.test(ua) && (navigator.maxTouchPoints || 0) > 1;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || isTouchMac;
  const isMacDesktop = (/Mac/i.test(plat) || /Macintosh/i.test(ua)) && !isIOS;
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  const isEmbedded = window.self !== window.top;

  const getOwnThemeBg = () => (document.documentElement.dataset.theme === 'light' ? '#f2f6f3' : '#070d0b');

  /* Eingebettet im Aufgaben-Board (iOS-Vollbildwechsel): beim Klick sauber zurückschalten */
  if (isEmbedded) {
    try {
      window.parent.postMessage({ type: 'board-switch-theme', bg: getOwnThemeBg() }, '*');
    } catch (_) {}
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      try {
        window.parent.postMessage({ type: 'board-switch-close' }, '*');
      } catch (_) {}
    });
    return;
  }

  /* iPhone/iPad Home-Screen-PWA: Aufgaben-Board im echten Vollbild-Overlay öffnen (kein iOS-Safari-X) */
  if (isIOS && isStandalone) {
    let overlay = null;

    const closeOverlay = () => {
      if (!overlay) return;
      const toRemove = overlay;
      overlay = null;
      toRemove.classList.remove('visible');
      document.body.style.overflow = '';
      document.getElementById('meta-theme-color')?.setAttribute('content', getOwnThemeBg());
      setTimeout(() => toRemove.remove(), 180);
    };

    window.addEventListener('message', (event) => {
      if (event.origin !== 'https://aufgaben.vjbackhaus.de') return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'board-switch-close') {
        closeOverlay();
      } else if (data.type === 'board-switch-theme' && typeof data.bg === 'string' && overlay) {
        overlay.style.background = data.bg;
        document.getElementById('meta-theme-color')?.setAttribute('content', data.bg);
      }
    });

    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (overlay) return;

      const targetBg = '#080a0f';
      overlay = document.createElement('div');
      overlay.id = 'board-switch-overlay';
      overlay.className = 'board-switch-overlay';
      overlay.style.background = targetBg;

      const iframe = document.createElement('iframe');
      iframe.className = 'board-switch-iframe';
      iframe.src = 'https://aufgaben.vjbackhaus.de/?embedded=1';
      iframe.title = 'Aufgaben-Board';
      iframe.setAttribute('allow', 'geolocation; clipboard-write; fullscreen');
      iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      overlay.appendChild(iframe);

      document.body.appendChild(overlay);
      document.body.style.overflow = 'hidden';
      document.getElementById('meta-theme-color')?.setAttribute('content', targetBg);
      requestAnimationFrame(() => overlay?.classList.add('visible'));
    });
    return;
  }

  /* macOS Desktop: natives Aufgaben-Board.app über URL-Schema starten */
  if (isMacDesktop) {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const a = document.createElement('a');
      a.href = 'aufgabenboard://open';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => a.remove(), 200);
    });
  }
});
