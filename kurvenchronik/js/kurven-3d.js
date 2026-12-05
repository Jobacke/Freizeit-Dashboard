/* ==========================================================================
   Kurvenchronik · Interactive 3D Engine (Zero-Dependency Perspective 3D)
   1) 3D Motorcycle Lean, Pitch & Physics Vector Model
   2) 3D Terrain & Curve Track Model with Synchronized Replay
   ========================================================================== */

window.Kurven3D = (() => {
  const DEG = Math.PI / 180;

  // 3D math helpers
  function rotX(p, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
  }
  function rotY(p, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
  }
  function rotZ(p, a) {
    const c = Math.cos(a), s = Math.sin(a);
    return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
  }
  function project(p, w, h, fov, dist) {
    const z = p[2] + dist;
    if (z <= 0.15) return null;
    const scale = fov / z;
    return [w * 0.5 + p[0] * scale, h * 0.56 - p[1] * scale, scale, z];
  }

  function setupCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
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

  function leanColor(lean) {
    const a = Math.abs(lean);
    if (a < 8) return '#64748b';
    if (lean < 0) return a >= 28 ? '#0ea5e9' : '#38bdf8';
    return a >= 28 ? '#fb7185' : '#f5b82e';
  }

  function speedColor(spd) {
    if (spd < 45) return '#38bdf8';
    if (spd < 80) return '#10b981';
    if (spd < 115) return '#f5b82e';
    return '#fb7185';
  }

  function gforceColor(accX) {
    if (accX <= -0.18) return '#fb7185';
    if (accX >= 0.18) return '#10b981';
    return '#94a3b8';
  }

  /* ========================================================================
     1. 3D MOTORCYCLE LEAN & PHYSICS MODEL
     Coordinate system: X = right, Y = up, Z = forward (bike faces +Z)
     ======================================================================== */
  class Bike3DView {
    constructor(canvas) {
      this.canvas = canvas;
      this.camYaw = 0.42;   // rear-quarter view
      this.camPitch = 0.24;
      this.camDist = 4.5;
      this.leanDeg = 0;
      this.speedKmh = 75;
      this.accX = 0;
      this.roadPhase = 0;
      this.wheelPhase = 0;
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this._bindPointer();
    }

    _bindPointer() {
      if (!this.canvas) return;
      const onDown = (e) => {
        this.dragging = true;
        const pt = e.touches ? e.touches[0] : e;
        this.lastX = pt.clientX;
        this.lastY = pt.clientY;
      };
      const onMove = (e) => {
        if (!this.dragging) return;
        const pt = e.touches ? e.touches[0] : e;
        const dx = pt.clientX - this.lastX;
        const dy = pt.clientY - this.lastY;
        this.lastX = pt.clientX;
        this.lastY = pt.clientY;
        this.camYaw += dx * 0.008;
        this.camPitch = Math.max(0.05, Math.min(1.15, this.camPitch + dy * 0.006));
      };
      const onUp = () => { this.dragging = false; };
      this.canvas.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      this.canvas.addEventListener('touchstart', onDown, { passive: true });
      this.canvas.addEventListener('touchmove', onMove, { passive: true });
      this.canvas.addEventListener('touchend', onUp);
    }

    setState(leanDeg, speedKmh, accX) {
      this.leanDeg = leanDeg;
      this.speedKmh = speedKmh;
      this.accX = accX;
    }

    _toScreen(pt, w, h) {
      // Camera transform
      let q = [pt[0], pt[1] - 0.65, pt[2]];
      q = rotY(q, this.camYaw);
      q = rotX(q, this.camPitch);
      return project(q, w, h, Math.min(w, h) * 0.92, this.camDist);
    }

    _bikePoint(p, rollRad, pitchRad) {
      // Rotate around tire contact patch (Y=0)
      let q = rotX(p, pitchRad);
      q = rotZ(q, -rollRad); // positive leanDeg = lean right (+X tilts down)
      return q;
    }

    drawLine(ctx, a, b, w, h, color, width = 2) {
      const pa = this._toScreen(a, w, h);
      const pb = this._toScreen(b, w, h);
      if (!pa || !pb) return;
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }

    drawPoly(ctx, pts3d, w, h, fill, stroke, lineWidth = 1.4) {
      const spts = pts3d.map((p) => this._toScreen(p, w, h));
      if (spts.some((p) => !p)) return;
      ctx.beginPath();
      spts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
    }

    drawWheel(ctx, zCenter, radius, halfW, rollRad, pitchRad, w, h) {
      const segs = 18;
      for (const side of [-halfW, halfW]) {
        const ring = [];
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2 + this.wheelPhase;
          const p = [side, radius + Math.sin(a) * radius, zCenter + Math.cos(a) * radius];
          ring.push(this._bikePoint(p, rollRad, pitchRad));
        }
        this.drawPoly(ctx, ring, w, h, 'rgba(15, 23, 42, 0.55)', '#94a3b8', 1.6);
      }
      // Spokes
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + this.wheelPhase;
        const hub = this._bikePoint([0, radius, zCenter], rollRad, pitchRad);
        const rim = this._bikePoint([0, radius + Math.sin(a) * (radius * 0.85), zCenter + Math.cos(a) * (radius * 0.85)], rollRad, pitchRad);
        this.drawLine(ctx, hub, rim, w, h, 'rgba(148, 163, 184, 0.55)', 1.2);
      }
    }

    render(dt) {
      const s = setupCanvas(this.canvas);
      if (!s) return;
      const { ctx, w, h } = s;

      const spdMs = Math.max(0, this.speedKmh) / 3.6;
      this.roadPhase = (this.roadPhase + dt * Math.min(22, spdMs * 0.35)) % 1.0;
      this.wheelPhase = (this.wheelPhase + dt * Math.min(24, spdMs * 0.6)) % (Math.PI * 2);

      const rollRad = this.leanDeg * DEG;
      const pitchRad = Math.max(-0.14, Math.min(0.14, -this.accX * 0.16));

      // 1. Road Surface Grid (Y = 0)
      for (let x = -2.4; x <= 2.41; x += 0.6) {
        this.drawLine(ctx, [x, 0, -2.5], [x, 0, 3.2], w, h, 'rgba(148, 163, 184, 0.12)', 1);
      }
      for (let k = -3; k <= 4; k++) {
        const z = k * 0.9 - this.roadPhase * 0.9;
        this.drawLine(ctx, [-2.4, 0, z], [2.4, 0, z], w, h, 'rgba(148, 163, 184, 0.12)', 1);
      }
      // Center asphalt lane dashes
      for (let k = -2; k <= 3; k++) {
        const z0 = k * 1.1 - this.roadPhase * 1.1;
        this.drawLine(ctx, [0, 0.005, z0], [0, 0.005, z0 + 0.45], w, h, 'rgba(245, 184, 46, 0.45)', 2.4);
      }

      // 2. Kamm's Circle Grip Ring on the Asphalt under the bike
      const latG = Math.tan(Math.max(-48, Math.min(48, this.leanDeg)) * DEG);
      const totalG = Math.hypot(latG, this.accX);
      const kammRing = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        kammRing.push([Math.cos(a) * 0.95, 0.01, Math.sin(a) * 0.95]);
      }
      this.drawPoly(ctx, kammRing, w, h, 'rgba(16, 185, 129, 0.05)', 'rgba(16, 185, 129, 0.35)', 1.2);
      // Current tire force vector on ground
      const groundForceColor = totalG > 0.72 ? '#fb7185' : totalG > 0.48 ? '#f5b82e' : '#10b981';
      this.drawLine(ctx, [0, 0.02, 0], [latG * 0.95, 0.02, this.accX * 0.95], w, h, groundForceColor, 3);

      // 3. Lean Angle Protractor Arc behind rear wheel (Z = -1.15)
      const arcPts = [];
      for (let deg = -50; deg <= 50; deg += 5) {
        const a = deg * DEG;
        arcPts.push([Math.sin(a) * 1.35, Math.cos(a) * 1.35, -1.15]);
      }
      for (let i = 1; i < arcPts.length; i++) {
        const deg = -50 + i * 5;
        const col = Math.abs(deg) > 35 ? 'rgba(251,113,133,0.45)' : 'rgba(255,255,255,0.18)';
        this.drawLine(ctx, arcPts[i - 1], arcPts[i], w, h, col, 1.5);
      }
      // Active lean needle on arc
      const needleTip = [Math.sin(rollRad) * 1.42, Math.cos(rollRad) * 1.42, -1.15];
      this.drawLine(ctx, [0, 0.02, -1.15], needleTip, w, h, leanColor(this.leanDeg), 2.5);

      // 4. 3D Motorcycle Geometry
      const bp = (p) => this._bikePoint(p, rollRad, pitchRad);

      // Wheels (rear z=-0.78, front z=+0.78)
      this.drawWheel(ctx, -0.78, 0.32, 0.08, rollRad, pitchRad, w, h);
      this.drawWheel(ctx, 0.78, 0.32, 0.06, rollRad, pitchRad, w, h);

      // Swingarm & Trellis Frame
      const rearAxle = bp([0, 0.32, -0.78]);
      const frontAxle = bp([0, 0.32, 0.78]);
      const pivot = bp([0, 0.42, -0.15]);
      const engineLow = bp([0, 0.28, 0.12]);
      const steerHead = bp([0, 0.92, 0.52]);
      const seatRear = bp([0, 0.84, -0.68]);
      const seatFront = bp([0, 0.78, -0.1]);
      const tankTop = bp([0, 1.02, 0.26]);

      this.drawLine(ctx, rearAxle, pivot, w, h, '#cbd5e1', 3.5);
      this.drawLine(ctx, pivot, engineLow, w, h, '#94a3b8', 3);
      this.drawLine(ctx, engineLow, steerHead, w, h, '#cbd5e1', 3);
      this.drawLine(ctx, pivot, steerHead, w, h, '#f5b82e', 2.8);
      this.drawLine(ctx, pivot, seatRear, w, h, '#94a3b8', 2.4);

      // Front Forks (dual)
      for (const sx of [-0.09, 0.09]) {
        this.drawLine(ctx, bp([sx, 0.32, 0.78]), bp([sx, 0.94, 0.50]), w, h, '#f5b82e', 2.6);
      }
      // Handlebars
      const barL = bp([-0.38, 0.98, 0.42]);
      const barR = bp([0.38, 0.98, 0.42]);
      this.drawLine(ctx, barL, barR, w, h, '#e2e8f0', 3);

      // Sculpted Tank & Fairing Panels
      const tankPolyL = [bp([-0.14, 0.80, -0.05]), bp([-0.16, 0.98, 0.22]), bp([-0.10, 0.92, 0.52]), bp([-0.08, 0.68, 0.35])];
      const tankPolyR = [bp([0.14, 0.80, -0.05]), bp([0.16, 0.98, 0.22]), bp([0.10, 0.92, 0.52]), bp([0.08, 0.68, 0.35])];
      const accentFill = this.leanDeg < -4 ? 'rgba(56, 189, 248, 0.48)' : this.leanDeg > 4 ? 'rgba(245, 184, 46, 0.48)' : 'rgba(16, 185, 129, 0.48)';
      const accentStroke = this.leanDeg < -4 ? '#38bdf8' : this.leanDeg > 4 ? '#f5b82e' : '#10b981';
      this.drawPoly(ctx, tankPolyL, w, h, accentFill, accentStroke, 1.8);
      this.drawPoly(ctx, tankPolyR, w, h, accentFill, accentStroke, 1.8);

      // Seat & Tail
      this.drawPoly(ctx, [bp([-0.12, 0.82, -0.68]), bp([0.12, 0.82, -0.68]), bp([0.13, 0.78, -0.08]), bp([-0.13, 0.78, -0.08])], w, h, 'rgba(30,41,59,0.85)', '#64748b', 1.4);
      // Taillight glow
      const tail = this._toScreen(seatRear, w, h);
      if (tail) {
        ctx.beginPath();
        ctx.arc(tail[0], tail[1], this.accX < -0.15 ? 7 : 4, 0, Math.PI * 2);
        ctx.fillStyle = this.accX < -0.15 ? '#ff2a5c' : 'rgba(251, 113, 133, 0.75)';
        ctx.fill();
      }

      // 5. Rider Silhouette (shifts slightly inside the turn - "Hanging Off")
      const hangShift = Math.sin(rollRad) * 0.14;
      const hip = bp([hangShift * 0.5, 0.88, -0.22]);
      const shoulderL = bp([-0.18 + hangShift, 1.32, 0.05]);
      const shoulderR = bp([0.18 + hangShift, 1.32, 0.05]);
      const chest = bp([hangShift, 1.30, 0.06]);
      const head = bp([hangShift * 1.15, 1.50, 0.14]);

      this.drawPoly(ctx, [hip, shoulderL, shoulderR], w, h, 'rgba(241, 245, 249, 0.18)', '#cbd5e1', 1.6);
      this.drawLine(ctx, shoulderL, barL, w, h, '#cbd5e1', 2.2);
      this.drawLine(ctx, shoulderR, barR, w, h, '#cbd5e1', 2.2);
      const headPt = this._toScreen(head, w, h);
      if (headPt) {
        ctx.beginPath();
        ctx.arc(headPt[0], headPt[1], Math.max(7, headPt[2] * 0.095), 0, Math.PI * 2);
        ctx.fillStyle = '#f8fafc';
        ctx.fill();
        ctx.strokeStyle = accentStroke;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // 6. Physics Force Vectors from Center of Gravity
      const cog = bp([0, 0.72, 0.0]);
      const fgEnd = [cog[0], cog[1] - 0.65, cog[2]]; // Gravity down
      const fzEnd = [cog[0] - latG * 0.65, cog[1], cog[2]]; // Centrifugal outward
      const fresEnd = [cog[0] - latG * 0.65, cog[1] - 0.65, cog[2]]; // Resultant

      this.drawLine(ctx, cog, fgEnd, w, h, '#10b981', 2.2);
      if (Math.abs(latG) > 0.04) {
        this.drawLine(ctx, cog, fzEnd, w, h, '#fb7185', 2.2);
        this.drawLine(ctx, cog, fresEnd, w, h, '#f5b82e', 2.5);
      }
      const cogPt = this._toScreen(cog, w, h);
      if (cogPt) {
        ctx.beginPath();
        ctx.arc(cogPt[0], cogPt[1], 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#f5b82e';
        ctx.fill();
      }

      // Small Legend bottom-left inside canvas
      ctx.font = '600 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#10b981'; ctx.fillText('● F_G Schwerkraft', 12, h - 42);
      ctx.fillStyle = '#fb7185'; ctx.fillText('● F_Z Fliehkraft', 12, h - 28);
      ctx.fillStyle = '#f5b82e'; ctx.fillText('● F_R Resultierende', 135, h - 42);
    }
  }

  /* ========================================================================
     2. 3D TERRAIN & CURVE TRACK MODEL
     ======================================================================== */
  class Track3DView {
    constructor(canvas) {
      this.canvas = canvas;
      this.camYaw = 0.65;
      this.camPitch = 0.58;
      this.camZoom = 1.0;
      this.autoOrbit = true;
      this.colorMode = 'lean'; // lean | speed | gforce
      this.ride = null;
      this.normPts = [];
      this.activeIdx = 0;
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this._bindControls();
    }

    _bindControls() {
      if (!this.canvas) return;
      const onDown = (e) => {
        this.dragging = true;
        this.autoOrbit = false;
        const pt = e.touches ? e.touches[0] : e;
        this.lastX = pt.clientX;
        this.lastY = pt.clientY;
        document.getElementById('m3d-orbit-btn')?.classList.remove('active');
      };
      const onMove = (e) => {
        if (!this.dragging) return;
        const pt = e.touches ? e.touches[0] : e;
        const dx = pt.clientX - this.lastX;
        const dy = pt.clientY - this.lastY;
        this.lastX = pt.clientX;
        this.lastY = pt.clientY;
        this.camYaw += dx * 0.008;
        this.camPitch = Math.max(0.15, Math.min(1.42, this.camPitch + dy * 0.006));
      };
      const onUp = () => { this.dragging = false; };
      this.canvas.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      this.canvas.addEventListener('touchstart', onDown, { passive: true });
      this.canvas.addEventListener('touchmove', onMove, { passive: true });
      this.canvas.addEventListener('touchend', onUp);
      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.camZoom = Math.max(0.55, Math.min(2.4, this.camZoom * (e.deltaY > 0 ? 0.92 : 1.08)));
      }, { passive: false });
    }

    resetCamera() {
      this.camYaw = 0.65;
      this.camPitch = 0.58;
      this.camZoom = 1.0;
    }

    setRide(ride) {
      this.ride = ride;
      this.activeIdx = 0;
      const tr = (ride && ride.track) || [];
      if (tr.length < 2) {
        this.normPts = [];
        return;
      }
      const lats = tr.map((p) => p[0]);
      const lons = tr.map((p) => p[1]);
      const elevs = tr.map((p) => p[2]);
      const midLat = (Math.min(...lats) + Math.max(...lats)) * 0.5;
      const midLon = (Math.min(...lons) + Math.max(...lons)) * 0.5;
      const cosLat = Math.cos(midLat * DEG);

      const xs = tr.map((p) => (p[1] - midLon) * cosLat);
      const zs = tr.map((p) => -(p[0] - midLat));
      const span = Math.max(
        0.0005,
        Math.max(...xs) - Math.min(...xs),
        Math.max(...zs) - Math.min(...zs)
      );
      const minE = Math.min(...elevs);
      const spanE = Math.max(80, Math.max(...elevs) - minE);

      this.normPts = tr.map((p, i) => ({
        x: (xs[i] / span) * 2.8,
        y: ((p[2] - minE) / spanE) * 0.95 + 0.08,
        z: (zs[i] / span) * 2.8,
        elev: p[2],
        spd: p[3],
        lean: p[4],
        accX: p[5]
      }));
    }

    _toScreen(p, w, h) {
      let q = [p[0], p[1] - 0.35, p[2]];
      q = rotY(q, this.camYaw);
      q = rotX(q, this.camPitch);
      return project(q, w, h, Math.min(w, h) * 0.88 * this.camZoom, 4.4);
    }

    render(dt) {
      const s = setupCanvas(this.canvas);
      if (!s) return;
      const { ctx, w, h } = s;

      if (this.autoOrbit && !this.dragging) {
        this.camYaw += dt * 0.22;
      }

      // Base Terrain Grid (Y = 0)
      for (let g = -1.6; g <= 1.61; g += 0.4) {
        const a = this._toScreen([g, 0, -1.6], w, h);
        const b = this._toScreen([g, 0, 1.6], w, h);
        if (a && b) {
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)'; ctx.lineWidth = 1; ctx.stroke();
        }
        const c = this._toScreen([-1.6, 0, g], w, h);
        const d = this._toScreen([1.6, 0, g], w, h);
        if (c && d) {
          ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)'; ctx.lineWidth = 1; ctx.stroke();
        }
      }

      if (!this.normPts.length) return;

      const projTrack = this.normPts.map((p) => this._toScreen([p.x, p.y, p.z], w, h));
      const projShadow = this.normPts.map((p) => this._toScreen([p.x, 0, p.z], w, h));

      // Ground shadow polyline
      ctx.beginPath();
      projShadow.forEach((pt, i) => {
        if (!pt) return;
        if (i === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]);
      });
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.65)';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Vertical elevation curtain every 4th point
      for (let i = 0; i < this.normPts.length; i += 4) {
        const t = projTrack[i], sh = projShadow[i];
        if (!t || !sh) continue;
        ctx.beginPath();
        ctx.moveTo(sh[0], sh[1]);
        ctx.lineTo(t[0], t[1]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Color-coded 3D route segments
      for (let i = 1; i < this.normPts.length; i++) {
        const a = projTrack[i - 1], b = projTrack[i];
        if (!a || !b) continue;
        const p = this.normPts[i];
        let col;
        if (this.colorMode === 'speed') col = speedColor(p.spd);
        else if (this.colorMode === 'gforce') col = gforceColor(p.accX);
        else col = leanColor(p.lean);

        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.abs(p.lean) >= 22 ? 3.8 : 2.5;
        ctx.stroke();
      }

      // Highlight top curves with apex pins
      const topC = (this.ride && this.ride.topCurves) || [];
      topC.forEach((tc, idx) => {
        const pt = projTrack[tc.trackIdx];
        if (!pt) return;
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 5, 0, Math.PI * 2);
        ctx.fillStyle = tc.dir === 'L' ? '#38bdf8' : '#f5b82e';
        ctx.fill();
        ctx.strokeStyle = '#070d0b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#f2f7f5';
        ctx.font = '700 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`#${idx + 1} ${tc.peakLean}°`, pt[0], pt[1] - 9);
      });

      // Active Rider Beacon
      const ai = Math.max(0, Math.min(this.normPts.length - 1, Math.round(this.activeIdx)));
      const cur = projTrack[ai];
      if (cur) {
        ctx.beginPath();
        ctx.arc(cur[0], cur[1], 11, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(245, 184, 46, 0.25)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cur[0], cur[1], 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#f5b82e';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
    }
  }

  return { Bike3DView, Track3DView };
})();
