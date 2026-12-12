/**
 * Mein Sonntags-Kiosk — Cloud-Sync & Bestenliste (Google Apps Script)
 * -------------------------------------------------------------------
 * 1. Öffne https://script.google.com -> "Neues Projekt"
 * 2. Diesen kompletten Code einfügen & speichern
 * 3. Rechts oben: "Bereitstellen" -> "Neue Bereitstellung" -> Typ "Web-App"
 *    - Ausführen als: "Ich"
 *    - Zugriff: "Jeder"
 * 4. Web-App-URL kopieren und in "Mein Sonntags-Kiosk" unter Cloud-Sync eintragen.
 */

const SYNC_TOKEN = 'KIOSK-2026-VJBACKHAUS';
const PROP_KEY_STATE = 'SONNTAGS_KIOSK_STATE_V1';
const PROP_KEY_BOARD = 'SONNTAGS_KIOSK_BOARD_V1';

function _jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function _checkToken(e) {
  const token = (e && e.parameter && e.parameter.token) ? String(e.parameter.token) : '';
  return token === SYNC_TOKEN;
}

function doGet(e) {
  if (!_checkToken(e)) {
    return _jsonResponse({ ok: false, error: 'Unauthorized' });
  }
  const props = PropertiesService.getScriptProperties();
  const rawState = props.getProperty(PROP_KEY_STATE);
  const rawBoard = props.getProperty(PROP_KEY_BOARD);

  let state = null;
  let leaderboard = [];
  try { state = rawState ? JSON.parse(rawState) : null; } catch (err) {}
  try { leaderboard = rawBoard ? JSON.parse(rawBoard) : []; } catch (err) {}

  return _jsonResponse({
    ok: true,
    updatedAt: state && state.updatedAt ? state.updatedAt : 0,
    state: state,
    leaderboard: leaderboard
  });
}

function doPost(e) {
  if (!_checkToken(e)) {
    return _jsonResponse({ ok: false, error: 'Unauthorized' });
  }
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const props = PropertiesService.getScriptProperties();
    const now = Date.now();

    if (body.state) {
      const payload = body.state;
      payload.updatedAt = payload.updatedAt || now;
      props.setProperty(PROP_KEY_STATE, JSON.stringify(payload));
    }

    if (body.boardEntry && body.boardEntry.date && body.boardEntry.name) {
      let board = [];
      try {
        board = JSON.parse(props.getProperty(PROP_KEY_BOARD) || '[]');
      } catch (err) {
        board = [];
      }
      const entry = {
        date: String(body.boardEntry.date),
        name: String(body.boardEntry.name).slice(0, 24),
        total: Number(body.boardEntry.total) || 0,
        map: Number(body.boardEntry.map) || 0,
        timeline: Number(body.boardEntry.timeline) || 0,
        word: Number(body.boardEntry.word) || 0,
        ts: now
      };
      const idx = board.findIndex(
        (b) => b.date === entry.date && b.name.toLowerCase() === entry.name.toLowerCase()
      );
      if (idx >= 0) {
        if (entry.total >= board[idx].total) board[idx] = entry;
      } else {
        board.push(entry);
      }
      // Keep last 120 entries sorted newest + highest score
      board.sort((a, b) => (b.date.localeCompare(a.date)) || (b.total - a.total));
      board = board.slice(0, 120);
      props.setProperty(PROP_KEY_BOARD, JSON.stringify(board));
    }

    const updatedBoard = JSON.parse(props.getProperty(PROP_KEY_BOARD) || '[]');
    return _jsonResponse({ ok: true, updatedAt: now, leaderboard: updatedBoard });
  } catch (err) {
    return _jsonResponse({ ok: false, error: String(err) });
  }
}
