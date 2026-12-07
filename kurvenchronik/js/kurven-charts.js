/* ==========================================================================
   Kurvenchronik · High-DPI Canvas Charts & Telemetry Visualizations
   Lean Histogram, Monthly Progression, G-G Kamm's Circle, Speed-vs-Lean,
   Coach Radar, and Synchronized Tour Telemetry Strip
   ========================================================================== */

window.KurvenCharts = (() => {
  function setupCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(140, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function themeColors() {
    const isLight = document.documentElement.dataset.theme === 'light';
    return {
      text: isLight ? '#10201a' : '#e6f1ed',
      muted: isLight ? '#5d766b' : '#86a297',
      grid: isLight ? 'rgba(16,48,36,0.10)' : 'rgba(255,255,255,0.08)',
      bg: isLight ? 'rgba(235,243,238,0.55)' : 'rgba(8,16,13,0.45)',
      cyan: '#38bdf8',
      gold: '#f5b82e',
      emerald: '#10b981',
      orange: '#fb923c',
      crimson: '#fb7185'
    };
  }

  /* ------------------------------------------------------------------------
     1. Lean Angle Distribution Histogram (-45° to +45°, 5° bins)
     ------------------------------------------------------------------------ */
  function drawLeanHistogram(canvas, histBins, edges) {
    const s = setupCanvas(canvas);
    if (!s) return;
    const { ctx, w, h } = s;
    const c = themeColors();

    const pad = { top: 22, right: 16, bottom: 34, left: 42 };
    const pw = w - pad.left - pad.right;
    const ph = h - pad.top - pad.bottom;

    // Exclude center [-5, 0) and [0, 5) from max scaling if straight dominates, or show log/capped?
    // Better: show all bins cleanly, capping straight-line center bins with a visual indicator if > 2.5x cornering max
    const cornerMax = Math.max(
      1,
      ...histBins.filter((_, i) => i < 7 || i > 10)
    );
    const total = Math.max(1, histBins.reduce((a, b) => a + b, 0));
    const maxVal = Math.max(cornerMax * 1.35, 1);

    // Grid lines
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = c.muted;
    ctx.textAlign = 'right';
    for (let g = 0; g <= 4; g++) {
      const y = pad.top + ph - (g / 4) * ph;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      const pct = ((maxVal * (g / 4)) / total) * 100;
      ctx.fillText(pct.toFixed(pct < 10 ? 1 : 0) + '%', pad.left - 6, y + 3);
    }

    const n = histBins.length;
    const barGap = 4;
    const barW = Math.max(4, (pw - barGap * (n - 1)) / n);

    for (let i = 0; i < n; i++) {
      const val = histBins[i] || 0;
      const clamped = Math.min(val, maxVal);
      const bh = (clamped / maxVal) * ph;
      const x = pad.left + i * (barW + barGap);
      const y = pad.top + ph - bh;
      const centerDeg = (edges[i] + edges[i + 1]) / 2;

      let fill;
      if (Math.abs(centerDeg) < 5) {
        fill = 'rgba(134, 162, 151, 0.36)';
      } else if (centerDeg < 0) {
        const intensity = Math.min(1, Math.abs(centerDeg) / 38);
        fill = `rgba(56, 189, 248, ${0.45 + intensity * 0.52})`;
      } else {
        const intensity = Math.min(1, centerDeg / 38);
        fill = `rgba(245, 184, 46, ${0.45 + intensity * 0.52})`;
      }

      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, Math.max(1, bh), [4, 4, 0, 0]);
      ctx.fill();

      if (val > maxVal) {
        // Capped straight-line bar indicator
        ctx.fillStyle = c.muted;
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(((val / total) * 100).toFixed(0) + '%', x + barW / 2, pad.top - 5);
      }

      // X-axis tick labels every 2 bins
      if (i % 2 === 0 || i === n - 1) {
        ctx.fillStyle = c.muted;
        ctx.font = '10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        const lbl = edges[i] === 0 ? '0°' : (edges[i] > 0 ? `+${edges[i]}°` : `${edges[i]}°`);
        ctx.fillText(lbl, x, h - 12);
      }
    }

    // Center 0° dashed line
    const zeroX = pad.left + (n / 2) * (barW + barGap) - barGap / 2;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = c.muted;
    ctx.beginPath();
    ctx.moveTo(zeroX, pad.top);
    ctx.lineTo(zeroX, pad.top + ph);
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     2. Monthly Progression Bar + Line Chart
     ------------------------------------------------------------------------ */
  function drawMonthlyChart(canvas, months, metric) {
    const s = setupCanvas(canvas);
    if (!s) return;
    const { ctx, w, h } = s;
    const c = themeColors();

    if (!months.length) {
      ctx.fillStyle = c.muted;
      ctx.font = '13px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Keine Monatsdaten im aktuellen Filter', w / 2, h / 2);
      return;
    }

    const pad = { top: 24, right: 18, bottom: 34, left: 46 };
    const pw = w - pad.left - pad.right;
    const ph = h - pad.top - pad.bottom;

    const vals = months.map((m) => (metric === 'km' ? m.km : metric === 'flow' ? m.avgFlow : m.curves));
    const maxV = Math.max(10, ...vals) * 1.15;

    ctx.strokeStyle = c.grid;
    ctx.fillStyle = c.muted;
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    for (let g = 0; g <= 4; g++) {
      const y = pad.top + ph - (g / 4) * ph;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      const v = Math.round((maxV * g) / 4);
      ctx.fillText(String(v), pad.left - 7, y + 3);
    }

    const n = months.length;
    const slotW = pw / n;
    const barW = Math.min(44, Math.max(14, slotW * 0.56));
    const monthNames = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

    const points = [];
    months.forEach((m, i) => {
      const v = vals[i];
      const bh = (v / maxV) * ph;
      const cx = pad.left + i * slotW + slotW / 2;
      const x = cx - barW / 2;
      const y = pad.top + ph - bh;
      points.push({ x: cx, y, v });

      const grad = ctx.createLinearGradient(0, y, 0, pad.top + ph);
      if (metric === 'flow') {
        grad.addColorStop(0, '#10b981');
        grad.addColorStop(1, 'rgba(16, 185, 129, 0.22)');
      } else if (metric === 'km') {
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.2)');
      } else {
        grad.addColorStop(0, '#f5b82e');
        grad.addColorStop(1, 'rgba(245, 184, 46, 0.22)');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, Math.max(2, bh), [6, 6, 0, 0]);
      ctx.fill();

      // Value label
      ctx.fillStyle = c.text;
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(metric === 'km' ? Math.round(v) + '' : String(Math.round(v)), cx, y - 6);

      // Month label
      const mm = parseInt((m.month || '2026-01').split('-')[1], 10) - 1;
      ctx.fillStyle = c.muted;
      ctx.font = '10px Inter, sans-serif';
      ctx.fillText(monthNames[mm] || m.month, cx, h - 12);
    });

    // Trendline overlay
    if (points.length >= 2) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.6;
      points.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.stroke();
    }
  }

  /* ------------------------------------------------------------------------
     3. Kamm's Circle (G-G Friction Circle)
     ------------------------------------------------------------------------ */
  function drawGGCircle(canvas, ggGrid) {
    const s = setupCanvas(canvas);
    if (!s) return;
    const { ctx, w, h } = s;
    const c = themeColors();

    const size = Math.min(w, h) - 52;
    const cx = w / 2;
    const cy = h / 2 + 4;
    const R = size / 2; // represents 1.0 G

    // Concentric G-rings: 0.25g, 0.5g, 0.75g, 1.0g
    [0.25, 0.5, 0.75, 1.0].forEach((g) => {
      ctx.beginPath();
      ctx.arc(cx, cy, R * g, 0, Math.PI * 2);
      ctx.strokeStyle = g === 0.5 ? 'rgba(245, 184, 46, 0.35)' : g === 0.75 ? 'rgba(251, 113, 133, 0.35)' : c.grid;
      ctx.lineWidth = g === 0.5 || g === 0.75 ? 1.4 : 1;
      ctx.stroke();

      ctx.fillStyle = c.muted;
      ctx.font = '9px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${g.toFixed(2)}g`, cx + 4, cy - R * g + 10);
    });

    // Crosshairs
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy);
    ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R);
    ctx.stroke();

    // Density heatmap from 21x21 grid (-1..+1 G)
    if (ggGrid && ggGrid.length) {
      const n = ggGrid.length;
      let maxLog = 0.001;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const val = ggGrid[y][x] || 0;
          if (val > 0) maxLog = Math.max(maxLog, Math.log1p(val));
        }
      }

      const cell = (R * 2) / n;
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) {
          const val = ggGrid[y][x] || 0;
          if (!val) continue;
          const intensity = Math.log1p(val) / maxLog;
          const latG = (x / (n - 1)) * 2 - 1;
          const lonG = (y / (n - 1)) * 2 - 1;
          const px = cx + latG * R;
          const py = cy - lonG * R; // positive accel UP, braking DOWN
          const totalG = Math.hypot(latG, lonG);

          let col;
          if (totalG > 0.65) col = `rgba(251, 113, 133, ${0.25 + intensity * 0.72})`;
          else if (totalG > 0.4) col = `rgba(245, 184, 46, ${0.22 + intensity * 0.72})`;
          else col = `rgba(16, 185, 129, ${0.16 + intensity * 0.65})`;

          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(2.5, cell * 0.48 * (0.55 + intensity * 0.65)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Axis captions
    ctx.fillStyle = c.text;
    ctx.font = '600 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('▲ Gas / Beschleunigen (+G)', cx, cy - R - 10);
    ctx.fillText('▼ Bremsen (−G · Trail-Braking)', cx, cy + R + 16);
    ctx.textAlign = 'left';
    ctx.fillStyle = c.cyan;
    ctx.fillText('◀ Links', Math.max(6, cx - R - 20), cy - 6);
    ctx.textAlign = 'right';
    ctx.fillStyle = c.gold;
    ctx.fillText('Rechts ▶', Math.min(w - 6, cx + R + 20), cy - 6);
  }

  /* ------------------------------------------------------------------------
     4. Speed vs. Lean Angle Heatmap with Physics Radius Isolines
     ------------------------------------------------------------------------ */
  function drawSpeedLeanChart(canvas, slGrid) {
    const s = setupCanvas(canvas);
    if (!s) return;
    const { ctx, w, h } = s;
    const c = themeColors();

    const pad = { top: 20, right: 20, bottom: 38, left: 46 };
    const pw = w - pad.left - pad.right;
    const ph = h - pad.top - pad.bottom;

    const maxSpd = 170;
    const minSpd = 10;
    const maxLean = 48;

    // Grid
    ctx.strokeStyle = c.grid;
    ctx.fillStyle = c.muted;
    ctx.font = '10px "JetBrains Mono", monospace';
    for (let ln = 0; ln <= 45; ln += 15) {
      const y = pad.top + ph - (ln / maxLean) * ph;
      ctx.beginPath();
      ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(ln + '°', pad.left - 7, y + 3);
    }
    for (let sp = 20; sp <= 160; sp += 20) {
      const x = pad.left + ((sp - minSpd) / (maxSpd - minSpd)) * pw;
      ctx.beginPath();
      ctx.moveTo(x, pad.top); ctx.lineTo(x, pad.top + ph);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText(sp + '', x, h - 18);
    }
    ctx.fillStyle = c.muted;
    ctx.textAlign = 'center';
    ctx.fillText('Geschwindigkeit (km/h)', pad.left + pw / 2, h - 4);

    // Heatmap cells
    if (slGrid && slGrid.length) {
      const sbCount = slGrid.length;
      const lbCount = slGrid[0].length;
      let maxLog = 0.001;
      for (let sb = 0; sb < sbCount; sb++) {
        for (let lb = 1; lb < lbCount; lb++) {
          maxLog = Math.max(maxLog, Math.log1p(slGrid[sb][lb] || 0));
        }
      }
      const cw = pw / sbCount;
      const ch = ph / lbCount;
      for (let sb = 0; sb < sbCount; sb++) {
        for (let lb = 1; lb < lbCount; lb++) {
          const v = slGrid[sb][lb] || 0;
          if (!v) continue;
          const t = Math.log1p(v) / maxLog;
          const x = pad.left + sb * cw;
          const y = pad.top + ph - (lb + 1) * ch;
          const leanMid = (lb + 0.5) * 3;
          let col;
          if (leanMid >= 30) col = `rgba(251, 113, 133, ${0.22 + t * 0.72})`;
          else if (leanMid >= 18) col = `rgba(245, 184, 46, ${0.18 + t * 0.72})`;
          else col = `rgba(56, 189, 248, ${0.14 + t * 0.6})`;
          ctx.fillStyle = col;
          ctx.fillRect(x + 1, y + 1, Math.max(2, cw - 2), Math.max(2, ch - 2));
        }
      }
    }

    // Physical constant-radius isolines: tan(theta) = v^2 / (g * R)
    const radii = [25, 50, 100, 200];
    ctx.save();
    ctx.setLineDash([4, 4]);
    radii.forEach((R) => {
      ctx.beginPath();
      let started = false;
      let labelPt = null;
      for (let sp = minSpd; sp <= maxSpd; sp += 4) {
        const vms = sp / 3.6;
        const deg = (Math.atan((vms * vms) / (9.81 * R)) * 180) / Math.PI;
        if (deg > maxLean) continue;
        const x = pad.left + ((sp - minSpd) / (maxSpd - minSpd)) * pw;
        const y = pad.top + ph - (deg / maxLean) * ph;
        if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        if (deg < 44) labelPt = { x, y };
      }
      ctx.strokeStyle = 'rgba(242, 247, 245, 0.38)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      if (labelPt) {
        ctx.fillStyle = c.text;
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`R=${R}m`, Math.min(w - 46, labelPt.x - 16), Math.max(pad.top + 10, labelPt.y - 4));
      }
    });
    ctx.restore();
  }

  /* ------------------------------------------------------------------------
     5. Coach 6-Axis Radar Chart
     ------------------------------------------------------------------------ */
  function drawCoachRadar(canvas, dims) {
    const s = setupCanvas(canvas);
    if (!s || !dims || !dims.length) return;
    const { ctx, w, h } = s;
    const c = themeColors();

    const cx = w / 2;
    const cy = h / 2 + 4;
    const R = Math.min(w, h) * (w < 380 ? 0.27 : 0.34);
    const n = dims.length;

    // Web polygons
    [0.25, 0.5, 0.75, 1.0].forEach((lvl) => {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
        const px = cx + Math.cos(ang) * R * lvl;
        const py = cy + Math.sin(ang) * R * lvl;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.strokeStyle = c.grid;
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    // Axes & Labels
    for (let i = 0; i < n; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const ax = cx + Math.cos(ang) * R;
      const ay = cy + Math.sin(ang) * R;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ax, ay);
      ctx.strokeStyle = c.grid;
      ctx.stroke();

      const lx = cx + Math.cos(ang) * (R + 24);
      const ly = cy + Math.sin(ang) * (R + 18);
      ctx.fillStyle = c.text;
      ctx.font = '600 11px Inter, sans-serif';
      ctx.textAlign = Math.cos(ang) > 0.25 ? 'left' : Math.cos(ang) < -0.25 ? 'right' : 'center';
      ctx.fillText(dims[i].label, lx, ly + 4);
    }

    // Data polygon
    ctx.beginPath();
    dims.forEach((d, i) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const frac = Math.max(0.1, Math.min(1, d.score / 100));
      const px = cx + Math.cos(ang) * R * frac;
      const py = cy + Math.sin(ang) * R * frac;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
    ctx.fill();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Dots
    dims.forEach((d, i) => {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
      const frac = Math.max(0.1, Math.min(1, d.score / 100));
      const px = cx + Math.cos(ang) * R * frac;
      const py = cy + Math.sin(ang) * R * frac;
      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      ctx.fillStyle = d.score >= 78 ? '#10b981' : d.score >= 62 ? '#f5b82e' : '#fb7185';
      ctx.fill();
    });
  }

  /* ------------------------------------------------------------------------
     6. Synchronized 3D Tour Telemetry Strip (Lean + Speed + Elevation)
     ------------------------------------------------------------------------ */
  function drawTourTelemetryStrip(canvas, track, activeIdx, focusMode = 'all') {
    const s = setupCanvas(canvas);
    if (!s || !track || track.length < 2) return;
    const { ctx, w, h } = s;
    const c = themeColors();

    const pad = { top: 16, right: 14, bottom: 24, left: 46 };
    const pw = w - pad.left - pad.right;
    const ph = h - pad.top - pad.bottom;
    const n = track.length;

    const elevs = track.map((p) => p[2]);
    const minE = Math.min(...elevs);
    const maxE = Math.max(minE + 50, ...elevs);
    const maxSpd = Math.max(100, ...track.map((p) => p[3]));

    // Elevation area (subtle background context)
    ctx.beginPath();
    track.forEach((p, i) => {
      const x = pad.left + (i / (n - 1)) * pw;
      const y = pad.top + ph - ((p[2] - minE) / (maxE - minE)) * (ph * 0.45);
      if (i === 0) ctx.moveTo(x, pad.top + ph);
      ctx.lineTo(x, y);
    });
    ctx.lineTo(pad.left + pw, pad.top + ph);
    ctx.closePath();
    ctx.fillStyle = focusMode === 'all' ? 'rgba(134, 162, 151, 0.16)' : 'rgba(134, 162, 151, 0.10)';
    ctx.fill();

    // Midline
    const midY = pad.top + ph * 0.5;
    ctx.strokeStyle = c.grid;
    ctx.beginPath();
    ctx.moveTo(pad.left, midY); ctx.lineTo(w - pad.right, midY);
    ctx.stroke();

    // Speed line (Emerald)
    if (focusMode === 'all' || focusMode === 'speed') {
      if (focusMode === 'speed') {
        ctx.beginPath();
        track.forEach((p, i) => {
          const x = pad.left + (i / (n - 1)) * pw;
          const y = pad.top + ph - (p[3] / maxSpd) * ph;
          if (i === 0) ctx.moveTo(x, pad.top + ph);
          ctx.lineTo(x, y);
        });
        ctx.lineTo(pad.left + pw, pad.top + ph);
        ctx.closePath();
        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        ctx.fill();
      }
      ctx.beginPath();
      track.forEach((p, i) => {
        const x = pad.left + (i / (n - 1)) * pw;
        const y = pad.top + ph - (p[3] / maxSpd) * ph;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = focusMode === 'speed' ? '#34d399' : 'rgba(16, 185, 129, 0.65)';
      ctx.lineWidth = focusMode === 'speed' ? 2.4 : 1.5;
      ctx.stroke();
    }

    // Lean line (Gold right / Cyan left)
    if (focusMode === 'all' || focusMode === 'lean') {
      for (let i = 1; i < n; i++) {
        const x0 = pad.left + ((i - 1) / (n - 1)) * pw;
        const y0 = midY - (track[i - 1][4] / 42) * (ph * 0.48);
        const x1 = pad.left + (i / (n - 1)) * pw;
        const y1 = midY - (track[i][4] / 42) * (ph * 0.48);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.strokeStyle = track[i][4] < 0 ? c.cyan : c.gold;
        ctx.lineWidth = focusMode === 'lean' ? 2.5 : 2;
        ctx.stroke();
      }
    }

    // Longitudinal G (Bremsen / Gas) line
    if (focusMode === 'gforce') {
      const maxG = 0.65;
      for (let i = 1; i < n; i++) {
        const g0 = Math.max(-maxG, Math.min(maxG, track[i - 1][5] || 0));
        const g1 = Math.max(-maxG, Math.min(maxG, track[i][5] || 0));
        const x0 = pad.left + ((i - 1) / (n - 1)) * pw;
        const y0 = midY - (g0 / maxG) * (ph * 0.46);
        const x1 = pad.left + (i / (n - 1)) * pw;
        const y1 = midY - (g1 / maxG) * (ph * 0.46);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.strokeStyle = g1 < -0.04 ? '#fb7185' : g1 > 0.04 ? '#34d399' : '#94a3b8';
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }

    // Playhead cursor
    const curX = pad.left + (Math.max(0, Math.min(n - 1, activeIdx)) / (n - 1)) * pw;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(curX, pad.top);
    ctx.lineTo(curX, pad.top + ph);
    ctx.stroke();

    // Y labels
    ctx.fillStyle = c.muted;
    ctx.font = '9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    if (focusMode === 'speed') {
      ctx.fillText(`${Math.round(maxSpd)} km/h`, pad.left - 5, pad.top + 10);
      ctx.fillText(`${Math.round(maxSpd / 2)}`, pad.left - 5, midY + 3);
      ctx.fillText('0 km/h', pad.left - 5, pad.top + ph - 2);
    } else if (focusMode === 'gforce') {
      ctx.fillText('+0.6 G', pad.left - 5, pad.top + 10);
      ctx.fillText('0.0 G', pad.left - 5, midY + 3);
      ctx.fillText('-0.6 G', pad.left - 5, pad.top + ph - 2);
    } else {
      ctx.fillText('+40° R', pad.left - 5, pad.top + 10);
      ctx.fillText('0°', pad.left - 5, midY + 3);
      ctx.fillText('-40° L', pad.left - 5, pad.top + ph - 2);
    }
  }

  return {
    drawLeanHistogram,
    drawMonthlyChart,
    drawGGCircle,
    drawSpeedLeanChart,
    drawCoachRadar,
    drawTourTelemetryStrip
  };
})();
