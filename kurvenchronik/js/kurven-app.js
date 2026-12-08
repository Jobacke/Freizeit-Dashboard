/* ==========================================================================
   Kurvenchronik · Main Application Controller
   Coordinates dataset, global filters, 6 tabs, charts, 3D views, coach & import
   ========================================================================== */

(() => {
  const KC_VERSION = '1.8.2';
  const DEG = Math.PI / 180;

  const state = {
    dataset: null,
    importedRides: [],
    allRides: [],
    filteredRides: [],
    calibrated: true,
    activeTab: 'overview',
    monthMetric: 'curves',
    filters: {
      region: 'all',
      month: 'all',
      type: 'all',
      rideId: 'all',
      minLean: 0,
      minDensity: 0,
      minHairpins: 0,
      minFlow: 0,
      minDist: 0,
      minElev: 0,
      maxAsym: 0,
      quick: new Set()
    },
    m3d: {
      ride: null,
      playing: false,
      manualMode: false,
      focusMode: 'all',
      speedMult: 2.5,
      idxFloat: 0,
      bikeView: null,
      trackView: null
    },
    cmpMode: 'lean',
    missionView: 'plan',
    routeVariantIdx: 0,
    designedRoute: null,
    cloudSync: {
      busy: false,
      lastAttemptTs: 0,
      status: 'idle',
      cloudCount: 0,
      lastSyncTs: 0,
      error: null
    }
  };

  function escapeHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    const c = document.getElementById('kc-toast-container');
    if (!c) return;
    const el = document.createElement('div');
    el.className = 'kc-toast';
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.3s'; setTimeout(() => el.remove(), 320); }, 2800);
  }

  function getRideMaxLeft(r) { return state.calibrated ? r.maxLeft : r.rawMaxLeft; }
  function getRideMaxRight(r) { return state.calibrated ? r.maxRight : r.rawMaxRight; }
  function getRideMaxLean(r) { return Math.max(getRideMaxLeft(r), getRideMaxRight(r)); }

  /* ========================================================================
     Initialization
     ======================================================================== */
  document.addEventListener('DOMContentLoaded', async () => {
    document.getElementById('kc-version-badge').textContent = 'v' + KC_VERSION;
    document.getElementById('kc-footer-version').textContent = 'Version ' + KC_VERSION;

    initHeaderControls();
    initPwaInstall();
    initTabs();
    initFilterListeners();
    initAnalyticsListeners();
    init3DListeners();
    initCoachListeners();
    initImportListeners();

    // Check URL query param (?tab=model3d / ?tab=coach / ?tab=import)
    const params = new URLSearchParams(window.location.search);
    const reqTab = params.get('tab');
    if (reqTab && ['overview', 'analytics', 'model3d', 'coach', 'archive', 'import'].includes(reqTab)) {
      switchTab(reqTab);
    }

    try {
      state.dataset = await loadDatasetResilient();
      state.importedRides = window.KurvenImport.loadImportedRides();
      rebuildAllRides();
      populateFilterOptions();
      applyFiltersAndRender();
      startAnimationLoop();
      handleAutoGpxFromUrl();
      hydrateCloudSyncFromCache();
      runCloudSync(false);
    } catch (err) {
      console.error('Fehler beim Laden des Kurven-Datensatzes:', err);
      const errTxt = 'Ladefehler – tippen zum Neu laden';
      const s1 = document.getElementById('kc-filter-summary');
      const s2 = document.getElementById('kc-filter-summary-mobile');
      if (s1) s1.textContent = errTxt;
      if (s2) s2.textContent = errTxt;
      showToast('Datensatz konnte nicht geladen werden. Bitte neu laden.');
    }
  });

  async function loadDatasetResilient() {
    const urls = [
      './data/kurven-dataset.json?v=3',
      '/kurvenchronik/data/kurven-dataset.json?v=3',
      'data/kurven-dataset.json'
    ];
    let lastErr = null;
    for (const url of urls) {
      try {
        const res = await fetch(url, { cache: 'default' });
        if (!res.ok) { lastErr = new Error('HTTP ' + res.status); continue; }
        const text = await res.text();
        if (!text || text.trim().startsWith('<')) { lastErr = new Error('HTML statt JSON'); continue; }
        const parsed = JSON.parse(text);
        if (parsed && Array.isArray(parsed.rides)) return parsed;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Datensatz nicht erreichbar');
  }

  function rebuildAllRides() {
    const base = (state.dataset && state.dataset.rides) || [];
    state.allRides = [...state.importedRides, ...base].sort((a, b) => b.ts - a.ts);
    const off = state.dataset?.meta?.medianStraightOffset ?? -3.1;
    updateCalibrationLabel(off);
  }

  function updateCalibrationLabel(offset) {
    const lbl = document.getElementById('kc-cal-label');
    if (lbl) {
      lbl.textContent = state.calibrated
        ? `Kalibriert (${offset.toFixed(1).replace('.', ',')}°)`
        : 'Rohdaten (unkalibriert)';
    }
  }

  /* ========================================================================
     Header & Tab Navigation
     ======================================================================== */
  function initHeaderControls() {
    const themeBtn = document.getElementById('kc-theme-toggle');
    themeBtn?.addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem('freizeit_board_theme', next); } catch {}
      document.getElementById('meta-theme-color')?.setAttribute('content', next === 'light' ? '#f2f6f3' : '#070d0b');
      renderActiveTab();
    });

    const calBtn = document.getElementById('kc-cal-toggle');
    calBtn?.addEventListener('click', () => {
      state.calibrated = !state.calibrated;
      calBtn.classList.toggle('active', state.calibrated);
      calBtn.setAttribute('aria-pressed', String(state.calibrated));
      updateCalibrationLabel(state.dataset?.meta?.medianStraightOffset ?? -3.1);
      applyFiltersAndRender();
      showToast(state.calibrated ? 'Auto-Nullpunkt-Kalibrierung aktiv' : 'Zeige unkalibrierte RideLink-Rohdaten');
    });

    document.getElementById('kc-quick-import-btn')?.addEventListener('click', () => switchTab('import'));
    document.getElementById('kc-cloud-sync-btn')?.addEventListener('click', () => runCloudSync(true));

    // Wenn Kurvenchronik im Cockpit-Drawer des Freizeit-Boards läuft, schließt "← Freizeit" den Drawer sauber
    const backPill = document.querySelector('.kc-back-pill');
    if (backPill && window.self !== window.top) {
      backPill.addEventListener('click', (e) => {
        e.preventDefault();
        try { window.parent.postMessage({ type: 'board-close-cockpit' }, window.location.origin); } catch {}
      });
    }
  }

  function initPwaInstall() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js?v=17').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    }

    const forceReloadLatest = async () => {
      try {
        if ('caches' in window) {
          const keys = await caches.keys();
          await Promise.all(keys.filter((k) => !k.includes('gpx-dl')).map((k) => caches.delete(k)));
        }
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map(async (r) => {
            await r.update().catch(() => {});
            if (r.waiting) {
              try { r.waiting.postMessage('skipWaiting'); } catch {}
            }
          }));
        }
      } catch {}
      const u = new URL(window.location.href);
      u.searchParams.set('_r', String(Date.now()));
      window.location.replace(u.toString());
    };

    const checkUpdate = async (manual = false) => {
      try {
        const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const info = await res.json();
        if (info && info.version && info.version !== KC_VERSION) {
          const banner = document.getElementById('kc-update-banner');
          const verEl = document.getElementById('kc-update-ver');
          if (verEl) verEl.textContent = 'v' + info.version;
          if (banner) banner.hidden = false;
          if (manual) forceReloadLatest();
        } else if (manual) {
          showToast(`Aktuellste Version v${KC_VERSION} ist geladen.`);
        }
      } catch {
        if (manual) forceReloadLatest();
      }
    };

    document.getElementById('kc-update-banner')?.addEventListener('click', forceReloadLatest);
    document.getElementById('kc-version-badge')?.addEventListener('click', () => checkUpdate(true));
    document.getElementById('kc-footer-version')?.addEventListener('click', () => checkUpdate(true));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkUpdate(false);
        if (Date.now() - state.cloudSync.lastAttemptTs > 60000) {
          runCloudSync(false);
        }
      }
    });
    setTimeout(() => checkUpdate(false), 1200);
  }

  function initTabs() {
    document.querySelectorAll('.kc-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
  }

  function switchTab(tabId) {
    state.activeTab = tabId;
    document.querySelectorAll('.kc-tab').forEach((b) => {
      const on = b.dataset.tab === tabId;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', String(on));
    });
    document.querySelectorAll('.kc-panel').forEach((p) => {
      const on = p.id === 'panel-' + tabId;
      p.hidden = !on;
      p.classList.toggle('active', on);
    });
    if (window.innerWidth <= 680) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    requestAnimationFrame(() => renderActiveTab());
  }

  /* ========================================================================
     Filters
     ======================================================================== */
  function populateFilterOptions() {
    const regions = [...new Set(state.allRides.map((r) => r.regionGroup))].sort();
    const months = [...new Set(state.allRides.map((r) => r.month))].sort().reverse();

    const regSel = document.getElementById('filter-region');
    regSel.innerHTML = '<option value="all">Alle Regionen</option>' +
      regions.map((rg) => `<option value="${escapeHtml(rg)}">${escapeHtml(rg)}</option>`).join('');

    const monthNames = { '01': 'Januar', '02': 'Februar', '03': 'März', '04': 'April', '05': 'Mai', '06': 'Juni', '07': 'Juli', '08': 'August', '09': 'September', '10': 'Oktober', '11': 'November', '12': 'Dezember' };
    const monSel = document.getElementById('filter-month');
    monSel.innerHTML = '<option value="all">Gesamte Saison</option>' +
      months.map((m) => {
        const [y, mm] = m.split('-');
        return `<option value="${m}">${monthNames[mm] || mm} ${y}</option>`;
      }).join('');

    populateRideSelectors();
  }

  function populateRideSelectors() {
    syncFilteredRideSelectors();
  }

  const RANGE_FILTER_KEYS = ['minLean', 'minDensity', 'minHairpins', 'minFlow', 'minDist', 'minElev', 'maxAsym'];

  function matchesBaseFilters(r, f) {
    if (f.region !== 'all' && r.regionGroup !== f.region) return false;
    if (f.month !== 'all' && r.month !== f.month) return false;
    if (f.type !== 'all' && r.rideType !== f.type) return false;
    if (f.minLean > 0 && getRideMaxLean(r) < f.minLean) return false;
    if (f.minDensity > 0 && (r.curvesPer10Km || 0) < f.minDensity) return false;
    if (f.minHairpins > 0 && (r.hairpinCount || 0) < f.minHairpins) return false;
    if (f.minFlow > 0 && (r.flowScore || 0) < f.minFlow) return false;
    if (f.minDist > 0 && (r.distanceKm || 0) < f.minDist) return false;
    if (f.minElev > 0 && (r.elevGainM || 0) < f.minElev) return false;
    if (f.maxAsym > 0 && (Math.abs(r.asymP95 || 0) > f.maxAsym || (r.curveCount || 0) < 5)) return false;
    if (f.quick.has('trailbrake') && (r.trailBrakeCount || 0) < 1) return false;
    if (f.quick.has('cloud') && r.source !== 'cloud') return false;
    return true;
  }

  function hasAnyActiveFilter(f) {
    return (
      f.region !== 'all' ||
      f.month !== 'all' ||
      f.type !== 'all' ||
      f.rideId !== 'all' ||
      RANGE_FILTER_KEYS.some((k) => (f[k] || 0) > 0) ||
      f.quick.size > 0
    );
  }

  function syncFilteredRideSelectors() {
    const f = state.filters;
    const baseFiltered = state.allRides.filter((r) => matchesBaseFilters(r, f));

    const rideSel = document.getElementById('filter-ride');
    if (rideSel) {
      const prevRideVal = f.rideId;
      rideSel.innerHTML = `<option value="all">Alle gefilterten Touren (${baseFiltered.length})</option>` +
        baseFiltered.map((r) => `<option value="${escapeHtml(String(r.id))}">${r.source === 'cloud' ? '☁️ ' : ''}${r.date} · ${escapeHtml(r.title)} (${r.curveCount} Kurven)</option>`).join('');
      if (prevRideVal !== 'all' && baseFiltered.some((r) => String(r.id) === prevRideVal)) {
        rideSel.value = prevRideVal;
      } else {
        rideSel.value = 'all';
        f.rideId = 'all';
      }
    }

    const m3dSel = document.getElementById('m3d-ride-select');
    if (m3dSel) {
      const sourceFor3d = state.filteredRides.length || hasAnyActiveFilter(f)
        ? state.filteredRides
        : state.allRides;
      const cur3d = state.m3d.ride ? String(state.m3d.ride.id) : '';
      const sortedFor3d = sourceFor3d.slice().sort((a, b) => b.ts - a.ts);

      if (!sortedFor3d.length) {
        m3dSel.innerHTML = '<option value="">Keine Touren im aktuellen Filter</option>';
        return;
      }

      m3dSel.innerHTML = sortedFor3d.map((r) =>
        `<option value="${escapeHtml(String(r.id))}">${r.source === 'cloud' ? '☁️ ' : ''}${escapeHtml(r.title)} · ${r.date} (${r.curveCount} Kurven · ${r.curvesPer10Km}/10km)</option>`
      ).join('');

      if (cur3d && sortedFor3d.some((r) => String(r.id) === cur3d)) {
        m3dSel.value = cur3d;
      } else {
        loadRideInto3D(sortedFor3d[0]);
      }
    }
  }

  const RANGE_FILTER_META = {
    minLean: { icon: '📐', op: '≥', unit: '°' },
    minDensity: { icon: '🔥', op: '≥', unit: '/10km' },
    minHairpins: { icon: '🏔️', op: '≥', unit: ' Stk.' },
    minFlow: { icon: '🌊', op: '≥', unit: ' Pkt.' },
    minDist: { icon: '🛣️', op: '≥', unit: ' km' },
    minElev: { icon: '⛰️', op: '≥', unit: ' hm' },
    maxAsym: { icon: '⚖️', op: '≤', unit: '°' }
  };

  function updateSliderFill(slider) {
    if (!slider) return;
    const min = Number(slider.min) || 0;
    const max = Number(slider.max) || 100;
    const val = Number(slider.value) || 0;
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    slider.style.setProperty('--pct', `${pct.toFixed(1)}%`);
  }

  function countActiveFilters(f) {
    let n = 0;
    if (f.region !== 'all') n++;
    if (f.month !== 'all') n++;
    if (f.type !== 'all') n++;
    if (f.rideId !== 'all') n++;
    RANGE_FILTER_KEYS.forEach((k) => { if ((f[k] || 0) > 0) n++; });
    n += f.quick.size;
    return n;
  }

  function renderMobileActiveFilterUI(f) {
    const count = countActiveFilters(f);
    const badge = document.getElementById('kc-filter-count-badge');
    const toggle = document.getElementById('kc-filter-toggle-btn');
    const miniReset = document.getElementById('filter-reset-mobile-btn');
    const pillsWrap = document.getElementById('kc-mobile-active-pills');

    if (badge) {
      badge.textContent = String(count);
      badge.hidden = count === 0;
    }
    if (toggle) toggle.classList.toggle('has-filters', count > 0);
    if (miniReset) miniReset.hidden = count === 0;
    if (!pillsWrap) return;

    if (count === 0) {
      pillsWrap.hidden = true;
      pillsWrap.innerHTML = '';
      return;
    }

    const pills = [];
    if (f.region !== 'all') pills.push({ kind: 'select', id: 'filter-region', label: `🗺️ ${f.region}` });
    if (f.month !== 'all') {
      const opt = document.querySelector(`#filter-month option[value="${CSS.escape(f.month)}"]`);
      pills.push({ kind: 'select', id: 'filter-month', label: `📅 ${opt ? opt.textContent : f.month}` });
    }
    if (f.type !== 'all') pills.push({ kind: 'select', id: 'filter-type', label: `🏍️ ${f.type}` });
    if (f.rideId !== 'all') {
      const r = state.allRides.find((x) => String(x.id) === f.rideId);
      pills.push({ kind: 'select', id: 'filter-ride', label: `📍 ${r ? r.title : 'Einzeltour'}` });
    }
    RANGE_FILTER_KEYS.forEach((k) => {
      const v = f[k] || 0;
      if (v > 0) {
        const meta = RANGE_FILTER_META[k];
        const vStr = String(v).replace('.', ',');
        pills.push({ kind: 'range', key: k, label: `${meta.icon} ${meta.op} ${vStr}${meta.unit}` });
      }
    });
    if (f.quick.has('trailbrake')) pills.push({ kind: 'quick', key: 'trailbrake', label: '🛑 Trail-Braking' });
    if (f.quick.has('cloud')) pills.push({ kind: 'quick', key: 'cloud', label: '☁️ Mopped-Sync' });

    pillsWrap.hidden = false;
    pillsWrap.innerHTML = pills.map((p) =>
      `<button type="button" class="kc-active-pill" data-kind="${p.kind}" data-key="${escapeHtml(p.key || p.id)}">${escapeHtml(p.label)}<span class="pill-x" aria-hidden="true">×</span></button>`
    ).join('');
  }

  function initFilterListeners() {
    const mobileToggle = document.getElementById('kc-filter-toggle-btn');
    const filterBar = document.getElementById('kc-filter-bar');
    mobileToggle?.addEventListener('click', () => {
      const open = filterBar?.classList.toggle('open');
      mobileToggle.classList.toggle('active', Boolean(open));
      mobileToggle.setAttribute('aria-expanded', String(Boolean(open)));
    });

    ['filter-region', 'filter-month', 'filter-type', 'filter-ride'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        state.filters.region = document.getElementById('filter-region').value;
        state.filters.month = document.getElementById('filter-month').value;
        state.filters.type = document.getElementById('filter-type').value;
        state.filters.rideId = document.getElementById('filter-ride').value;
        applyFiltersAndRender();
      });
    });

    RANGE_FILTER_KEYS.forEach((key) => {
      const slider = document.getElementById(`rf-${key}-slider`);
      const num = document.getElementById(`rf-${key}-num`);
      const box = document.querySelector(`.kc-rf-box[data-rf="${key}"]`);
      updateSliderFill(slider);
      const setVal = (raw, syncNum = true) => {
        const maxNum = Number(num?.max) || 9999;
        const maxSlider = Number(slider?.max) || maxNum;
        const v = Math.max(0, Math.min(maxNum, Number(raw) || 0));
        state.filters[key] = v;
        if (slider) {
          slider.value = String(Math.min(maxSlider, v));
          updateSliderFill(slider);
        }
        if (syncNum && num) num.value = String(v);
        if (box) box.classList.toggle('active', v > 0);
        applyFiltersAndRender();
      };
      slider?.addEventListener('input', () => setVal(slider.value, true));
      num?.addEventListener('input', () => {
        const parsed = parseFloat(String(num.value).replace(',', '.'));
        if (!Number.isNaN(parsed) && parsed >= 0) setVal(parsed, false);
      });
      num?.addEventListener('change', () => {
        const parsed = parseFloat(String(num.value).replace(',', '.'));
        setVal(Number.isNaN(parsed) ? 0 : parsed, true);
      });
    });

    document.querySelectorAll('#kc-qf-chips .kc-qf-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        const key = chip.dataset.qf;
        if (!key) return;
        if (state.filters.quick.has(key)) {
          state.filters.quick.delete(key);
          chip.classList.remove('active');
        } else {
          state.filters.quick.add(key);
          chip.classList.add('active');
        }
        applyFiltersAndRender();
      });
    });

    document.getElementById('kc-mobile-active-pills')?.addEventListener('click', (ev) => {
      const pill = ev.target.closest('.kc-active-pill');
      if (!pill) return;
      const { kind, key } = pill.dataset;
      if (kind === 'select') {
        const sel = document.getElementById(key);
        if (sel) sel.value = 'all';
        if (key === 'filter-region') state.filters.region = 'all';
        if (key === 'filter-month') state.filters.month = 'all';
        if (key === 'filter-type') state.filters.type = 'all';
        if (key === 'filter-ride') state.filters.rideId = 'all';
      } else if (kind === 'range') {
        state.filters[key] = 0;
        const slider = document.getElementById(`rf-${key}-slider`);
        const num = document.getElementById(`rf-${key}-num`);
        const box = document.querySelector(`.kc-rf-box[data-rf="${key}"]`);
        if (slider) { slider.value = '0'; updateSliderFill(slider); }
        if (num) num.value = '0';
        if (box) box.classList.remove('active');
      } else if (kind === 'quick') {
        state.filters.quick.delete(key);
        document.querySelector(`#kc-qf-chips .kc-qf-chip[data-qf="${key}"]`)?.classList.remove('active');
      }
      applyFiltersAndRender();
    });

    const resetAllFilters = () => {
      document.getElementById('filter-region').value = 'all';
      document.getElementById('filter-month').value = 'all';
      document.getElementById('filter-type').value = 'all';
      document.getElementById('filter-ride').value = 'all';
      RANGE_FILTER_KEYS.forEach((key) => {
        const slider = document.getElementById(`rf-${key}-slider`);
        const num = document.getElementById(`rf-${key}-num`);
        const box = document.querySelector(`.kc-rf-box[data-rf="${key}"]`);
        if (slider) { slider.value = '0'; updateSliderFill(slider); }
        if (num) num.value = '0';
        if (box) box.classList.remove('active');
      });
      document.querySelectorAll('#kc-qf-chips .kc-qf-chip').forEach((c) => c.classList.remove('active'));
      state.filters = {
        region: 'all',
        month: 'all',
        type: 'all',
        rideId: 'all',
        minLean: 0,
        minDensity: 0,
        minHairpins: 0,
        minFlow: 0,
        minDist: 0,
        minElev: 0,
        maxAsym: 0,
        quick: new Set()
      };
      applyFiltersAndRender();
      showToast('Alle Filter zurückgesetzt.');
    };

    document.getElementById('filter-reset-btn')?.addEventListener('click', resetAllFilters);
    document.getElementById('filter-reset-all-btn')?.addEventListener('click', resetAllFilters);
    document.getElementById('filter-reset-mobile-btn')?.addEventListener('click', resetAllFilters);

    const openFilteredArchive = () => {
      if (filterBar?.classList.contains('open')) {
        filterBar.classList.remove('open');
        mobileToggle?.classList.remove('active');
        mobileToggle?.setAttribute('aria-expanded', 'false');
      }
      switchTab('archive');
      document.getElementById('panel-archive')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    document.getElementById('kc-filter-summary-mobile')?.addEventListener('click', openFilteredArchive);
    document.getElementById('kc-filter-summary')?.addEventListener('click', openFilteredArchive);
  }

  function applyFiltersAndRender() {
    const f = state.filters;
    state.filteredRides = state.allRides.filter((r) => {
      if (f.rideId !== 'all' && String(r.id) !== f.rideId) return false;
      return matchesBaseFilters(r, f);
    });

    const isFiltered = hasAnyActiveFilter(f);
    const rb1 = document.getElementById('filter-reset-btn');
    const rb2 = document.getElementById('filter-reset-all-btn');
    if (rb1) rb1.hidden = !isFiltered;
    if (rb2) rb2.hidden = !isFiltered;
    renderMobileActiveFilterUI(f);

    const totalKm = state.filteredRides.reduce((s, r) => s + r.distanceKm, 0);
    const totalCurves = state.filteredRides.reduce((s, r) => s + r.curveCount, 0);
    const summaryText = `${state.filteredRides.length} Touren · ${Math.round(totalKm).toLocaleString('de-DE')} km · ${totalCurves.toLocaleString('de-DE')} Kurven`;
    const sDesk = document.getElementById('kc-filter-summary');
    const sMob = document.getElementById('kc-filter-summary-mobile');
    if (sDesk) sDesk.innerHTML = `<span class="kc-badge-text">${escapeHtml(summaryText)}</span>`;
    if (sMob) sMob.innerHTML = `<span class="kc-badge-text">${escapeHtml(summaryText)}</span>`;

    if (f.rideId !== 'all' && state.filteredRides.length === 1) {
      loadRideInto3D(state.filteredRides[0]);
    }

    syncFilteredRideSelectors();
    renderActiveTab();
  }

  function renderActiveTab() {
    if (!state.dataset) return;
    if (state.activeTab === 'overview') renderOverview();
    else if (state.activeTab === 'analytics') renderAnalytics();
    else if (state.activeTab === 'model3d') render3DTelemetryStrip();
    else if (state.activeTab === 'coach') renderCoach();
    else if (state.activeTab === 'archive') renderArchive();
    else if (state.activeTab === 'import') renderImportedList();
  }

  /* ========================================================================
     TAB 1: OVERVIEW
     ======================================================================== */
  function renderOverview() {
    const rides = state.filteredRides;
    const totalKm = rides.reduce((s, r) => s + r.distanceKm, 0);
    const totalMin = rides.reduce((s, r) => s + r.durationMin, 0);
    const totalCurves = rides.reduce((s, r) => s + r.curveCount, 0);
    const totalLeft = rides.reduce((s, r) => s + r.leftCount, 0);
    const totalRight = rides.reduce((s, r) => s + r.rightCount, 0);
    const totalElev = rides.reduce((s, r) => s + r.elevGainM, 0);
    const maxElev = rides.length ? Math.max(...rides.map((r) => r.elevMaxM)) : 0;
    const maxL = rides.length ? Math.max(...rides.map(getRideMaxLeft)) : 0;
    const maxR = rides.length ? Math.max(...rides.map(getRideMaxRight)) : 0;
    const avgFlow = rides.length ? Math.round(rides.reduce((s, r) => s + r.flowScore, 0) / rides.length) : 0;
    const avgSmooth = rides.length ? Math.round(rides.reduce((s, r) => s + r.smoothnessScore, 0) / rides.length) : 0;
    const avgDensity = totalKm >= 1 ? ((totalCurves / totalKm) * 10).toFixed(1) : '0.0';

    // 6 Hero KPIs
    document.getElementById('kc-kpi-grid').innerHTML = `
      <div class="kc-kpi" style="--kpi-accent:#f5b82e">
        <span class="kc-kpi-label">🛣️ Gesamtdistanz</span>
        <span class="kc-kpi-val">${Math.round(totalKm).toLocaleString('de-DE')} km</span>
        <span class="kc-kpi-sub">${rides.length} Touren · ${(totalMin / 60).toFixed(1)} Std.</span>
      </div>
      <div class="kc-kpi" style="--kpi-accent:#10b981">
        <span class="kc-kpi-label">🔄 Erkannte Kurven</span>
        <span class="kc-kpi-val">${totalCurves.toLocaleString('de-DE')}</span>
        <span class="kc-kpi-sub">L ${totalLeft.toLocaleString('de-DE')} · R ${totalRight.toLocaleString('de-DE')}</span>
      </div>
      <div class="kc-kpi" style="--kpi-accent:#fb7185">
        <span class="kc-kpi-label">📐 Max. Schräglage</span>
        <span class="kc-kpi-val">${Math.max(maxL, maxR).toFixed(1)}°</span>
        <span class="kc-kpi-sub">Links ${maxL.toFixed(1)}° · Rechts ${maxR.toFixed(1)}°</span>
      </div>
      <div class="kc-kpi" style="--kpi-accent:#38bdf8">
        <span class="kc-kpi-label">⚡ Kurvendichte</span>
        <span class="kc-kpi-val">${avgDensity}</span>
        <span class="kc-kpi-sub">Kurven pro 10 km</span>
      </div>
      <div class="kc-kpi" style="--kpi-accent:#10b981">
        <span class="kc-kpi-label">🌊 Flow &amp; Ruhe</span>
        <span class="kc-kpi-val">${avgFlow} / 100</span>
        <span class="kc-kpi-sub">Smoothness Ø ${avgSmooth}/100</span>
      </div>
      <div class="kc-kpi" style="--kpi-accent:#fb923c">
        <span class="kc-kpi-label">⛰️ Höhenmeter</span>
        <span class="kc-kpi-val">${totalElev.toLocaleString('de-DE')} m</span>
        <span class="kc-kpi-sub">Gipfel max. ${maxElev.toLocaleString('de-DE')} m</span>
      </div>
    `;

    // Records / Bestenliste (live-filtered, 1-click 3D jump)
    renderRecordsGrid(rides);

    // Symmetry Visual
    const avgP95L = rides.length ? rides.reduce((s, r) => s + r.p95Left, 0) / rides.length : 0;
    const avgP95R = rides.length ? rides.reduce((s, r) => s + r.p95Right, 0) / rides.length : 0;
    const diffP95 = +(avgP95L - avgP95R).toFixed(1);
    const symChip = document.getElementById('sym-status-chip');
    symChip.textContent = Math.abs(diffP95) < 1.5 ? `Ausgewogen (Δ ${Math.abs(diffP95)}°)` : `Δ ${Math.abs(diffP95)}° (${diffP95 > 0 ? 'Links stärker' : 'Rechts stärker'})`;
    symChip.className = 'kc-chip ' + (Math.abs(diffP95) < 1.5 ? 'good' : 'warn');

    const totalLR = Math.max(1, totalLeft + totalRight);
    document.getElementById('sym-visual-wrap').innerHTML = `
      <div class="sym-row">
        <div class="sym-row-head">
          <span class="left-val">◀ Links P95: ${avgP95L.toFixed(1)}°</span>
          <span>Regelmäßige Schräglage (95. Perzentil)</span>
          <span class="right-val">Rechts P95: ${avgP95R.toFixed(1)}° ▶</span>
        </div>
        <div class="sym-bar-dual">
          <div class="sym-bar-left-track"><div class="sym-fill-left" style="width:${Math.min(100, (avgP95L / 38) * 100)}%"></div></div>
          <div class="sym-center-line"></div>
          <div class="sym-bar-right-track"><div class="sym-fill-right" style="width:${Math.min(100, (avgP95R / 38) * 100)}%"></div></div>
        </div>
      </div>
      <div class="sym-row">
        <div class="sym-row-head">
          <span class="left-val">◀ Links Max: ${maxL.toFixed(1)}°</span>
          <span>Spitzen-Schräglage</span>
          <span class="right-val">Rechts Max: ${maxR.toFixed(1)}° ▶</span>
        </div>
        <div class="sym-bar-dual">
          <div class="sym-bar-left-track"><div class="sym-fill-left" style="width:${Math.min(100, (maxL / 45) * 100)}%"></div></div>
          <div class="sym-center-line"></div>
          <div class="sym-bar-right-track"><div class="sym-fill-right" style="width:${Math.min(100, (maxR / 45) * 100)}%"></div></div>
        </div>
      </div>
      <div class="sym-row">
        <div class="sym-row-head">
          <span class="left-val">◀ ${Math.round((totalLeft / totalLR) * 100)}% (${totalLeft})</span>
          <span>Kurvenanzahl-Split</span>
          <span class="right-val">(${totalRight}) ${Math.round((totalRight / totalLR) * 100)}% ▶</span>
        </div>
        <div class="sym-bar-dual">
          <div class="sym-bar-left-track"><div class="sym-fill-left" style="width:${(totalLeft / totalLR) * 100}%"></div></div>
          <div class="sym-center-line"></div>
          <div class="sym-bar-right-track"><div class="sym-fill-right" style="width:${(totalRight / totalLR) * 100}%"></div></div>
        </div>
      </div>
    `;

    document.getElementById('sym-insight-box').innerHTML = state.calibrated
      ? `<strong>Auto-Nullpunkt aktiv:</strong> Der konstante RideLink-Montagewinkel (Ø ${state.dataset.meta.medianStraightOffset}°) ist herausgerechnet. So siehst du deine echte körperliche Links-/Rechts-Symmetrie.`
      : `<strong>Rohdaten-Modus:</strong> Zeigt unkalibrierte RideLink-Werte inkl. ~${state.dataset.meta.medianStraightOffset}° Sensor-Montagewinkel auf Geraden.`;

    // Lean Histogram
    const sumHist = new Array(18).fill(0);
    rides.forEach((r) => { (r.leanHist || []).forEach((v, i) => { sumHist[i] += v; }); });
    window.KurvenCharts.drawLeanHistogram(document.getElementById('chart-lean-hist'), sumHist, state.dataset.meta.histEdges);

    // Monthly Progression
    const monthMap = {};
    rides.forEach((r) => {
      if (!monthMap[r.month]) monthMap[r.month] = { month: r.month, km: 0, curves: 0, flowSum: 0, n: 0 };
      monthMap[r.month].km += r.distanceKm;
      monthMap[r.month].curves += r.curveCount;
      monthMap[r.month].flowSum += r.flowScore;
      monthMap[r.month].n++;
    });
    const months = Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({ ...m, avgFlow: m.flowSum / m.n }));
    window.KurvenCharts.drawMonthlyChart(document.getElementById('chart-monthly'), months, state.monthMetric);

    // Curve Types Breakdown
    const hairpins = rides.reduce((s, r) => s + r.hairpinCount, 0);
    const tight = rides.reduce((s, r) => s + r.tightCount, 0);
    const flowing = rides.reduce((s, r) => s + r.flowingCount, 0);
    const fast = rides.reduce((s, r) => s + r.fastCount, 0);
    const cTot = Math.max(1, hairpins + tight + flowing + fast);
    document.getElementById('curve-types-wrap').innerHTML = `
      <div class="ctype-box"><span class="ctype-name">🏔️ Spitzkehren</span><span class="ctype-num">${hairpins}</span><span class="ctype-sub">&lt;40 km/h · ${Math.round((hairpins / cTot) * 100)}%</span></div>
      <div class="ctype-box"><span class="ctype-name">🔁 Eng</span><span class="ctype-num">${tight}</span><span class="ctype-sub">40–65 · ${Math.round((tight / cTot) * 100)}%</span></div>
      <div class="ctype-box"><span class="ctype-name">🌊 Flüssig</span><span class="ctype-num">${flowing}</span><span class="ctype-sub">65–95 · ${Math.round((flowing / cTot) * 100)}%</span></div>
      <div class="ctype-box"><span class="ctype-name">🚀 Schnell</span><span class="ctype-num">${fast}</span><span class="ctype-sub">&gt;95 · ${Math.round((fast / cTot) * 100)}%</span></div>
    `;

    // Regions Breakdown
    const regMap = {};
    rides.forEach((r) => {
      if (!regMap[r.regionGroup]) regMap[r.regionGroup] = { name: r.regionGroup, km: 0, curves: 0, n: 0 };
      regMap[r.regionGroup].km += r.distanceKm;
      regMap[r.regionGroup].curves += r.curveCount;
      regMap[r.regionGroup].n++;
    });
    const regList = Object.values(regMap).map((x) => ({ ...x, density: x.km >= 1 ? (x.curves / x.km) * 10 : 0 })).sort((a, b) => b.density - a.density);
    const maxDens = Math.max(1, ...regList.map((x) => x.density));
    document.getElementById('regions-breakdown').innerHTML = regList.map((rg) => `
      <div class="reg-row">
        <span>${escapeHtml(rg.name)}</span>
        <div class="reg-bar-bg"><div class="reg-bar-fill" style="width:${(rg.density / maxDens) * 100}%"></div></div>
        <span class="reg-val">${rg.density.toFixed(1)} /10km</span>
      </div>
    `).join('');
  }

  function renderRecordsGrid(rides) {
    const wrap = document.getElementById('kc-records-grid');
    const chip = document.getElementById('records-scope-chip');
    if (!wrap) return;
    if (chip) {
      chip.textContent = rides.length === state.allRides.length
        ? `Alle ${rides.length} Touren`
        : `Filter aktiv (${rides.length} Touren)`;
    }
    if (!rides.length) {
      wrap.innerHTML = '<div class="kc-note-box" style="grid-column:1/-1">Keine Touren im aktuellen Filter – passe die Filter oben an oder klicke auf „Zurücksetzen“.</div>';
      return;
    }

    const pickMax = (fn) => rides.reduce((best, r) => (!best || fn(r) > fn(best) ? r : best), null);
    const fmtDeDate = (iso) => {
      if (!iso || !iso.includes('-')) return iso || '';
      const [y, m, d] = iso.split('-');
      return `${d}.${m}.${y}`;
    };

    const records = [
      { label: '◀ Tiefste links', accent: '#38bdf8', ride: pickMax(getRideMaxLeft), val: (r) => `${getRideMaxLeft(r).toFixed(1).replace('.', ',')}°` },
      { label: '▶ Tiefste rechts', accent: '#f5b82e', ride: pickMax(getRideMaxRight), val: (r) => `${getRideMaxRight(r).toFixed(1).replace('.', ',')}°` },
      { label: '⚡ Kurvigste Tour', accent: '#10b981', ride: pickMax((r) => r.curvesPer10Km || 0), val: (r) => `${(r.curvesPer10Km || 0).toFixed(1).replace('.', ',')} /10km` },
      { label: '🏁 Meiste Kurven', accent: '#10b981', ride: pickMax((r) => r.curveCount || 0), val: (r) => `${(r.curveCount || 0).toLocaleString('de-DE')}` },
      { label: '🌊 Bester Flow', accent: '#38bdf8', ride: pickMax((r) => r.flowScore || 0), val: (r) => `${r.flowScore || 0} Pkt.` },
      { label: '🏔️ Meiste Kehren', accent: '#fb923c', ride: pickMax((r) => r.hairpinCount || 0), val: (r) => `${r.hairpinCount || 0}` },
      { label: '🛣️ Längste Tour', accent: '#f5b82e', ride: pickMax((r) => r.distanceKm || 0), val: (r) => `${Math.round(r.distanceKm || 0).toLocaleString('de-DE')} km` },
      { label: '⛰️ Höchster Punkt', accent: '#fb923c', ride: pickMax((r) => r.elevMaxM || 0), val: (r) => `${(r.elevMaxM || 0).toLocaleString('de-DE')} m` },
      { label: '📈 Meiste Höhenm.', accent: '#fb923c', ride: pickMax((r) => r.elevGainM || 0), val: (r) => `${(r.elevGainM || 0).toLocaleString('de-DE')} hm` },
      { label: '🛑 Max. Brems-G', accent: '#fb7185', ride: pickMax((r) => r.maxBrakeG || 0), val: (r) => `−${(r.maxBrakeG || 0).toFixed(2).replace('.', ',')} G` }
    ];

    wrap.innerHTML = records.map((rec) => {
      const r = rec.ride;
      if (!r) return '';
      return `
        <button type="button" class="kc-rec-item" data-rec-3d="${escapeHtml(String(r.id))}" style="--rec-accent:${rec.accent}">
          <div class="kc-rec-top">
            <span class="kc-rec-label">${rec.label}</span>
          </div>
          <div class="kc-rec-val">${rec.val(r)}</div>
          <div>
            <div class="kc-rec-tour" title="${escapeHtml(r.title)}">${escapeHtml(r.title)}</div>
            <div class="kc-rec-date">${fmtDeDate(r.date)} · 3D öffnen →</div>
          </div>
        </button>
      `;
    }).join('');

    wrap.querySelectorAll('[data-rec-3d]').forEach((btn) => {
      btn.addEventListener('click', () => openRideIn3D(btn.getAttribute('data-rec-3d')));
    });
  }

  /* ========================================================================
     TAB 2: DEEP ANALYTICS
     ======================================================================== */
  function initAnalyticsListeners() {
    document.querySelectorAll('#month-metric-seg button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#month-metric-seg button').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.monthMetric = btn.dataset.metric;
        renderOverview();
      });
    });

    document.getElementById('top-rides-sort')?.addEventListener('change', renderTopRidesList);
  }

  function renderAnalytics() {
    const rides = state.filteredRides;
    // Draw G-G Circle & Speed-Lean Heatmap from global dataset
    window.KurvenCharts.drawGGCircle(document.getElementById('chart-gg-circle'), state.dataset.globalGG);
    window.KurvenCharts.drawSpeedLeanChart(document.getElementById('chart-speed-lean'), state.dataset.globalSpeedLean);

    const maxBrake = rides.length ? Math.max(...rides.map((r) => r.maxBrakeG)) : 0;
    const maxAccel = rides.length ? Math.max(...rides.map((r) => r.maxAccelG)) : 0;
    const maxLat = rides.length ? Math.max(...rides.map((r) => r.maxLatG)) : 0;
    const trailTotal = rides.reduce((s, r) => s + r.trailBrakeCount, 0);
    const curveTotal = Math.max(1, rides.reduce((s, r) => s + r.curveCount, 0));

    document.getElementById('gg-max-chip').textContent = `Peak ${Math.max(maxLat, maxBrake).toFixed(2)} G`;
    document.getElementById('gg-stats-row').innerHTML = `
      <div class="gg-stat-pill"><span>Max. Bremsen</span><strong>−${maxBrake.toFixed(2)} G</strong></div>
      <div class="gg-stat-pill"><span>Max. Gas</span><strong>+${maxAccel.toFixed(2)} G</strong></div>
      <div class="gg-stat-pill"><span>Max. Seitenkraft</span><strong>${maxLat.toFixed(2)} G</strong></div>
      <div class="gg-stat-pill"><span>Trail-Braking</span><strong>${Math.round((trailTotal / curveTotal) * 100)}%</strong></div>
    `;

    renderTopRidesList();
    renderSignatureCurves();
  }

  function renderTopRidesList() {
    const sortBy = document.getElementById('top-rides-sort')?.value || 'curvesPer10Km';
    const sorted = state.filteredRides.slice().sort((a, b) => {
      if (sortBy === 'maxLean') return getRideMaxLean(b) - getRideMaxLean(a);
      return (b[sortBy] || 0) - (a[sortBy] || 0);
    }).slice(0, 15);

    const wrap = document.getElementById('top-rides-list');
    wrap.innerHTML = sorted.map((r, i) => {
      let metric = '';
      if (sortBy === 'curvesPer10Km') metric = `${r.curvesPer10Km} / 10 km`;
      else if (sortBy === 'curveCount') metric = `${r.curveCount} Kurven`;
      else if (sortBy === 'maxLean') metric = `${getRideMaxLean(r).toFixed(1)}°`;
      else if (sortBy === 'flowScore') metric = `Flow ${r.flowScore}`;
      else if (sortBy === 'elevGainM') metric = `${r.elevGainM} hm`;
      else metric = `${r.distanceKm} km`;

      return `
        <div class="rank-item" data-open-3d="${escapeHtml(String(r.id))}">
          <div class="rank-left">
            <span class="rank-num">${i + 1}</span>
            <div style="min-width:0">
              <div class="rank-title">${escapeHtml(r.title)}</div>
              <div class="rank-meta">${r.date} · ${escapeHtml(r.regionGroup)} · ${r.distanceKm} km · ${r.elevGainM} hm</div>
            </div>
          </div>
          <div class="rank-right">
            <div class="rank-metric">${metric}</div>
            <div class="rank-sub">L ${getRideMaxLeft(r)}° / R ${getRideMaxRight(r)}°</div>
          </div>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('[data-open-3d]').forEach((el) => {
      el.addEventListener('click', () => openRideIn3D(el.getAttribute('data-open-3d')));
    });
  }

  function renderSignatureCurves() {
    const allowedIds = new Set(state.filteredRides.map((r) => String(r.id)));
    const baseCurves = (state.dataset.signatureCurves || []).filter((c) => allowedIds.has(String(c.rideId)));
    const importedCurves = [];
    for (const r of state.importedRides) {
      if (!allowedIds.has(String(r.id))) continue;
      for (const tc of (r.topCurves || [])) {
        importedCurves.push({
          ...tc,
          rideId: r.id,
          rideTitle: r.title,
          date: r.date,
          regionGroup: r.regionGroup
        });
      }
    }
    const curves = [...importedCurves, ...baseCurves]
      .sort((a, b) => (b.peakLean + b.apexSpeed * 0.06) - (a.peakLean + a.apexSpeed * 0.06))
      .slice(0, 20);
    const wrap = document.getElementById('signature-curves-list');
    if (!curves.length) {
      wrap.innerHTML = '<div class="kc-note-box">Keine Signature-Kurven im aktuellen Filter.</div>';
      return;
    }
    wrap.innerHTML = curves.map((c, i) => `
      <div class="rank-item" data-jump-ride="${escapeHtml(String(c.rideId))}" data-jump-idx="${c.trackIdx}">
        <div class="rank-left">
          <span class="rank-num">${i + 1}</span>
          <div style="min-width:0">
            <div class="rank-title">${c.dir === 'L' ? '◀ Links' : '▶ Rechts'} · ${escapeHtml(c.rideTitle)}</div>
            <div class="rank-meta">${c.date} · ${c.elev} m ü. NN · Brems-G −${c.entryBrakeG} · Exit +${c.exitAccelG}G</div>
          </div>
        </div>
        <div class="rank-right">
          <div class="rank-metric">${c.peakLean}°</div>
          <div class="rank-sub">${c.apexSpeed} km/h</div>
        </div>
      </div>
    `).join('');

    wrap.querySelectorAll('[data-jump-ride]').forEach((el) => {
      el.addEventListener('click', () => openRideIn3D(el.dataset.jumpRide, Number(el.dataset.jumpIdx || 0)));
    });
  }

  /* ========================================================================
     TAB 3: 3D MODEL & REPLAY
     ======================================================================== */
  function init3DListeners() {
    state.m3d.bikeView = new window.Kurven3D.Bike3DView(document.getElementById('canvas-3d-bike'));
    state.m3d.trackView = new window.Kurven3D.Track3DView(
  document.getElementById('canvas-3d-track'),
  (idx) => {
    state.m3d.manualMode = false;
    state.m3d.playing = false;
    document.getElementById('m3d-play-btn').textContent = '▶ Replay';
    state.m3d.idxFloat = idx;
    sync3DFromTrackIndex(idx);
    state.m3d.trackView.focusOnIndex(idx);
  }
);


    document.getElementById('m3d-ride-select')?.addEventListener('change', (e) => {
      const r = state.allRides.find((x) => String(x.id) === e.target.value);
      if (r) loadRideInto3D(r);
    });

    const playBtn = document.getElementById('m3d-play-btn');
    playBtn?.addEventListener('click', () => {
      state.m3d.manualMode = false;
      document.getElementById('m3d-manual-toggle')?.classList.remove('active');
      const maxI = state.m3d.ride?.track?.length ? state.m3d.ride.track.length - 1 : 0;
      if (!state.m3d.playing && maxI > 0 && state.m3d.idxFloat >= maxI - 0.05) {
        state.m3d.idxFloat = 0;
        sync3DFromTrackIndex(0);
      }
      state.m3d.playing = !state.m3d.playing;
      playBtn.textContent = state.m3d.playing ? '⏸ Pause' : '▶ Replay';
    });

    const speedSlider = document.getElementById('m3d-speed-slider');
    const speedInput = document.getElementById('m3d-speed-input');
    const applyReplaySpeed = (rawVal, syncInput = true) => {
      const val = Math.max(0.05, Math.min(10, Number(rawVal) || 0.05));
      state.m3d.speedMult = +val.toFixed(2);
      if (speedSlider) speedSlider.value = String(Math.min(6, state.m3d.speedMult));
      if (syncInput && speedInput) speedInput.value = String(state.m3d.speedMult);
      document.querySelectorAll('#m3d-speed-seg button').forEach((x) => {
        x.classList.toggle('active', Math.abs(parseFloat(x.dataset.spd) - state.m3d.speedMult) < 0.005);
      });
    };

    speedSlider?.addEventListener('input', () => applyReplaySpeed(speedSlider.value, true));
    speedInput?.addEventListener('input', () => {
      const parsed = parseFloat(String(speedInput.value).replace(',', '.'));
      if (!Number.isNaN(parsed) && parsed > 0) applyReplaySpeed(parsed, false);
    });
    speedInput?.addEventListener('change', () => {
      const parsed = parseFloat(String(speedInput.value).replace(',', '.'));
      applyReplaySpeed(Number.isNaN(parsed) ? state.m3d.speedMult : parsed, true);
    });

    document.querySelectorAll('#m3d-speed-seg button').forEach((b) => {
      b.addEventListener('click', () => applyReplaySpeed(parseFloat(b.dataset.spd) || 2.5, true));
    });

    const setTrackColorMode = (mode) => {
      document.querySelectorAll('#m3d-color-seg button').forEach((x) => {
        x.classList.toggle('active', x.dataset.mode === mode);
      });
      if (state.m3d.trackView) state.m3d.trackView.colorMode = mode;
      const legendEl = document.getElementById('m3d-track-color-legend');
      if (legendEl) {
        legendEl.textContent = mode === 'speed'
          ? 'Blau Langsam → Rot Schnell'
          : mode === 'gforce'
            ? 'Rot Bremsen · Grün Gas'
            : 'Cyan Links · Gold Rechts';
      }
    };

    const set3DFocusMode = (focus) => {
      state.m3d.focusMode = focus;
      document.querySelectorAll('#m3d-focus-seg button').forEach((x) => {
        x.classList.toggle('active', x.dataset.focus === focus);
      });
      const bikeHud = document.getElementById('m3d-bike-hud');
      if (bikeHud) bikeHud.setAttribute('data-focus', focus);
      if (focus !== 'all') setTrackColorMode(focus);
      const subEl = document.getElementById('m3d-telemetry-sub');
      if (subEl) {
        subEl.textContent = focus === 'lean'
          ? 'Fokus Schräglage (Cyan Links / Gold Rechts) · Klick springt direkt zur Stelle'
          : focus === 'speed'
            ? 'Fokus Geschwindigkeit (Smaragd) · Klick springt direkt zur Stelle'
            : focus === 'gforce'
              ? 'Fokus Bremsen (Rot) & Gas (Grün) in G · Klick springt direkt zur Stelle'
              : 'Schräglage (Gold/Cyan), Geschwindigkeit (Smaragd) & Höhenprofil (Fläche) · Klick springt direkt zur Stelle';
      }
      render3DTelemetryStrip();
    };

    document.querySelectorAll('#m3d-focus-seg button').forEach((b) => {
      b.addEventListener('click', () => set3DFocusMode(b.dataset.focus || 'all'));
    });

    document.querySelectorAll('#m3d-color-seg button').forEach((b) => {
      b.addEventListener('click', () => setTrackColorMode(b.dataset.mode || 'lean'));
    });

    document.getElementById('m3d-orbit-btn')?.addEventListener('click', (e) => {
      state.m3d.trackView.autoOrbit = !state.m3d.trackView.autoOrbit;
      e.currentTarget.classList.toggle('active', state.m3d.trackView.autoOrbit);
    });

    document.getElementById('m3d-reset-cam')?.addEventListener('click', () => {
      state.m3d.trackView.resetCamera();
    });

    const bikeCard = document.getElementById('m3d-bike-card');
    const manualBtn = document.getElementById('m3d-manual-toggle');
    manualBtn?.addEventListener('click', () => {
      state.m3d.manualMode = !state.m3d.manualMode;
      if (state.m3d.manualMode) {
        state.m3d.playing = false;
        playBtn.textContent = '▶ Replay';
      }
      manualBtn.classList.toggle('active', state.m3d.manualMode);
      manualBtn.setAttribute('aria-pressed', String(state.m3d.manualMode));
      bikeCard?.classList.toggle('sim-open', state.m3d.manualMode);
    });

    // 3D Showroom Fullscreen Toggle (iPhone & Desktop presentation mode)
    const fsBtn = document.getElementById('m3d-fullscreen-btn');
    const fsExitBtn = document.getElementById('m3d-fs-exit-btn');
    const setBikeFullscreen = (on) => {
      if (!bikeCard) return;
      bikeCard.classList.toggle('m3d-fullscreen', on);
      document.body.style.overflow = on ? 'hidden' : '';
      if (fsExitBtn) fsExitBtn.hidden = !on;
      if (fsBtn) {
        fsBtn.classList.toggle('active', on);
        fsBtn.setAttribute('aria-pressed', String(on));
      }
      requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    };
    fsBtn?.addEventListener('click', () => setBikeFullscreen(!bikeCard?.classList.contains('m3d-fullscreen')));
    fsExitBtn?.addEventListener('click', () => setBikeFullscreen(false));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && bikeCard?.classList.contains('m3d-fullscreen')) setBikeFullscreen(false);
    });

    // 1-Tap Showroom Demo Presets with smooth banking animation
    const PRESETS = {
      straight: { lean: 0, speed: 80, accX: 0 },
      left30: { lean: -30, speed: 86, accX: 0.05 },
      right35: { lean: 35, speed: 94, accX: 0.08 },
      trail: { lean: -28, speed: 64, accX: -0.38 }
    };
    let presetAnimId = null;
    document.querySelectorAll('#m3d-presets-bar .m3d-preset-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = PRESETS[btn.dataset.preset];
        if (!target) return;
        document.querySelectorAll('#m3d-presets-bar .m3d-preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
        state.m3d.manualMode = true;
        state.m3d.playing = false;
        if (playBtn) playBtn.textContent = '▶ Replay';
        manualBtn?.classList.add('active');
        bikeCard?.classList.add('sim-open');

        const sLean = parseFloat(document.getElementById('sim-lean-slider').value) || 0;
        const sSpd = parseFloat(document.getElementById('sim-speed-slider').value) || 75;
        const sAcc = parseFloat(document.getElementById('sim-accx-slider').value) || 0;
        if (presetAnimId) cancelAnimationFrame(presetAnimId);
        const startT = performance.now();
        const dur = 420;
        const step = (now) => {
          const u = Math.min(1, (now - startT) / dur);
          const ease = 1 - Math.pow(1 - u, 3);
          const ln = sLean + (target.lean - sLean) * ease;
          const sp = sSpd + (target.speed - sSpd) * ease;
          const ax = sAcc + (target.accX - sAcc) * ease;
          document.getElementById('sim-lean-slider').value = String(ln.toFixed(1));
          document.getElementById('sim-speed-slider').value = String(Math.round(sp));
          document.getElementById('sim-accx-slider').value = String(ax.toFixed(2));
          applyBikePhysics(ln, sp, ax, null, null);
          if (u < 1) presetAnimId = requestAnimationFrame(step);
        };
        presetAnimId = requestAnimationFrame(step);
      });
    });

    // Manual simulator sliders
    ['sim-lean-slider', 'sim-speed-slider', 'sim-accx-slider'].forEach((id) => {
      document.getElementById(id)?.addEventListener('input', () => {
        state.m3d.manualMode = true;
        state.m3d.playing = false;
        playBtn.textContent = '▶ Replay';
        manualBtn.classList.add('active');
        updateManualBikeFromSliders();
      });
    });

    // Track scrubber
    document.getElementById('m3d-scrubber')?.addEventListener('input', (e) => {
      if (!state.m3d.ride) return;
      state.m3d.manualMode = false;
      manualBtn.classList.remove('active');
      state.m3d.idxFloat = Number(e.target.value);
      sync3DFromTrackIndex(state.m3d.idxFloat);
    });

    // Click on telemetry strip jumps to index
    document.getElementById('chart-3d-telemetry')?.addEventListener('click', (e) => {
      if (!state.m3d.ride || !state.m3d.ride.track.length) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left - 42) / Math.max(1, rect.width - 56)));
      const idx = Math.round(frac * (state.m3d.ride.track.length - 1));
      state.m3d.manualMode = false;
      state.m3d.idxFloat = idx;
      sync3DFromTrackIndex(idx);
    });
  }

  function openRideIn3D(rideId, jumpIdx = 0) {
    const r = state.allRides.find((x) => String(x.id) === String(rideId));
    if (!r) return;
    loadRideInto3D(r, jumpIdx);
    switchTab('model3d');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`3D-Modell geladen: ${r.title}`);
  }

  function ensureTrackAccX(ride) {
    if (!ride || !Array.isArray(ride.track) || ride.track.length < 3) return;
    let maxAbs = 0;
    for (let i = 0; i < ride.track.length; i++) {
      maxAbs = Math.max(maxAbs, Math.abs(Number(ride.track[i][5] || 0)));
    }
    if (maxAbs >= 0.02) return;
    const pts = ride.track;
    const raw = new Array(pts.length).fill(0);
    for (let i = 1; i < pts.length; i++) {
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const dLat = (p1[0] - p0[0]) * DEG;
      const dLon = (p1[1] - p0[1]) * DEG;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(p0[0] * DEG) * Math.cos(p1[0] * DEG) * Math.sin(dLon / 2) ** 2;
      const dm = 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      if (dm >= 3) {
        const v0 = (Number(p0[3]) || 0) / 3.6;
        const v1 = (Number(p1[3]) || 0) / 3.6;
        raw[i] = Math.max(-0.85, Math.min(0.65, ((v1 * v1 - v0 * v0) / (2 * dm)) / 9.81));
      }
    }
    for (let i = 0; i < pts.length; i++) {
      const prev = raw[Math.max(0, i - 1)];
      const cur = raw[i];
      const next = raw[Math.min(pts.length - 1, i + 1)];
      pts[i][5] = +(0.25 * prev + 0.5 * cur + 0.25 * next).toFixed(2);
    }
  }

  function loadRideInto3D(ride, jumpIdx = 0) {
    ensureTrackAccX(ride);
    state.m3d.ride = ride;
    state.m3d.idxFloat = jumpIdx;
    state.m3d.manualMode = false;
    state.m3d.trackView.setRide(ride);

    const sel = document.getElementById('m3d-ride-select');
    if (sel) sel.value = String(ride.id);

    const scrubber = document.getElementById('m3d-scrubber');
    if (scrubber) {
      scrubber.max = Math.max(1, (ride.track?.length || 1) - 1);
      scrubber.value = String(jumpIdx);
    }

    document.getElementById('m3d-tour-meta').textContent =
      `${ride.distanceKm} km · ${ride.curveCount} Kurven · ${ride.elevGainM} hm · Flow ${ride.flowScore}`;

    const jumps = document.getElementById('m3d-curve-jumps');
    jumps.innerHTML = (ride.topCurves || []).map((tc, i) => `
      <button type="button" class="m3d-jump-btn" data-idx="${tc.trackIdx}">
        🔥 Kurve #${i + 1}: ${tc.dir === 'L' ? 'Links' : 'Rechts'} ${tc.peakLean}° @ ${tc.apexSpeed} km/h
      </button>
    `).join('');
    jumps.querySelectorAll('.m3d-jump-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetIdx = Number(btn.dataset.idx);
    state.m3d.manualMode = false;
    state.m3d.playing = false;
    document.getElementById('m3d-play-btn').textContent = '▶ Replay';
    state.m3d.idxFloat = targetIdx;
    sync3DFromTrackIndex(targetIdx);
    state.m3d.trackView.focusOnIndex(targetIdx);
  });
});

    sync3DFromTrackIndex(jumpIdx);
  }

  function updateManualBikeFromSliders() {
    const lean = parseFloat(document.getElementById('sim-lean-slider').value);
    const spd = parseFloat(document.getElementById('sim-speed-slider').value);
    const accX = parseFloat(document.getElementById('sim-accx-slider').value);
    applyBikePhysics(lean, spd, accX, null, null);
  }

  function sync3DFromTrackIndex(idxFloat) {
    const ride = state.m3d.ride;
    if (!ride || !ride.track || !ride.track.length) return;
    const maxI = ride.track.length - 1;
    const clamped = Math.max(0, Math.min(maxI, Number(idxFloat) || 0));
    const i0 = Math.floor(clamped);
    const i1 = Math.min(maxI, i0 + 1);
    const t = clamped - i0;
    // Smoothstep easing between sample points for fluid cornering transitions
    const s = t * t * (3 - 2 * t);

    const p0 = ride.track[i0]; // [lat, lon, elev, spd, lean, accX]
    const p1 = ride.track[i1];
    const elev = Math.round(p0[2] + (p1[2] - p0[2]) * s);
    const spd = p0[3] + (p1[3] - p0[3]) * s;
    const lean = p0[4] + (p1[4] - p0[4]) * s;
    const accX = p0[5] + (p1[5] - p0[5]) * s;

    state.m3d.trackView.activeIdx = clamped;

    const scrubber = document.getElementById('m3d-scrubber');
    if (scrubber) scrubber.value = clamped.toFixed(1);

    document.getElementById('sim-lean-slider').value = lean.toFixed(1);
    document.getElementById('sim-speed-slider').value = String(Math.max(20, Math.min(160, Math.round(spd))));
    document.getElementById('sim-accx-slider').value = accX.toFixed(2);

    const pct = Math.round((clamped / Math.max(1, maxI)) * 100);
    applyBikePhysics(lean, spd, accX, elev, pct);
    render3DTelemetryStrip();
  }

  function applyBikePhysics(lean, spd, accX, elev, pct) {
    state.m3d.bikeView.setState(lean, spd, accX);
    const latG = Math.tan(Math.max(-48, Math.min(48, lean)) * DEG);
    const totalG = Math.hypot(latG, accX);
    const vms = spd / 3.6;
    const radius = Math.abs(latG) > 0.03 ? Math.round((vms * vms) / (9.81 * Math.abs(latG))) : null;
    const dryRes = Math.max(0, Math.round((1 - totalG / 0.95) * 100));
    const wetRes = Math.max(0, Math.round((1 - totalG / 0.55) * 100));

    document.getElementById('sim-lean-val').textContent = `${lean > 0 ? '+' : ''}${lean.toFixed(1)}°`;
    document.getElementById('sim-speed-val').textContent = `${Math.round(spd)} km/h`;
    document.getElementById('sim-accx-val').textContent = `${accX > 0 ? '+' : ''}${accX.toFixed(2)} G`;

    document.getElementById('hud-lean').textContent = `${lean < -0.5 ? 'L ' : lean > 0.5 ? 'R ' : ''}${Math.abs(lean).toFixed(1)}°`;
    document.getElementById('hud-speed').textContent = `${Math.round(spd)} km/h`;
    document.getElementById('hud-latg').textContent = `${Math.abs(latG).toFixed(2)} G`;
    document.getElementById('hud-radius').textContent = radius ? `${radius} m` : '∞ m';
    const bikeAccEl = document.getElementById('hud-bike-accx');
    if (bikeAccEl) {
      const tag = accX < -0.05 ? ' · Bremse' : accX > 0.05 ? ' · Gas' : '';
      bikeAccEl.textContent = `${accX > 0.01 ? '+' : ''}${accX.toFixed(2)} G${tag}`;
      bikeAccEl.style.color = accX < -0.05 ? '#fb7185' : accX > 0.05 ? '#34d399' : '#f2f7f5';
    }
    document.getElementById('hud-grip-dry').textContent = `${dryRes}%`;
    document.getElementById('hud-grip-wet').textContent = `${wetRes}%`;

    if (elev !== null) document.getElementById('hud-elev').textContent = `${elev} m`;
    document.getElementById('hud-accx').textContent = `${accX > 0 ? '+' : ''}${accX.toFixed(2)} G`;
    if (pct !== null) document.getElementById('hud-progress').textContent = `${pct}%`;
  }

  function render3DTelemetryStrip() {
    if (!state.m3d.ride) return;
    window.KurvenCharts.drawTourTelemetryStrip(
      document.getElementById('chart-3d-telemetry'),
      state.m3d.ride.track,
      Math.round(state.m3d.idxFloat),
      state.m3d.focusMode
    );
  }

  /* ========================================================================
     TAB 4: TRAINING COACH (Real Telemetry A/B + Pre/Post-Ride Missions)
     ======================================================================== */
  function initCoachListeners() {
    // Comparator mode switch (Schräglagen vs Dynamik-Delta)
    document.querySelectorAll('#cmp-mode-seg button').forEach((b) => {
      b.addEventListener('click', () => {
        document.querySelectorAll('#cmp-mode-seg button').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        state.cmpMode = b.dataset.mode;
        renderComparator();
      });
    });

    ['cmp-ride-a', 'cmp-ride-b'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', renderComparator);
    });

    // Mission view switcher (1. Pre-Ride vs 2. Post-Ride)
    document.querySelectorAll('#mission-mode-seg button').forEach((b) => {
      b.addEventListener('click', () => switchMissionView(b.dataset.view));
    });

    // Pre-Ride route designer parameters -> auto-design new route & update targets
    ['mission-start-hub', 'briefing-scenario', 'briefing-focus'].forEach((id) => {
      document.getElementById(id)?.addEventListener('change', () => {
        state.routeVariantIdx = 0;
        refreshDesignedMissionRoute(true);
      });
    });

    // Fine-grained km slider & number input synced + debounced OSRM calibration
    let kmDebounce = null;
    const kmSlider = document.getElementById('mission-target-km-slider');
    const kmNum = document.getElementById('mission-target-km');
    const triggerKmChange = () => {
      clearTimeout(kmDebounce);
      kmDebounce = setTimeout(() => {
        state.routeVariantIdx = 0;
        refreshDesignedMissionRoute(false);
      }, 280);
    };
    kmSlider?.addEventListener('input', () => {
      if (kmNum) kmNum.value = kmSlider.value;
      triggerKmChange();
    });
    kmNum?.addEventListener('input', () => {
      const v = Math.max(40, Math.min(350, Number(kmNum.value) || 120));
      if (kmSlider) kmSlider.value = String(v);
      triggerKmChange();
    });

    document.getElementById('mission-alt-route-btn')?.addEventListener('click', () => {
      state.routeVariantIdx++;
      refreshDesignedMissionRoute(false);
    });

    document.getElementById('mission-save-btn')?.addEventListener('click', saveNewMission);
    document.getElementById('mission-gpx-btn')?.addEventListener('click', exportDesignedMissionGpx);
    document.getElementById('eval-mission-select')?.addEventListener('change', renderPostRideResult);
    document.getElementById('eval-run-btn')?.addEventListener('click', runMissionEvaluation);
    document.getElementById('eval-goto-import-btn')?.addEventListener('click', () => switchTab('import'));
    document.getElementById('eval-delete-mission-btn')?.addEventListener('click', deleteSelectedMission);

    initHomeAddressModal();
  }

  function updateHomeOptionLabel() {
    const hub = window.KurvenCoach.getDefaultStartHub();
    const custom = window.KurvenCoach.loadSavedHomeAddress();
    const opt = document.getElementById('mission-home-opt');
    if (opt) opt.textContent = custom ? `🏠 ${hub.name}` : `Heimatort (${hub.name})`;
    const hint = document.getElementById('kc-home-current-hint');
    if (hint) hint.textContent = custom ? `Aktiv: ${hub.name} (${hub.lat.toFixed(4)}, ${hub.lon.toFixed(4)})` : `Standard: ${hub.name}`;
    const resetBtn = document.getElementById('kc-home-reset-btn');
    if (resetBtn) resetBtn.hidden = !custom;
  }

  function initHomeAddressModal() {
    const modal = document.getElementById('kc-home-modal');
    const openBtn = document.getElementById('mission-home-btn');
    const closeBtn = document.getElementById('kc-home-close');
    const gpsBtn = document.getElementById('kc-home-gps-btn');
    const form = document.getElementById('kc-home-search-form');
    const input = document.getElementById('kc-home-search-input');
    const results = document.getElementById('kc-home-results');
    const resetBtn = document.getElementById('kc-home-reset-btn');

    updateHomeOptionLabel();

    const applyAndClose = (addr) => {
      window.KurvenCoach.saveHomeAddress(addr);
      updateHomeOptionLabel();
      const sel = document.getElementById('mission-start-hub');
      if (sel) sel.value = 'home';
      if (modal) modal.hidden = true;
      state.routeVariantIdx = 0;
      refreshDesignedMissionRoute(false);
      showToast(addr ? `Startadresse lokal gespeichert: ${addr.name}` : 'Startadresse zurückgesetzt.');
    };

    openBtn?.addEventListener('click', () => {
      updateHomeOptionLabel();
      if (results) results.innerHTML = '';
      if (modal) modal.hidden = false;
    });
    closeBtn?.addEventListener('click', () => { if (modal) modal.hidden = true; });
    modal?.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });

    resetBtn?.addEventListener('click', () => applyAndClose(null));

    gpsBtn?.addEventListener('click', () => {
      if (!navigator.geolocation) { showToast('GPS auf diesem Gerät nicht verfügbar.'); return; }
      gpsBtn.textContent = '⏳ Ermittle GPS-Position…';
      navigator.geolocation.getCurrentPosition(async (pos) => {
        const lat = +pos.coords.latitude.toFixed(5);
        const lon = +pos.coords.longitude.toFixed(5);
        let name = `Meine GPS-Adresse (${lat.toFixed(3)}, ${lon.toFixed(3)})`;
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=de`);
          if (res.ok) {
            const j = await res.json();
            const a = j.address || {};
            const road = [a.road, a.house_number].filter(Boolean).join(' ');
            const city = a.city || a.town || a.village || a.municipality || '';
            if (road && city) name = `${road}, ${city}`;
            else if (city) name = city;
          }
        } catch {}
        gpsBtn.textContent = '🎯 Aktuellen GPS-Standort als Start fixieren';
        applyAndClose({ name, lat, lon });
      }, () => {
        gpsBtn.textContent = '🎯 Aktuellen GPS-Standort als Start fixieren';
        showToast('GPS-Freigabe abgelehnt oder nicht verfügbar.');
      }, { enableHighAccuracy: true, timeout: 8000 });
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const q = (input?.value || '').trim();
      if (!q) return;
      results.innerHTML = '<div class="kc-note-box">Suche Adresse…</div>';
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=de&q=${encodeURIComponent(q)}`);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const items = await res.json();
        if (!items.length) {
          results.innerHTML = '<div class="kc-note-box">Keine Adresse gefunden. Bitte Straße + Ort prüfen.</div>';
          return;
        }
        results.innerHTML = items.map((it, idx) =>
          `<button type="button" class="kc-home-res-btn" data-addr-idx="${idx}">📍 ${escapeHtml(it.display_name)}</button>`
        ).join('');
        results.querySelectorAll('[data-addr-idx]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const it = items[Number(btn.getAttribute('data-addr-idx'))];
            const shortName = it.display_name.split(',').slice(0, 2).join(',').trim();
            applyAndClose({ name: shortName, lat: +Number(it.lat).toFixed(5), lon: +Number(it.lon).toFixed(5) });
          });
        });
      } catch {
        results.innerHTML = '<div class="kc-note-box">Adresssuche aktuell nicht erreichbar.</div>';
      }
    });
  }

  function switchMissionView(view) {
    state.missionView = view;
    document.querySelectorAll('#mission-mode-seg button').forEach((x) => x.classList.toggle('active', x.dataset.view === view));
    document.getElementById('mission-plan-view').hidden = view !== 'plan';
    document.getElementById('mission-eval-view').hidden = view !== 'eval';
    if (view === 'eval') populateMissionEvalSelectors();
  }

  let latestCoachEval = null;

  function renderCoach() {
    latestCoachEval = window.KurvenCoach.evaluateRider(state.filteredRides, state.calibrated);
    document.getElementById('coach-overall-badge').textContent = `Gesamt-Index ${latestCoachEval.overall} / 100`;

    window.KurvenCharts.drawCoachRadar(document.getElementById('chart-coach-radar'), latestCoachEval.dims);

    document.getElementById('coach-dimension-pills').innerHTML = latestCoachEval.dims.map((d) => `
      <div class="coach-dim-pill"><span>${escapeHtml(d.label)}</span><strong>${d.score}</strong></div>
    `).join('');

    document.getElementById('coach-findings-list').innerHTML = latestCoachEval.findings.map((f) => `
      <div class="finding-card ${f.type}">
        <div class="finding-head">
          <span class="finding-title">${escapeHtml(f.title)}</span>
          <span class="finding-metric">${escapeHtml(f.metric)}</span>
        </div>
        <p class="finding-body">${escapeHtml(f.body)}</p>
      </div>
    `).join('');

    populateCoachTourSelectors();
    renderComparator();
    refreshDesignedMissionRoute(false);
    populateMissionEvalSelectors();
    renderDrills();
  }

  function populateCoachTourSelectors() {
    const sorted = state.allRides.slice().sort((a, b) => b.curvesPer10Km - a.curvesPer10Km);
    const opts = sorted.map((r) =>
      `<option value="${escapeHtml(String(r.id))}">${r.date} · ${escapeHtml(r.title)} (${r.curveCount} Kurven · Flow ${r.flowScore})</option>`
    ).join('');

    const selA = document.getElementById('cmp-ride-a');
    const selB = document.getElementById('cmp-ride-b');
    const prevA = selA.value, prevB = selB.value;
    selA.innerHTML = opts;
    selB.innerHTML = opts;
    if (prevA && [...selA.options].some((o) => o.value === prevA)) selA.value = prevA;
    else if (sorted.length > 1) selA.value = String(sorted[Math.min(4, sorted.length - 1)].id);
    if (prevB && [...selB.options].some((o) => o.value === prevB)) selB.value = prevB;
    else if (sorted.length > 0) selB.value = String(sorted[0].id);

    const actSel = document.getElementById('eval-actual-ride');
    const prevAct = actSel.value;
    const byDate = state.allRides.slice().sort((a, b) => b.ts - a.ts);
    actSel.innerHTML = byDate.map((r) =>
      `<option value="${escapeHtml(String(r.id))}">${r.imported ? '★ ' : ''}${r.date} · ${escapeHtml(r.title)} (Flow ${r.flowScore})</option>`
    ).join('');
    if (prevAct && [...actSel.options].some((o) => o.value === prevAct)) actSel.value = prevAct;
  }

  function renderComparator() {
    const idA = document.getElementById('cmp-ride-a')?.value;
    const idB = document.getElementById('cmp-ride-b')?.value;
    const rideA = state.allRides.find((r) => String(r.id) === idA);
    const rideB = state.allRides.find((r) => String(r.id) === idB);
    if (!rideA || !rideB) return;

    window.KurvenCoach.drawCompareCanvas(document.getElementById('canvas-coach-compare'), rideA, rideB, state.cmpMode);

    const dFlow = rideB.flowScore - rideA.flowScore;
    const dSmooth = rideB.smoothnessScore - rideA.smoothnessScore;
    const dAsym = +(Math.abs(rideA.asymP95) - Math.abs(rideB.asymP95)).toFixed(1); // positive = better symmetry in B
    const dMax = +(getRideMaxLean(rideB) - getRideMaxLean(rideA)).toFixed(1);

    document.getElementById('cmp-delta-row').innerHTML = `
      <div class="cmp-delta-pill"><span>Δ Flow (B vs A)</span><strong class="${dFlow >= 0 ? 'pos' : 'neg'}">${dFlow >= 0 ? '+' : ''}${dFlow}</strong></div>
      <div class="cmp-delta-pill"><span>Δ Smoothness</span><strong class="${dSmooth >= 0 ? 'pos' : 'neg'}">${dSmooth >= 0 ? '+' : ''}${dSmooth}</strong></div>
      <div class="cmp-delta-pill"><span>Symmetrie-Gewinn</span><strong class="${dAsym >= 0 ? 'pos' : 'neg'}">${dAsym >= 0 ? '+' : ''}${dAsym}°</strong></div>
      <div class="cmp-delta-pill"><span>Δ Max. Schräglage</span><strong>${dMax >= 0 ? '+' : ''}${dMax}°</strong></div>
    `;

    // Real Top-Curves Dissection of Tour B
    const topC = (rideB.topCurves || []).slice(0, 3);
    const cList = document.getElementById('cmp-corners-list');
    cList.innerHTML = topC.map((tc, i) => `
      <div class="cmp-corner-row">
        <div>
          <strong>Tour B · Kurve #${i + 1} (${tc.dir === 'L' ? '◀ Links' : '▶ Rechts'} ${tc.peakLean}°)</strong>
          <div class="cmp-corner-meta">Brems −${tc.entryBrakeG}G → Scheitel ${tc.apexSpeed} km/h → Exit +${tc.exitAccelG}G${tc.trailBrake ? ' · Trail-Brake ✓' : ''}</div>
        </div>
        <button type="button" class="tbl-action-btn" data-cmp-3d="${escapeHtml(String(rideB.id))}" data-cmp-idx="${tc.trackIdx}">3D</button>
      </div>
    `).join('');

    cList.querySelectorAll('[data-cmp-3d]').forEach((btn) => {
      btn.addEventListener('click', () => openRideIn3D(btn.getAttribute('data-cmp-3d'), Number(btn.getAttribute('data-cmp-idx') || 0)));
    });
  }

  let routeReqSeq = 0;
  async function refreshDesignedMissionRoute(forceTargets) {
    if (!latestCoachEval) return;
    const seq = ++routeReqSeq;
    const startHubId = document.getElementById('mission-start-hub')?.value || 'home';
    const targetKm = Math.max(40, Math.min(350, Number(document.getElementById('mission-target-km')?.value) || 120));
    const scenario = document.getElementById('briefing-scenario')?.value || 'hausrunde';
    const focus = document.getElementById('briefing-focus')?.value || 'auto';

    // Update target inputs based on personal season baseline + chosen focus/scenario
    const tgt = window.KurvenCoach.suggestTargets(null, latestCoachEval, focus, scenario);
    if (forceTargets || !document.getElementById('tgt-flow').dataset.touched) {
      document.getElementById('tgt-flow').value = tgt.flow;
      document.getElementById('tgt-smooth').value = tgt.smooth;
      document.getElementById('tgt-asym').value = tgt.asymMax;
      document.getElementById('tgt-trail').value = tgt.trailMin;
      document.getElementById('tgt-kamm').value = tgt.kammMax;
    }

    const titleEl = document.getElementById('designed-route-title');
    const metaEl = document.getElementById('designed-route-meta');
    if (titleEl) titleEl.textContent = 'Berechne reale Straßen-Rundtour…';
    if (metaEl) metaEl.textContent = `Prüfe echte OSRM-Straßenentfernungen für ${targetKm} ± 10 km…`;

    let route;
    try {
      route = await window.KurvenCoach.designTrainingRoute({
        startHubId,
        targetKm,
        scenario,
        focus,
        variantIdx: state.routeVariantIdx
      });
    } catch (err) {
      if (seq !== routeReqSeq) return;
      if (titleEl) titleEl.textContent = 'Straßen-Routing momentan offline';
      if (metaEl) metaEl.textContent = err.message || 'Bitte Internetverbindung prüfen.';
      return;
    }
    if (seq !== routeReqSeq) return; // superseded by newer request
    state.designedRoute = route;

    const hrs = Math.floor(route.durationMin / 60);
    const mins = route.durationMin % 60;
    const tolBadge = route.withinTol ? '✓ im Zielbereich' : `Δ ${Math.abs(route.distanceKm - route.targetKm).toFixed(1)} km`;
    if (titleEl) titleEl.textContent = `🗺️ ${route.name}`;
    if (metaEl) metaEl.textContent = `Ab ${route.startName} · ${route.distanceKm} km (${tolBadge}) · ca. ${hrs}h ${String(mins).padStart(2, '0')}m · ${route.curveCount} Kurven · ${route.hairpinEst} Kehren · ~${route.elevEst} hm`;
    document.getElementById('designed-route-why').textContent = route.why;

    const wpsWrap = document.getElementById('designed-route-wps');
    wpsWrap.innerHTML = route.waypoints.slice(1, -1).map((wp, i) =>
      `<span class="designed-wp-pill"><strong>${i + 1}</strong>${escapeHtml(wp.name)}</span>`
    ).join('');

    window.KurvenCoach.drawRoutePreview(document.getElementById('canvas-mission-route'), route);

    // Update 1-click Google Maps & Apple Maps direct navigation links
    const naviUrls = window.KurvenCoach.buildExternalNaviUrls(route);
    const gLink = document.getElementById('mission-gmaps-link');
    const aLink = document.getElementById('mission-apple-link');
    if (gLink) gLink.href = naviUrls.gmaps;
    if (aLink) aLink.href = naviUrls.appleMaps;

    const missions = window.KurvenCoach.loadMissions();
    document.getElementById('mission-count-hint').textContent = `${missions.length} gespeicherte Mission${missions.length === 1 ? '' : 'en'}`;
  }

  async function handleAutoGpxFromUrl() {
    const p = new URLSearchParams(window.location.search);
    if (p.get('auto_gpx') !== '1') return;
    switchTab('coach');
    const hub = p.get('hub') || 'home';
    const km = Number(p.get('km')) || 120;
    const scenario = p.get('sc') || 'hausrunde';
    const focus = p.get('fc') || 'auto';
    const variantIdx = Number(p.get('v')) || 0;

    if (document.getElementById('mission-start-hub')) document.getElementById('mission-start-hub').value = hub;
    if (document.getElementById('mission-target-km')) document.getElementById('mission-target-km').value = String(km);
    if (document.getElementById('mission-target-km-slider')) document.getElementById('mission-target-km-slider').value = String(km);
    if (document.getElementById('briefing-scenario')) document.getElementById('briefing-scenario').value = scenario;
    if (document.getElementById('briefing-focus')) document.getElementById('briefing-focus').value = focus;
    state.routeVariantIdx = variantIdx;

    await refreshDesignedMissionRoute(true);
    await exportDesignedMissionGpx(true);
    window.history.replaceState(null, '', window.location.pathname + '?tab=coach');
  }

  async function exportDesignedMissionGpx(forceDirectDownload = false) {
    if (!state.designedRoute) {
      showToast('Route wird noch entworfen – bitte kurz warten.');
      return;
    }
    const route = state.designedRoute;
    const focusSel = document.getElementById('briefing-focus');
    const focusText = focusSel ? focusSel.options[focusSel.selectedIndex].text : 'Kurventraining';
    const targets = {
      flow: Number(document.getElementById('tgt-flow').value) || 70,
      smooth: Number(document.getElementById('tgt-smooth').value) || 80,
      asymMax: Number(document.getElementById('tgt-asym').value) || 1.8,
      trailMin: Number(document.getElementById('tgt-trail').value) || 15,
      kammMax: Number(document.getElementById('tgt-kamm').value) || 70
    };
    const title = `Kurvenchronik - ${route.name}`;
    const gpxXml = window.KurvenCoach.buildDesignedRouteGpx(route, title, targets, focusText);
    if (!gpxXml) { showToast('GPX konnte nicht erzeugt werden.'); return; }

    const autoParams = new URLSearchParams({
      auto_gpx: '1',
      hub: document.getElementById('mission-start-hub')?.value || 'home',
      km: String(route.targetKm || 120),
      sc: document.getElementById('briefing-scenario')?.value || 'hausrunde',
      fc: document.getElementById('briefing-focus')?.value || 'auto',
      v: String(state.routeVariantIdx || 0)
    });

    const res = await window.KurvenCoach.downloadGpxFile(title, gpxXml, autoParams.toString(), forceDirectDownload);
    if (res && res.ok) {
      showToast(`✓ GPX gespeichert (${res.filename}) – bereit für plan.tomtom.com!`);
    } else if (res && res.needsExportDialog) {
      const modal = document.getElementById('kc-gpx-modal');
      const safariLink = document.getElementById('kc-gpx-safari-link');
      const sub = document.getElementById('kc-gpx-modal-sub');
      if (sub) sub.textContent = `${res.filename} · ${route.distanceKm} km · ${res.sizeKb} KB`;
      if (safariLink) safariLink.href = `${window.location.origin}${window.location.pathname}?${autoParams.toString()}`;
      if (modal) modal.hidden = false;
    }
  }

  document.addEventListener('click', (e) => {
    if (e.target?.id === 'kc-gpx-close' || e.target?.id === 'kc-gpx-modal') {
      const m = document.getElementById('kc-gpx-modal');
      if (m) m.hidden = true;
    }
  });

  function saveNewMission() {
    const route = state.designedRoute;
    const title = route ? `${route.name} (${route.distanceKm} km)` : 'Geplante Trainingsfahrt';

    const mission = {
      id: 'm-' + Date.now(),
      createdAt: new Date().toISOString().slice(0, 10),
      title,
      routeName: route ? route.name : title,
      scenario: document.getElementById('briefing-scenario')?.value || 'hausrunde',
      focus: document.getElementById('briefing-focus')?.value || 'auto',
      targets: {
        flow: Number(document.getElementById('tgt-flow').value) || 70,
        smooth: Number(document.getElementById('tgt-smooth').value) || 80,
        asymMax: Number(document.getElementById('tgt-asym').value) || 1.8,
        trailMin: Number(document.getElementById('tgt-trail').value) || 15,
        kammMax: Number(document.getElementById('tgt-kamm').value) || 70
      },
      lastEval: null
    };

    const list = window.KurvenCoach.loadMissions();
    list.unshift(mission);
    window.KurvenCoach.saveMissions(list);
    document.getElementById('mission-count-hint').textContent = `${list.length} gespeicherte Mission${list.length === 1 ? '' : 'en'}`;
    showToast(`Mission gespeichert: ${title}`);
    switchMissionView('eval');
  }

  function populateMissionEvalSelectors() {
    const missions = window.KurvenCoach.loadMissions();
    const sel = document.getElementById('eval-mission-select');
    const delBtn = document.getElementById('eval-delete-mission-btn');

    if (!missions.length) {
      sel.innerHTML = '<option value="">Noch keine Mission angelegt (zuerst unter 1. Pre-Ride speichern)</option>';
      delBtn.hidden = true;
      document.getElementById('eval-result-box').innerHTML =
        '<div class="kc-note-box">Lege zuerst unter <strong>1. Pre-Ride</strong> eine Trainings-Mission für eine Strecke an. Danach kannst du hier jede gefahrene oder frisch importierte RideLink-Tour direkt gegen deine Soll-Vorgaben auswerten.</div>';
      return;
    }

    delBtn.hidden = false;
    const prev = sel.value;
    sel.innerHTML = missions.map((m) =>
      `<option value="${m.id}">${m.createdAt} · ${escapeHtml(m.title)}${m.lastEval ? ` (${m.lastEval.scorePct}%)` : ''}</option>`
    ).join('');
    if (prev && [...sel.options].some((o) => o.value === prev)) sel.value = prev;
    renderPostRideResult();
  }

  function runMissionEvaluation() {
    const missions = window.KurvenCoach.loadMissions();
    const mId = document.getElementById('eval-mission-select')?.value;
    const rId = document.getElementById('eval-actual-ride')?.value;
    const mission = missions.find((m) => m.id === mId);
    const actualRide = state.allRides.find((r) => String(r.id) === rId);
    if (!mission || !actualRide) {
      showToast('Bitte zuerst eine Mission und eine gefahrene Tour wählen.');
      return;
    }

    const result = window.KurvenCoach.evaluateMissionAgainstRide(mission, actualRide);
    mission.lastEval = {
      rideId: String(actualRide.id),
      rideTitle: actualRide.title,
      rideDate: actualRide.date,
      ...result
    };
    window.KurvenCoach.saveMissions(missions);
    populateMissionEvalSelectors();
    showToast(`Auswertung gespeichert: ${result.scorePct}% Zielerfüllung!`);
  }

  function renderPostRideResult() {
    const missions = window.KurvenCoach.loadMissions();
    const mId = document.getElementById('eval-mission-select')?.value;
    const mission = missions.find((m) => m.id === mId);
    const box = document.getElementById('eval-result-box');
    if (!mission) { box.innerHTML = ''; return; }

    if (!mission.lastEval) {
      const t = mission.targets;
      box.innerHTML = `
        <div class="kc-note-box">
          <strong>Offene Mission „${escapeHtml(mission.title)}“</strong><br/>
          Soll-Ziele: Flow ≥ <code>${t.flow}</code> · Smoothness ≥ <code>${t.smooth}</code> · L/R Δ ≤ <code>${t.asymMax}°</code> · Trail-Braking ≥ <code>${t.trailMin}%</code> · Kamm ≤ <code>${t.kammMax}%</code>.<br/>
          Wähle oben die gefahrene Tour und klicke <strong>„Soll / Ist auswerten“</strong>.
        </div>
      `;
      return;
    }

    const ev = mission.lastEval;
    const scoreCls = ev.scorePct >= 80 ? '' : ev.scorePct >= 55 ? 'mid' : 'low';
    box.innerHTML = `
      <div class="eval-header-card">
        <div>
          <div style="font-size:0.72rem;color:var(--text-muted);text-transform:uppercase">Zielerfüllung · ${escapeHtml(ev.rideTitle)} (${ev.rideDate})</div>
          <div class="eval-score-big ${scoreCls}">${ev.scorePct}% erreicht</div>
        </div>
        <div class="eval-verdict">${escapeHtml(ev.verdict)}</div>
      </div>
      <div class="eval-checks-list">
        ${ev.checks.map((c) => `
          <div class="eval-check-row ${c.status}">
            <strong>${escapeHtml(c.label)}</strong>
            <span style="font-family:var(--font-mono);color:var(--text-muted)">Soll ${escapeHtml(c.targetStr)}</span>
            <span style="font-family:var(--font-mono);font-weight:700">Ist ${escapeHtml(c.actualStr)}</span>
            <span style="font-family:var(--font-mono);font-size:0.72rem;color:var(--text-secondary)">${escapeHtml(c.deltaStr)}</span>
            <span class="eval-badge ${c.status}">${c.status === 'pass' ? '✓ Top' : c.status === 'close' ? '≈ Knapp' : '✕ Offen'}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  function deleteSelectedMission() {
    const mId = document.getElementById('eval-mission-select')?.value;
    if (!mId) return;
    const list = window.KurvenCoach.loadMissions().filter((m) => m.id !== mId);
    window.KurvenCoach.saveMissions(list);
    populateMissionEvalSelectors();
    document.getElementById('mission-count-hint').textContent = `${list.length} gespeicherte Mission${list.length === 1 ? '' : 'en'}`;
    showToast('Mission gelöscht.');
  }

  function renderDrills() {
    const done = window.KurvenCoach.loadDoneDrills();
    const drills = window.KurvenCoach.DRILLS;
    document.getElementById('coach-drills-progress').textContent = `${done.size} / ${drills.length} erledigt`;

    const grid = document.getElementById('coach-drills-grid');
    grid.innerHTML = drills.map((d) => {
      const isDone = done.has(d.id);
      return `
        <div class="drill-card ${isDone ? 'done' : ''}" data-drill-id="${d.id}" role="button" tabindex="0">
          <div class="drill-top">
            <span class="drill-week">${escapeHtml(d.week)}</span>
            <span class="drill-check">${isDone ? '✓' : ''}</span>
          </div>
          <div class="drill-title">${escapeHtml(d.title)}</div>
          <p class="drill-desc">${escapeHtml(d.desc)}</p>
          <span class="drill-kpi">${escapeHtml(d.kpi)}</span>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('.drill-card').forEach((card) => {
      card.addEventListener('click', () => {
        const id = card.dataset.drillId;
        const set = window.KurvenCoach.loadDoneDrills();
        if (set.has(id)) set.delete(id); else set.add(id);
        window.KurvenCoach.saveDoneDrills(set);
        renderDrills();
      });
    });
  }

  /* ========================================================================
     TAB 5: ARCHIVE
     ======================================================================== */
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'archive-search') renderArchive();
  });
  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'archive-sort') renderArchive();
  });

  function focusSingleRide(rideId) {
    const r = state.allRides.find((x) => String(x.id) === String(rideId));
    if (!r) return;
    state.filters.rideId = String(r.id);
    const rideSel = document.getElementById('filter-ride');
    if (rideSel) rideSel.value = String(r.id);
    applyFiltersAndRender();
    switchTab('overview');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    showToast(`Einzeltour-Fokus: ${r.title}`);
  }

  function renderArchive() {
    const q = (document.getElementById('archive-search')?.value || '').trim().toLowerCase();
    const sortBy = document.getElementById('archive-sort')?.value || 'ts';

    const list = state.filteredRides.filter((r) => {
      if (!q) return true;
      return (r.title + ' ' + r.region + ' ' + r.regionGroup + ' ' + r.country + ' ' + r.date).toLowerCase().includes(q);
    }).sort((a, b) => {
      if (sortBy === 'maxLean') return getRideMaxLean(b) - getRideMaxLean(a);
      return (b[sortBy] || 0) - (a[sortBy] || 0);
    });

    const tbody = document.getElementById('archive-tbody');
    tbody.innerHTML = list.length ? list.map((r) => `
      <tr>
        <td>
          <div class="tbl-tour-title">${escapeHtml(r.title)} ${r.source === 'cloud' ? '<span class="tbl-pill cloud">☁️ Moppedtagebuch</span>' : r.imported ? '<span class="tbl-pill">📁 Import</span>' : ''}</div>
          <div class="tbl-tour-date">${r.date} · ${r.time} Uhr</div>
        </td>
        <td><span class="tbl-pill">${escapeHtml(r.regionGroup)}</span> <span class="tbl-pill">${escapeHtml(r.rideType)}</span></td>
        <td style="font-family:var(--font-mono)">${r.distanceKm} km</td>
        <td style="font-family:var(--font-mono)">${r.elevGainM} m</td>
        <td style="font-family:var(--font-mono)"><strong>${r.curveCount}</strong> <span style="color:var(--text-muted)">(${r.leftCount}L/${r.rightCount}R)</span></td>
        <td style="font-family:var(--font-mono)">L ${getRideMaxLeft(r)}° · R ${getRideMaxRight(r)}°</td>
        <td style="font-family:var(--font-mono);color:var(--accent-emerald);font-weight:700">${r.flowScore}</td>
        <td>
          <div class="tbl-actions">
            <button type="button" class="tbl-action-btn focus-btn" data-focus-ride="${escapeHtml(String(r.id))}" title="Statistik &amp; Telemetrie auf diese Tour fokussieren">📊 Fokus</button>
            <button type="button" class="tbl-action-btn" data-open-3d="${escapeHtml(String(r.id))}">🏍️ 3D</button>
          </div>
        </td>
      </tr>
    `).join('') : `<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--text-muted)">Keine Touren für den aktuellen Filter gefunden.</td></tr>`;

    tbody.querySelectorAll('[data-open-3d]').forEach((btn) => {
      btn.addEventListener('click', () => openRideIn3D(btn.getAttribute('data-open-3d')));
    });
    tbody.querySelectorAll('[data-focus-ride]').forEach((btn) => {
      btn.addEventListener('click', () => focusSingleRide(btn.getAttribute('data-focus-ride')));
    });

    const cardsWrap = document.getElementById('archive-mobile-cards');
    if (cardsWrap) {
      cardsWrap.innerHTML = list.length ? list.map((r) => `
        <article class="arc-card" data-card-ride="${escapeHtml(String(r.id))}">
          <div class="arc-card-top">
            <div class="arc-card-title">${escapeHtml(r.title)}</div>
            <div class="arc-card-date">${r.date}</div>
          </div>
          <div class="arc-card-kpis">
            <div class="arc-kpi">
              <span class="arc-kpi-lbl">Distanz</span>
              <span class="arc-kpi-val">${r.distanceKm} km</span>
            </div>
            <div class="arc-kpi">
              <span class="arc-kpi-lbl">Kurven</span>
              <span class="arc-kpi-val">${r.curveCount}</span>
            </div>
            <div class="arc-kpi">
              <span class="arc-kpi-lbl">Max. Lage</span>
              <span class="arc-kpi-val gold">${getRideMaxLean(r)}°</span>
            </div>
            <div class="arc-kpi">
              <span class="arc-kpi-lbl">Flow</span>
              <span class="arc-kpi-val emerald">${r.flowScore}</span>
            </div>
          </div>
          <div class="arc-card-foot">
            <div class="arc-card-tags">
              ${r.source === 'cloud' ? '<span class="tbl-pill cloud">☁️ Sync</span>' : ''}
              <span class="tbl-pill">${escapeHtml(r.regionGroup)}</span>
              <span class="tbl-pill">${r.elevGainM} hm</span>
            </div>
            <div class="arc-card-btns">
              <button type="button" class="tbl-action-btn focus-btn" data-focus-ride="${escapeHtml(String(r.id))}">📊 Fokus</button>
              <button type="button" class="tbl-action-btn" data-open-3d="${escapeHtml(String(r.id))}">🏍️ 3D</button>
            </div>
          </div>
        </article>
      `).join('') : `<div class="arc-empty">Keine Touren für den aktuellen Filter gefunden.</div>`;

      cardsWrap.querySelectorAll('[data-open-3d]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          openRideIn3D(btn.getAttribute('data-open-3d'));
        });
      });
      cardsWrap.querySelectorAll('[data-focus-ride]').forEach((btn) => {
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          focusSingleRide(btn.getAttribute('data-focus-ride'));
        });
      });
      cardsWrap.querySelectorAll('.arc-card[data-card-ride]').forEach((card) => {
        card.addEventListener('click', () => openRideIn3D(card.getAttribute('data-card-ride')));
      });
    }
  }

  /* ========================================================================
     TAB 6: IMPORT
     ======================================================================== */
  function initImportListeners() {
    const dropzone = document.getElementById('kc-dropzone');
    const fileInput = document.getElementById('kc-file-input');

    dropzone?.addEventListener('click', () => fileInput?.click());
    dropzone?.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer?.files?.length) handleImportFiles(e.dataTransfer.files);
    });
    fileInput?.addEventListener('change', (e) => {
      if (e.target.files?.length) handleImportFiles(e.target.files);
      fileInput.value = '';
    });

    document.getElementById('cloud-sync-now-btn')?.addEventListener('click', () => runCloudSync(true));

    document.getElementById('clear-imported-btn')?.addEventListener('click', () => {
      state.importedRides = state.importedRides.filter((r) => r.source === 'cloud');
      window.KurvenImport.saveImportedRides(state.importedRides);
      rebuildAllRides();
      populateFilterOptions();
      applyFiltersAndRender();
      showToast('Lokal importierte Dateien entfernt (Cloud-Touren bleiben synchronisiert).');
    });
  }

  function hydrateCloudSyncFromCache() {
    const meta = window.KurvenImport.loadSyncMeta();
    const cloudCount = state.importedRides.filter((r) => r.source === 'cloud').length;
    state.cloudSync.cloudCount = cloudCount;
    if (meta && meta.lastSyncTs) {
      state.cloudSync.lastSyncTs = meta.lastSyncTs;
      state.cloudSync.status = 'synced';
    }
    updateCloudSyncUI();
  }

  function formatSyncTime(ts) {
    if (!ts) return 'noch nie';
    const d = new Date(ts);
    return d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr';
  }

  function updateCloudSyncUI() {
    const cs = state.cloudSync;
    const btn = document.getElementById('kc-cloud-sync-btn');
    const ico = document.getElementById('kc-sync-ico');
    const lbl = document.getElementById('kc-sync-label');
    const chip = document.getElementById('cloud-sync-status-chip');
    const detail = document.getElementById('cloud-sync-detail-box');
    const syncNowBtn = document.getElementById('cloud-sync-now-btn');

    if (btn) {
      btn.classList.toggle('syncing', cs.busy);
      btn.classList.toggle('synced', !cs.busy && cs.status === 'synced');
      btn.classList.toggle('error', !cs.busy && cs.status === 'error');
    }
    if (syncNowBtn) syncNowBtn.disabled = cs.busy;

    if (cs.busy) {
      if (ico) ico.textContent = '↻';
      if (lbl) lbl.textContent = 'Sync…';
      if (chip) { chip.textContent = 'Synchronisiere…'; chip.className = 'kc-chip'; }
    } else if (cs.status === 'synced') {
      if (ico) ico.textContent = '☁️';
      if (lbl) lbl.textContent = cs.cloudCount > 0 ? `Mopped-Sync (${cs.cloudCount})` : 'Mopped-Sync ✓';
      if (chip) {
        chip.textContent = `Verbunden · ${cs.cloudCount} Cloud-Tour${cs.cloudCount === 1 ? '' : 'en'}`;
        chip.className = 'kc-chip good';
      }
      if (detail) {
        detail.innerHTML = `<strong>Aktiv verbunden mit Moppedtagebuch:</strong> Zuletzt synchronisiert um <code>${formatSyncTime(cs.lastSyncTs)}</code> · <strong>${cs.cloudCount}</strong> neue RideLink-Tour${cs.cloudCount === 1 ? '' : 'en'} zusätzlich zu den 97 Basis-Touren verfügbar. Neue Fahrten aus dem Ordner <em>Kurvenchronik</em> erscheinen automatisch beim Öffnen.`;
      }
    } else if (cs.status === 'error') {
      if (ico) ico.textContent = '⚠️';
      if (lbl) lbl.textContent = cs.cloudCount > 0 ? `Offline (${cs.cloudCount})` : 'Sync offline';
      if (chip) { chip.textContent = 'Offline / zwischengespeichert'; chip.className = 'kc-chip warn'; }
      if (detail) {
        detail.innerHTML = `<strong>Cloud-Sync aktuell nicht erreichbar:</strong> ${escapeHtml(cs.error || 'Keine Verbindung')}. Bereits synchronisierte Touren (${cs.cloudCount}) bleiben lokal vollständig nutzbar.`;
      }
    }
  }

  async function runCloudSync(manual = false) {
    if (state.cloudSync.busy || !state.dataset) return;
    state.cloudSync.busy = true;
    state.cloudSync.lastAttemptTs = Date.now();
    updateCloudSyncUI();

    const res = await window.KurvenImport.syncFromCloud(state.dataset.rides, { forceReparse: manual });
    state.cloudSync.busy = false;

    if (res && res.ok) {
      state.cloudSync.status = 'synced';
      state.cloudSync.error = null;
      state.cloudSync.lastSyncTs = res.meta?.lastSyncTs || Date.now();
      state.importedRides = res.rides;
      state.cloudSync.cloudCount = state.importedRides.filter((r) => r.source === 'cloud').length;

      if (res.added > 0 || res.updated > 0) {
        rebuildAllRides();
        populateFilterOptions();
        applyFiltersAndRender();
      }
      updateCloudSyncUI();

      if (res.added > 0) {
        showToast(`☁️ ${res.added} neue Tour${res.added === 1 ? '' : 'en'} aus dem Moppedtagebuch synchronisiert!`);
      } else if (manual) {
        showToast(`☁️ Moppedtagebuch ist aktuell (${state.cloudSync.cloudCount} Cloud-Tour${state.cloudSync.cloudCount === 1 ? '' : 'en'} aktiv).`);
      }
    } else {
      state.cloudSync.status = 'error';
      state.cloudSync.error = res?.error || 'Netzwerkfehler';
      updateCloudSyncUI();
      if (manual) {
        showToast('⚠️ Moppedtagebuch Cloud-Sync momentan nicht erreichbar.');
      }
    }
  }

  async function handleImportFiles(files) {
    const log = document.getElementById('import-status-log');
    const results = await window.KurvenImport.importFiles(files);
    let added = 0;
    const knownIds = new Set(state.allRides.map((r) => String(r.id)));

    results.forEach((res) => {
      const item = document.createElement('div');
      item.className = 'import-log-item' + (res.ok ? '' : ' err');
      if (res.ok) {
        const rId = String(res.ride.id);
        if (knownIds.has(rId)) {
          item.textContent = `↷ ${res.filename}: „${res.ride.title}“ ist bereits vorhanden.`;
        } else {
          state.importedRides.unshift(res.ride);
          knownIds.add(rId);
          added++;
          item.textContent = `✓ ${res.filename}: ${res.ride.title} (${res.ride.distanceKm} km, ${res.ride.curveCount} Kurven, Max ${Math.max(res.ride.maxLeft, res.ride.maxRight)}°)`;
        }
      } else {
        item.textContent = `✕ ${res.filename}: ${res.error}`;
      }
      log.prepend(item);
    });

    if (added > 0) {
      window.KurvenImport.saveImportedRides(state.importedRides);
      rebuildAllRides();
      populateFilterOptions();
      applyFiltersAndRender();
      showToast(`${added} Tour(en) erfolgreich in die Kurvenchronik importiert!`);
    }
  }

  function renderImportedList() {
    updateCloudSyncUI();
    const wrap = document.getElementById('imported-rides-list');
    const clearBtn = document.getElementById('clear-imported-btn');
    const hasLocal = state.importedRides.some((r) => r.source !== 'cloud');
    clearBtn.hidden = !hasLocal;

    if (!state.importedRides.length) {
      wrap.innerHTML = '<div class="kc-note-box">Noch keine zusätzlichen Touren synchronisiert oder importiert. Alle 97 RideLink-2026 Fahrten sind bereits vollständig integriert.</div>';
      return;
    }

    const sorted = state.importedRides.slice().sort((a, b) => b.ts - a.ts);
    wrap.innerHTML = sorted.map((r) => `
      <div class="rank-item" data-open-3d="${escapeHtml(String(r.id))}">
        <div class="rank-left">
          <span class="rank-num">${r.source === 'cloud' ? '☁️' : '📁'}</span>
          <div>
            <div class="rank-title">${escapeHtml(r.title)}</div>
            <div class="rank-meta">${r.date} · ${r.source === 'cloud' ? 'Moppedtagebuch' : 'Lokal'} · ${r.distanceKm} km · ${r.curveCount} Kurven</div>
          </div>
        </div>
        <div class="rank-right">
          <div class="rank-metric">${getRideMaxLean(r)}°</div>
          <div class="rank-sub">3D öffnen</div>
        </div>
      </div>
    `).join('');

    wrap.querySelectorAll('[data-open-3d]').forEach((el) => {
      el.addEventListener('click', () => openRideIn3D(el.getAttribute('data-open-3d')));
    });
  }

  /* ========================================================================
     60 FPS Animation Loop (only renders active animated tabs)
     ======================================================================== */
  let lastTime = performance.now();
  function startAnimationLoop() {
    function tick(now) {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (state.activeTab === 'model3d') {
        if (state.m3d.playing && state.m3d.ride && state.m3d.ride.track.length > 1) {
          const maxI = state.m3d.ride.track.length - 1;
          state.m3d.idxFloat += dt * 4.5 * state.m3d.speedMult;
          if (state.m3d.idxFloat >= maxI) {
            state.m3d.idxFloat = maxI;
            state.m3d.playing = false;
            const playBtn = document.getElementById('m3d-play-btn');
            if (playBtn) playBtn.textContent = '↺ Nochmal';
            showToast('🏁 Tour-Replay beendet');
          }
          sync3DFromTrackIndex(state.m3d.idxFloat);
        }
        state.m3d.bikeView?.render(dt);
        state.m3d.trackView?.render(dt);
      }

      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  window.addEventListener('resize', () => renderActiveTab());
})();
