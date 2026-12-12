/* ==========================================================================
   Mein Sonntags-Kiosk — Cloud-Sync & WhatsApp Challenge Engine
   ========================================================================== */

const CLOUD_STORAGE_URL_KEY = 'sonntags_kiosk_cloud_url_v1';
const CLOUD_STORAGE_TOKEN_KEY = 'sonntags_kiosk_cloud_token_v1';
const DEFAULT_CLOUD_URL = 'https://script.google.com/macros/s/AKfycbxF7FufxNnlPkMmABKLsTbpl3bB3wDP6D5OfSfaZ5H-sr7AobgINBpFqcH4f_lRWZZV/exec';
const DEFAULT_CLOUD_TOKEN = 'KIOSK-2026-VJBACKHAUS';
const PUBLIC_BASE_URL = 'https://kiosk.vjbackhaus.de/';

export const KioskCloud = {
  status: 'local', // 'local' | 'syncing' | 'synced' | 'error'
  lastSyncText: 'Verbinde mit Cloud-Sync…',
  leaderboard: [],

  getUrl() {
    return (localStorage.getItem(CLOUD_STORAGE_URL_KEY) || DEFAULT_CLOUD_URL || '').trim();
  },

  getToken() {
    return (localStorage.getItem(CLOUD_STORAGE_TOKEN_KEY) || DEFAULT_CLOUD_TOKEN).trim();
  },

  saveConfig(url, token) {
    const cleanUrl = (url || '').trim();
    const cleanToken = (token || DEFAULT_CLOUD_TOKEN).trim();
    if (cleanUrl) {
      localStorage.setItem(CLOUD_STORAGE_URL_KEY, cleanUrl);
    } else {
      localStorage.removeItem(CLOUD_STORAGE_URL_KEY);
    }
    localStorage.setItem(CLOUD_STORAGE_TOKEN_KEY, cleanToken);
  },

  isConfigured() {
    return Boolean(this.getUrl());
  },

  _buildEndpoint() {
    const base = this.getUrl();
    const token = this.getToken();
    if (!base) return '';
    return `${base}${base.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}&t=${Date.now()}`;
  },

  async pull() {
    if (!this.isConfigured()) {
      this.status = 'local';
      this.lastSyncText = 'Lokal gespeichert · Cloud-Sync optional aktivierbar';
      return { ok: false, localOnly: true };
    }
    this.status = 'syncing';
    try {
      const res = await fetch(this._buildEndpoint(), { method: 'GET', cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Sync fehlgeschlagen');
      this.status = 'synced';
      this.leaderboard = Array.isArray(json.leaderboard) ? json.leaderboard : [];
      this.lastSyncText = `Synchronisiert um ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
      return { ok: true, state: json.state || null, leaderboard: this.leaderboard };
    } catch (err) {
      this.status = 'error';
      this.lastSyncText = `Sync-Fehler: ${err.message || 'Netzwerkfehler'}`;
      return { ok: false, error: err.message };
    }
  },

  async push(stateObj, boardEntry = null) {
    if (!this.isConfigured()) {
      this.status = 'local';
      return { ok: false, localOnly: true };
    }
    this.status = 'syncing';
    try {
      const res = await fetch(this._buildEndpoint(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ state: stateObj, boardEntry })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json.error || 'Speichern fehlgeschlagen');
      this.status = 'synced';
      if (Array.isArray(json.leaderboard)) {
        this.leaderboard = json.leaderboard;
      }
      this.lastSyncText = `Synchronisiert um ${new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`;
      return { ok: true, leaderboard: this.leaderboard };
    } catch (err) {
      this.status = 'error';
      this.lastSyncText = `Sync-Fehler: ${err.message || 'Netzwerkfehler'}`;
      return { ok: false, error: err.message };
    }
  }
};

/* ---------- Serverless WhatsApp Challenge Link Encoding ---------- */

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64) {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4);
  const bin = atob(padded);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function createChallengeUrl({ name, date, map, timeline, word }) {
  const total = (map || 0) + (timeline || 0) + (word || 0);
  const payload = {
    n: (name || 'Johannes').trim().slice(0, 20),
    d: date,
    m: Math.round(map || 0),
    t: Math.round(timeline || 0),
    w: Math.round(word || 0),
    s: Math.round(total)
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const originBase = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? PUBLIC_BASE_URL
    : `${window.location.origin}${window.location.pathname}`;
  return `${originBase}?c=${encoded}`;
}

export function parseChallengeFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('c');
    if (!raw) return null;
    const data = JSON.parse(fromBase64Url(raw));
    if (!data || !data.d || typeof data.s !== 'number') return null;
    return {
      name: String(data.n || 'Freund').slice(0, 20),
      date: String(data.d),
      map: Number(data.m) || 0,
      timeline: Number(data.t) || 0,
      word: Number(data.w) || 0,
      total: Number(data.s) || 0
    };
  } catch (e) {
    return null;
  }
}

export function buildWhatsAppShareText({ name, date, map, timeline, word, wordGrid, url }) {
  const total = (map || 0) + (timeline || 0) + (word || 0);
  const formattedDate = formatGermanDate(date);
  const lines = [
    `🗞️ *Mein Sonntags-Kiosk* (${formattedDate})`,
    `🏆 *${name || 'Ich'}* hat *${total.toLocaleString('de-DE')} / 3.000 Punkte* geholt!`,
    '',
    `🗺️ Wo liegt das?: *${map} / 1.000*`,
    `⏳ Wann war das?: *${timeline} / 1.000*`,
    `🔤 Tages-Worträtsel: *${word} / 1.000*`
  ];
  if (wordGrid) {
    lines.push('', wordGrid);
  }
  lines.push('', `⚔️ *Schlag meine Punkte!* Direkt im Browser spielen (werbefrei):`, url);
  return lines.join('\n');
}

export function formatGermanDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-');
  return `${d}.${m}.${y}`;
}

export const APPS_SCRIPT_TEMPLATE = `// Mein Sonntags-Kiosk — Google Apps Script Cloud-Sync
const SYNC_TOKEN = 'KIOSK-2026-VJBACKHAUS';
const KEY_STATE = 'SONNTAGS_KIOSK_STATE_V1';
const KEY_BOARD = 'SONNTAGS_KIOSK_BOARD_V1';

function _json(o){return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);}
function _auth(e){return e && e.parameter && e.parameter.token === SYNC_TOKEN;}

function doGet(e){
  if(!_auth(e)) return _json({ok:false,error:'Unauthorized'});
  const p = PropertiesService.getScriptProperties();
  return _json({
    ok:true,
    state: JSON.parse(p.getProperty(KEY_STATE) || 'null'),
    leaderboard: JSON.parse(p.getProperty(KEY_BOARD) || '[]')
  });
}

function doPost(e){
  if(!_auth(e)) return _json({ok:false,error:'Unauthorized'});
  const p = PropertiesService.getScriptProperties();
  const body = JSON.parse(e.postData.contents || '{}');
  if(body.state) p.setProperty(KEY_STATE, JSON.stringify(body.state));
  let board = JSON.parse(p.getProperty(KEY_BOARD) || '[]');
  if(body.boardEntry && body.boardEntry.date && body.boardEntry.name){
    const en = body.boardEntry;
    const i = board.findIndex(b => b.date===en.date && b.name.toLowerCase()===en.name.toLowerCase());
    if(i>=0){ if(en.total>=board[i].total) board[i]=en; } else { board.push(en); }
    board.sort((a,b)=>b.date.localeCompare(a.date)||(b.total-a.total));
    board = board.slice(0,120);
    p.setProperty(KEY_BOARD, JSON.stringify(board));
  }
  return _json({ok:true, updatedAt:Date.now(), leaderboard:board});
}`;
