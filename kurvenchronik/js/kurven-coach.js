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
     4. Distance-Calibrated Motorcycle Route Designer (±10 km via OSRM)
     ======================================================================== */
  const START_HUBS = {
    neubiberg: { id: 'neubiberg', name: '85579 Neubiberg', lat: 48.0771, lon: 11.6581 },
    badtoelz: { id: 'badtoelz', name: 'Bad Tölz', lat: 47.7606, lon: 11.5567 },
    tegernsee: { id: 'tegernsee', name: 'Tegernsee', lat: 47.7076, lon: 11.7568 },
    rosenheim: { id: 'rosenheim', name: 'Rosenheim', lat: 47.8561, lon: 12.1289 },
    garmisch: { id: 'garmisch', name: 'Garmisch-Partenkirchen', lat: 47.4917, lon: 11.0955 },
    innsbruck: { id: 'innsbruck', name: 'Innsbruck', lat: 47.2692, lon: 11.4041 }
  };

  // Curated scenic sectors around Upper Bavaria / Tirol for any target distance (40..350 km)
  const ROUTE_SECTORS = [
    {
      id: 'se-mangfall',
      label: 'Südost-Schleife (Mangfalltal · Schliersee · Irschenberg)',
      bearing: 146,
      spread: 26,
      scenarios: ['hausrunde', 'alpenpass', 'landstrasse', 'nass'],
      focuses: ['symmetry', 'smoothness', 'trailbrake', 'auto'],
      elevFactor: 8.2,
      hairpinFactor: 0.14,
      why: 'Rhythmische Wechselkurven Richtung Mangfalltal & Voralpen mit ausgeglichenem L/R-Verhältnis und sehr gutem Grip.'
    },
    {
      id: 's-toelz',
      label: 'Süd-Runde (Dietramszell · Bad Tölz · Sylvenstein)',
      bearing: 184,
      spread: 25,
      scenarios: ['hausrunde', 'alpenpass', 'landstrasse', 'nass'],
      focuses: ['trailbrake', 'hairpin', 'symmetry', 'smoothness', 'auto'],
      elevFactor: 9.4,
      hairpinFactor: 0.17,
      why: 'Abwechslungsreiche Voralpen-Strecke Richtung Isarwinkel & Karwendel – ideal für Brems-Flow und saubere Einlenkpunkte.'
    },
    {
      id: 'sw-isar-kochel',
      label: 'Südwest-Schleife (Isartal · Kochelsee · Kesselberg)',
      bearing: 212,
      spread: 24,
      scenarios: ['alpenpass', 'hausrunde', 'landstrasse'],
      focuses: ['hairpin', 'trailbrake', 'symmetry', 'auto'],
      elevFactor: 10.2,
      hairpinFactor: 0.19,
      why: 'Kurvenstarke Südwest-Route Richtung Kesselberg, Kochelsee & Pfaffenwinkel mit markanten Brems- und Kehrensektoren.'
    },
    {
      id: 'ese-glonn-chiemgau',
      label: 'Ost-Südost-Runde (Glonn · Wasserburg · Samerberg)',
      bearing: 114,
      spread: 27,
      scenarios: ['hausrunde', 'landstrasse', 'nass'],
      focuses: ['smoothness', 'symmetry', 'auto'],
      elevFactor: 6.5,
      hairpinFactor: 0.10,
      why: 'Flüssige, übersichtliche Landstraßen-Schwünge im hügeligen Voralpenland – ideal für hohe Smoothness und ruhige Blickführung.'
    },
    {
      id: 'sse-sudelfeld',
      label: 'Alpenrand-Runde (Tegernsee · Sudelfeld · Ursprung)',
      bearing: 162,
      spread: 23,
      scenarios: ['alpenpass', 'hausrunde'],
      focuses: ['hairpin', 'trailbrake', 'symmetry', 'auto'],
      elevFactor: 11.0,
      hairpinFactor: 0.21,
      why: 'Höhenmeter- & kehrenreiche Südost-Achse Richtung Sudelfeld & Tiroler Grenze für intensives Berg- und Spitzkehren-Training.'
    },
    {
      id: 'wsw-ammersee',
      label: 'West-Südwest-Schleife (Starnberg · Ammersee · Pfaffenwinkel)',
      bearing: 242,
      spread: 26,
      scenarios: ['landstrasse', 'nass', 'hausrunde'],
      focuses: ['smoothness', 'symmetry', 'auto'],
      elevFactor: 5.8,
      hairpinFactor: 0.08,
      why: 'Weit einsehbare Landstraßen-Radien westlich der Isar – perfekt für entspannte Grip-Reserve und konstante Schräglage.'
    }
  ];

  function getDefaultStartHub() {
    try {
      const saved = JSON.parse(localStorage.getItem('freizeit_board_weather_city') || 'null');
      if (saved && saved.lat && saved.lon) {
        return { id: 'home', name: saved.name || 'Heimatort', lat: Number(saved.lat), lon: Number(saved.lon) };
      }
    } catch {}
    return START_HUBS.neubiberg;
  }

  // Geodesic destination point from (lat, lon) given bearing (deg) and distance (km)
  function destPoint(lat, lon, bearingDeg, distKm) {
    const R = 6371.0;
    const brng = (bearingDeg * Math.PI) / 180;
    const dR = distKm / R;
    const lat1 = (lat * Math.PI) / 180;
    const lon1 = (lon * Math.PI) / 180;
    const lat2 = Math.asin(Math.sin(lat1) * Math.cos(dR) + Math.cos(lat1) * Math.sin(dR) * Math.cos(brng));
    const lon2 = lon1 + Math.atan2(Math.sin(brng) * Math.sin(dR) * Math.cos(lat1), Math.cos(dR) - Math.sin(lat1) * Math.sin(lat2));
    return { lat: +((lat2 * 180) / Math.PI).toFixed(5), lon: +((lon2 * 180) / Math.PI).toFixed(5) };
  }

  function pickMatchingSectors(scenario, focus) {
    const scored = ROUTE_SECTORS.map((sec) => {
      let s = 0;
      if (sec.scenarios.includes(scenario)) s += 35;
      if (sec.focuses.includes(focus)) s += 25;
      if (scenario === 'alpenpass' && sec.elevFactor >= 9) s += 18;
      if (scenario === 'nass' && sec.elevFactor <= 8.5) s += 15;
      return { sec, score: s };
    });
    scored.sort((a, b) => b.score - a.score);
    return scored.map((x) => x.sec);
  }

  async function queryOsrmLoop(pts) {
    const coordStr = pts.map((w) => `${w.lon.toFixed(5)},${w.lat.toFixed(5)}`).join(';');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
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
        rawCoords: r0.geometry.coordinates,
        osrmWaypoints: json.waypoints || []
      };
    } catch {
      clearTimeout(timer);
      return null;
    }
  }

  async function designTrainingRoute({ startHubId, targetKm, scenario, focus, variantIdx = 0 }) {
    const desiredKm = clamp(Math.round(Number(targetKm) || 120), 40, 350);
    const startHub = startHubId === 'home' ? getDefaultStartHub() : (START_HUBS[startHubId] || START_HUBS.neubiberg);
    const ranked = pickMatchingSectors(scenario, focus);
    const sector = ranked[variantIdx % ranked.length];

    const focusCue = {
      symmetry: 'Symmetrie-Sektor: L/R bewusst gleichmäßig einlenken',
      trailbrake: 'Brems-Sektor: 5–10% Restdruck weich bis zum Scheitel abbauen',
      smoothness: 'Flow-Sektor: einmal einlenken, Schräglage ruhig halten',
      hairpin: 'Kehren-Sektor: Hinterradbremse + konstanter Zug am Ausgang',
      auto: 'Kurven-Fokus: späte Scheitel & ruhige Linienführung'
    }[focus] || 'Kurven-Fokus';

    const buildLoopPoints = (radiusKm) => {
      const p1 = destPoint(startHub.lat, startHub.lon, sector.bearing - sector.spread, radiusKm * 0.86);
      const p2 = destPoint(startHub.lat, startHub.lon, sector.bearing, radiusKm * 1.18);
      const p3 = destPoint(startHub.lat, startHub.lon, sector.bearing + sector.spread, radiusKm * 0.86);
      return [
        { name: `START: ${startHub.name}`, lat: startHub.lat, lon: startHub.lon, note: `Trainings-Mission (Ziel ${desiredKm} ± 10 km)` },
        { name: 'Sektor 1 · Warmfahren', lat: p1.lat, lon: p1.lon, note: 'Reifen auf Temperatur bringen, Blick weit voraus' },
        { name: 'Sektor 2 · Kurven-Kern', lat: p2.lat, lon: p2.lon, note: focusCue },
        { name: 'Sektor 3 · Rückweg-Flow', lat: p3.lat, lon: p3.lon, note: 'Konzentrierter Flow & saubere Linie bis zum Ziel' },
        { name: `ZIEL: ${startHub.name}`, lat: startHub.lat, lon: startHub.lon, note: 'Nach der Fahrt RideLink JSON/GPX importieren & unter Post-Ride auswerten' }
      ];
    };

    // Iterative OSRM calibration so actual road distance hits desiredKm ± 10 km!
    let radiusKm = clamp(desiredKm / 3.9, 6, 115);
    let bestResult = null;
    let bestPts = buildLoopPoints(radiusKm);
    let bestErr = Infinity;

    for (let iter = 0; iter < 6; iter++) {
      const pts = buildLoopPoints(radiusKm);
      const res = await queryOsrmLoop(pts);
      if (!res) break;
      const err = Math.abs(res.distanceKm - desiredKm);
      if (err < bestErr) {
        bestErr = err;
        bestResult = res;
        bestPts = pts;
      }
      if (err <= 10.0) break; // Within ±10 km tolerance!
      // Proportional scaling toward desiredKm
      const ratio = desiredKm / Math.max(10, res.distanceKm);
      radiusKm = clamp(radiusKm * Math.pow(ratio, 0.96), 5, 145);
    }

    let trackCoords = bestPts.map((w) => [w.lat, w.lon]);
    let distanceKm = desiredKm;
    let durationMin = Math.round(desiredKm * 1.05);
    let routed = false;

    if (bestResult) {
      routed = true;
      distanceKm = bestResult.distanceKm;
      durationMin = bestResult.durationMin;
      const raw = bestResult.rawCoords;
      const step = Math.max(1, Math.floor(raw.length / 420));
      trackCoords = [];
      for (let i = 0; i < raw.length; i += step) {
        trackCoords.push([+raw[i][1].toFixed(5), +raw[i][0].toFixed(5)]);
      }
      const lastRaw = raw[raw.length - 1];
      trackCoords.push([+lastRaw[1].toFixed(5), +lastRaw[0].toFixed(5)]);

      // Enrich waypoint labels with real OSRM snapped street/location names
      bestResult.osrmWaypoints.forEach((ow, idx) => {
        if (idx >= 1 && idx <= 3 && ow && ow.name && ow.name.trim()) {
          const cleanName = ow.name.trim();
          bestPts[idx].name = `Sektor ${idx}: ${cleanName}`;
          if (Array.isArray(ow.location) && ow.location.length === 2) {
            bestPts[idx].lon = +ow.location[0].toFixed(5);
            bestPts[idx].lat = +ow.location[1].toFixed(5);
          }
        }
      });
    }

    const elevEst = Math.round(distanceKm * sector.elevFactor);
    const hairpinEst = Math.max(3, Math.round(distanceKm * sector.hairpinFactor));
    const withinTol = Math.abs(distanceKm - desiredKm) <= 10.0;

    return {
      id: `${sector.id}-${startHub.id}-${desiredKm}`,
      name: sector.label,
      startName: startHub.name,
      why: sector.why,
      targetKm: desiredKm,
      distanceKm,
      withinTol,
      durationMin,
      elevEst,
      hairpinEst,
      routed,
      waypoints: bestPts,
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
    const nowIso = new Date().toISOString();
    const desc = `Kurvenchronik Trainings-Mission | Fokus: ${focusText} | Ziele: Flow >= ${targets.flow}, Smoothness >= ${targets.smooth}, L/R Diff <= ${targets.asymMax}°, Trail-Braking >= ${targets.trailMin}%, Kamm-Limit <= ${targets.kammMax}%`;

    const wptXml = route.waypoints.map((w) => `  <wpt lat="${w.lat}" lon="${w.lon}">
    <name>${xmlEsc(w.name)}</name>
    <desc>${xmlEsc(w.note || desc)}</desc>
  </wpt>`).join('\n');

    const trkXml = route.trackCoords.map((p) => `      <trkpt lat="${p[0]}" lon="${p[1]}"></trkpt>`).join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Kurvenchronik v1.2.4 (freizeit.vjbackhaus.de)" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${xmlEsc(missionTitle)}</name>
    <desc>${xmlEsc(desc)}</desc>
    <time>${nowIso}</time>
  </metadata>
${wptXml}
  <trk>
    <name>${xmlEsc(missionTitle)}</name>
    <desc>${xmlEsc(desc)}</desc>
    <trkseg>
${trkXml}
    </trkseg>
  </trk>
</gpx>`;
  }

  async function downloadGpxFile(filename, gpxXml, autoGpxParams) {
    const safeName = (filename.replace(/[^a-zA-Z0-9äöüÄÖÜß_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64) || 'kurvenchronik-trainingsroute') + '.gpx';
    const blob = new Blob([gpxXml], { type: 'application/octet-stream' });

    // 1. Native Save File Picker (Chrome / Edge Desktop)
    if (typeof window.showSaveFilePicker === 'function') {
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

    // 2. Native Web Share API with File (iPhone / iPad / macOS Safari)
    try {
      const file = new File([gpxXml], safeName, { type: 'application/gpx+xml' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: safeName, text: 'Kurvenchronik Trainings-Route (GPX)' });
        return { ok: true, method: 'share', filename: safeName };
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return { ok: false, aborted: true };
    }

    // 3. Detect macOS WKWebView (Freizeit-Board.app) where blob:/data: links trigger Finder error
    const ua = navigator.userAgent || '';
    const isMacWKWebView = /Macintosh/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua) && !/Chrome\//i.test(ua);
    if (isMacWKWebView) {
      return { ok: false, needsFallback: true, filename: safeName, gpxXml, autoGpxParams };
    }

    // 4. Standard Browser Download (Safari, Chrome, Firefox, Edge)
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
    return { ok: true, method: 'download', filename: safeName };
  }

  return {
    DRILLS,
    START_HUBS,
    loadDoneDrills,
    saveDoneDrills,
    loadMissions,
    saveMissions,
    rideTrailPct,
    ridePeakKammPct,
    evaluateRider,
    drawCompareCanvas,
    suggestTargets,
    evaluateMissionAgainstRide,
    designTrainingRoute,
    drawRoutePreview,
    buildDesignedRouteGpx,
    downloadGpxFile
  };
})();
