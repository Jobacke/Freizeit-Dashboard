/* ==========================================================================
   Kurvenchronik · Interactive 3D Engine (Zero-Dependency Perspective 3D)
   1) Depth-Sorted Solid 3D Motorcycle, Rider, Kamm Circle & Curvature Road
   2) 3D Terrain Ribbon, De-Overlapped Badges & Smooth Curve Camera Focus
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
  function project(p, w, h, fov, dist, yCenter = 0.54) {
    const z = p[2] + dist;
    if (z <= 0.15) return null;
    const scale = fov / z;
    return [w * 0.5 + p[0] * scale, h * yCenter - p[1] * scale, scale, z];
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

  function leanFillRgba(lean, alpha = 0.16) {
    const a = Math.abs(lean);
    if (a < 8) return `rgba(100, 116, 139, ${alpha * 0.7})`;
    if (lean < 0) return a >= 28 ? `rgba(14, 165, 233, ${alpha})` : `rgba(56, 189, 248, ${alpha})`;
    return a >= 28 ? `rgba(251, 113, 133, ${alpha})` : `rgba(245, 184, 46, ${alpha})`;
  }

  function speedColor(spd) {
    if (spd < 45) return '#38bdf8';
    if (spd < 80) return '#10b981';
    if (spd < 115) return '#f5b82e';
    return '#fb7185';
  }

  function speedFillRgba(spd, alpha = 0.16) {
    if (spd < 45) return `rgba(56, 189, 248, ${alpha})`;
    if (spd < 80) return `rgba(16, 185, 129, ${alpha})`;
    if (spd < 115) return `rgba(245, 184, 46, ${alpha})`;
    return `rgba(251, 113, 133, ${alpha})`;
  }

  function gforceColor(accX) {
    if (accX <= -0.18) return '#fb7185';
    if (accX >= 0.18) return '#10b981';
    return '#94a3b8';
  }

  function gforceFillRgba(accX, alpha = 0.16) {
    if (accX <= -0.18) return `rgba(251, 113, 133, ${alpha})`;
    if (accX >= 0.18) return `rgba(16, 185, 129, ${alpha})`;
    return `rgba(148, 163, 184, ${alpha * 0.7})`;
  }

  /* ========================================================================
     1. SOLID DEPTH-SORTED 3D MOTORCYCLE, RIDER & KAMM CIRCLE MODEL
     Coordinate system: X = right, Y = up, Z = forward (bike faces +Z)
     ======================================================================== */
  class Bike3DView {
    constructor(canvas) {
      this.canvas = canvas;
      this.camYaw = 0.44;
      this.camPitch = 0.25;
      this.camDist = 4.15;
      this.leanDeg = 0;
      this.speedKmh = 75;
      this.accX = 0;
      this.roadPhase = 0;
      this.wheelPhase = 0;
      this.kammTrail = [];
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
        this.camPitch = Math.max(0.06, Math.min(1.22, this.camPitch + dy * 0.006));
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
      const latG = Math.tan(Math.max(-48, Math.min(48, leanDeg)) * DEG);
      const last = this.kammTrail[this.kammTrail.length - 1];
      if (!last || Math.hypot(last.latG - latG, last.accX - accX) > 0.015) {
        this.kammTrail.push({ latG, accX });
        if (this.kammTrail.length > 28) this.kammTrail.shift();
      }
    }

    _toScreen(pt, w, h) {
      let q = [pt[0], pt[1] - 0.60, pt[2]];
      q = rotY(q, this.camYaw);
      q = rotX(q, this.camPitch);
      return project(q, w, h, Math.min(w, h) * 0.98, this.camDist, 0.51);
    }

    _bikePoint(p, rollRad, pitchRad) {
      let q = rotX(p, pitchRad);
      q = rotZ(q, -rollRad);
      return q;
    }

    drawLine(ctx, a, b, w, h, color, width = 2, dash = null) {
      const pa = this._toScreen(a, w, h);
      const pb = this._toScreen(b, w, h);
      if (!pa || !pb) return;
      ctx.save();
      if (dash) ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    drawPoly(ctx, pts3d, w, h, fill, stroke, lineWidth = 1.2) {
      const spts = pts3d.map((p) => this._toScreen(p, w, h));
      if (spts.some((p) => !p)) return;
      ctx.beginPath();
      spts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
    }

    // Queue a 3D polygon or line into a depth-sorted render list (Painter's Algorithm)
    _pushPoly(list, pts3d, w, h, fill, stroke, lineWidth = 1.1, biasZ = 0) {
      const spts = pts3d.map((p) => this._toScreen(p, w, h));
      if (spts.some((p) => !p)) return;
      const avgZ = spts.reduce((s, p) => s + p[3], 0) / spts.length + biasZ;
      list.push({ type: 'poly', spts, fill, stroke, lineWidth, depth: avgZ });
    }

    _pushTube(list, a, b, radius, segs, w, h, fill, stroke, biasZ = 0) {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
      const len = Math.hypot(dx, dy, dz) || 1;
      const ux = dx / len, uy = dy / len, uz = dz / len;
      // Orthogonal basis
      let rx = -uz, ry = 0, rz = ux;
      if (Math.hypot(rx, rz) < 0.05) { rx = 1; ry = 0; rz = 0; }
      const rl = Math.hypot(rx, ry, rz) || 1;
      rx /= rl; rz /= rl;
      const bx = uy * rz - uz * ry;
      const by = uz * rx - ux * rz;
      const bz = ux * ry - uy * rx;

      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        const c0 = Math.cos(a0) * radius, s0 = Math.sin(a0) * radius;
        const c1 = Math.cos(a1) * radius, s1 = Math.sin(a1) * radius;
        const p00 = [a[0] + rx * c0 + bx * s0, a[1] + ry * c0 + by * s0, a[2] + rz * c0 + bz * s0];
        const p01 = [a[0] + rx * c1 + bx * s1, a[1] + ry * c1 + by * s1, a[2] + rz * c1 + bz * s1];
        const p11 = [b[0] + rx * c1 + bx * s1, b[1] + ry * c1 + by * s1, b[2] + rz * c1 + bz * s1];
        const p10 = [b[0] + rx * c0 + bx * s0, b[1] + ry * c0 + by * s0, b[2] + rz * c0 + bz * s0];
        this._pushPoly(list, [p00, p01, p11, p10], w, h, fill, stroke, 0.6, biasZ);
      }
    }

    _pushBox(list, minP, maxP, bp, w, h, colors) {
      const [x0, y0, z0] = minP;
      const [x1, y1, z1] = maxP;
      const v = [
        bp([x0, y0, z0]), bp([x1, y0, z0]), bp([x1, y1, z0]), bp([x0, y1, z0]),
        bp([x0, y0, z1]), bp([x1, y0, z1]), bp([x1, y1, z1]), bp([x0, y1, z1])
      ];
      const faces = [
        { idx: [4, 5, 6, 7], fill: colors.front || colors.side },
        { idx: [1, 0, 3, 2], fill: colors.back || colors.side },
        { idx: [1, 2, 6, 5], fill: colors.side },
        { idx: [0, 4, 7, 3], fill: colors.side },
        { idx: [3, 7, 6, 2], fill: colors.top || colors.side },
        { idx: [0, 1, 5, 4], fill: colors.bottom || colors.side }
      ];
      faces.forEach((f) => {
        this._pushPoly(list, f.idx.map((k) => v[k]), w, h, f.fill, colors.stroke || 'rgba(148,163,184,0.28)', 0.9);
      });
    }

    _pushSolidWheel(list, zCenter, radius, halfW, rollRad, pitchRad, w, h) {
      const segs = 22;
      const bp = (p) => this._bikePoint(p, rollRad, pitchRad);
      const leftRim = [];
      const rightRim = [];
      const leftInner = [];
      const rightInner = [];
      const rimR = radius * 0.66;

      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2 + this.wheelPhase;
        const sy = Math.sin(a), cz = Math.cos(a);
        leftRim.push(bp([-halfW, radius + sy * radius, zCenter + cz * radius]));
        rightRim.push(bp([halfW, radius + sy * radius, zCenter + cz * radius]));
        leftInner.push(bp([-halfW * 0.92, radius + sy * rimR, zCenter + cz * rimR]));
        rightInner.push(bp([halfW * 0.92, radius + sy * rimR, zCenter + cz * rimR]));
      }

      // Tire tread quads (outer circumference)
      for (let i = 0; i < segs; i++) {
        const ni = (i + 1) % segs;
        this._pushPoly(
          list,
          [leftRim[i], rightRim[i], rightRim[ni], leftRim[ni]],
          w, h,
          i % 2 === 0 ? '#11161d' : '#18202a',
          'rgba(100, 116, 139, 0.25)',
          0.7
        );
        // Sidewalls
        this._pushPoly(list, [leftRim[i], leftInner[i], leftInner[ni], leftRim[ni]], w, h, '#0f141a', null);
        this._pushPoly(list, [rightRim[i], rightInner[i], rightInner[ni], rightRim[ni]], w, h, '#0f141a', null);
      }

      // Alloy wheel hub & spokes
      this._pushPoly(list, leftInner, w, h, 'rgba(30, 41, 59, 0.85)', '#64748b', 1.1);
      this._pushPoly(list, rightInner, w, h, 'rgba(30, 41, 59, 0.85)', '#64748b', 1.1);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + this.wheelPhase;
        const hub = bp([0, radius, zCenter]);
        const tip = bp([0, radius + Math.sin(a) * rimR, zCenter + Math.cos(a) * rimR]);
        this._pushTube(list, hub, tip, 0.011, 4, w, h, '#94a3b8', null);
      }
      // Brake rotor disc
      const rotor = [];
      const rotR = radius * 0.56;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        rotor.push(bp([halfW * 0.96, radius + Math.sin(a) * rotR, zCenter + Math.cos(a) * rotR]));
      }
      this._pushPoly(list, rotor, w, h, 'rgba(148, 163, 184, 0.22)', '#cbd5e1', 1.0, -0.01);
    }

    _drawCurvedRoad(ctx, w, h, latG, spdMs) {
      for (let x = -2.4; x <= 2.41; x += 0.6) {
        this.drawLine(ctx, [x, 0, -2.4], [x, 0, 3.0], w, h, 'rgba(148, 163, 184, 0.08)', 1);
      }
      for (let k = -3; k <= 4; k++) {
        const z = k * 0.85 - this.roadPhase * 0.85;
        this.drawLine(ctx, [-2.4, 0, z], [2.4, 0, z], w, h, 'rgba(148, 163, 184, 0.08)', 1);
      }

      const absLat = Math.abs(latG);
      const radiusM = absLat > 0.03 ? (spdMs * spdMs) / (9.81 * absLat) : 9999;
      const dir = latG >= 0 ? 1 : -1;
      const rVis = Math.max(2.1, Math.min(45, radiusM * 0.11));
      const roadHalfW = 0.62;
      const steps = 18;
      const leftEdge = [];
      const rightEdge = [];
      const centerPts = [];

      for (let i = 0; i <= steps; i++) {
        const zRaw = -2.0 + (i / steps) * 5.0 - this.roadPhase * 0.45;
        let cx = 0, cz = zRaw, nx = 1, nz = 0;
        if (radiusM < 600) {
          const ang = zRaw / rVis;
          cx = dir * rVis * (1 - Math.cos(ang));
          cz = rVis * Math.sin(ang);
          nx = Math.cos(ang);
          nz = dir * Math.sin(ang);
        }
        centerPts.push([cx, 0.004, cz]);
        leftEdge.push([cx - nx * roadHalfW, 0.004, cz - nz * roadHalfW]);
        rightEdge.push([cx + nx * roadHalfW, 0.004, cz + nz * roadHalfW]);
      }

      const roadPoly = [...leftEdge, ...rightEdge.slice().reverse()];
      this.drawPoly(ctx, roadPoly, w, h, 'rgba(30, 41, 59, 0.36)', null);

      for (let i = 1; i < centerPts.length; i++) {
        this.drawLine(ctx, leftEdge[i - 1], leftEdge[i], w, h, 'rgba(148, 163, 184, 0.35)', 1.5);
        this.drawLine(ctx, rightEdge[i - 1], rightEdge[i], w, h, 'rgba(148, 163, 184, 0.35)', 1.5);
        if (i % 2 === 1) {
          this.drawLine(ctx, centerPts[i - 1], centerPts[i], w, h, 'rgba(245, 184, 46, 0.55)', 2.2);
        }
      }
      return radiusM;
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
      const latG = Math.tan(Math.max(-48, Math.min(48, this.leanDeg)) * DEG);
      const totalG = Math.hypot(latG, this.accX);

      // 1. Curved Road Surface matching Radius R
      const radiusM = this._drawCurvedRoad(ctx, w, h, latG, spdMs);

      // 2. Kamm's Circle on Asphalt (Dry 0.95G + Wet 0.55G + Trail + Combined Vector)
      const kammScale = 1.05;
      const drawRing = (gVal, fill, stroke, dash = null) => {
        const pts = [];
        for (let i = 0; i < 32; i++) {
          const a = (i / 32) * Math.PI * 2;
          pts.push([Math.cos(a) * gVal * kammScale, 0.012, Math.sin(a) * gVal * kammScale]);
        }
        if (dash) {
          for (let i = 1; i <= pts.length; i++) {
            this.drawLine(ctx, pts[i - 1], pts[i % pts.length], w, h, stroke, 1.3, dash);
          }
        } else {
          this.drawPoly(ctx, pts, w, h, fill, stroke, 1.5);
        }
      };
      drawRing(0.95, 'rgba(16, 185, 129, 0.05)', 'rgba(16, 185, 129, 0.45)');
      drawRing(0.55, null, 'rgba(245, 184, 46, 0.5)', [4, 4]);
      this.drawLine(ctx, [-0.95 * kammScale, 0.012, 0], [0.95 * kammScale, 0.012, 0], w, h, 'rgba(148, 163, 184, 0.2)', 1);
      this.drawLine(ctx, [0, 0.012, -0.95 * kammScale], [0, 0.012, 0.95 * kammScale], w, h, 'rgba(148, 163, 184, 0.2)', 1);

      this.kammTrail.forEach((pt, idx) => {
        const sp = this._toScreen([pt.latG * kammScale, 0.016, pt.accX * kammScale], w, h);
        if (!sp) return;
        const alpha = ((idx + 1) / this.kammTrail.length) * 0.55;
        ctx.beginPath();
        ctx.arc(sp[0], sp[1], 2.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(245, 184, 46, ${alpha.toFixed(2)})`;
        ctx.fill();
      });

      const groundForceColor = totalG > 0.78 ? '#fb7185' : totalG > 0.52 ? '#f5b82e' : '#10b981';
      const tip3d = [latG * kammScale, 0.02, this.accX * kammScale];
      this.drawLine(ctx, [0, 0.02, 0], tip3d, w, h, groundForceColor, 3.2);
      const tip2d = this._toScreen(tip3d, w, h);
      if (tip2d) {
        ctx.beginPath();
        ctx.arc(tip2d[0], tip2d[1], 4.2, 0, Math.PI * 2);
        ctx.fillStyle = groundForceColor;
        ctx.fill();
      }

      // 3. Lean Angle Protractor Arc behind rear wheel (Z = -1.15)
      const arcPts = [];
      for (let deg = -50; deg <= 50; deg += 5) {
        const a = deg * DEG;
        arcPts.push([Math.sin(a) * 1.35, Math.cos(a) * 1.35, -1.15]);
      }
      for (let i = 1; i < arcPts.length; i++) {
        const deg = -50 + i * 5;
        const col = Math.abs(deg) > 35 ? 'rgba(251,113,133,0.55)' : 'rgba(255,255,255,0.22)';
        this.drawLine(ctx, arcPts[i - 1], arcPts[i], w, h, col, 1.6);
      }
      const needleTip = [Math.sin(rollRad) * 1.42, Math.cos(rollRad) * 1.42, -1.15];
      this.drawLine(ctx, [0, 0.02, -1.15], needleTip, w, h, leanColor(this.leanDeg), 2.8);

      // 4. Solid 3D Motorcycle & Rider Mesh (collected into depth-sorted drawList)
      const drawList = [];
      const bp = (p) => this._bikePoint(p, rollRad, pitchRad);
      const accentStroke = this.leanDeg < -4 ? '#38bdf8' : this.leanDeg > 4 ? '#f5b82e' : '#10b981';
      const bodyTop = '#334155';
      const bodySide = '#1e293b';
      const bodyDark = '#0f172a';

      // Contact shadow under bike
      const shadowPoly = [
        bp([-0.22, 0.008, -0.95]), bp([0.22, 0.008, -0.95]),
        bp([0.22, 0.008, 0.95]), bp([-0.22, 0.008, 0.95])
      ];
      this.drawPoly(ctx, shadowPoly, w, h, 'rgba(3, 7, 18, 0.55)', null);

      // Solid Rear & Front Wheels
      this._pushSolidWheel(drawList, -0.78, 0.32, 0.095, rollRad, pitchRad, w, h);
      this._pushSolidWheel(drawList, 0.78, 0.32, 0.072, rollRad, pitchRad, w, h);

      // Swingarm & Exhaust
      this._pushTube(drawList, bp([-0.10, 0.32, -0.78]), bp([-0.10, 0.42, -0.16]), 0.024, 6, w, h, '#64748b', '#94a3b8');
      this._pushTube(drawList, bp([0.10, 0.32, -0.78]), bp([0.10, 0.42, -0.16]), 0.024, 6, w, h, '#64748b', '#94a3b8');
      this._pushTube(drawList, bp([0.14, 0.30, -0.10]), bp([0.18, 0.46, -0.72]), 0.032, 8, w, h, '#94a3b8', '#cbd5e1');

      // Engine Block & Belly Pan (Bugspoiler)
      this._pushBox(drawList, [-0.14, 0.27, -0.12], [0.14, 0.62, 0.26], bp, w, h, {
        top: '#334155', side: '#1e293b', bottom: '#0f172a', stroke: 'rgba(148,163,184,0.22)'
      });
      // Belly pan wedge
      this._pushPoly(drawList, [bp([-0.13, 0.26, -0.14]), bp([0.13, 0.26, -0.14]), bp([0.10, 0.32, 0.42]), bp([-0.10, 0.32, 0.42])], w, h, bodyDark, accentStroke, 1.0);

      // Sculpted Fuel Tank (Top + Left/Right/Front/Rear facets)
      const tkL0 = bp([-0.16, 0.78, -0.06]), tkR0 = bp([0.16, 0.78, -0.06]);
      const tkL1 = bp([-0.19, 0.99, 0.16]), tkR1 = bp([0.19, 0.99, 0.16]);
      const tkL2 = bp([-0.14, 0.96, 0.42]), tkR2 = bp([0.14, 0.96, 0.42]);
      const tkL3 = bp([-0.13, 0.68, 0.38]), tkR3 = bp([0.13, 0.68, 0.38]);
      this._pushPoly(drawList, [tkL0, tkR0, tkR1, tkL1], w, h, bodyTop, accentStroke, 1.1);
      this._pushPoly(drawList, [tkL1, tkR1, tkR2, tkL2], w, h, '#3b4a60', accentStroke, 1.1);
      this._pushPoly(drawList, [tkL0, tkL1, tkL2, tkL3], w, h, bodySide, accentStroke, 1.1);
      this._pushPoly(drawList, [tkR0, tkR3, tkR2, tkR1], w, h, bodySide, accentStroke, 1.1);

      // Front Fairing, Nose, Windscreen & Headlight
      const frL0 = bp([-0.14, 0.66, 0.38]), frR0 = bp([0.14, 0.66, 0.38]);
      const frL1 = bp([-0.17, 0.95, 0.44]), frR1 = bp([0.17, 0.95, 0.44]);
      const frL2 = bp([-0.10, 0.88, 0.68]), frR2 = bp([0.10, 0.88, 0.68]);
      const frL3 = bp([-0.09, 0.64, 0.64]), frR3 = bp([0.09, 0.64, 0.64]);
      this._pushPoly(drawList, [frL1, frR1, frR2, frL2], w, h, bodyTop, accentStroke, 1.1);
      this._pushPoly(drawList, [frL0, frL1, frL2, frL3], w, h, bodySide, accentStroke, 1.0);
      this._pushPoly(drawList, [frR0, frR3, frR2, frR1], w, h, bodySide, accentStroke, 1.0);
      this._pushPoly(drawList, [frL3, frR3, frR2, frL2], w, h, bodyDark, accentStroke, 1.0);
      // Headlight LED strip
      this._pushPoly(drawList, [bp([-0.08, 0.78, 0.67]), bp([0.08, 0.78, 0.67]), bp([0.07, 0.83, 0.68]), bp([-0.07, 0.83, 0.68])], w, h, '#f8fafc', '#38bdf8', 0.9);
      // Windscreen
      this._pushPoly(drawList, [frL1, frR1, bp([0.11, 1.14, 0.56]), bp([-0.11, 1.14, 0.56])], w, h, 'rgba(148, 197, 235, 0.28)', 'rgba(226, 232, 240, 0.65)', 1.0);

      // Front Forks (Gold USD tubes) & Handlebars
      for (const sx of [-0.095, 0.095]) {
        this._pushTube(drawList, bp([sx, 0.32, 0.78]), bp([sx, 0.94, 0.50]), 0.018, 6, w, h, '#eab308', '#fde047');
      }
      const barL = bp([-0.37, 0.97, 0.42]);
      const barR = bp([0.37, 0.97, 0.42]);
      this._pushTube(drawList, barL, barR, 0.015, 6, w, h, '#cbd5e1', '#f8fafc');

      // Seat & Tail Cowling + Brake Light
      this._pushBox(drawList, [-0.13, 0.74, -0.42], [0.13, 0.81, -0.05], bp, w, h, {
        top: '#111827', side: '#1f2937', stroke: '#475569'
      });
      const tl0 = bp([-0.13, 0.76, -0.42]), tr0 = bp([0.13, 0.76, -0.42]);
      const tl1 = bp([-0.08, 0.86, -0.78]), tr1 = bp([0.08, 0.86, -0.78]);
      const tl2 = bp([-0.07, 0.78, -0.78]), tr2 = bp([0.07, 0.78, -0.78]);
      this._pushPoly(drawList, [tl0, tr0, tr1, tl1], w, h, bodyTop, accentStroke, 1.0);
      this._pushPoly(drawList, [tl0, tl1, tl2, bp([-0.12, 0.70, -0.42])], w, h, bodySide, '#475569', 0.9);
      this._pushPoly(drawList, [tr0, bp([0.12, 0.70, -0.42]), tr2, tr1], w, h, bodySide, '#475569', 0.9);
      // Taillight bar (glows bright red on braking)
      const brakeFill = this.accX < -0.15 ? '#ff1e56' : '#fb7185';
      this._pushPoly(drawList, [tl2, tr2, tr1, tl1], w, h, brakeFill, '#ffe4e6', 1.1);

      // 5. Solid 3D Rider (Torso, Legs, Arms, Helmet with Visor, Hanging-Off shift)
      const hangShift = Math.sin(rollRad) * 0.16;
      const kneeOut = Math.sin(rollRad) * 0.08;
      // Pelvis & Torso volume
      this._pushBox(drawList, [-0.14 + hangShift * 0.5, 0.81, -0.34], [0.14 + hangShift * 0.5, 0.96, -0.12], bp, w, h, {
        top: '#1e293b', side: '#0f172a', stroke: '#475569'
      });
      const chestL0 = bp([-0.15 + hangShift * 0.6, 0.94, -0.28]), chestR0 = bp([0.15 + hangShift * 0.6, 0.94, -0.28]);
      const chestL1 = bp([-0.19 + hangShift, 1.32, 0.04]), chestR1 = bp([0.19 + hangShift, 1.32, 0.04]);
      const chestL2 = bp([-0.16 + hangShift, 1.24, 0.18]), chestR2 = bp([0.16 + hangShift, 1.24, 0.18]);
      const chestL3 = bp([-0.13 + hangShift * 0.6, 0.90, -0.10]), chestR3 = bp([0.13 + hangShift * 0.6, 0.90, -0.10]);
      // Back, Chest, Sides & Shoulders of Riding Jacket
      this._pushPoly(drawList, [chestL0, chestR0, chestR1, chestL1], w, h, '#273449', '#94a3b8', 1.1);
      this._pushPoly(drawList, [chestL3, chestL2, chestR2, chestR3], w, h, '#1e293b', '#64748b', 1.0);
      this._pushPoly(drawList, [chestL0, chestL1, chestL2, chestL3], w, h, '#1e293b', '#64748b', 1.0);
      this._pushPoly(drawList, [chestR0, chestR3, chestR2, chestR1], w, h, '#1e293b', '#64748b', 1.0);
      this._pushPoly(drawList, [chestL1, chestR1, chestR2, chestL2], w, h, '#334155', accentStroke, 1.1);

      // Arms (Upper + Forearm to Handlebars)
      const elbowL = bp([-0.27 + hangShift * 0.8, 1.12, 0.22]);
      const elbowR = bp([0.27 + hangShift * 0.8, 1.12, 0.22]);
      this._pushTube(drawList, chestL1, elbowL, 0.036, 6, w, h, '#334155', '#94a3b8');
      this._pushTube(drawList, elbowL, barL, 0.030, 6, w, h, '#1e293b', '#94a3b8');
      this._pushTube(drawList, chestR1, elbowR, 0.036, 6, w, h, '#334155', '#94a3b8');
      this._pushTube(drawList, elbowR, barR, 0.030, 6, w, h, '#1e293b', '#94a3b8');

      // Legs (Thighs + Shins to Footpegs)
      const kneeL = bp([-0.22 + Math.min(0, kneeOut), 0.72, 0.14]);
      const kneeR = bp([0.22 + Math.max(0, kneeOut), 0.72, 0.14]);
      const pegL = bp([-0.18, 0.44, -0.14]);
      const pegR = bp([0.18, 0.44, -0.14]);
      this._pushTube(drawList, bp([-0.12 + hangShift * 0.5, 0.86, -0.22]), kneeL, 0.045, 6, w, h, '#1e293b', '#64748b');
      this._pushTube(drawList, kneeL, pegL, 0.038, 6, w, h, '#0f172a', '#64748b');
      this._pushTube(drawList, bp([0.12 + hangShift * 0.5, 0.86, -0.22]), kneeR, 0.045, 6, w, h, '#1e293b', '#64748b');
      this._pushTube(drawList, kneeR, pegR, 0.038, 6, w, h, '#0f172a', '#64748b');

      // Render all solid 3D primitives back-to-front (Painter's Algorithm)
      drawList.sort((a, b) => b.depth - a.depth);
      for (const item of drawList) {
        ctx.beginPath();
        item.spts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
        ctx.closePath();
        if (item.fill) { ctx.fillStyle = item.fill; ctx.fill(); }
        if (item.stroke) { ctx.strokeStyle = item.stroke; ctx.lineWidth = item.lineWidth; ctx.stroke(); }
      }

      // Helmet with dark visor (drawn cleanly on top of shoulders)
      const headPos = bp([hangShift * 1.15, 1.49, 0.15]);
      const headPt = this._toScreen(headPos, w, h);
      if (headPt) {
        const hr = Math.max(9.5, headPt[2] * 0.115);
        ctx.beginPath();
        ctx.arc(headPt[0], headPt[1], hr, 0, Math.PI * 2);
        ctx.fillStyle = '#f1f5f9';
        ctx.fill();
        ctx.strokeStyle = accentStroke;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        // Visor band
        const visorPt = this._toScreen(bp([hangShift * 1.15, 1.49, 0.25]), w, h);
        if (visorPt) {
          ctx.beginPath();
          ctx.ellipse(visorPt[0], visorPt[1], hr * 0.78, hr * 0.34, -rollRad * 0.6, 0, Math.PI * 2);
          ctx.fillStyle = '#0f172a';
          ctx.fill();
        }
      }

      // 6. Closed Physics Force Parallelogram from Center of Gravity (always visible over bike)
      const cog = bp([0, 0.72, 0.0]);
      const fgEnd = [cog[0], cog[1] - 0.65, cog[2]];
      const fzEnd = [cog[0] - latG * 0.65, cog[1], cog[2]];
      const fresEnd = [cog[0] - latG * 0.65, cog[1] - 0.65, cog[2]];

      this.drawLine(ctx, cog, fgEnd, w, h, '#10b981', 2.6);
      if (Math.abs(latG) > 0.04) {
        this.drawLine(ctx, cog, fzEnd, w, h, '#ff6b7a', 2.6);
        this.drawLine(ctx, cog, fresEnd, w, h, '#f5b82e', 3.0);
        this.drawLine(ctx, fgEnd, fresEnd, w, h, 'rgba(245, 184, 46, 0.55)', 1.3, [3, 3]);
        this.drawLine(ctx, fzEnd, fresEnd, w, h, 'rgba(255, 107, 122, 0.55)', 1.3, [3, 3]);
      }
      const cogPt = this._toScreen(cog, w, h);
      if (cogPt) {
        ctx.beginPath();
        ctx.arc(cogPt[0], cogPt[1], 5, 0, Math.PI * 2);
        ctx.fillStyle = '#f5b82e';
        ctx.fill();
        ctx.strokeStyle = '#070d0b';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      // High-contrast Legend positioned cleanly ABOVE the bottom HTML grip overlay
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#10b981'; ctx.fillText('● F_G Schwerkraft', 14, h - 68);
      ctx.fillStyle = '#ff6b7a'; ctx.fillText('● F_Z Fliehkraft', 14, h - 52);
      ctx.fillStyle = '#f5b82e'; ctx.fillText('● F_R Resultierende', 152, h - 68);
      ctx.fillStyle = '#94a3b8';
      const rTxt = radiusM < 600 ? `R ≈ ${Math.round(radiusM)} m · Kamm ${(totalG / 0.95 * 100).toFixed(0)}%` : 'Gerade · Kamm 0%';
      ctx.fillText(rTxt, 152, h - 52);
    }
  }

  /* ========================================================================
     2. 3D TERRAIN RIBBON, DE-OVERLAPPED BADGES & SMOOTH CURVE CAMERA FOCUS
     ======================================================================== */
  class Track3DView {
    constructor(canvas, onSelectIndex = null) {
      this.canvas = canvas;
      this.onSelectIndex = onSelectIndex;
      this.camYaw = 0.65;
      this.camPitch = 0.56;
      this.camZoom = 1.0;
      this.camOffset = [0, 0, 0];

      // Smooth camera transition targets
      this.goalYaw = 0.65;
      this.goalPitch = 0.56;
      this.goalZoom = 1.0;
      this.goalOffset = [0, 0, 0];

      this.autoOrbit = true;
      this.colorMode = 'lean'; // lean | speed | gforce
      this.ride = null;
      this.normPts = [];
      this.activeIdx = 0;
      this.hitBadges = [];
      this.dragging = false;
      this.movedDist = 0;
      this.lastX = 0;
      this.lastY = 0;
      this._bindControls();
    }

    _bindControls() {
      if (!this.canvas) return;
      const onDown = (e) => {
        this.dragging = true;
        this.movedDist = 0;
        const pt = e.touches ? e.touches[0] : e;
        this.lastX = pt.clientX;
        this.lastY = pt.clientY;
      };
      const onMove = (e) => {
        if (!this.dragging) return;
        const pt = e.touches ? e.touches[0] : e;
        const dx = pt.clientX - this.lastX;
        const dy = pt.clientY - this.lastY;
        this.movedDist += Math.hypot(dx, dy);
        this.lastX = pt.clientX;
        this.lastY = pt.clientY;
        if (this.movedDist > 4) {
          this.autoOrbit = false;
          document.getElementById('m3d-orbit-btn')?.classList.remove('active');
        }
        this.goalYaw += dx * 0.008;
        this.goalPitch = Math.max(0.16, Math.min(1.42, this.goalPitch + dy * 0.006));
        this.camYaw = this.goalYaw;
        this.camPitch = this.goalPitch;
      };
      const onUp = (e) => {
        if (this.dragging && this.movedDist <= 5 && this.onSelectIndex) {
          const rect = this.canvas.getBoundingClientRect();
          const pt = e.changedTouches ? e.changedTouches[0] : e;
          const cx = pt.clientX - rect.left;
          const cy = pt.clientY - rect.top;
          const hit = this.hitBadges.find(
            (hb) => Math.abs(cx - hb.x) <= hb.w * 0.65 && Math.abs(cy - hb.y) <= hb.h * 0.85
          );
          if (hit) {
            this.onSelectIndex(hit.trackIdx);
          }
        }
        this.dragging = false;
      };
      this.canvas.addEventListener('mousedown', onDown);
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      this.canvas.addEventListener('touchstart', onDown, { passive: true });
      this.canvas.addEventListener('touchmove', onMove, { passive: true });
      this.canvas.addEventListener('touchend', onUp);
      this.canvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        this.goalZoom = Math.max(0.55, Math.min(3.2, this.goalZoom * (e.deltaY > 0 ? 0.92 : 1.08)));
        this.camZoom = this.goalZoom;
      }, { passive: false });
    }

    resetCamera() {
      this.goalYaw = 0.65;
      this.goalPitch = 0.56;
      this.goalZoom = 1.0;
      this.goalOffset = [0, 0, 0];
    }

    focusOnIndex(idx) {
      if (!this.normPts.length) return;
      const clamped = Math.max(0, Math.min(this.normPts.length - 1, Math.round(idx)));
      const pt = this.normPts[clamped];
      if (!pt) return;

      this.autoOrbit = false;
      document.getElementById('m3d-orbit-btn')?.classList.remove('active');

      // Balanced zoom (1.55) so surrounding curve entry & exit remain clearly visible
      this.goalOffset = [-pt.x, -(pt.y - 0.55), -pt.z];
      this.goalZoom = 1.55;
      this.goalPitch = 0.62;

      const prev = this.normPts[Math.max(0, clamped - 3)];
      const next = this.normPts[Math.min(this.normPts.length - 1, clamped + 3)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      if (Math.hypot(dx, dz) > 0.001) {
        this.goalYaw = Math.atan2(dx, dz) + 0.85;
      }
    }

    setRide(ride) {
      this.ride = ride;
      this.activeIdx = 0;
      this.resetCamera();
      this.camYaw = this.goalYaw;
      this.camPitch = this.goalPitch;
      this.camZoom = this.goalZoom;
      this.camOffset = [...this.goalOffset];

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
      const spanX = Math.max(0.0005, Math.max(...xs) - Math.min(...xs));
      const spanZ = Math.max(0.0005, Math.max(...zs) - Math.min(...zs));
      const span = Math.max(spanX, spanZ);
      const minE = Math.min(...elevs);
      const spanE = Math.max(60, Math.max(...elevs) - minE);

      this.normPts = tr.map((p, i) => ({
        x: (xs[i] / span) * 3.15,
        y: ((p[2] - minE) / spanE) * 1.05 + 0.10,
        z: (zs[i] / span) * 3.15,
        elev: p[2],
        spd: p[3],
        lean: p[4],
        accX: p[5]
      }));
    }

    _toScreen(p, w, h) {
      let q = [
        p[0] + this.camOffset[0],
        (p[1] - 0.62) + this.camOffset[1],
        p[2] + this.camOffset[2]
      ];
      q = rotY(q, this.camYaw);
      q = rotX(q, this.camPitch);
      return project(q, w, h, Math.min(w, h) * 0.96 * this.camZoom, 4.75, 0.58);
    }

    render(dt) {
      const s = setupCanvas(this.canvas);
      if (!s) return;
      const { ctx, w, h } = s;

      const damp = Math.min(1, dt * 6.5);
      if (this.autoOrbit && !this.dragging) {
        this.goalYaw += dt * 0.18;
      }
      this.camYaw += (this.goalYaw - this.camYaw) * damp;
      this.camPitch += (this.goalPitch - this.camPitch) * damp;
      this.camZoom += (this.goalZoom - this.camZoom) * damp;
      this.camOffset[0] += (this.goalOffset[0] - this.camOffset[0]) * damp;
      this.camOffset[1] += (this.goalOffset[1] - this.camOffset[1]) * damp;
      this.camOffset[2] += (this.goalOffset[2] - this.camOffset[2]) * damp;

      // Base Terrain Grid (Y = 0)
      const gridLim = 1.75;
      for (let g = -gridLim; g <= gridLim + 0.01; g += 0.4375) {
        const a = this._toScreen([g, 0, -gridLim], w, h);
        const b = this._toScreen([g, 0, gridLim], w, h);
        if (a && b) {
          ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)'; ctx.lineWidth = 1; ctx.stroke();
        }
        const c = this._toScreen([-gridLim, 0, g], w, h);
        const d = this._toScreen([gridLim, 0, g], w, h);
        if (c && d) {
          ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)'; ctx.lineWidth = 1; ctx.stroke();
        }
      }

      // North Compass Indicator on North edge (-Z)
      const nTip = this._toScreen([0, 0.02, -gridLim - 0.22], w, h);
      if (nTip) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.65)';
        ctx.font = '700 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('▲ N', nTip[0], nTip[1]);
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
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // Solid translucent elevation curtain polygons + color-coded 3D route ribbon
      for (let i = 1; i < this.normPts.length; i++) {
        const a = projTrack[i - 1], b = projTrack[i];
        const sa = projShadow[i - 1], sb = projShadow[i];
        if (!a || !b || !sa || !sb) continue;
        const p = this.normPts[i];

        let col, fillCol;
        if (this.colorMode === 'speed') {
          col = speedColor(p.spd);
          fillCol = speedFillRgba(p.spd, 0.14);
        } else if (this.colorMode === 'gforce') {
          col = gforceColor(p.accX);
          fillCol = gforceFillRgba(p.accX, 0.14);
        } else {
          col = leanColor(p.lean);
          fillCol = leanFillRgba(p.lean, 0.14);
        }

        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.lineTo(sb[0], sb[1]);
        ctx.lineTo(sa[0], sa[1]);
        ctx.closePath();
        ctx.fillStyle = fillCol;
        ctx.fill();

        if (i % 6 === 0) {
          ctx.beginPath();
          ctx.moveTo(sa[0], sa[1]);
          ctx.lineTo(a[0], a[1]);
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(b[0], b[1]);
        ctx.strokeStyle = col;
        ctx.lineWidth = Math.abs(p.lean) >= 22 ? 4.4 : 3.0;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Highlight active corner sector around rider position
      const ai = Math.max(0, Math.min(this.normPts.length - 1, Math.round(this.activeIdx)));
      const topC = (this.ride && this.ride.topCurves) || [];
      const nearCurve = topC.find((tc) => Math.abs(tc.trackIdx - ai) <= 10);
      if (nearCurve) {
        const sIdx = Math.max(1, nearCurve.trackIdx - 8);
        const eIdx = Math.min(this.normPts.length - 1, nearCurve.trackIdx + 8);
        ctx.beginPath();
        for (let k = sIdx; k <= eIdx; k++) {
          const pt = projTrack[k];
          if (!pt) continue;
          if (k === sIdx) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]);
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = 6.5;
        ctx.stroke();
      }

      // Start & Finish Pins
      if (projTrack[0]) {
        ctx.beginPath();
        ctx.arc(projTrack[0][0], projTrack[0][1], 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#10b981';
        ctx.fill();
      }
      const lastPt = projTrack[projTrack.length - 1];
      if (lastPt) {
        ctx.beginPath();
        ctx.arc(lastPt[0], lastPt[1], 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#e2e8f0';
        ctx.fill();
      }

      // De-overlapped Top Curve Pins & Clickable Leader-Line Badges (#1 - #4)
      const badges = [];
      topC.forEach((tc, idx) => {
        const pt = projTrack[tc.trackIdx];
        if (!pt) return;
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], 5, 0, Math.PI * 2);
        ctx.fillStyle = tc.dir === 'L' ? '#38bdf8' : '#f5b82e';
        ctx.fill();
        ctx.strokeStyle = '#070d0b';
        ctx.lineWidth = 1.6;
        ctx.stroke();

        badges.push({
          trackIdx: tc.trackIdx,
          anchorX: pt[0],
          anchorY: pt[1],
          text: `#${idx + 1} ${tc.peakLean}°`,
          accent: tc.dir === 'L' ? '#38bdf8' : '#f5b82e',
          x: pt[0],
          y: Math.max(58, pt[1] - 24)
        });
      });

      const cur = projTrack[ai];
      const occupied = cur ? [{ x: cur[0], y: cur[1], w: 34, h: 28 }] : [];
      badges.sort((a, b) => a.anchorX - b.anchorX);
      const badgeW = 64, badgeH = 18;
      this.hitBadges = [];

      for (const b of badges) {
        while (occupied.some((o) => Math.abs(o.x - b.x) < (o.w + badgeW) * 0.5 && Math.abs(o.y - b.y) < (o.h + badgeH) * 0.5)) {
          b.y -= (badgeH + 4);
        }
        occupied.push({ x: b.x, y: b.y, w: badgeW, h: badgeH });
        this.hitBadges.push({ trackIdx: b.trackIdx, x: b.x, y: b.y, w: badgeW, h: badgeH });

        ctx.beginPath();
        ctx.moveTo(b.anchorX, b.anchorY - 5);
        ctx.lineTo(b.x, b.y + badgeH * 0.5);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const rx = b.x - badgeW * 0.5;
        const ry = b.y - badgeH * 0.5;
        ctx.fillStyle = 'rgba(10, 18, 15, 0.88)';
        ctx.strokeStyle = b.accent;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(rx, ry, badgeW, badgeH, 5);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#f2f7f5';
        ctx.font = '700 9.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.text, b.x, b.y + 0.5);
      }

      // Active Rider Beacon (drawn on top)
      if (cur) {
        ctx.beginPath();
        ctx.arc(cur[0], cur[1], 11.5, 0, Math.PI * 2);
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
