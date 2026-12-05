/* ==========================================================================
   Kurvenchronik · Data-Driven Riding Coach, Interactive Line Trainer,
   Pre-Ride Briefing Generator & Persistent 4-Week Drill Plan
   ========================================================================== */

window.KurvenCoach = (() => {
  const DRILLS_STORAGE_KEY = 'kurvenchronik_drills_v1';

  const DRILLS = [
    {
      id: 'w1-blick',
      week: 'Woche 1 · Blick & Linie',
      title: 'Blickführung weit voraus',
      desc: 'In jeder Kurve den Blick konsequent vom Einlenkpunkt zum Kurvenausgang heben – nie direkt vor das Vorderrad schauen.',
      kpi: 'Ziel: Smoothness > 84'
    },
    {
      id: 'w1-late-apex',
      week: 'Woche 1 · Blick & Linie',
      title: 'Hinterschneiden (Später Scheitel)',
      desc: 'Bei unübersichtlichen Rechts- und Linkskurven außen bleiben, spät einlenken und den Scheitelpunkt in das letzte Kurvendrittel legen.',
      kpi: 'Ziel: 0 Korrekturen im Scheitel'
    },
    {
      id: 'w2-sym',
      week: 'Woche 2 · Symmetrie',
      title: 'Schwächere Kurvenseite gezielt trainieren',
      desc: 'Auf der schwächeren Seite bewusst mit aktivem Lenkimpuls (Gegenlenken) einlenken und die kurveninnere Schulter locker nach vorn-innen nehmen.',
      kpi: 'Ziel: L/R Differenz < 2,0°'
    },
    {
      id: 'w2-body',
      week: 'Woche 2 · Symmetrie',
      title: 'Oberkörper-Mitnahme (Lean-In)',
      desc: 'Kopf und Oberkörper leicht Richtung Kurveninnenspiegel bewegen – reduziert die nötige Bike-Schräglage bei gleichem Tempo um 3–5°.',
      kpi: 'Ziel: +15% Haftungsreserve'
    },
    {
      id: 'w3-trail',
      week: 'Woche 3 · Brems-Flow',
      title: 'Sanftes Trail-Braking (5 % Restdruck)',
      desc: 'Vorderradbremse vor dem Einlenken anlegen und den Druck synchron zur zunehmenden Schräglage butterweich bis zum Scheitelpunkt lösen.',
      kpi: 'Ziel: Ruhige Front ohne Gabel-Nicken'
    },
    {
      id: 'w3-gas',
      week: 'Woche 3 · Brems-Flow',
      title: 'Stützgas & Zug am Ausgang',
      desc: 'Nach dem Scheitelpunkt zuerst sanft aufrichten, dann linear ans Gas gehen – Kammschen Kreis nie gleichzeitig bei Peak-Lean voll belasten.',
      kpi: 'Ziel: Exit-Acc > 0,25 G beim Aufrichten'
    },
    {
      id: 'w4-hairpin',
      week: 'Woche 4 · Pässe & Kehren',
      title: 'Spitzkehren mit Hinterradbremse',
      desc: 'In engen Kehren (< 35 km/h) die Hinterradbremse leicht schleifen lassen und auf Zug bleiben – stabilisiert das Motorrad massiv.',
      kpi: 'Ziel: Spitzkehren ohne Wackeln'
    },
    {
      id: 'w4-calib',
      week: 'Woche 4 · Telemetrie-Check',
      title: 'RideLink-Sensor & Referenzrunde',
      desc: 'Hausrunde mit konstanter Linie fahren, RideLink-JSON importieren und Flow-Score sowie L/R-Symmetrie direkt mit der Vorsaison vergleichen.',
      kpi: 'Ziel: Flow-Score > 86'
    }
  ];

  function loadDoneDrills() {
    try {
      const raw = JSON.parse(localStorage.getItem(DRILLS_STORAGE_KEY) || '[]');
      return new Set(Array.isArray(raw) ? raw : []);
    } catch {
      return new Set();
    }
  }

  function saveDoneDrills(set) {
    try {
      localStorage.setItem(DRILLS_STORAGE_KEY, JSON.stringify([...set]));
    } catch {}
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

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

    // 1. Symmetry finding
    if (Math.abs(asym) >= 1.5) {
      const stronger = asym > 0 ? 'Linkskurven' : 'Rechtskurven';
      const weaker = asym > 0 ? 'Rechtskurven' : 'Linkskurven';
      findings.push({
        type: 'warn',
        title: `Schräglagen-Asymmetrie: ${weaker} haben Potenzial`,
        metric: `Δ ${Math.abs(asym).toFixed(1)}° (P95)`,
        body: `In ${stronger} fährst du im Schnitt ${Math.abs(asym).toFixed(1)}° tiefer als in ${weaker} (P95: L ${avgP95L.toFixed(1)}° vs. R ${avgP95R.toFixed(1)}°). Ursache ist meist eine etwas frühere Einlenkposition auf der schwächeren Seite – später einlenken und Blick weiter zum Kurvenausgang öffnen bringt sofort Ruhe und Vertrauen.`
      });
    } else {
      findings.push({
        type: 'good',
        title: 'Ausgezeichnete Links-/Rechts-Symmetrie',
        metric: `Δ ${Math.abs(asym).toFixed(1)}° (P95)`,
        body: `Deine Schräglagenverteilung zwischen Links (P95 ${avgP95L.toFixed(1)}°) und Rechts (P95 ${avgP95R.toFixed(1)}°) ist bemerkenswert ausgewogen (${totalLeft} L / ${totalRight} R Kurven).`
      });
    }

    // 2. Trail-Braking finding
    findings.push({
      type: trailPct >= 14 ? 'good' : 'focus',
      title: trailPct >= 14 ? 'Aktives Trail-Braking erkannt' : 'Trail-Braking noch ausbaufähig',
      metric: `${trailPct}% der Kurven`,
      body: trailPct >= 14
        ? `In ${totalTrail} von ${totalCurves} Kurven (${trailPct}%) hältst du leichten Bremsdruck ins Einlenken hinein (Peak-Bremsung ${maxBrakeG.toFixed(2)} G). Achte darauf, den Bremsdruck ab 20° Schräglage weich auslaufen zu lassen.`
        : `Aktuell bremst du fast alle Kurven bereits komplett auf der Geraden fertig (${trailPct}% Überlappung). Mit 5–10% sanftem Rest-Bremsdruck beim Einlenken bleibt die Gabel leicht komprimiert und das Vorderrad lenkt zielgenauer ein.`
    });

    // 3. Smoothness & Flow finding
    findings.push({
      type: avgSmooth >= 80 ? 'good' : 'focus',
      title: avgSmooth >= 80 ? 'Sehr ruhiger, runder Kurven-Flow' : 'Linien-Ruhe im Scheitelpunkt optimierbar',
      metric: `Smoothness ${Math.round(avgSmooth)} / 100`,
      body: avgSmooth >= 80
        ? `Dein durchschnittlicher Flow-Score liegt bei ${Math.round(avgFlow)}/100 mit ruhiger Schräglagen-Haltephase. Für die nächste Stufe kannst du bewusst das Hinterschneiden in unbekannten Pässen üben.`
        : `In Kurven zeigen sich leichte Schräglagen-Nachkorrekturen (Ø Smoothness ${Math.round(avgSmooth)}/100). Ein etwas späterer Einlenkpunkt verhindert das „Zuziehen“ am Kurvenausgang.`
    });

    // 4. RideLink Hardware / Calibration finding
    findings.push({
      type: 'focus',
      title: 'RideLink-Sensor Nullpunkt-Diagnose',
      metric: `Offset ${medianOffset.toFixed(1)}°`,
      body: `Auf geraden Streckenabschnitten zeigt dein RideLink-Adapter konstant rund ${medianOffset.toFixed(1)}° Neigung an. Die Auto-Kalibrierung der Kurvenchronik gleicht das exakt aus – optional kannst du den Adapter am Motorrad um ~3° gerader ausrichten.`
    });

    return { overall, dims, findings, weakSide, asym, avgSmooth, avgFlow, trailPct, medianOffset };
  }

  /* ------------------------------------------------------------------------
     Pre-Ride Briefing Generator
     ------------------------------------------------------------------------ */
  function buildBriefing(evalData, scenario, focus) {
    const resolvedFocus = focus === 'auto'
      ? (Math.abs(evalData.asym) >= 1.5 ? 'symmetry' : evalData.trailPct < 14 ? 'trailbrake' : 'smoothness')
      : focus;

    const scenarioMeta = {
      hausrunde: { label: 'Bayerische Hausrunde', targetGrip: 'max. 65% Kamm-Kreis', cue: 'Erste 15 min Reifen warmfahren, bekannte Kurven als Referenz für Linien-Ruhe nutzen.' },
      alpenpass: { label: 'Alpenpass & Spitzkehren', targetGrip: 'max. 60% Kamm-Kreis', cue: 'In Bergauf-Kehren im passenden Gang auf leichtem Zug bleiben, Blick sofort 180° in die Kehre heben.' },
      landstrasse: { label: 'Schnelle Landstraße', targetGrip: 'max. 55% Kamm-Kreis', cue: 'Weite Sichtlinie priorisieren – in schnellen Linkskurven niemals mit dem Kopf über die Mittellinie ragen.' },
      nass: { label: 'Kühle / feuchte Bedingungen', targetGrip: 'max. 40% Kamm-Kreis (max. ~22°)', cue: 'Weiche Lastwechsel, Bremsen möglichst aufrecht abschließen, Bitumen & Fahrbahnmarkierungen meiden.' }
    }[scenario] || { label: 'Nächste Tour', targetGrip: 'max. 60% Kamm-Kreis', cue: 'Lockerer Griff am Lenker, ruhige Blickführung.' };

    const focusCues = {
      symmetry: [
        `<strong>Hauptziel Symmetrie:</strong> Bewusst auf deine ${evalData.weakSide === 'R' ? 'Rechtskurven' : 'Linkskurven'} konzentrieren – später einlenken, aktiver Lenkimpuls, kurveninnere Schulter entspannen.`,
        `<strong>Messbarer Zielwert:</strong> Links/Rechts-Differenz (P95) unter <strong>2,0°</strong> drücken (aktuell ${Math.abs(evalData.asym).toFixed(1)}°).`
      ],
      trailbrake: [
        `<strong>Hauptziel Trail-Braking:</strong> Vor der Kurve sauber anbremsen und beim Einlenken 5–10% Bremsdruck weich bis zum Scheitel abbauen – kein abruptes Schnalzen lassen der Gabel.`,
        `<strong>Messbarer Zielwert:</strong> Kontrollierte Brems-Einlenk-Überlappung in <strong>15–25%</strong> der engeren Kurven.`
      ],
      smoothness: [
        `<strong>Hauptziel Linien-Ruhe:</strong> Einmal sauber einlenken, Schräglage konstant halten, erst nach dem Scheitel aufrichten & ans Gas.`,
        `<strong>Messbarer Zielwert:</strong> Smoothness-Score über <strong>${Math.min(94, Math.round(evalData.avgSmooth + 4))}/100</strong>.`
      ],
      hairpin: [
        `<strong>Hauptziel Spitzkehren-Flow:</strong> Früh weit außen anfahren, mit leicht schleifender Hinterradbremse stabilisieren und Blick weit bergauf richten.`,
        `<strong>Messbarer Zielwert:</strong> Konstantes Scheiteltempo ohne Absetzen oder Lenker-Unruhe.`
      ]
    }[resolvedFocus];

    return `
      <div class="briefing-targets">
        <span class="briefing-target-pill">🛣️ ${scenarioMeta.label}</span>
        <span class="briefing-target-pill">🛞 ${scenarioMeta.targetGrip}</span>
        <span class="briefing-target-pill">🎯 Ziel-Flow ≥ ${Math.min(92, Math.round(evalData.avgFlow + 3))}</span>
      </div>
      <ol class="briefing-list">
        <li>${focusCues[0]}</li>
        <li>${focusCues[1]}</li>
        <li><strong>Strecken-Hinweis:</strong> ${scenarioMeta.cue}</li>
      </ol>
    `;
  }

  /* ------------------------------------------------------------------------
     Interactive Cornering Line Trainer (Canvas Animation)
     ------------------------------------------------------------------------ */
  class LineTrainer {
    constructor(canvas) {
      this.canvas = canvas;
      this.dir = 'R';      // 'R' or 'L'
      this.mode = 'safe';  // 'safe' (late apex) or 'early' (early apex risk)
      this.t = 0;
    }

    getTip() {
      if (this.mode === 'safe') {
        return this.dir === 'R'
          ? '✅ Rechtskurve (Hinterschneiden): Lange links nahe der Mittellinie bleiben (maximale Sicht!), spät einlenken und den Scheitel rechts hinten treffen – du kommst sicher in der eigenen Spur heraus.'
          : '✅ Linkskurve (Hinterschneiden): Lange am rechten Fahrbahnrand bleiben (Abstand zum Gegenverkehr!), spät einlenken – dein Kopf bleibt jederzeit weg von der Mittellinie.';
      }
      return this.dir === 'R'
        ? '⚠️ Zu früh eingelenkt (Rechtskurve): Du verlierst früh die Sicht und wirst am Kurvenausgang nach links in den Gegenverkehr getragen!'
        : '⚠️ Zu früh eingelenkt (Linkskurve): Du klebst früh an der Mittellinie (Kopf/Oberkörper im Gegenverkehr) und musst am Ausgang stark nachkorrigieren.';
    }

    render(dt) {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) return;
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
        this.canvas.width = w * dpr;
        this.canvas.height = h * dpr;
      }
      const ctx = this.canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      this.t = (this.t + dt * 0.24) % 1;

      const isRight = this.dir === 'R';
      const cx = isRight ? w * 0.86 : w * 0.14;
      const cy = h * 0.88;
      const rInner = Math.min(w, h) * 0.42;
      const laneW = Math.min(w, h) * 0.22;
      const rMid = rInner + laneW;
      const rOuter = rInner + laneW * 2;

      const startAng = isRight ? Math.PI : 0;
      const endAng = isRight ? Math.PI * 1.5 : -Math.PI * 0.5;
      const ccw = !isRight;

      // Draw Asphalt Road (2 lanes)
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, startAng, endAng, ccw);
      ctx.arc(cx, cy, rInner, endAng, startAng, !ccw);
      ctx.closePath();
      ctx.fillStyle = '#1e293b';
      ctx.fill();

      // Oncoming lane subtle red tint
      const oncomingOuter = isRight ? rOuter : rMid;
      const oncomingInner = isRight ? rMid : rInner;
      ctx.beginPath();
      ctx.arc(cx, cy, oncomingOuter, startAng, endAng, ccw);
      ctx.arc(cx, cy, oncomingInner, endAng, startAng, !ccw);
      ctx.closePath();
      ctx.fillStyle = 'rgba(251, 113, 133, 0.12)';
      ctx.fill();

      // Road edges
      [rInner, rOuter].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r, startAng, endAng, ccw);
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.6)';
        ctx.lineWidth = 2;
        ctx.stroke();
      });

      // Center dashed line
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(cx, cy, rMid, startAng, endAng, ccw);
      ctx.strokeStyle = '#f5b82e';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Rider trajectory in own lane (right-hand traffic: own lane is inner for R-turn, outer for L-turn)
      const pathPts = [];
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const ang = startAng + (endAng - startAng) * u;
        let r;
        if (isRight) {
          // Own lane: [rInner .. rMid]
          if (this.mode === 'safe') {
            // Stay near center-left (rMid - 12%), late apex at u=0.68 near rInner + 18%, exit mid-lane
            const dip = Math.exp(-Math.pow((u - 0.68) / 0.22, 2));
            r = rMid - laneW * (0.16 + dip * 0.68);
          } else {
            // Early apex at u=0.30 -> drifts wide into oncoming lane at u=0.80!
            const earlyDip = Math.exp(-Math.pow((u - 0.28) / 0.18, 2));
            const driftOut = Math.exp(-Math.pow((u - 0.82) / 0.22, 2));
            r = rMid - laneW * 0.45 - laneW * 0.42 * earlyDip + laneW * 0.78 * driftOut;
          }
        } else {
          // Left turn: own lane is [rMid .. rOuter]
          if (this.mode === 'safe') {
            // Stay near outer right edge (rOuter - 15%), late apex at u=0.68 near rMid + 22%
            const dip = Math.exp(-Math.pow((u - 0.68) / 0.22, 2));
            r = rOuter - laneW * (0.16 + dip * 0.64);
          } else {
            // Hugs centerline early (danger of head in oncoming!) then drifts to outer edge
            const earlyHug = Math.exp(-Math.pow((u - 0.28) / 0.20, 2));
            const driftOut = Math.exp(-Math.pow((u - 0.84) / 0.20, 2));
            r = rMid + laneW * 0.35 - laneW * 0.42 * earlyHug + laneW * 0.68 * driftOut;
          }
        }
        pathPts.push({ x: cx + Math.cos(ang) * r, y: cy + Math.sin(ang) * r, u });
      }

      // Draw trajectory curve
      ctx.beginPath();
      pathPts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.strokeStyle = this.mode === 'safe' ? '#10b981' : '#fb7185';
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Apex marker
      const apexIdx = this.mode === 'safe' ? Math.round(steps * 0.68) : Math.round(steps * 0.28);
      const ap = pathPts[apexIdx];
      ctx.beginPath();
      ctx.arc(ap.x, ap.y, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#f5b82e';
      ctx.fill();
      ctx.fillStyle = '#f2f7f5';
      ctx.font = '700 10px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.mode === 'safe' ? 'Später Scheitel' : 'Zu früher Scheitel', ap.x, ap.y - 11);

      // Animated Bike + Sightline Cone
      const bi = Math.min(steps - 1, Math.floor(this.t * steps));
      const p0 = pathPts[bi];
      const p1 = pathPts[Math.min(steps, bi + 2)];
      const heading = Math.atan2(p1.y - p0.y, p1.x - p0.x);

      // Sightline cone
      ctx.save();
      ctx.translate(p0.x, p0.y);
      ctx.rotate(heading);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 75, -0.24, 0.24);
      ctx.closePath();
      ctx.fillStyle = this.mode === 'safe' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(251, 113, 133, 0.2)';
      ctx.fill();

      // Bike capsule
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-10, -4.5, 20, 9, 4);
      ctx.fill();
      ctx.fillStyle = '#f5b82e';
      ctx.fillRect(4, -3, 5, 6);
      ctx.restore();

      // Labels
      ctx.fillStyle = '#fda4af';
      ctx.font = '600 10px Inter, sans-serif';
      ctx.textAlign = isRight ? 'left' : 'right';
      ctx.fillText('Gegenverkehr', isRight ? 12 : w - 12, 20);
      ctx.fillStyle = '#9bb3aa';
      ctx.textAlign = isRight ? 'right' : 'left';
      ctx.fillText('Eigene Spur', isRight ? w - 12 : 12, h - 10);
    }
  }

  return {
    DRILLS,
    loadDoneDrills,
    saveDoneDrills,
    evaluateRider,
    buildBriefing,
    LineTrainer
  };
})();
