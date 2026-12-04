/* ==========================================================================
   Schwebende Stadionuhr (Always-on-Top Picture-in-Picture)
   --------------------------------------------------------------------------
   • Comet / Chrome / Edge / Arc: Interaktives Document Picture-in-Picture
     Fenster mit Live-Uhr, Stoppuhr (Start/Stop, Runde, Reset), Umschalter
     Kompakt ↔ Große Ziffern sowie Fokus-Wechsler (Beide / Uhr / Stoppuhr).
   • Safari (macOS & iOS): Live-Canvas-Stream im nativen Video-PiP inkl.
     Live-Umschaltung Kompakt ↔ Große Ziffern und Play/Pause → Start/Stop.
   • Fallback: Kompaktes interaktives Popup-Fenster.
   ========================================================================== */

(function initStadionuhrModule() {
  const PREF_MODE_KEY = 'board_stadionuhr_mode_v1';
  const PREF_FOCUS_KEY = 'board_stadionuhr_focus_v1';

  const state = {
    active: false,
    engine: null, // 'doc-pip' | 'video-pip' | 'popup'
    mode: loadPref(PREF_MODE_KEY, 'compact', ['compact', 'stadium']),
    focus: loadPref(PREF_FOCUS_KEY, 'both', ['both', 'clock', 'chrono']),
    pipWin: null,
    pipDoc: null,
    pipEls: null,
    pipRafId: null,
    pipIntervalId: null,
    canvas: null,
    ctx: null,
    video: null,
    stream: null,
    canvasTimerId: null,
    primeTimerId: null,
    pauseDebounceId: null,
    closingVideoPip: false,
    docPipDisabled: false,
    macBridgeOnline: false,
    macAppVisible: false,
    macPollTimer: null,
    macFailCount: 0
  };

  const MAC_SYNC_BASE = 'http://localhost:47821';

  function loadPref(key, fallback, allowed) {
    try {
      const val = localStorage.getItem(key);
      if (val && allowed.includes(val)) return val;
    } catch (e) {}
    return fallback;
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREF_MODE_KEY, state.mode);
      localStorage.setItem(PREF_FOCUS_KEY, state.focus);
    } catch (e) {}
  }

  function getISOWeekLocal(date) {
    if (typeof window.getISOWeek === 'function') return window.getISOWeek(date);
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  }

  function getTzLabel(date) {
    try {
      const parts = new Intl.DateTimeFormat('de-DE', { timeZoneName: 'short' }).formatToParts(date);
      const tz = parts.find((p) => p.type === 'timeZoneName')?.value || 'MEZ';
      return tz.replace('CET', 'MEZ').replace('CEST', 'MESZ');
    } catch (e) {
      return 'MEZ';
    }
  }

  function getClockSnapshot() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const dateLong = now.toLocaleDateString('de-DE', {
      weekday: 'long',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    const dateShort = now.toLocaleDateString('de-DE', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    const kw = `KW ${getISOWeekLocal(now)}`;
    const tz = getTzLabel(now);
    const chrono = window.BoardChrono
      ? window.BoardChrono.getState()
      : { running: false, elapsedMs: 0, lapMs: 0, laps: [], formatted: '00:00.00', formattedShort: '00:00.0', lapFormatted: '00:00.00' };
    return { now, hh, mm, ss, hm: `${hh}:${mm}`, sec: `:${ss}`, dateLong, dateShort, kw, tz, chrono };
  }

  function isMacDesktop() {
    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return !isIOS && (/Macintosh|Mac OS X/i.test(ua) || navigator.platform === 'MacIntel');
  }

  function buildMacSyncPayload() {
    const payload = {
      mode: state.mode,
      focus: state.focus
    };
    if (window.BoardChrono) {
      const c = window.BoardChrono.getState();
      payload.running = !!c.running;
      payload.elapsed = Math.round(c.elapsed || 0);
      payload.startEpoch = Math.round(c.startEpoch || 0);
      payload.lastLapTotal = Math.round(c.lastLapTotal || 0);
      payload.laps = Array.isArray(c.laps) ? c.laps : [];
      payload.updatedAt = Number(c.updatedAt || 0);
    }
    return payload;
  }

  function buildMacStadionuhrUrl() {
    const p = buildMacSyncPayload();
    const params = new URLSearchParams();
    params.set('mode', p.mode);
    params.set('focus', p.focus);
    if (typeof p.running === 'boolean') {
      params.set('running', p.running ? '1' : '0');
      params.set('elapsed', String(p.elapsed));
      params.set('startEpoch', String(p.startEpoch));
      params.set('lastLapTotal', String(p.lastLapTotal));
      if (p.updatedAt > 0) params.set('updatedAt', String(p.updatedAt));
      if (Array.isArray(p.laps) && p.laps.length > 0) {
        try {
          const json = JSON.stringify(p.laps);
          const b64 = btoa(unescape(encodeURIComponent(json)));
          params.set('laps', b64);
        } catch (e) {}
      }
    }
    return `stadionuhr://open?${params.toString()}`;
  }

  function applyMacBridgeSnapshot(data) {
    if (!data || typeof data !== 'object') return;
    state.macBridgeOnline = true;
    state.macFailCount = 0;
    const prevVisible = state.macAppVisible;
    state.macAppVisible = !!data.visible;
    if (typeof data.running === 'boolean' && window.BoardChrono?.applyExternalState) {
      window.BoardChrono.applyExternalState(data);
    }
    if (prevVisible !== state.macAppVisible) {
      syncMainUi();
    }
    ensureMacSyncPolling();
  }

  async function pushStateToMacApp(endpoint = '/state') {
    if (!isMacDesktop()) return false;
    try {
      const res = await fetch(`${MAC_SYNC_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(buildMacSyncPayload()),
        cache: 'no-store'
      });
      if (!res.ok) return false;
      const data = await res.json();
      applyMacBridgeSnapshot(data);
      return true;
    } catch (e) {
      return false;
    }
  }

  async function pollMacAppOnce() {
    if (!isMacDesktop()) return false;
    try {
      const res = await fetch(`${MAC_SYNC_BASE}/state`, { cache: 'no-store' });
      if (!res.ok) throw new Error('status ' + res.status);
      const data = await res.json();
      applyMacBridgeSnapshot(data);
      return true;
    } catch (e) {
      state.macFailCount += 1;
      if (state.macFailCount >= 3) {
        const wasVisible = state.macAppVisible;
        state.macBridgeOnline = false;
        state.macAppVisible = false;
        stopMacSyncPolling();
        if (wasVisible) syncMainUi();
      }
      return false;
    }
  }

  function ensureMacSyncPolling() {
    if (state.macPollTimer || !isMacDesktop()) return;
    state.macPollTimer = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      pollMacAppOnce();
    }, 650);
  }

  function stopMacSyncPolling() {
    if (state.macPollTimer) {
      clearInterval(state.macPollTimer);
      state.macPollTimer = null;
    }
  }

  async function launchMacStadionuhrApp() {
    /* Fast path: if Stadionuhr.app is already running, open via localhost (instant, no browser prompt!) */
    const openedLive = await pushStateToMacApp('/open');
    if (openedLive) {
      toast('Stadionuhr aktiv · 2-Wege-Sync mit Board');
      return;
    }

    /* Cold start: launch ~/Applications/Stadionuhr.app via stadionuhr:// URL scheme */
    const url = buildMacStadionuhrUrl();
    const a = document.createElement('a');
    a.href = url;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 200);
    toast('Stadionuhr-App gestartet · schwebt unabhängig vom Board');

    /* Lock into 2-way sync right after cold launch */
    setTimeout(() => pollMacAppOnce(), 800);
    setTimeout(() => pollMacAppOnce(), 1800);
  }

  async function closeMacStadionuhrApp() {
    const ok = await pushStateToMacApp('/close');
    if (ok) {
      state.macAppVisible = false;
      syncMainUi();
      toast('Stadionuhr ausgeblendet');
    }
  }

  function toast(msg) {
    if (typeof window.showToast === 'function') window.showToast(msg);
  }

  function focusLabel(focus) {
    if (focus === 'clock') return 'Nur Uhr';
    if (focus === 'chrono') return 'Nur Stopp';
    return 'Beide';
  }

  function nextFocus(current) {
    if (current === 'both') return 'clock';
    if (current === 'clock') return 'chrono';
    return 'both';
  }

  /* ------------------------------------------------------------------------
     Sync Main Board UI Buttons & Safari Live Control Bar
     ------------------------------------------------------------------------ */
  function syncMainUi() {
    const clockBtn = document.getElementById('clock-pip-btn');
    const modalBtn = document.getElementById('chrono-pip-btn');
    const modalLabel = document.getElementById('chrono-pip-label');
    const modalSizeBtn = document.getElementById('chrono-pip-size-btn');
    const safariBar = document.getElementById('stadion-safari-bar');

    const isFloatingNow = state.active || state.macAppVisible;

    if (clockBtn) {
      clockBtn.classList.toggle('is-active', isFloatingNow);
      clockBtn.setAttribute('aria-pressed', isFloatingNow ? 'true' : 'false');
      clockBtn.title = isFloatingNow
        ? 'Schwebende Stadionuhr schließen / ausblenden'
        : 'Als schwebende Stadionuhr lösen (Always on Top)';
    }

    if (modalBtn) {
      modalBtn.classList.toggle('is-active', isFloatingNow);
      modalBtn.setAttribute('aria-pressed', isFloatingNow ? 'true' : 'false');
    }
    if (modalLabel) {
      modalLabel.textContent = isFloatingNow ? 'Schwebt' : 'Stadionuhr';
    }

    if (modalSizeBtn) {
      const isStadium = state.mode === 'stadium';
      modalSizeBtn.classList.toggle('is-stadium', isStadium);
      modalSizeBtn.textContent = isStadium ? 'Große Ziffern' : 'Kompakt';
      modalSizeBtn.title = isStadium
        ? 'Aktuell: Große Ziffern (klicken für Kompakt)'
        : 'Aktuell: Kompakt (klicken für Große Ziffern)';
    }

    if (safariBar) {
      const showSafariControls = state.active && state.engine === 'video-pip';
      safariBar.hidden = !showSafariControls;
      if (showSafariControls) {
        const snap = getClockSnapshot();
        const sizeBtn = document.getElementById('stadion-bar-size');
        const focusBtn = document.getElementById('stadion-bar-focus');
        const runBtn = document.getElementById('stadion-bar-run');
        const lapBtn = document.getElementById('stadion-bar-lap');
        if (sizeBtn) sizeBtn.textContent = state.mode === 'stadium' ? 'Kompakt' : 'Große Ziffern';
        if (focusBtn) {
          focusBtn.hidden = state.mode !== 'stadium';
          focusBtn.textContent = `Fokus: ${focusLabel(state.focus)}`;
        }
        if (runBtn) {
          runBtn.textContent = snap.chrono.running ? 'Stop' : (snap.chrono.elapsedMs > 0 ? 'Weiter' : 'Start');
          runBtn.classList.toggle('is-running', snap.chrono.running);
        }
        if (lapBtn) {
          lapBtn.textContent = snap.chrono.running ? 'Runde' : 'Reset';
          lapBtn.disabled = !snap.chrono.running && snap.chrono.elapsedMs === 0 && snap.chrono.laps.length === 0;
        }
      }
    }
  }

  function setMode(mode) {
    state.mode = mode === 'stadium' ? 'stadium' : 'compact';
    savePrefs();
    applyModeToActiveWindow(true);
    syncMainUi();
  }

  function toggleMode() {
    setMode(state.mode === 'stadium' ? 'compact' : 'stadium');
  }

  function cycleFocus() {
    state.focus = nextFocus(state.focus);
    if (state.mode !== 'stadium') state.mode = 'stadium';
    savePrefs();
    applyModeToActiveWindow(false);
    syncMainUi();
  }

  function applyModeToActiveWindow(shouldResize) {
    if (!state.active) return;

    if ((state.engine === 'doc-pip' || state.engine === 'popup') && state.pipWin && !state.pipWin.closed) {
      const root = state.pipEls?.root;
      if (root) {
        root.dataset.mode = state.mode;
        root.dataset.focus = state.focus;
      }
      if (shouldResize) {
        const targetW = state.mode === 'stadium' ? 540 : 486;
        const targetH = state.mode === 'stadium' ? 316 : 162;
        try {
          state.pipWin.resizeTo(targetW, targetH);
        } catch (e) {}
      }
      renderDomPipFrame();
    } else if (state.engine === 'video-pip') {
      drawCanvasFrame();
    }
  }

  /* ------------------------------------------------------------------------
     Interactive Document PiP & Popup Window Styles + Markup
     ------------------------------------------------------------------------ */
  function getPipStyles() {
    return `
      *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
      :root {
        --bg-1: #faf9f5;
        --bg-2: #f1efe8;
        --panel: #ffffff;
        --panel-border: #e2dfd5;
        --stone: #e7e5dd;
        --stone-border: #d4d1c5;
        --clock-red: #dc2626;
        --sec-green: #16a34a;
        --silver-border: #94a3b8;
        --silver-digits: #475569;
        --text: #18181b;
        --muted: #71717a;
        --font-display: 'Outfit', -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif;
        --font-mono: 'JetBrains Mono', ui-monospace, 'SF Mono', Menlo, monospace;
        --font-sans: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      }
      html, body {
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: linear-gradient(180deg, var(--bg-1) 0%, var(--bg-2) 100%);
        color: var(--text);
        font-family: var(--font-sans);
        -webkit-font-smoothing: antialiased;
        user-select: none;
      }
      .stadion-root {
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 10px 14px 11px;
        gap: 8px;
      }
      .stadion-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        min-height: 26px;
        flex-shrink: 0;
        position: relative;
        z-index: 2;
      }
      .stadion-meta {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        overflow: hidden;
      }
      .stadion-led {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        background: #d6d3c8;
        flex-shrink: 0;
        transition: all 0.2s ease;
      }
      .stadion-root.is-running .stadion-led {
        background: linear-gradient(180deg, #ffffff 0%, #cbd5e1 55%, #94a3b8 100%);
        border: 1px solid #64748b;
        box-shadow: 0 0 8px rgba(148, 163, 184, 0.85);
      }
      .stadion-root.is-paused .stadion-led {
        background: #a8a29e;
      }
      .stadion-date {
        font-size: 0.78rem;
        font-weight: 600;
        color: #3f3f46;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .stadion-badge {
        display: inline-flex;
        align-items: center;
        padding: 1.5px 7px;
        border-radius: 999px;
        font-family: var(--font-mono);
        font-size: 0.66rem;
        font-weight: 600;
        color: #3f3f46;
        border: 1px solid var(--stone-border);
        background: var(--stone);
        white-space: nowrap;
        flex-shrink: 0;
      }
      .stadion-clock-mini {
        display: none;
        font-family: var(--font-mono);
        font-size: 0.78rem;
        font-weight: 700;
        color: var(--clock-red);
        padding: 2px 8px;
        border-radius: 999px;
        background: #ffffff;
        border: 1px solid var(--stone-border);
        font-variant-numeric: tabular-nums;
      }
      .stadion-top-actions {
        display: flex;
        align-items: center;
        gap: 5px;
        flex-shrink: 0;
      }
      .top-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 3.5px 9px;
        border-radius: 999px;
        border: 1px solid var(--stone-border);
        background: var(--stone);
        color: #27272a;
        font-family: var(--font-sans);
        font-size: 0.69rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
        white-space: nowrap;
      }
      .top-btn:hover {
        background: #e2e8f0;
        border-color: var(--silver-border);
        color: #18181b;
      }
      .top-btn.is-active {
        background: linear-gradient(180deg, #eef1f5 0%, #d8dee7 100%);
        border-color: var(--silver-border);
        color: #18181b;
      }
      .top-btn svg {
        width: 12px;
        height: 12px;
        flex-shrink: 0;
      }

      /* ---- COMPACT MODE ---- */
      .stadion-main {
        flex: 1 1 0;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-height: 0;
        overflow: hidden;
      }
      .clock-panel {
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 6px 14px;
        border-radius: 13px;
        background: var(--panel);
        border: 1px solid var(--panel-border);
        min-width: 0;
        min-height: 0;
        overflow: hidden;
      }
      .clock-readout {
        display: inline-flex;
        align-items: baseline;
        justify-content: center;
        gap: 4px;
      }
      .clock-hm {
        font-family: var(--font-display);
        font-size: clamp(2.1rem, 8.5vw, 3.2rem);
        font-weight: 800;
        letter-spacing: -0.03em;
        line-height: 0.96;
        color: var(--clock-red);
        font-variant-numeric: tabular-nums;
      }
      .clock-sec {
        font-family: var(--font-mono);
        font-size: clamp(1rem, 3.6vw, 1.45rem);
        font-weight: 700;
        color: var(--sec-green);
        font-variant-numeric: tabular-nums;
      }
      .chrono-panel {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: stretch;
        justify-content: center;
        gap: 7px;
        padding: 8px 11px;
        border-radius: 13px;
        background: var(--panel);
        border: 1px solid var(--panel-border);
        min-width: 0;
      }
      .stadion-root.is-running .chrono-panel {
        background:
          repeating-linear-gradient(90deg, rgba(255,255,255,0.22) 0px, rgba(255,255,255,0.22) 1px, transparent 1px, transparent 5px),
          linear-gradient(180deg, #eef1f5 0%, #d8dee7 52%, #e6ebf1 100%);
        border: 1.5px solid var(--silver-border);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9);
      }
      .stadion-root.is-paused .chrono-panel {
        background: #f5f5f4;
        border-color: #a8a29e;
      }
      .chrono-readout-row {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
      }
      .chrono-tag {
        font-family: var(--font-mono);
        font-size: 0.65rem;
        font-weight: 700;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        color: var(--muted);
      }
      .stadion-root.is-running .chrono-tag { color: #475569; }
      .chrono-digits {
        font-family: var(--font-mono);
        font-size: clamp(1.25rem, 4.6vw, 1.85rem);
        font-weight: 700;
        color: #3f3f46;
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.02em;
        line-height: 1.05;
      }
      .stadion-root.is-running .chrono-digits {
        color: var(--silver-digits);
        text-shadow: 0 1px 0 rgba(255, 255, 255, 0.85);
      }
      .chrono-lap-line {
        font-family: var(--font-mono);
        font-size: 0.68rem;
        color: #475569;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .chrono-lap-line[hidden] { display: none; }
      .chrono-controls {
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .ctrl-btn {
        flex: 1;
        padding: 6px 10px;
        border-radius: 9px;
        border: 1px solid var(--stone-border);
        background: var(--stone);
        color: #27272a;
        font-family: var(--font-sans);
        font-size: 0.74rem;
        font-weight: 700;
        cursor: pointer;
        transition: transform 0.12s ease, background 0.15s ease, border-color 0.15s ease, opacity 0.15s ease;
        white-space: nowrap;
      }
      .ctrl-btn:active:not(:disabled) { transform: scale(0.96); }
      .ctrl-btn:disabled { opacity: 0.4; cursor: not-allowed; }
      .ctrl-btn-primary {
        background: linear-gradient(180deg, #e2e8f0 0%, #cbd5e1 55%, #b6c2d1 100%);
        border-color: var(--silver-border);
        color: #18181b;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85);
      }
      .ctrl-btn-primary:hover { filter: brightness(0.97); }
      .ctrl-btn-primary.is-stop {
        background: linear-gradient(180deg, #3f3f46 0%, #18181b 100%);
        border-color: #52525b;
        color: #faf9f5;
        box-shadow: none;
      }
      .ctrl-btn-secondary:hover:not(:disabled) {
        background: #dcdad0;
        border-color: #b8b5a7;
      }

      /* ---- STADIUM MODE (GROSSE ZIFFERN) ---- */
      .stadion-root[data-mode="compact"] #pip-focus-btn { display: none; }

      .stadion-root[data-mode="stadium"] {
        padding: 10px 14px 12px;
        gap: 8px;
      }
      .stadion-root[data-mode="stadium"] .stadion-main {
        flex-direction: column;
        align-items: stretch;
        justify-content: flex-start;
        gap: 8px;
        min-height: 0;
        overflow: hidden;
      }
      .stadion-root[data-mode="stadium"] .clock-panel {
        flex: 1.05 1 0;
        min-height: 0;
        overflow: hidden;
        align-items: center;
        justify-content: center;
        padding: 6px 14px;
        border-radius: 15px;
        background: #ffffff;
      }
      .stadion-root[data-mode="stadium"] .clock-hm {
        font-size: clamp(1.75rem, min(14.5vw, 22vh), 9rem);
        letter-spacing: -0.035em;
        line-height: 0.94;
      }
      .stadion-root[data-mode="stadium"] .clock-sec {
        font-size: clamp(0.95rem, min(6.5vw, 10vh), 4rem);
      }
      .stadion-root[data-mode="stadium"] .chrono-panel {
        flex: 1 1 0;
        min-height: 0;
        overflow: hidden;
        padding: 8px 14px 10px;
        border-radius: 15px;
        gap: 6px;
        justify-content: center;
      }
      .stadion-root[data-mode="stadium"] .chrono-readout-row {
        justify-content: center;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        min-height: 0;
      }
      .stadion-root[data-mode="stadium"] .chrono-digits {
        font-size: clamp(1.3rem, min(9.5vw, 13.5vh), 5.6rem);
        letter-spacing: -0.02em;
        line-height: 1;
      }
      .stadion-root[data-mode="stadium"] .chrono-controls {
        gap: 8px;
        flex-shrink: 0;
      }
      .stadion-root[data-mode="stadium"] .ctrl-btn {
        padding: 7px 12px;
        font-size: 0.82rem;
        border-radius: 11px;
      }

      /* Stadium Focus: NUR UHR */
      .stadion-root[data-mode="stadium"][data-focus="clock"] .clock-panel {
        flex: 1 1 0;
        min-height: 0;
      }
      .stadion-root[data-mode="stadium"][data-focus="clock"] .clock-hm {
        font-size: clamp(2.8rem, min(20vw, 38vh), 12.5rem);
      }
      .stadion-root[data-mode="stadium"][data-focus="clock"] .clock-sec {
        font-size: clamp(1.4rem, min(9vw, 17vh), 5.6rem);
      }
      .stadion-root[data-mode="stadium"][data-focus="clock"] .chrono-panel {
        flex: 0 0 auto;
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
        padding: 7px 12px;
        border-radius: 13px;
      }
      .stadion-root[data-mode="stadium"][data-focus="clock"] .chrono-readout-row {
        flex-direction: row;
        align-items: baseline;
        gap: 8px;
      }
      .stadion-root[data-mode="stadium"][data-focus="clock"] .chrono-digits {
        font-size: 1.15rem;
      }
      .stadion-root[data-mode="stadium"][data-focus="clock"] .chrono-lap-line {
        display: none;
      }
      .stadion-root[data-mode="stadium"][data-focus="clock"] .chrono-controls {
        flex-shrink: 0;
      }
      .stadion-root[data-mode="stadium"][data-focus="clock"] .ctrl-btn {
        flex: 0 0 auto;
        padding: 5px 10px;
        font-size: 0.74rem;
      }

      /* Stadium Focus: NUR STOPPUHR */
      .stadion-root[data-mode="stadium"][data-focus="chrono"] .clock-panel {
        display: none;
      }
      .stadion-root[data-mode="stadium"][data-focus="chrono"] .stadion-clock-mini {
        display: inline-flex;
      }
      .stadion-root[data-mode="stadium"][data-focus="chrono"] .chrono-panel {
        flex: 1 1 0;
        min-height: 0;
        justify-content: space-between;
        padding: 12px 16px;
      }
      .stadion-root[data-mode="stadium"][data-focus="chrono"] .chrono-readout-row {
        flex: 1 1 0;
        min-height: 0;
        justify-content: center;
      }
      .stadion-root[data-mode="stadium"][data-focus="chrono"] .chrono-digits {
        font-size: clamp(2.4rem, min(16vw, 30vh), 9.5rem);
      }
    `;
  }

  function buildDomPipContent(targetWin) {
    const doc = targetWin.document;
    doc.title = 'Stadionuhr · Board';

    // Load matching display & mono fonts with graceful system fallbacks
    const fontLink = doc.createElement('link');
    fontLink.rel = 'stylesheet';
    fontLink.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@500;600;700&family=JetBrains+Mono:wght@500;700&family=Outfit:wght@700;800&display=swap';
    doc.head.appendChild(fontLink);

    const styleEl = doc.createElement('style');
    styleEl.textContent = getPipStyles();
    doc.head.appendChild(styleEl);

    doc.body.innerHTML = `
      <div class="stadion-root" id="stadion-root" data-mode="${state.mode}" data-focus="${state.focus}">
        <div class="stadion-top">
          <div class="stadion-meta">
            <span class="stadion-led" id="pip-led"></span>
            <span class="stadion-date" id="pip-date">–</span>
            <span class="stadion-badge" id="pip-kw">KW –</span>
            <span class="stadion-badge" id="pip-tz">MEZ</span>
            <span class="stadion-clock-mini" id="pip-clock-mini">00:00:00</span>
          </div>
          <div class="stadion-top-actions">
            ${isMacDesktop() ? '<button type="button" class="top-btn" id="pip-mac-btn" title="In native macOS Stadionuhr-App übergeben (schwebt auch über Vollbild & ohne Browser)">Mac-App</button>' : ''}
            <button type="button" class="top-btn" id="pip-focus-btn" title="Anzeige-Fokus wechseln (F)">Beide</button>
            <button type="button" class="top-btn" id="pip-size-btn" title="Zwischen Kompakt & Großen Ziffern umschalten (G)">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
              <span id="pip-size-label">Groß</span>
            </button>
          </div>
        </div>

        <div class="stadion-main">
          <div class="clock-panel" id="pip-clock-panel">
            <div class="clock-readout">
              <span class="clock-hm" id="pip-hm">00:00</span>
              <span class="clock-sec" id="pip-sec">:00</span>
            </div>
          </div>

          <div class="chrono-panel" id="pip-chrono-panel">
            <div class="chrono-readout-row">
              <span class="chrono-tag" id="pip-chrono-tag">Stoppuhr</span>
              <span class="chrono-digits" id="pip-chrono-digits">00:00.00</span>
            </div>
            <div class="chrono-lap-line" id="pip-lap-line" hidden>
              <span id="pip-lap-label">Runde 1</span>
              <span id="pip-lap-time">00:00.00</span>
            </div>
            <div class="chrono-controls">
              <button type="button" class="ctrl-btn ctrl-btn-primary" id="pip-run-btn">Start</button>
              <button type="button" class="ctrl-btn ctrl-btn-secondary" id="pip-lap-btn" disabled>Runde</button>
              <button type="button" class="ctrl-btn ctrl-btn-secondary" id="pip-reset-btn" disabled>Reset</button>
            </div>
          </div>
        </div>
      </div>
    `;

    state.pipDoc = doc;
    state.pipEls = {
      root: doc.getElementById('stadion-root'),
      date: doc.getElementById('pip-date'),
      kw: doc.getElementById('pip-kw'),
      tz: doc.getElementById('pip-tz'),
      clockMini: doc.getElementById('pip-clock-mini'),
      hm: doc.getElementById('pip-hm'),
      sec: doc.getElementById('pip-sec'),
      chronoTag: doc.getElementById('pip-chrono-tag'),
      chronoDigits: doc.getElementById('pip-chrono-digits'),
      lapLine: doc.getElementById('pip-lap-line'),
      lapLabel: doc.getElementById('pip-lap-label'),
      lapTime: doc.getElementById('pip-lap-time'),
      runBtn: doc.getElementById('pip-run-btn'),
      lapBtn: doc.getElementById('pip-lap-btn'),
      resetBtn: doc.getElementById('pip-reset-btn'),
      sizeBtn: doc.getElementById('pip-size-btn'),
      sizeLabel: doc.getElementById('pip-size-label'),
      focusBtn: doc.getElementById('pip-focus-btn')
    };

    state.pipEls.runBtn.addEventListener('click', () => window.BoardChrono?.toggleRun());
    state.pipEls.lapBtn.addEventListener('click', () => window.BoardChrono?.recordLap());
    state.pipEls.resetBtn.addEventListener('click', () => window.BoardChrono?.reset());
    state.pipEls.sizeBtn.addEventListener('click', () => toggleMode());
    state.pipEls.focusBtn.addEventListener('click', () => cycleFocus());
    doc.getElementById('pip-mac-btn')?.addEventListener('click', () => {
      launchMacStadionuhrApp();
      closeStadionuhr();
    });

    targetWin.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        window.BoardChrono?.toggleRun();
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        window.BoardChrono?.recordLap();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        window.BoardChrono?.reset();
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        toggleMode();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        cycleFocus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeStadionuhr();
      }
    });
  }

  function renderDomPipFrame() {
    if (!state.pipEls || !state.pipWin || state.pipWin.closed) return;
    const els = state.pipEls;
    const snap = getClockSnapshot();
    const { chrono } = snap;
    const isStadium = state.mode === 'stadium';

    els.root.dataset.mode = state.mode;
    els.root.dataset.focus = state.focus;
    els.root.classList.toggle('is-running', chrono.running);
    els.root.classList.toggle('is-paused', !chrono.running && chrono.elapsedMs > 0);

    els.date.textContent = isStadium ? snap.dateLong : snap.dateShort;
    els.kw.textContent = snap.kw;
    els.tz.textContent = snap.tz;
    els.clockMini.textContent = `${snap.hm}${snap.sec}`;
    els.hm.textContent = snap.hm;
    els.sec.textContent = snap.sec;

    els.chronoDigits.textContent = chrono.formatted;
    if (chrono.running) {
      els.chronoTag.textContent = chrono.laps.length > 0 ? `Läuft · R${chrono.laps.length + 1}` : 'Stoppuhr läuft';
    } else if (chrono.elapsedMs > 0) {
      els.chronoTag.textContent = 'Pausiert';
    } else {
      els.chronoTag.textContent = 'Stoppuhr';
    }

    const showLapRow = chrono.laps.length > 0 || (isStadium && (chrono.running || chrono.elapsedMs > 0));
    els.lapLine.hidden = !showLapRow;
    if (showLapRow) {
      if (chrono.running) {
        els.lapLabel.textContent = `Runde ${chrono.laps.length + 1}`;
        els.lapTime.textContent = chrono.lapFormatted;
      } else if (chrono.laps.length > 0) {
        const last = chrono.laps[chrono.laps.length - 1];
        els.lapLabel.textContent = `Letzte #${last.num}`;
        els.lapTime.textContent = window.BoardChrono ? window.BoardChrono.format(last.split) : '00:00.00';
      } else {
        els.lapLabel.textContent = 'Runde 1';
        els.lapTime.textContent = chrono.lapFormatted;
      }
    }

    els.runBtn.textContent = chrono.running ? 'Stop' : (chrono.elapsedMs > 0 ? 'Weiter' : 'Start');
    els.runBtn.classList.toggle('is-stop', chrono.running);
    els.lapBtn.disabled = !chrono.running;
    els.resetBtn.disabled = chrono.running || (chrono.elapsedMs === 0 && chrono.laps.length === 0);

    els.sizeLabel.textContent = isStadium ? 'Kompakt' : 'Groß';
    els.sizeBtn.classList.toggle('is-active', isStadium);
    els.focusBtn.textContent = focusLabel(state.focus);
  }

  function startDomPipTicker() {
    stopDomPipTicker();
    const tick = () => {
      if (!state.active || !state.pipWin || state.pipWin.closed) return;
      renderDomPipFrame();
      const snap = getClockSnapshot();
      if (snap.chrono.running) {
        state.pipRafId = state.pipWin.requestAnimationFrame(tick);
      } else {
        state.pipRafId = null;
      }
    };

    renderDomPipFrame();
    if (window.BoardChrono?.getState().running && state.pipWin) {
      state.pipRafId = state.pipWin.requestAnimationFrame(tick);
    }
    state.pipIntervalId = setInterval(() => {
      if (!state.active || !state.pipWin || state.pipWin.closed) {
        cleanupState();
        return;
      }
      renderDomPipFrame();
      if (window.BoardChrono?.getState().running && !state.pipRafId) {
        state.pipRafId = state.pipWin.requestAnimationFrame(tick);
      }
    }, 200);
  }

  function stopDomPipTicker() {
    if (state.pipRafId && state.pipWin && !state.pipWin.closed) {
      try { state.pipWin.cancelAnimationFrame(state.pipRafId); } catch (e) {}
    }
    state.pipRafId = null;
    if (state.pipIntervalId) {
      clearInterval(state.pipIntervalId);
      state.pipIntervalId = null;
    }
  }

  function setupDocumentPipWindow(pipWin) {
    state.active = true;
    state.engine = 'doc-pip';
    state.pipWin = pipWin;

    buildDomPipContent(pipWin);
    startDomPipTicker();
    syncMainUi();

    pipWin.addEventListener('pagehide', () => {
      cleanupState();
    }, { once: true });

    toast('Stadionuhr gelöst — schwebt über allen Fenstern');
  }

  function openDocumentPipSync() {
    const width = state.mode === 'stadium' ? 540 : 486;
    const height = state.mode === 'stadium' ? 316 : 162;

    /* Call requestWindow synchronously inside click handler to preserve user activation */
    return window.documentPictureInPicture
      .requestWindow({ width, height })
      .then((pipWin) => {
        setupDocumentPipWindow(pipWin);
        return true;
      });
  }

  /* ------------------------------------------------------------------------
     Safari (macOS & iOS): Live Canvas → Video Picture-in-Picture
     ------------------------------------------------------------------------ */
  function drawRoundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawPill(ctx, x, y, text, opts = {}) {
    const {
      font = '600 22px "JetBrains Mono", ui-monospace, Menlo, monospace',
      bg = 'rgba(59, 130, 246, 0.14)',
      border = 'rgba(96, 150, 220, 0.34)',
      color = '#93c5fd',
      padX = 16,
      h = 38
    } = opts;
    ctx.save();
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
    drawRoundRect(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w / 2, y + h / 2 + 1);
    ctx.restore();
    return w;
  }

  function drawCanvasFrame() {
    if (!state.canvas || !state.ctx) return;
    const ctx = state.ctx;
    const W = state.canvas.width;
    const H = state.canvas.height;
    const snap = getClockSnapshot();
    const { chrono } = snap;
    const isStadium = state.mode === 'stadium';

    /* Braun / Dieter Rams Studio Background (Alabaster Off-White) */
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#faf9f5');
    bgGrad.addColorStop(1, '#f1efe8');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    /* Outer studio bezel */
    drawRoundRect(ctx, 14, 14, W - 28, H - 28, 28);
    ctx.strokeStyle = chrono.running ? '#94a3b8' : '#d6d3c8';
    ctx.lineWidth = 3;
    ctx.stroke();

    /* Helper for Brushed Light Silver Stopwatch Fill */
    const fillSilverPanel = (x, y, w, h, r) => {
      drawRoundRect(ctx, x, y, w, h, r);
      if (chrono.running) {
        const sg = ctx.createLinearGradient(0, y, 0, y + h);
        sg.addColorStop(0, '#eef1f5');
        sg.addColorStop(0.52, '#d8dee7');
        sg.addColorStop(1, '#e6ebf1');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        ctx.fillStyle = chrono.elapsedMs > 0 ? '#f5f5f4' : '#ffffff';
        ctx.fill();
        ctx.strokeStyle = chrono.elapsedMs > 0 ? '#a8a29e' : '#e2dfd5';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    };

    /* Top Status Bar */
    const topY = 44;
    ctx.save();
    ctx.beginPath();
    ctx.arc(46, topY + 14, 8, 0, Math.PI * 2);
    ctx.fillStyle = chrono.running ? '#cbd5e1' : (chrono.elapsedMs > 0 ? '#a8a29e' : '#d6d3c8');
    ctx.fill();
    if (chrono.running) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = '#3f3f46';
    ctx.font = '700 26px "Inter", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(snap.dateLong, 66, topY + 15);

    /* Right badges: KW + MEZ */
    let rightX = W - 36;
    ctx.font = '600 21px "JetBrains Mono", ui-monospace, Menlo, monospace';
    const tzW = Math.ceil(ctx.measureText(snap.tz).width) + 30;
    rightX -= tzW;
    drawPill(ctx, rightX, topY - 4, snap.tz, { padX: 15, h: 36, bg: '#e7e5dd', border: '#d4d1c5', color: '#3f3f46' });

    const kwW = Math.ceil(ctx.measureText(snap.kw).width) + 30;
    rightX -= kwW + 10;
    drawPill(ctx, rightX, topY - 4, snap.kw, { padX: 15, h: 36, bg: '#e7e5dd', border: '#d4d1c5', color: '#3f3f46' });

    /* Subtle divider */
    ctx.strokeStyle = '#e2dfd5';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(36, 94);
    ctx.lineTo(W - 36, 94);
    ctx.stroke();

    if (!isStadium) {
      /* COMPACT CANVAS VIEW: White Clock (Red/Green) + Brushed Light Silver Stopwatch */
      drawRoundRect(ctx, 36, 118, W - 72, 186, 22);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#e2dfd5';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.font = '800 132px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif';
      const hmW = ctx.measureText(snap.hm).width;
      ctx.font = '700 62px "JetBrains Mono", ui-monospace, Menlo, monospace';
      const secW = ctx.measureText(snap.sec).width;
      const startX = (W - (hmW + secW + 10)) / 2;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#dc2626';
      ctx.font = '800 132px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(snap.hm, startX, 254);

      ctx.fillStyle = '#16a34a';
      ctx.font = '700 62px "JetBrains Mono", ui-monospace, Menlo, monospace';
      ctx.fillText(snap.sec, startX + hmW + 10, 252);

      /* Stopwatch Bar */
      fillSilverPanel(36, 326, W - 72, 136, 22);

      ctx.fillStyle = chrono.running ? '#475569' : '#71717a';
      ctx.font = '700 22px "JetBrains Mono", ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const statusText = chrono.running
        ? `STOPPUHR LÄUFT · RUNDE ${chrono.laps.length + 1}`
        : (chrono.elapsedMs > 0 ? 'STOPPUHR PAUSIERT' : 'STOPPUHR BEREIT');
      ctx.fillText(statusText, 64, 362);

      ctx.fillStyle = chrono.running ? '#475569' : '#3f3f46';
      ctx.font = '700 66px "JetBrains Mono", ui-monospace, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(chrono.formatted, 62, 422);

      if (chrono.laps.length > 0) {
        const last = chrono.laps[chrono.laps.length - 1];
        ctx.textAlign = 'right';
        ctx.fillStyle = '#475569';
        ctx.font = '600 24px "JetBrains Mono", ui-monospace, Menlo, monospace';
        ctx.fillText(`Letzte #${last.num}: ${window.BoardChrono ? window.BoardChrono.format(last.split) : ''}`, W - 64, 422);
      }
    } else if (state.focus === 'clock') {
      /* STADIUM FOCUS: HUGE RED/GREEN CLOCK */
      drawRoundRect(ctx, 36, 114, W - 72, 282, 24);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#e2dfd5';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textBaseline = 'alphabetic';
      ctx.font = '800 218px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif';
      const hmW = ctx.measureText(snap.hm).width;
      ctx.font = '700 98px "JetBrains Mono", ui-monospace, Menlo, monospace';
      const secW = ctx.measureText(snap.sec).width;
      const startX = (W - (hmW + secW + 14)) / 2;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#dc2626';
      ctx.font = '800 218px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(snap.hm, startX, 326);

      ctx.fillStyle = '#16a34a';
      ctx.font = '700 98px "JetBrains Mono", ui-monospace, Menlo, monospace';
      ctx.fillText(snap.sec, startX + hmW + 14, 322);

      /* Slim Silver Stopwatch pill at bottom */
      const pillText = chrono.running
        ? `● STOPPUHR ${chrono.formatted}`
        : (chrono.elapsedMs > 0 ? `PAUSE ${chrono.formatted}` : `STOPPUHR ${chrono.formatted}`);
      ctx.font = '700 26px "JetBrains Mono", ui-monospace, Menlo, monospace';
      const pw = Math.ceil(ctx.measureText(pillText).width) + 44;
      drawPill(ctx, (W - pw) / 2, 416, pillText, {
        font: '700 26px "JetBrains Mono", ui-monospace, Menlo, monospace',
        bg: chrono.running ? '#dde3ec' : '#ffffff',
        border: chrono.running ? '#94a3b8' : '#d4d1c5',
        color: '#475569',
        padX: 22,
        h: 52
      });
    } else if (state.focus === 'chrono') {
      /* STADIUM FOCUS: HUGE BRUSHED LIGHT SILVER STOPWATCH */
      fillSilverPanel(36, 114, W - 72, 368, 24);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#475569';
      ctx.font = '700 25px "JetBrains Mono", ui-monospace, Menlo, monospace';
      const label = chrono.running
        ? `STOPPUHR LÄUFT · RUNDE ${chrono.laps.length + 1} · UHR ${snap.hm}${snap.sec}`
        : `STOPPUHR · UHR ${snap.hm}${snap.sec}`;
      ctx.fillText(label, W / 2, 160);

      const digSize = chrono.formatted.length > 8 ? 132 : 158;
      ctx.fillStyle = chrono.running ? '#475569' : '#3f3f46';
      ctx.font = `700 ${digSize}px "JetBrains Mono", ui-monospace, Menlo, monospace`;
      ctx.fillText(chrono.formatted, W / 2, 306);

      if (chrono.running || chrono.laps.length > 0) {
        const subText = chrono.running
          ? `Aktuelle Runde ${chrono.laps.length + 1}: ${chrono.lapFormatted}`
          : `Letzte Runde #${chrono.laps[chrono.laps.length - 1].num}: ${window.BoardChrono.format(chrono.laps[chrono.laps.length - 1].split)}`;
        ctx.fillStyle = '#475569';
        ctx.font = '600 26px "JetBrains Mono", ui-monospace, Menlo, monospace';
        ctx.fillText(subText, W / 2, 430);
      }
    } else {
      /* STADIUM BOTH: HUGE RED/GREEN CLOCK + HUGE BRUSHED SILVER STOPWATCH */
      drawRoundRect(ctx, 36, 112, W - 72, 184, 24);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#e2dfd5';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.textBaseline = 'alphabetic';
      ctx.font = '800 162px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif';
      const hmW = ctx.measureText(snap.hm).width;
      ctx.font = '700 74px "JetBrains Mono", ui-monospace, Menlo, monospace';
      const secW = ctx.measureText(snap.sec).width;
      const startX = (W - (hmW + secW + 12)) / 2;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#dc2626';
      ctx.font = '800 162px "Outfit", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(snap.hm, startX, 260);

      ctx.fillStyle = '#16a34a';
      ctx.font = '700 74px "JetBrains Mono", ui-monospace, Menlo, monospace';
      ctx.fillText(snap.sec, startX + hmW + 12, 256);

      /* Huge Brushed Silver Stopwatch panel */
      fillSilverPanel(36, 314, W - 72, 162, 24);

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = chrono.running ? '#475569' : '#71717a';
      ctx.font = '700 22px "JetBrains Mono", ui-monospace, Menlo, monospace';
      const subLabel = chrono.running
        ? `STOPPUHR LÄUFT · RUNDE ${chrono.laps.length + 1} (${chrono.lapFormatted})`
        : (chrono.elapsedMs > 0 ? 'STOPPUHR PAUSIERT' : 'STOPPUHR · PLAY/PAUSE = START/STOP');
      ctx.fillText(subLabel, W / 2, 348);

      ctx.fillStyle = chrono.running ? '#475569' : '#3f3f46';
      ctx.font = '700 94px "JetBrains Mono", ui-monospace, Menlo, monospace';
      ctx.fillText(chrono.formatted, W / 2, 424);
    }

    /* Subtle bottom hint */
    ctx.fillStyle = '#71717a';
    ctx.font = '500 17px "Inter", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('STADIONUHR · BRAUN STUDIO · PLAY/PAUSE = STOPPUHR', W / 2, H - 26);
  }

  function ensureCanvasVideoElements() {
    if (!state.canvas) {
      const canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 540;
      state.canvas = canvas;
      state.ctx = canvas.getContext('2d', { alpha: false });
    }
    if (!state.video) {
      const video = document.createElement('video');
      video.muted = true;
      video.autoplay = true;
      video.playsInline = true;
      video.disablePictureInPicture = false;
      video.setAttribute('muted', '');
      video.setAttribute('autoplay', '');
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.style.cssText = 'position:fixed;bottom:0;right:0;width:32px;height:18px;opacity:0.01;pointer-events:none;z-index:1;';
      document.body.appendChild(video);

      video.addEventListener('leavepictureinpicture', () => {
        state.closingVideoPip = true;
        if (state.pauseDebounceId) {
          clearTimeout(state.pauseDebounceId);
          state.pauseDebounceId = null;
        }
        cleanupState();
      });

      video.addEventListener('webkitpresentationmodechanged', () => {
        if (state.engine === 'video-pip' && video.webkitPresentationMode !== 'picture-in-picture') {
          state.closingVideoPip = true;
          if (state.pauseDebounceId) {
            clearTimeout(state.pauseDebounceId);
            state.pauseDebounceId = null;
          }
          cleanupState();
        }
      });

      /* Native PiP Play/Pause toggles stopwatch without freezing the live clock */
      video.addEventListener('pause', () => {
        if (!state.active || state.engine !== 'video-pip' || state.closingVideoPip) return;
        if (state.pauseDebounceId) clearTimeout(state.pauseDebounceId);
        state.pauseDebounceId = setTimeout(() => {
          state.pauseDebounceId = null;
          const stillInPip =
            document.pictureInPictureElement === video ||
            video.webkitPresentationMode === 'picture-in-picture';
          if (!state.active || state.engine !== 'video-pip' || !stillInPip) return;
          window.BoardChrono?.toggleRun();
          drawCanvasFrame();
          video.play().catch(() => {});
        }, 180);
      });

      state.video = video;
    }
  }

  function startCanvasTicker() {
    stopCanvasTicker();
    let lastDraw = 0;
    const step = () => {
      if (!state.active || state.engine !== 'video-pip') return;
      const now = Date.now();
      const running = !!window.BoardChrono?.getState().running;
      const minGap = running ? 50 : 250;
      if (now - lastDraw >= minGap) {
        drawCanvasFrame();
        lastDraw = now;
      }
    };
    drawCanvasFrame();
    state.canvasTimerId = setInterval(step, 50);
  }

  function stopCanvasTicker() {
    if (state.canvasTimerId) {
      clearInterval(state.canvasTimerId);
      state.canvasTimerId = null;
    }
  }

  function setupSafariMediaSession() {
    if (!('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: 'Stadionuhr · Board',
        artist: 'Uhr & Stoppuhr',
        album: 'vjbackhaus.de'
      });
      navigator.mediaSession.setActionHandler('play', () => {
        window.BoardChrono?.toggleRun();
        drawCanvasFrame();
        state.video?.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        window.BoardChrono?.toggleRun();
        drawCanvasFrame();
        state.video?.play().catch(() => {});
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        window.BoardChrono?.recordLap();
        drawCanvasFrame();
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        toggleMode();
      });
    } catch (e) {}
  }

  function stopPrimeTicker() {
    if (state.primeTimerId) {
      clearInterval(state.primeTimerId);
      state.primeTimerId = null;
    }
  }

  /* Pre-warm Canvas → MediaStream → <video> so Safari has videoWidth > 0 & readyState >= 2
     BEFORE the click handler runs (Safari requires requestPictureInPicture synchronously!). */
  function primeVideoPip() {
    ensureCanvasVideoElements();
    if (typeof state.canvas.captureStream !== 'function') return false;

    const liveTrack = state.stream && state.stream.getVideoTracks().some((t) => t.readyState === 'live');
    if (!liveTrack) {
      state.stream = state.canvas.captureStream(30);
      state.video.srcObject = state.stream;
    }

    drawCanvasFrame();
    const playPromise = state.video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {});
    }

    /* WebKit only emits frames into captureStream when the canvas is drawn AFTER attaching srcObject */
    if (!state.primeTimerId && (state.video.readyState < 2 || state.video.videoWidth === 0)) {
      let ticks = 0;
      state.primeTimerId = setInterval(() => {
        ticks += 1;
        drawCanvasFrame();
        if ((state.video && state.video.readyState >= 2 && state.video.videoWidth > 0) || ticks >= 25) {
          stopPrimeTicker();
        }
      }, 45);
    }
    return true;
  }

  function waitForVideoReady(video) {
    if (video.readyState >= 1 && video.videoWidth > 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      let ticks = 0;
      const check = setInterval(() => {
        ticks += 1;
        drawCanvasFrame();
        if ((video.readyState >= 1 && video.videoWidth > 0) || ticks >= 20) {
          clearInterval(check);
          resolve(video.readyState >= 1 && video.videoWidth > 0);
        }
      }, 45);
    });
  }

  function activateVideoPipState() {
    stopPrimeTicker();
    state.active = true;
    state.engine = 'video-pip';
    startCanvasTicker();
    setupSafariMediaSession();
    syncMainUi();
    toast('Stadionuhr im Bild-in-Bild aktiv (Play/Pause = Stoppuhr)');
  }

  function requestVideoPipImmediate() {
    const video = state.video;
    if (!video) return Promise.reject(new Error('No video element'));

    if (video.paused) {
      const p = video.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }

    /* Call Safari / Standard PiP API synchronously without any preceding await */
    if (document.pictureInPictureEnabled && typeof video.requestPictureInPicture === 'function') {
      return video.requestPictureInPicture().then(() => {
        activateVideoPipState();
        return true;
      });
    }
    if (
      typeof video.webkitSupportsPresentationMode === 'function' &&
      video.webkitSupportsPresentationMode('picture-in-picture')
    ) {
      video.webkitSetPresentationMode('picture-in-picture');
      activateVideoPipState();
      return Promise.resolve(true);
    }
    return Promise.reject(new Error('Video Picture-in-Picture not supported'));
  }

  function openVideoPip() {
    if (!primeVideoPip()) {
      openPopupFallback();
      return;
    }
    state.closingVideoPip = false;
    drawCanvasFrame();

    const isReadyNow = state.video && state.video.readyState >= 1 && state.video.videoWidth > 0;
    if (isReadyNow) {
      requestVideoPipImmediate().catch((err) => {
        console.warn('Synchrones Video-PiP fehlgeschlagen:', err);
        /* Try WebKit presentation mode as secondary Safari path before falling back */
        if (
          state.video &&
          typeof state.video.webkitSupportsPresentationMode === 'function' &&
          state.video.webkitSupportsPresentationMode('picture-in-picture')
        ) {
          try {
            state.video.webkitSetPresentationMode('picture-in-picture');
            activateVideoPipState();
            return;
          } catch (e2) {
            console.warn('webkitSetPresentationMode fehlgeschlagen:', e2);
          }
        }
        /* Never loop endlessly: open interactive popup window instead */
        openPopupFallback();
      });
      return;
    }

    /* Cold-start safety: video metadata wasn't ready yet — finish priming quickly and try once */
    waitForVideoReady(state.video).then((ready) => {
      if (!ready) {
        openPopupFallback();
        return;
      }
      requestVideoPipImmediate().catch((err) => {
        console.warn('Video-PiP nach Warmup fehlgeschlagen:', err);
        if (err && err.name === 'NotAllowedError') {
          toast('Stadionuhr ist bereit — bitte noch 1× kurz antippen');
          return;
        }
        openPopupFallback();
      });
    });
  }

  /* ------------------------------------------------------------------------
     Fallback: Interactive Mini-Popup Window
     ------------------------------------------------------------------------ */
  function openPopupFallback() {
    const width = state.mode === 'stadium' ? 540 : 486;
    const height = state.mode === 'stadium' ? 316 : 162;
    const left = Math.max(20, window.screenX + window.outerWidth - width - 32);
    const top = Math.max(40, window.screenY + 48);
    const popup = window.open(
      '',
      'board_stadionuhr_popup',
      `popup=yes,width=${width},height=${height},left=${left},top=${top},resizable=yes`
    );
    if (!popup) {
      toast('Popup wurde blockiert — bitte Popups für Board erlauben');
      return;
    }
    state.active = true;
    state.engine = 'popup';
    state.pipWin = popup;

    buildDomPipContent(popup);
    startDomPipTicker();
    syncMainUi();

    popup.addEventListener('beforeunload', () => {
      cleanupState();
    }, { once: true });

    toast('Stadionuhr als eigenes Fenster geöffnet');
  }

  /* ------------------------------------------------------------------------
     Open / Close / Cleanup
     ------------------------------------------------------------------------ */
  function cleanupState() {
    stopDomPipTicker();
    stopCanvasTicker();
    stopPrimeTicker();
    if (state.pauseDebounceId) {
      clearTimeout(state.pauseDebounceId);
      state.pauseDebounceId = null;
    }
    if (state.video) {
      try { state.video.pause(); } catch (e) {}
    }
    if (state.stream) {
      try { state.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      state.stream = null;
      if (state.video) state.video.srcObject = null;
    }
    state.active = false;
    state.engine = null;
    state.pipWin = null;
    state.pipDoc = null;
    state.pipEls = null;
    state.closingVideoPip = false;
    syncMainUi();
  }

  async function closeStadionuhr() {
    if (!state.active) return;

    if ((state.engine === 'doc-pip' || state.engine === 'popup') && state.pipWin && !state.pipWin.closed) {
      try { state.pipWin.close(); } catch (e) {}
    } else if (state.engine === 'video-pip') {
      state.closingVideoPip = true;
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (state.video && typeof state.video.webkitSetPresentationMode === 'function') {
          state.video.webkitSetPresentationMode('inline');
        }
      } catch (e) {}
    }
    cleanupState();
  }

  function openStadionuhr() {
    const hasDocPip =
      !state.docPipDisabled &&
      'documentPictureInPicture' in window &&
      typeof window.documentPictureInPicture.requestWindow === 'function';

    /* 1. macOS Safari / Board.app (no Document PiP): Launch native macOS Stadionuhr.app
          -> true Always-on-Top over all apps & Fullscreen, never freezes when minimizing Safari! */
    if (isMacDesktop() && !hasDocPip) {
      launchMacStadionuhrApp();
      return;
    }

    /* 2. Comet / Chrome / Edge / Arc: Interactive Document Picture-in-Picture
          (plus 1-click Mac-App handoff button inside the floating bar) */
    if (hasDocPip) {
      openDocumentPipSync().catch((err) => {
        console.warn('Document PiP fehlgeschlagen, wechsle auf Alternative:', err);
        state.docPipDisabled = true;
        if (isMacDesktop()) {
          launchMacStadionuhrApp();
        } else {
          openPopupFallback();
        }
      });
      return;
    }

    /* 3. iPhone / iPad (iOS Safari): Native Video Picture-in-Picture via Live Canvas */
    openVideoPip();
  }

  function toggleStadionuhr() {
    if (state.active) {
      closeStadionuhr();
    } else if (state.macBridgeOnline && state.macAppVisible && !('documentPictureInPicture' in window)) {
      closeMacStadionuhrApp();
    } else {
      openStadionuhr();
    }
  }

  /* ------------------------------------------------------------------------
     Wire Events & Chronograph Subscription
     ------------------------------------------------------------------------ */
  function initStadionuhr() {
    const clockCard = document.getElementById('clock-card-trigger');
    const clockBtn = document.getElementById('clock-pip-btn');
    const modalBtn = document.getElementById('chrono-pip-btn');
    const modalSizeBtn = document.getElementById('chrono-pip-size-btn');

    /* Pre-warm Video-PiP stream only on iOS (macOS Safari uses native Stadionuhr.app directly) */
    const hasDocPip =
      'documentPictureInPicture' in window &&
      typeof window.documentPictureInPicture.requestWindow === 'function';
    const needsVideoPipWarmup = !isMacDesktop() && !hasDocPip;
    const warmIfNeeded = () => {
      if (!state.active && needsVideoPipWarmup) {
        primeVideoPip();
      }
    };
    if (needsVideoPipWarmup) {
      setTimeout(warmIfNeeded, 350);
      [clockCard, clockBtn, modalBtn].forEach((el) => {
        if (!el) return;
        el.addEventListener('pointerenter', warmIfNeeded, { passive: true });
        el.addEventListener('pointerdown', warmIfNeeded, { passive: true });
        el.addEventListener('touchstart', warmIfNeeded, { passive: true });
      });
    }

    clockBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleStadionuhr();
    });

    modalBtn?.addEventListener('click', () => {
      toggleStadionuhr();
    });

    modalSizeBtn?.addEventListener('click', () => {
      toggleMode();
    });

    document.getElementById('stadion-bar-size')?.addEventListener('click', () => toggleMode());
    document.getElementById('stadion-bar-focus')?.addEventListener('click', () => cycleFocus());
    document.getElementById('stadion-bar-run')?.addEventListener('click', () => window.BoardChrono?.toggleRun());
    document.getElementById('stadion-bar-lap')?.addEventListener('click', () => window.BoardChrono?.lapOrReset());
    document.getElementById('stadion-bar-close')?.addEventListener('click', () => closeStadionuhr());

    /* Sync whenever Stopwatch state changes anywhere in the Board */
    const attachChronoSync = () => {
      if (!window.BoardChrono) return false;
      window.BoardChrono.subscribe((source) => {
        if (source === 'local' && isMacDesktop() && state.macBridgeOnline) {
          pushStateToMacApp('/state');
        }
        if (state.active) {
          if (state.engine === 'doc-pip' || state.engine === 'popup') {
            renderDomPipFrame();
            if (window.BoardChrono.getState().running && !state.pipRafId && state.pipWin && !state.pipWin.closed) {
              startDomPipTicker();
            }
          } else if (state.engine === 'video-pip') {
            drawCanvasFrame();
          }
        }
        syncMainUi();
      });
      return true;
    };

    if (!attachChronoSync()) {
      setTimeout(attachChronoSync, 200);
    }

    /* Live 2-Way Sync with native macOS Stadionuhr.app (localhost:47821) */
    if (isMacDesktop()) {
      setTimeout(() => pollMacAppOnce(), 400);
      window.addEventListener('focus', () => pollMacAppOnce());
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') pollMacAppOnce();
      });
    }

    window.BoardStadionuhr = {
      open: openStadionuhr,
      close: closeStadionuhr,
      toggle: toggleStadionuhr,
      setMode,
      toggleMode,
      cycleFocus,
      isActive: () => state.active
    };

    syncMainUi();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStadionuhr);
  } else {
    initStadionuhr();
  }
})();
