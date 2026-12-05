/* ==========================================================================
   Kurvenchronik · Data-Driven Riding Coach v1.2.1
   1) 6-Axis Skill Radar & Personalized Telemetry Findings
   2) Real-Telemetry Tour A vs. Tour B Comparator & Corner Dissector
   3) Tour-Linked Pre-Ride Mission Planner & Post-Ride Soll/Ist Evaluator
   4) Persistent 4-Week Drill Plan
   ========================================================================== */

window.KurvenCoach = (() => {
  const DRILLS_STORAGE_KEY = 'kurvenchronik_drills_v1';
  const MISSIONS_STORAGE_KEY = 'kurvenchronik_missions_v1';

  const DRILLS = [
    {
      id: 'w1-blick',
      week: 'Woche 1 · Präzision',
      title: 'Scheitelpunkt-Ruhe ohne Nachkorrektur',
      desc: 'In bekannten Kurven einmal sauber einlenken und den gewählten Schräglagenwinkel konstant halten – minimiert die 2. Ableitung im Gyro-Signal.',
      kpi: 'Ziel: Smoothness > 84'
    },
    {
      id: 'w1-late-apex',
      week: 'Woche 1 · Präzision',
      title: 'Später Scheitel für frühen Zug',
      desc: 'In engen Landstraßenkurven den Einlenkpunkt bewusst 10–15 m später setzen, um das Bike früher aufrichten und sauber ans Gas gehen zu können.',
      kpi: 'Ziel: Exit-Acc > +0,25 G'
    },
    {
      id: 'w2-sym',
      week: 'Woche 2 · Symmetrie',
      title: 'Schwächere Kurvenseite angleichen',
      desc: 'Auf der schwächeren Seite mit klarem Lenkimpuls und entspannter kurveninnerer Schulter die P95-Schräglage an die stärkere Seite angleichen.',
      kpi: 'Ziel: L/R Differenz < 2,0°'
    },
    {
      id: 'w2-body',
      week: 'Woche 2 · Symmetrie',
      title: 'Oberkörper-Mitnahme (Lean-In)',
      desc: 'Kopf und Oberkörper leicht Richtung Kurveninnenspiegel bewegen – reduziert die Bike-Schräglage bei gleichem Tempo um 3–5° und erhöht die Grip-Reserve.',
      kpi: 'Ziel: Kamm-Kreis ≤ 65%'
    },
    {
      id: 'w3-trail',
      week: 'Woche 3 · Brems-Flow',
      title: 'Kontrolliertes Trail-Braking (5–10%)',
      desc: 'Vorderradbremse vor dem Einlenken sauber anlegen und den Druck linear zur zunehmenden Schräglage weich bis zum Scheitel abbauen.',
      kpi: 'Ziel: 15–28% Trail-Braking-Quote'
    },
    {
      id: 'w3-gas',
      week: 'Woche 3 · Brems-Flow',
      title: 'Weicher Übergang Bremse → Stützgas',
      desc: 'Kein abrupter Lastwechsel am Scheitel: erst Bike minimal aufrichten, dann linear ans Gas – hält den Kammschen Kreis im optimalen Fenster.',
      kpi: 'Ziel: Konstanter Flow > 75'
    },
    {
      id: 'w4-hairpin',
      week: 'Woche 4 · Pässe & Kehren',
      title: 'Spitzkehren-Stabilisierung am Berg',
      desc: 'In engen Kehren (< 40 km/h) leicht schleifende Hinterradbremse + konstanter Zug am Gasgriff für ruhige, wackelfreie Linie.',
      kpi: 'Ziel: Kehren-Smoothness > 80'
    },
    {
      id: 'w4-calib',
      week: 'Woche 4 · Soll/Ist-Check',
      title: 'Referenzrunde fahren & auswerten',
      desc: 'Gespeicherte Pre-Ride Mission auf deiner Hausrunde fahren, RideLink JSON/GPX importieren und im Soll/Ist-Abgleich alle 5 Zielwerte prüfen.',
      kpi: 'Ziel: Mission ≥ 80% erfüllt'
    }
  ];

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function loadDoneDrills() {
    try {
      const raw = JSON.parse(localStorage.getItem(DRILLS_STORAGE_KEY) || '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch { return new Set(); }
  }

  function saveDoneDrills(set) {
    try { localStorage.setItem(DRILLS_STORAGE_KEY, JSON.stringify([...set])); } catch {}
  }

  function loadMissions() {
    try {
      const raw = JSON.parse(localStorage.getItem(MISSIONS_STORAGE_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch { return []; }
  }

  function saveMissions(list) {
    try { localStorage.setItem(MISSIONS_STORAGE_KEY, JSON.stringify(list)); } catch {}
  }

  function rideTrailPct(r) {
    return r && r.curveCount > 0 ? Math.round((r.trailBrakeCount / r.curveCount) * 100) : 0;
  }

  function ridePeakKammPct(r) {
    if (!r) return 0;
    const peakG = Math.hypot(r.maxLatG || 0, Math.max(r.maxBrakeG || 0, r.maxAccelG || 0) * 0.65);
    return Math.min(100, Math.round((peakG / 0.95) * 100));
  }

  /* ========================================================================
     1. Rider Evaluation (Radar & Findings)
     ======================================================================== */
  function evaluateRider(rides, calibrated) {
    if (!rides || !rides.length) {
      return { overall: 0, dims: [], findings: [], weakSide: 'R', asym: 0, avgSmooth: 75, avgFlow: 75, trailPct: 0, medianOffset: -3.1 };
    }

    const totalCurves = rides.reduce((s, r) => s + r.curveCount, 0);
    const totalLeft = rides.reduce((s, r) => s + r.leftCount, 0);
    const totalRight = rides.reduce((s, r) => s + r.rightCount, 0);
    const totalTrail = rides.reduce((s, r) => s + r.trailBrakeCount, 0);
    const totalHairpins = rides.reduce((s, r) => s + r.hairpinCount, 0);

    const avgP95L = rides.reduce((s, r) => s + r.p95Left, 0) / rides.length;
    const avgP95R = rides.reduce((s, r) => s + r.p95Right, 0) / rides.length;
    const maxL = Math.max(...rides.map((r) => (calibrated ? r.maxLeft : r.rawMaxLeft)));
    const maxR = Math.max(...rides.map((r) => (calibrated ? r.maxRight : r.rawMaxRight)));
    const avgSmooth = rides.reduce((s, r) => s + r.smoothnessScore, 0) / rides.length;
    const avgFlow = rides.reduce((s, r) => s + r.flowScore, 0) / rides.length;
    const maxBrakeG = Math.max(...rides.map((r) => r.maxBrakeG));
    const offsets = rides.map((r) => r.straightOffset).sort((a, b) => a - b);
    const medianOffset = offsets[Math.floor(offsets.length / 2)] || -3.1;

    const asym = +(avgP95L - avgP95R).toFixed(1);
    const weakSide = asym > 0.6 ? 'R' : asym < -0.6 ? 'L' : 'B';
    const trailPct = totalCurves > 0 ? Math.round((totalTrail / totalCurves) * 100) : 0;

    const leftScore = Math.round(clamp(50 + avgP95L * 1.9 + Math.min(12, maxL * 0.25), 40, 98));
    const rightScore = Math.round(clamp(50 + avgP95R * 1.9 + Math.min(12, maxR * 0.25), 40, 98));
    const symScore = Math.round(clamp(100 - Math.abs(asym) * 8.5, 42, 99));
    const smoothScore = Math.round(clamp(avgSmooth, 40, 98));
    const trailScore = Math.round(clamp(55 + Math.min(35, trailPct * 1.1) + Math.min(8, maxBrakeG * 10), 45, 96));
    const hairpinScore = Math.round(clamp(avgFlow * 0.72 + Math.min(24, Math.sqrt(totalHairpins) * 2.2), 45, 98));

    const dims = [
      { key: 'left', label: 'Links-Kurven', score: leftScore },
      { key: 'right', label: 'Rechts-Kurven', score: rightScore },
      { key: 'sym', label: 'Symmetrie', score: symScore },
      { key: 'smooth', label: 'Linien-Ruhe', score: smoothScore },
      { key: 'trail', label: 'Trail-Braking', score: trailScore },
      { key: 'flow', label: 'Kehren & Flow', score: hairpinScore }
    ];

    const overall = Math.round(dims.reduce((s, d) => s + d.score, 0) / dims.length);
    const findings = [];

    if (Math.abs(asym) >= 1.5) {
      const stronger = asym > 0 ? 'Linkskurven' : 'Rechtskurven';
      const weaker = asym > 0 ? 'Rechtskurven' : 'Linkskurven';
      findings.push({
        type: 'warn',
        title: `Schräglagen-Asymmetrie: ${weaker} haben Potenzial`,
        metric: `Δ ${Math.abs(asym).toFixed(1)}° (P95)`,
        body: `In ${stronger} fährst du im Schnitt ${Math.abs(asym).toFixed(1)}° tiefer als in ${weaker} (P95: L ${avgP95L.toFixed(1)}° vs. R ${avgP95R.toFixed(1)}°). Setze dir eine Mission auf deiner Hausrunde mit Ziel-Asymmetrie ≤ 1,5°.`
      });
    } else {
      findings.push({
        type: 'good',
        title: 'Ausgezeichnete Links-/Rechts-Symmetrie',
        metric: `Δ ${Math.abs(asym).toFixed(1)}° (P95)`,
        body: `Deine Schräglagenverteilung zwischen Links (P95 ${avgP95L.toFixed(1)}°) und Rechts (P95 ${avgP95R.toFixed(1)}°) ist sehr ausgewogen (${totalLeft} L / ${totalRight} R Kurven).`
      });
    }

    findings.push({
      type: trailPct >= 14 ? 'good' : 'focus',
      title: trailPct >= 14 ? 'Aktives Trail-Braking erkannt' : 'Trail-Braking noch ausbaufähig',
      metric: `${trailPct}% der Kurven`,
      body: trailPct >= 14
        ? `In ${totalTrail} von ${totalCurves} Kurven (${trailPct}%) hältst du kontrollierten Bremsdruck ins Einlenken (Peak −${maxBrakeG.toFixed(2)} G).`
        : `Nur ${trailPct}% deiner Kurven zeigen Brems-Einlenk-Überlappung. Mit 5–10% sanftem Restdruck bis kurz vor den Scheitel gewinnt die Front deutlich an Einlenkpräzision.`
    });

    findings.push({
      type: avgSmooth >= 78 ? 'good' : 'focus',
      title: avgSmooth >= 78 ? 'Sehr ruhiger, runder Kurven-Flow' : 'Linien-Ruhe im Scheitelpunkt optimierbar',
      metric: `Smoothness ${Math.round(avgSmooth)} / 100`,
      body: avgSmooth >= 78
        ? `Dein Ø Flow-Score liegt bei ${Math.round(avgFlow)}/100 mit ruhiger Schräglagen-Haltephase. Vergleiche im Telemetrie-Sezierer deine besten Touren gegeneinander.`
        : `Leichte Schräglagen-Korrekturen im Scheitel (Ø Smoothness ${Math.round(avgSmooth)}/100). Im A/B-Vergleich unten siehst du sofort, auf welchen Touren deine Linie am ruhigsten war.`
    });

    findings.push({
      type: 'focus',
      title: 'RideLink-Sensor Nullpunkt-Diagnose',
      metric: `Offset ${medianOffset.toFixed(1)}°`,
      body: `Auf Geraden zeigt der Adapter konstant ~${medianOffset.toFixed(1)}°. Die Auto-Kalibrierung gleicht das exakt aus.`
    });

    return { overall, dims, findings, weakSide, asym, avgSmooth, avgFlow, trailPct, medianOffset };
  }

  /* ========================================================================
     2. Real-Telemetry Tour A vs. Tour B Comparator & Corner Dissector
     ======================================================================== */
  function drawCompareCanvas(canvas, rideA, rideB, mode) {
    if (!canvas || !rideA || !rideB) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(220, Math.floor(rect.width));
    const h = Math.max(180, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const isLight = document.documentElement.dataset.theme === 'light';
    const textCol = isLight ? '#10201a' : '#e6f1ed';
    const mutedCol = isLight ? '#5d766b' : '#86a297';
    const gridCol = isLight ? 'rgba(16,48,36,0.10)' : 'rgba(255,255,255,0.08)';

    if (mode === 'lean') {
      // Dual overlaid lean-angle curve (excluding center straight bins 8 & 9 for crisp corner visibility)
      const pad = { top: 22, right: 16, bottom: 32, left: 38 };
      const pw = w - pad.left - pad.right;
      const ph = h - pad.top - pad.bottom;

      const normHist = (r) => {
        const hArr = r.leanHist || new Array(18).fill(0);
        // Normalize over cornering samples only (|lean| >= 5°, i.e., bins != 8,9)
        const cornerSum = Math.max(1, hArr.reduce((s, v, idx) => s + (idx === 8 || idx === 9 ? 0 : v), 0));
        return hArr.map((v, idx) => (idx === 8 || idx === 9 ? null : (v / cornerSum) * 100));
      };

      const aVals = normHist(rideA);
      const bVals = normHist(rideB);
      const maxPct = Math.max(10, ...aVals.filter((v) => v != null), ...bVals.filter((v) => v != null)) * 1.15;

      // Grid
      ctx.strokeStyle = gridCol;
      ctx.fillStyle = mutedCol;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      for (let g = 0; g <= 4; g++) {
        const y = pad.top + ph - (g / 4) * ph;
        ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(w - pad.right, y); ctx.stroke();
        ctx.fillText(Math.round((maxPct * g) / 4) + '%', pad.left - 5, y + 3);
      }

      const drawSeries = (vals, strokeCol, fillCol) => {
        // Draw left side (0..7) and right side (10..17) cleanly
        for (const [startI, endI] of [[0, 7], [10, 17]]) {
          ctx.beginPath();
          for (let i = startI; i <= endI; i++) {
            const x = pad.left + ((i + 0.5) / 18) * pw;
            const y = pad.top + ph - ((vals[i] || 0) / maxPct) * ph;
            if (i === startI) ctx.moveTo(x, pad.top + ph);
            ctx.lineTo(x, y);
          }
          const lastX = pad.left + ((endI + 0.5) / 18) * pw;
          ctx.lineTo(lastX, pad.top + ph);
          ctx.closePath();
          ctx.fillStyle = fillCol;
          ctx.fill();

          ctx.beginPath();
          for (let i = startI; i <= endI; i++) {
            const x = pad.left + ((i + 0.5) / 18) * pw;
            const y = pad.top + ph - ((vals[i] || 0) / maxPct) * ph;
            if (i === startI) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = 2.3;
          ctx.stroke();
        }
      };

      drawSeries(aVals, '#38bdf8', 'rgba(56, 189, 248, 0.16)');
      drawSeries(bVals, '#f5b82e', 'rgba(245, 184, 46, 0.16)');

      // Center 0° divider
      const cx = pad.left + pw * 0.5;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = mutedCol;
      ctx.beginPath(); ctx.moveTo(cx, pad.top); ctx.lineTo(cx, pad.top + ph); ctx.stroke();
      ctx.restore();

      // X labels
      ctx.fillStyle = mutedCol;
      ctx.textAlign = 'center';
      [-40, -25, -10, 0, 10, 25, 40].forEach((deg) => {
        const x = pad.left + ((deg + 45) / 90) * pw;
        ctx.fillText(deg === 0 ? '0°' : (deg > 0 ? `+${deg}°` : `${deg}°`), x, h - 10);
      });
    } else {
      // Mode === 'dynamics': Horizontal paired bar comparison across 6 key metrics
      const metrics = [
        { label: 'Flow-Score', a: rideA.flowScore, b: rideB.flowScore, max: 100, unit: '' },
        { label: 'Smoothness', a: rideA.smoothnessScore, b: rideB.smoothnessScore, max: 100, unit: '' },
        { label: 'P95 Links', a: rideA.p95Left, b: rideB.p95Left, max: 38, unit: '°' },
        { label: 'P95 Rechts', a: rideA.p95Right, b: rideB.p95Right, max: 38, unit: '°' },
        { label: 'Trail-Braking', a: rideTrailPct(rideA), b: rideTrailPct(rideB), max: 50, unit: '%' },
        { label: 'Brems-Peak', a: +(rideA.maxBrakeG * 100).toFixed(0), b: +(rideB.maxBrakeG * 100).toFixed(0), max: 85, unit: 'cG' }
      ];

      const pad = { top: 14, right: 54, bottom: 12, left: 96 };
      const pw = w - pad.left - pad.right;
      const rowH = (h - pad.top - pad.bottom) / metrics.length;

      metrics.forEach((m, i) => {
        const y0 = pad.top + i * rowH;
        const barH = Math.max(7, Math.min(11, rowH * 0.28));

        ctx.fillStyle = textCol;
        ctx.font = '600 11px Inter, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(m.label, pad.left - 10, y0 + rowH * 0.55);

        // Bar A (Cyan)
        const wA = Math.min(1, m.a / m.max) * pw;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.beginPath();
        ctx.roundRect(pad.left, y0 + rowH * 0.22, Math.max(3, wA), barH, 4);
        ctx.fill();

        // Bar B (Gold)
        const wB = Math.min(1, m.b / m.max) * pw;
        ctx.fillStyle = 'rgba(245, 184, 46, 0.88)';
        ctx.beginPath();
        ctx.roundRect(pad.left, y0 + rowH * 0.22 + barH + 3, Math.max(3, wB), barH, 4);
        ctx.fill();

        // Delta right label
        const diff = +(m.b - m.a).toFixed(1);
        const fmt = (v) => m.unit === 'cG' ? (v / 100).toFixed(2) + 'g' : v + m.unit;
        ctx.fillStyle = diff > 0 ? '#10b981' : diff < 0 ? '#fb7185' : mutedCol;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        const sign = diff > 0 ? '+' : '';
        ctx.fillText(m.unit === 'cG' ? `${sign}${(diff / 100).toFixed(2)}g` : `${sign}${diff}${m.unit}`, pad.left + pw + 8, y0 + rowH * 0.55);

        // Inline values on bars
        ctx.fillStyle = mutedCol;
        ctx.font = '9px "JetBrains Mono", monospace';
        ctx.fillText(fmt(m.a), pad.left + wA + 4, y0 + rowH * 0.22 + barH - 1);
      });
    }
  }

  /* ========================================================================
     3. Tour-Linked Pre-Ride Mission Planner & Post-Ride Soll/Ist Evaluator
     ======================================================================== */
  function suggestTargets(refRide, evalData, focus, scenario) {
    const baseFlow = refRide ? refRide.flowScore : Math.round(evalData.avgFlow || 62);
    const baseSmooth = refRide ? refRide.smoothnessScore : Math.round(evalData.avgSmooth || 74);
    const baseAsym = refRide ? Math.abs(refRide.asymP95) : Math.abs(evalData.asym || 2.0);
    const baseTrail = refRide ? rideTrailPct(refRide) : (evalData.trailPct || 10);

    const kammLimit = scenario === 'nass' ? 45 : scenario === 'landstrasse' ? 60 : scenario === 'alpenpass' ? 65 : 70;

    return {
      flow: Math.min(94, Math.max(60, baseFlow + (focus === 'smoothness' ? 6 : 4))),
      smooth: Math.min(95, Math.max(72, baseSmooth + (focus === 'smoothness' ? 6 : 3))),
      asymMax: +(Math.max(1.0, Math.min(2.5, focus === 'symmetry' ? Math.max(1.2, baseAsym - 0.8) : Math.max(1.8, baseAsym)))).toFixed(1),
      trailMin: Math.min(30, Math.max(10, focus === 'trailbrake' ? Math.max(16, baseTrail + 6) : Math.max(12, baseTrail + 2))),
      kammMax: kammLimit
    };
  }

  function evaluateMissionAgainstRide(mission, actualRide) {
    const t = mission.targets;
    const actFlow = actualRide.flowScore;
    const actSmooth = actualRide.smoothnessScore;
    const actAsym = +Math.abs(actualRide.asymP95).toFixed(1);
    const actTrail = rideTrailPct(actualRide);
    const actKamm = ridePeakKammPct(actualRide);

    const checks = [
      {
        label: 'Flow-Score',
        targetStr: `≥ ${t.flow}`,
        actualStr: `${actFlow}`,
        delta: actFlow - t.flow,
        deltaStr: `${actFlow - t.flow >= 0 ? '+' : ''}${actFlow - t.flow}`,
        status: actFlow >= t.flow ? 'pass' : actFlow >= t.flow - 4 ? 'close' : 'miss'
      },
      {
        label: 'Linien-Ruhe (Smoothness)',
        targetStr: `≥ ${t.smooth}`,
        actualStr: `${actSmooth}`,
        delta: actSmooth - t.smooth,
        deltaStr: `${actSmooth - t.smooth >= 0 ? '+' : ''}${actSmooth - t.smooth}`,
        status: actSmooth >= t.smooth ? 'pass' : actSmooth >= t.smooth - 4 ? 'close' : 'miss'
      },
      {
        label: 'L/R-Symmetrie (P95 Δ)',
        targetStr: `≤ ${t.asymMax}°`,
        actualStr: `${actAsym}°`,
        delta: +(t.asymMax - actAsym).toFixed(1),
        deltaStr: actAsym <= t.asymMax ? `−${(t.asymMax - actAsym).toFixed(1)}° Reserve` : `+${(actAsym - t.asymMax).toFixed(1)}° über Ziel`,
        status: actAsym <= t.asymMax ? 'pass' : actAsym <= t.asymMax + 0.6 ? 'close' : 'miss'
      },
      {
        label: 'Trail-Braking-Quote',
        targetStr: `≥ ${t.trailMin}%`,
        actualStr: `${actTrail}%`,
        delta: actTrail - t.trailMin,
        deltaStr: `${actTrail - t.trailMin >= 0 ? '+' : ''}${actTrail - t.trailMin}%`,
        status: actTrail >= t.trailMin ? 'pass' : actTrail >= t.trailMin - 4 ? 'close' : 'miss'
      },
      {
        label: 'Kamm-Kreis Limit',
        targetStr: `≤ ${t.kammMax}%`,
        actualStr: `${actKamm}%`,
        delta: t.kammMax - actKamm,
        deltaStr: actKamm <= t.kammMax ? `${t.kammMax - actKamm}% Reserve` : `+${actKamm - t.kammMax}% überschritten`,
        status: actKamm <= t.kammMax ? 'pass' : actKamm <= t.kammMax + 8 ? 'close' : 'miss'
      }
    ];

    const pts = checks.reduce((s, c) => s + (c.status === 'pass' ? 1 : c.status === 'close' ? 0.5 : 0), 0);
    const scorePct = Math.round((pts / checks.length) * 100);

    let verdict;
    if (scorePct >= 85) {
      verdict = `Stark gefahren! ${checks.filter((c) => c.status === 'pass').length} von 5 Zielwerten sauber getroffen – bereit für die nächste Steigerungsstufe.`;
    } else if (scorePct >= 60) {
      const missed = checks.filter((c) => c.status !== 'pass').map((c) => c.label).join(', ');
      verdict = `Solider Fortschritt (${scorePct}%). Für den nächsten Lauf gezielt Fokus auf: ${missed}.`;
    } else {
      const missed = checks.filter((c) => c.status === 'miss').map((c) => c.label).join(', ');
      verdict = `Trainingspotenzial klar sichtbar (${scorePct}%). Nimm dir für die Wiederholung primär ${missed || 'Linien-Ruhe & Symmetrie'} vor.`;
    }

    return { checks, scorePct, verdict };
  }

  /* ========================================================================
     4. Real-Road OSRM Route Planner (OSRM Distance Matrix · Zero Air-Line)
     ======================================================================== */
  const START_HUBS = {
    neubiberg: { id: 'neubiberg', name: '85579 Neubiberg', lat: 48.0771, lon: 11.6581, elev: 555 },
    badtoelz: { id: 'badtoelz', name: 'Bad Tölz', lat: 47.7606, lon: 11.5567, elev: 658 },
    tegernsee: { id: 'tegernsee', name: 'Tegernsee', lat: 47.7076, lon: 11.7568, elev: 747 },
    rosenheim: { id: 'rosenheim', name: 'Rosenheim', lat: 47.8561, lon: 12.1289, elev: 447 },
    garmisch: { id: 'garmisch', name: 'Garmisch-Partenkirchen', lat: 47.4917, lon: 11.0955, elev: 708 },
    innsbruck: { id: 'innsbruck', name: 'Innsbruck', lat: 47.2692, lon: 11.4041, elev: 574 }
  };

  // Real Bavarian & Tyrolean towns, valleys & passes with exact coordinates & altitude (m ü. NN)
  const REAL_WAYPOINTS = [
    { name: 'Höhenkirchen', lat: 48.0185, lon: 11.7282, elev: 586, tags: ['hausrunde', 'nass'] },
    { name: 'Aying', lat: 47.9718, lon: 11.7782, elev: 610, tags: ['hausrunde', 'nass', 'landstrasse'] },
    { name: 'Glonn', lat: 47.9838, lon: 11.8698, elev: 536, tags: ['hausrunde', 'nass', 'landstrasse'] },
    { name: 'Ebersberg', lat: 48.0785, lon: 11.9695, elev: 558, tags: ['hausrunde', 'nass', 'landstrasse'] },
    { name: 'Sauerlach', lat: 47.9735, lon: 11.6538, elev: 618, tags: ['hausrunde', 'nass'] },
    { name: 'Oberhaching', lat: 48.0182, lon: 11.5945, elev: 576, tags: ['hausrunde', 'nass'] },
    { name: 'Grünwald (Isartal)', lat: 48.0468, lon: 11.5295, elev: 585, tags: ['hausrunde', 'nass'] },
    { name: 'Schäftlarn', lat: 47.9795, lon: 11.4648, elev: 654, tags: ['hausrunde', 'landstrasse', 'nass'] },
    { name: 'Otterfing', lat: 47.9125, lon: 11.6762, elev: 675, tags: ['hausrunde', 'nass'] },
    { name: 'Holzkirchen', lat: 47.8785, lon: 11.7012, elev: 691, tags: ['hausrunde', 'nass', 'landstrasse'] },
    { name: 'Dietramszell', lat: 47.8505, lon: 11.5955, elev: 685, tags: ['hausrunde', 'landstrasse', 'nass'] },
    { name: 'Wolfratshausen', lat: 47.9135, lon: 11.4225, elev: 576, tags: ['hausrunde', 'landstrasse', 'nass'] },
    { name: 'Starnberg', lat: 47.9975, lon: 11.3405, elev: 588, tags: ['landstrasse', 'nass'] },
    { name: 'Andechs', lat: 47.9752, lon: 11.1825, elev: 711, tags: ['landstrasse', 'hausrunde', 'nass'] },
    { name: 'Weyarn (Mangfalltal)', lat: 47.8615, lon: 11.7912, elev: 671, tags: ['hausrunde', 'landstrasse'] },
    { name: 'Feldkirchen-Westerham', lat: 47.9045, lon: 11.8495, elev: 551, tags: ['hausrunde', 'landstrasse'] },
    { name: 'Irschenberg', lat: 47.8318, lon: 11.9117, elev: 731, tags: ['hausrunde', 'landstrasse'] },
    { name: 'Miesbach', lat: 47.7892, lon: 11.8335, elev: 697, tags: ['hausrunde', 'landstrasse'] },
    { name: 'Bad Tölz', lat: 47.7606, lon: 11.5567, elev: 658, tags: ['hausrunde', 'landstrasse', 'alpenpass'] },
    { name: 'Tegernsee (Gmund)', lat: 47.7497, lon: 11.7376, elev: 740, tags: ['hausrunde', 'landstrasse'] },
    { name: 'Schliersee', lat: 47.7345, lon: 11.8605, elev: 784, tags: ['hausrunde', 'alpenpass'] },
    { name: 'Spitzingsattel', lat: 47.6728, lon: 11.8832, elev: 1129, tags: ['alpenpass', 'hausrunde'], isPass: true },
    { name: 'Bayrischzell', lat: 47.6731, lon: 12.0125, elev: 800, tags: ['alpenpass', 'hausrunde'] },
    { name: 'Sudelfeldpass', lat: 47.6725, lon: 12.0468, elev: 1123, tags: ['alpenpass', 'hausrunde'], isPass: true },
    { name: 'Tatzelwurm', lat: 47.6695, lon: 12.1264, elev: 764, tags: ['alpenpass', 'hausrunde'], isPass: true },
    { name: 'Samerberg', lat: 47.7685, lon: 12.2082, elev: 700, tags: ['hausrunde', 'landstrasse'] },
    { name: 'Wasserburg am Inn', lat: 48.0612, lon: 12.2325, elev: 427, tags: ['landstrasse', 'nass'] },
    { name: 'Lenggries', lat: 47.6805, lon: 11.5742, elev: 679, tags: ['hausrunde', 'alpenpass'] },
    { name: 'Sylvensteinspeicher', lat: 47.5812, lon: 11.5458, elev: 767, tags: ['alpenpass', 'landstrasse', 'hausrunde'], isPass: true },
    { name: 'Achenpass', lat: 47.5966, lon: 11.6442, elev: 941, tags: ['alpenpass', 'hausrunde'], isPass: true },
    { name: 'Jachenau', lat: 47.6048, lon: 11.4342, elev: 790, tags: ['hausrunde', 'alpenpass'] },
    { name: 'Kesselberg', lat: 47.6263, lon: 11.3458, elev: 858, tags: ['alpenpass', 'hausrunde'], isPass: true },
    { name: 'Walchensee', lat: 47.5655, lon: 11.3145, elev: 803, tags: ['alpenpass', 'landstrasse'] },
    { name: 'Hohenpeißenberg', lat: 47.8012, lon: 11.0135, elev: 988, tags: ['landstrasse', 'hausrunde'] },
    { name: 'Ettal', lat: 47.5692, lon: 11.0955, elev: 877, tags: ['alpenpass', 'landstrasse'] },
    { name: 'Plansee', lat: 47.4685, lon: 10.8082, elev: 976, tags: ['alpenpass', 'landstrasse'], isPass: true },
    { name: 'Namlostal', lat: 47.3585, lon: 10.6582, elev: 1263, tags: ['alpenpass'], isPass: true },
    { name: 'Hahntennjoch', lat: 47.2875, lon: 10.6525, elev: 1894, tags: ['alpenpass'], isPass: true },
    { name: 'Kühtai', lat: 47.2138, lon: 11.0215, elev: 2017, tags: ['alpenpass'], isPass: true },
    { name: 'Brenner', lat: 47.0032, lon: 11.5055, elev: 1370, tags: ['alpenpass'], isPass: true },
    { name: 'Reit im Winkl', lat: 47.6765, lon: 12.4685, elev: 696, tags: ['alpenpass', 'landstrasse'] },
    { name: 'Roßfeld Panoramastraße', lat: 47.6285, lon: 13.0912, elev: 1570, tags: ['alpenpass'], isPass: true }
  ];

  const osrmTableCache = new Map();

  const HOME_ADDR_KEY = 'kurvenchronik_home_address_v1';

  function loadSavedHomeAddress() {
    try {
      const saved = JSON.parse(localStorage.getItem(HOME_ADDR_KEY) || 'null');
      if (saved && saved.lat && saved.lon) return saved;
    } catch {}
    return null;
  }

  function saveHomeAddress(addr) {
    try {
      if (!addr) localStorage.removeItem(HOME_ADDR_KEY);
      else localStorage.setItem(HOME_ADDR_KEY, JSON.stringify(addr));
      osrmTableCache.clear();
    } catch {}
  }

  function getDefaultStartHub() {
    const custom = loadSavedHomeAddress();
    if (custom) {
      return { id: 'home', name: custom.name || 'Meine Adresse', lat: Number(custom.lat), lon: Number(custom.lon), elev: Number(custom.elev || 555) };
    }
    try {
      const saved = JSON.parse(localStorage.getItem('freizeit_board_weather_city') || 'null');
      if (saved && saved.lat && saved.lon) {
        return { id: 'home', name: saved.name || 'Heimatort', lat: Number(saved.lat), lon: Number(saved.lon), elev: 555 };
      }
    } catch {}
    return START_HUBS.neubiberg;
  }

  async function getRealRoadDistanceMatrix(startHub) {
    const key = `${startHub.lat.toFixed(4)},${startHub.lon.toFixed(4)}`;
    if (osrmTableCache.has(key)) return osrmTableCache.get(key);

    const nodes = [startHub, ...REAL_WAYPOINTS];
    const coordStr = nodes.map((n) => `${n.lon.toFixed(5)},${n.lat.toFixed(5)}`).join(';');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6500);
    try {
      const res = await fetch(
        `https://router.project-osrm.org/table/v1/driving/${coordStr}?annotations=distance`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return null;
      const json = await res.json();
      if (!json || !Array.isArray(json.distances)) return null;
      osrmTableCache.set(key, json.distances);
      return json.distances;
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  async function queryOsrmRoute(pts) {
    const coordStr = pts.map((w) => `${w.lon.toFixed(5)},${w.lat.toFixed(5)}`).join(';');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5500);
    try {
      const res = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson`,
        { signal: ctrl.signal }
      );
      clearTimeout(timer);
      if (!res.ok) return null;
      const json = await res.json();
      const r0 = json.routes && json.routes[0];
      if (!r0 || !r0.geometry || !Array.isArray(r0.geometry.coordinates) || r0.geometry.coordinates.length < 5) return null;
      return {
        distanceKm: +(r0.distance / 1000).toFixed(1),
        durationMin: Math.round(r0.duration / 60),
        rawCoords: r0.geometry.coordinates
      };
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  function analyzeRoadGeometryCurves(rawCoords) {
    // Compute REAL curve & hairpin count directly from actual OSRM road coordinates!
    let curves = 0;
    let hairpins = 0;
    const DEG = Math.PI / 180;
    const bearing = (a, b) => {
      const y = Math.sin((b[0] - a[0]) * DEG) * Math.cos(b[1] * DEG);
      const x = Math.cos(a[1] * DEG) * Math.sin(b[1] * DEG) - Math.sin(a[1] * DEG) * Math.cos(b[1] * DEG) * Math.cos((b[0] - a[0]) * DEG);
      return (Math.atan2(y, x) / DEG + 360) % 360;
    };
    const angDiff = (a, b) => ((a - b + 540) % 360) - 180;

    // Sample roughly every ~120 m along the real road to measure true road bends
    const pts = [];
    let accDist = 0;
    for (let i = 0; i < rawCoords.length; i++) {
      if (i === 0) { pts.push(rawCoords[i]); continue; }
      const dLat = (rawCoords[i][1] - rawCoords[i - 1][1]) * 111320;
      const dLon = (rawCoords[i][0] - rawCoords[i - 1][0]) * 111320 * Math.cos(rawCoords[i][1] * DEG);
      accDist += Math.hypot(dLat, dLon);
      if (accDist >= 110) {
        pts.push(rawCoords[i]);
        accDist = 0;
      }
    }

    let cumTurn = 0;
    let turnSign = 0;
    for (let i = 2; i < pts.length; i++) {
      const b1 = bearing(pts[i - 2], pts[i - 1]);
      const b2 = bearing(pts[i - 1], pts[i]);
      const d = angDiff(b2, b1);
      if (Math.abs(d) >= 12) {
        const s = d > 0 ? 1 : -1;
        if (s === turnSign) cumTurn += Math.abs(d);
        else {
          if (cumTurn >= 34) curves++;
          if (cumTurn >= 115) hairpins++;
          turnSign = s;
          cumTurn = Math.abs(d);
        }
      } else {
        if (cumTurn >= 34) curves++;
        if (cumTurn >= 115) hairpins++;
        cumTurn = 0;
        turnSign = 0;
      }
    }
    if (cumTurn >= 34) curves++;
    if (cumTurn >= 115) hairpins++;
    return { curves, hairpins };
  }

  function estimateElevationFromNodes(nodes) {
    let gain = 0;
    let maxElev = 0;
    for (let i = 0; i < nodes.length; i++) {
      const e = nodes[i].elev || 555;
      if (e > maxElev) maxElev = e;
      if (i > 0) {
        const diff = e - (nodes[i - 1].elev || 555);
        if (diff > 0) gain += diff;
      }
    }
    // Add modest rolling-terrain factor between waypoints (realistic, not inflated)
    return { elevGain: Math.round(gain * 1.35 + (nodes.length - 1) * 35), maxElev };
  }

  async function designTrainingRoute({ startHubId, targetKm, scenario, focus, variantIdx = 0 }) {
    const desiredKm = clamp(Math.round(Number(targetKm) || 120), 40, 350);
    const startHub = startHubId === 'home' ? getDefaultStartHub() : (START_HUBS[startHubId] || START_HUBS.neubiberg);

    // 1. Fetch REAL road distance matrix from OSRM (zero air-line estimates!)
    const D = await getRealRoadDistanceMatrix(startHub);
    if (!D) {
      throw new Error('OSRM Straßen-Routing aktuell nicht erreichbar.');
    }

    const n = REAL_WAYPOINTS.length;
    const candidates = [];

    // 2. Enumerate real 2-waypoint roundtrips (Start -> A -> B -> Start) using REAL OSRM road distances
    for (let i = 0; i < n; i++) {
      const d0i = D[0][i + 1];
      if (!d0i || d0i < 4000) continue; // ignore waypoints practically on top of start
      for (let j = i + 1; j < n; j++) {
        const d0j = D[0][j + 1];
        const dij = D[i + 1][j + 1];
        const dj0 = D[j + 1][0];
        if (!d0j || !dij || !dj0 || d0j < 4000 || dij < 5000) continue;

        const loopKm = (d0i + dij + dj0) / 1000.0;
        const err = Math.abs(loopKm - desiredKm);
        if (err > Math.max(12, desiredKm * 0.14)) continue;

        // Avoid pure out-and-back (ensure triangle has real loop shape: dij >= 22% of max leg)
        if (dij < Math.min(d0i, dj0) * 0.35) continue;

        const wa = REAL_WAYPOINTS[i];
        const wb = REAL_WAYPOINTS[j];
        let score = 100 - err * 4.5;
        if (wa.tags.includes(scenario)) score += 18;
        if (wb.tags.includes(scenario)) score += 18;
        if (scenario === 'alpenpass' || focus === 'hairpin') {
          if (wa.isPass) score += 26;
          if (wb.isPass) score += 26;
          score += Math.min(20, (Math.max(wa.elev, wb.elev) - 550) / 45);
        }
        if (scenario === 'nass') {
          if (wa.elev < 800 && wb.elev < 800) score += 16;
        }
        candidates.push({ indices: [i, j], loopKm, err, score, key: `${i}-${j}` });
      }
    }

    // Also include 3-waypoint roundtrips for longer routes (>= 110 km) for richer scenic loops
    if (desiredKm >= 110) {
      for (let i = 0; i < n; i++) {
        const d0i = D[0][i + 1];
        if (!d0i || d0i < 10000 || d0i > desiredKm * 480) continue;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const dij = D[i + 1][j + 1];
          if (!dij || dij < 10000 || (d0i + dij) > desiredKm * 760) continue;
          for (let k = 0; k < n; k++) {
            if (k === i || k === j) continue;
            const djk = D[j + 1][k + 1];
            const dk0 = D[k + 1][0];
            if (!djk || !dk0 || djk < 10000 || dk0 < 10000) continue;
            const loopKm = (d0i + dij + djk + dk0) / 1000.0;
            const err = Math.abs(loopKm - desiredKm);
            if (err > 10.0) continue;

            const wa = REAL_WAYPOINTS[i], wb = REAL_WAYPOINTS[j], wc = REAL_WAYPOINTS[k];
            let score = 106 - err * 4.5;
            [wa, wb, wc].forEach((w) => {
              if (w.tags.includes(scenario)) score += 12;
              if ((scenario === 'alpenpass' || focus === 'hairpin') && w.isPass) score += 22;
            });
            candidates.push({ indices: [i, j, k], loopKm, err, score, key: `${i}-${j}-${k}` });
          }
        }
      }
    }

    // Fallback: if strict tolerance returned 0 (e.g. extreme distance from a small hub), take closest real loops
    if (!candidates.length) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const d0i = D[0][i + 1], dij = D[i + 1][j + 1], dj0 = D[j + 1][0];
          if (!d0i || !dij || !dj0 || dij < 4000) continue;
          const loopKm = (d0i + dij + dj0) / 1000.0;
          const err = Math.abs(loopKm - desiredKm);
          candidates.push({ indices: [i, j], loopKm, err, score: 100 - err * 3, key: `${i}-${j}` });
        }
      }
    }

    // Sort & deduplicate so "↻ Alternative" always gives a genuinely different route!
    candidates.sort((a, b) => b.score - a.score);
    const diverse = [];
    for (const c of candidates) {
      const cSet = new Set(c.indices);
      const tooSimilar = diverse.some((d) => {
        const overlap = d.indices.filter((idx) => cSet.has(idx)).length;
        return overlap >= Math.min(d.indices.length, c.indices.length) && Math.abs(d.loopKm - c.loopKm) < 15;
      });
      if (!tooSimilar) diverse.push(c);
      if (diverse.length >= 12) break;
    }

    const chosen = diverse[variantIdx % diverse.length];
    const wpObjs = chosen.indices.map((idx) => REAL_WAYPOINTS[idx]);
    const routeTitle = wpObjs.map((w) => w.name).join(' → ');

    const focusCue = {
      symmetry: 'Symmetrie-Fokus: L/R-Schräglage bewusst gleichmäßig aufbauen',
      trailbrake: 'Brems-Fokus: 5–10% Restdruck weich ins Einlenken mitnehmen',
      smoothness: 'Flow-Fokus: einmal einlenken, Schräglage ruhig halten',
      hairpin: 'Kehren-Fokus: Hinterradbremse + konstanter Zug am Ausgang',
      auto: 'Kurven-Fokus: späte Scheitel & gleichmäßiger Kurven-Flow'
    }[focus] || 'Kurven-Fokus';

    const fullWaypoints = [
      { name: `START: ${startHub.name}`, lat: startHub.lat, lon: startHub.lon, elev: startHub.elev, note: `Echte OSRM-Rundtour (Ziel ${desiredKm} ± 10 km)` },
      ...wpObjs.map((w, idx) => ({
        name: w.name,
        lat: w.lat,
        lon: w.lon,
        elev: w.elev,
        note: idx === Math.floor(wpObjs.length / 2) ? `${w.name} (${w.elev} m) – ${focusCue}` : `${w.name} (${w.elev} m ü. NN)`
      })),
      { name: `ZIEL: ${startHub.name}`, lat: startHub.lat, lon: startHub.lon, elev: startHub.elev, note: 'Nach der Fahrt RideLink JSON/GPX importieren & unter Post-Ride auswerten' }
    ];

    // 3. Fetch full real road geometry from OSRM Route API
    const routeRes = await queryOsrmRoute(fullWaypoints);
    const distanceKm = routeRes ? routeRes.distanceKm : +chosen.loopKm.toFixed(1);
    const durationMin = routeRes ? routeRes.durationMin : Math.round(distanceKm * 1.1);
    const rawCoords = routeRes ? routeRes.rawCoords : fullWaypoints.map((w) => [w.lon, w.lat]);

    // Real curve & hairpin count from actual OSRM road geometry
    const geomStats = routeRes ? analyzeRoadGeometryCurves(rawCoords) : { curves: 0, hairpins: 0 };
    const elevStats = estimateElevationFromNodes(fullWaypoints);

    const step = Math.max(1, Math.floor(rawCoords.length / 420));
    const trackCoords = [];
    for (let i = 0; i < rawCoords.length; i += step) {
      trackCoords.push([+rawCoords[i][1].toFixed(5), +rawCoords[i][0].toFixed(5)]);
    }
    const lastRaw = rawCoords[rawCoords.length - 1];
    trackCoords.push([+lastRaw[1].toFixed(5), +lastRaw[0].toFixed(5)]);

    const withinTol = Math.abs(distanceKm - desiredKm) <= 10.0;
    const passCount = wpObjs.filter((w) => w.isPass).length;
    const why = `Echte Straßen-Rundtour über ${routeTitle} (Gipfel ${elevStats.maxElev} m ü. NN${passCount ? ` · ${passCount} Pass/Kurven-Highlight${passCount > 1 ? 's' : ''}` : ''}). ${focusCue}.`;

    return {
      id: `real-${chosen.key}-${startHub.id}`,
      name: routeTitle,
      startName: startHub.name,
      why,
      targetKm: desiredKm,
      distanceKm,
      withinTol,
      durationMin,
      elevEst: elevStats.elevGain,
      maxElev: elevStats.maxElev,
      curveCount: geomStats.curves,
      hairpinEst: geomStats.hairpins,
      routed: Boolean(routeRes),
      waypoints: fullWaypoints,
      trackCoords
    };
  }

  function drawRoutePreview(canvas, route) {
    if (!canvas || !route || !route.trackCoords || route.trackCoords.length < 2) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(220, Math.floor(rect.width));
    const h = Math.max(120, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const pts = route.trackCoords;
    const lats = pts.map((p) => p[0]);
    const lons = pts.map((p) => p[1]);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLon = Math.min(...lons), maxLon = Math.max(...lons);
    const cosLat = Math.cos(((minLat + maxLat) * 0.5 * Math.PI) / 180);
    const spanX = Math.max(0.01, (maxLon - minLon) * cosLat);
    const spanY = Math.max(0.01, maxLat - minLat);

    const pad = 22;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
    const offX = (w - spanX * scale) * 0.5;
    const offY = (h - spanY * scale) * 0.5;
    const toXY = (lat, lon) => [
      offX + (lon - minLon) * cosLat * scale,
      h - (offY + (lat - minLat) * scale)
    ];

    // Subtle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 32; x < w; x += 36) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 24; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    // Route glow & line
    ctx.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = toXY(p[0], p[1]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = 'rgba(245, 184, 46, 0.25)';
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.strokeStyle = '#f5b82e';
    ctx.lineWidth = 2.6;
    ctx.stroke();

    // Training waypoints
    route.waypoints.forEach((wp, idx) => {
      if (idx === route.waypoints.length - 1) return; // same as Start
      const [x, y] = toXY(wp.lat, wp.lon);
      ctx.beginPath();
      ctx.arc(x, y, idx === 0 ? 6 : 5, 0, Math.PI * 2);
      ctx.fillStyle = idx === 0 ? '#10b981' : '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#070d0b';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.fillStyle = '#f2f7f5';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(idx === 0 ? 'S' : String(idx), x, y - 9);
    });

    // Bottom badge
    ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(route.routed ? 'OSRM Straßen-Routing ✓' : 'Wegpunkt-Entwurf', w - 8, h - 7);
  }

  function xmlEsc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function buildDesignedRouteGpx(route, missionTitle, targets, focusText) {
    if (!route || !route.trackCoords || route.trackCoords.length < 2) return null;
    const baseMs = Date.now();
    const nowIso = new Date(baseMs).toISOString();
    const desc = `Kurvenchronik | ${focusText} | Flow>=${targets.flow}, Smooth>=${targets.smooth}, LR<=${targets.asymMax}deg, Trail>=${targets.trailMin}%, Kamm<=${targets.kammMax}%`;

    // 1. Deduplicate track points and thin to max ~200 clean road points (optimal for RideLink/Calimoto/Garmin)
    const raw = route.trackCoords;
    const dedup = [];
    for (let i = 0; i < raw.length; i++) {
      const p = raw[i];
      if (!dedup.length || Math.abs(p[0] - dedup[dedup.length - 1][0]) > 0.00008 || Math.abs(p[1] - dedup[dedup.length - 1][1]) > 0.00008) {
        dedup.push([+p[0].toFixed(6), +p[1].toFixed(6)]);
      }
    }
    const maxPts = 200;
    const trk = [];
    if (dedup.length <= maxPts) {
      dedup.forEach((p) => trk.push(p));
    } else {
      const step = (dedup.length - 1) / (maxPts - 1);
      for (let k = 0; k < maxPts; k++) {
        trk.push(dedup[Math.round(k * step)]);
      }
    }

    // 2. Prevent RideLink KotlinException-0 on closed loops where first == last coordinate:
    //    keep the final track point ~80m before the exact start coordinate
    if (trk.length >= 3) {
      const first = trk[0];
      const last = trk[trk.length - 1];
      if (Math.abs(first[0] - last[0]) < 0.0006 && Math.abs(first[1] - last[1]) < 0.0006) {
        trk.pop();
      }
    }

    // 3. Interpolate realistic elevation & monotonic ISO timestamps (required by RideLink GPX parser)
    const totalSec = Math.max(600, (route.durationMin || 60) * 60);
    const startElev = (route.waypoints && route.waypoints[0] && route.waypoints[0].elev) || 555;
    const peakElev = route.maxElev || startElev + 150;

    const trkXml = trk.map((p, idx) => {
      const frac = idx / Math.max(1, trk.length - 1);
      const ele = Math.round(startElev + Math.sin(frac * Math.PI) * Math.max(20, peakElev - startElev));
      const tIso = new Date(baseMs + Math.round(frac * totalSec) * 1000).toISOString();
      return `      <trkpt lat="${p[0]}" lon="${p[1]}">
        <ele>${ele}</ele>
        <time>${tIso}</time>
      </trkpt>`;
    }).join('\n');

    // Pure TomTom- & Navi-optimal GPX 1.1 Track (<trk><trkseg><trkpt> only, no <wpt>/<rte> clutter
    // which TomTom Plan.TomTom / Rider / GO explicitly warns can cause unpredictable routing)
    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx creator="Kurvenchronik" version="1.1" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${xmlEsc(missionTitle)}</name>
    <desc>${xmlEsc(desc)}</desc>
    <time>${nowIso}</time>
  </metadata>
  <trk>
    <name>${xmlEsc(missionTitle)}</name>
    <desc>${xmlEsc(desc)}</desc>
    <trkseg>
${trkXml}
    </trkseg>
  </trk>
</gpx>`;
  }

  function buildExternalNaviUrls(route) {
    if (!route || !route.waypoints || route.waypoints.length < 2) return { gmaps: '#', appleMaps: '#' };
    const wps = route.waypoints;

    const origin = `${wps[0].lat.toFixed(5)},${wps[0].lon.toFixed(5)}`;
    const dest = `${wps[wps.length - 1].lat.toFixed(5)},${wps[wps.length - 1].lon.toFixed(5)}`;
    const mids = wps.slice(1, -1).map((w) => `${w.lat.toFixed(5)},${w.lon.toFixed(5)}`).join('|');
    const gmaps = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(dest)}${mids ? `&waypoints=${encodeURIComponent(mids)}` : ''}&travelmode=driving`;

    // Apple Maps Multi-Stop URL (iOS 16+ & macOS): saddr + daddr with "+to:" stops
    const appleStops = wps.slice(1).map((w) => `${w.lat.toFixed(5)},${w.lon.toFixed(5)}`).join('+to:');
    const appleMaps = `https://maps.apple.com/?saddr=${encodeURIComponent(origin)}&daddr=${appleStops}&dirflg=d`;

    return { gmaps, appleMaps };
  }

  async function downloadGpxFile(filename, gpxXml, autoGpxParams, forceDirectDownload = false) {
    const asciiName = filename
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
      .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue');
    const safeName = (asciiName.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64) || 'kurvenchronik-trainingsroute') + '.gpx';
    const blob = new Blob([gpxXml], { type: 'application/gpx+xml;charset=utf-8' });
    const ua = navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

    // 1. Native "Speichern unter..." Dialog (Chrome / Edge Desktop)
    if (!forceDirectDownload && typeof window.showSaveFilePicker === 'function') {
      try {
        const handle = await window.showSaveFilePicker({
          suggestedName: safeName,
          types: [{ description: 'GPX Navi-Route', accept: { 'application/gpx+xml': ['.gpx'] } }]
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return { ok: true, method: 'picker', filename: safeName };
      } catch (e) {
        if (e && e.name === 'AbortError') return { ok: false, aborted: true };
      }
    }

    // 2. iPhone / iPad: Native iOS Share Sheet ("TomTom GPX" Kurzbefehl / "In Dateien sichern")
    if (isIOS) {
      try {
        const file = new File([gpxXml], safeName, { type: 'application/gpx+xml' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], title: safeName, text: 'TomTom GPX-Route' });
          return { ok: true, method: 'share', filename: safeName };
        }
      } catch (e) {
        if (e && e.name === 'AbortError') return { ok: false, aborted: true };
      }
    }

    // 3. Inside macOS Standalone App (Freizeit-Board.app / Kurvenchronik.app) where WKWebView
    //    cannot save files directly -> show clean 2-step dialog (1. Save via Safari -> 2. Plan.TomTom)
    const isMacDesktop = /Macintosh/i.test(ua) && !isIOS;
    if (!forceDirectDownload && isMacDesktop && (isStandalone || typeof window.showSaveFilePicker !== 'function')) {
      return {
        ok: false,
        needsExportDialog: true,
        filename: safeName,
        sizeKb: (new TextEncoder().encode(gpxXml).length / 1024).toFixed(1),
        gpxXml,
        autoGpxParams
      };
    }

    // 4. Direct Browser Download (Safari via ?auto_gpx=1, Firefox, Chrome -> saves directly to ~/Downloads!)
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 2500);
    return { ok: true, method: 'download', filename: safeName };
  }

  return {
    DRILLS,
    START_HUBS,
    loadDoneDrills,
    saveDoneDrills,
    loadMissions,
    saveMissions,
    loadSavedHomeAddress,
    saveHomeAddress,
    getDefaultStartHub,
    rideTrailPct,
    ridePeakKammPct,
    evaluateRider,
    drawCompareCanvas,
    suggestTargets,
    evaluateMissionAgainstRide,
    designTrainingRoute,
    drawRoutePreview,
    buildDesignedRouteGpx,
    buildExternalNaviUrls,
    downloadGpxFile
  };
})();
