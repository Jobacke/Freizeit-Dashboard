/* ==========================================================================
   Kurvenchronik · Interactive WebGL 3D Engine (Three.js)
   1) Studio-Lit 3D Sport-Tourer, Rider Hanging-Off, Kamm Circle & Curved Road
   2) 3D CNC Terrain Relief Block, Banked Road Ribbon, Lean Sails & Curve Zoom
   ========================================================================== */

window.Kurven3D = (() => {
  const DEG = Math.PI / 180;

  // Fallback helper if Three.js CDN is momentarily offline
  function hasThree() {
    return typeof window.THREE !== 'undefined';
  }

  function leanColorHex(lean) {
    const a = Math.abs(lean);
    if (a < 8) return 0x64748b;
    if (lean < 0) return a >= 28 ? 0x0ea5e9 : 0x38bdf8;
    return a >= 28 ? 0xfb7185 : 0xf5b82e;
  }

  function speedColorHex(spd) {
    if (spd < 45) return 0x38bdf8;
    if (spd < 80) return 0x10b981;
    if (spd < 115) return 0xf5b82e;
    return 0xfb7185;
  }

  function gforceColorHex(accX) {
    if (accX <= -0.18) return 0xfb7185;
    if (accX >= 0.18) return 0x10b981;
    return 0x94a3b8;
  }

  function disposeTree(obj) {
    if (!obj) return;
    obj.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach((m) => {
          if (m.map) m.map.dispose();
          m.dispose();
        });
      }
    });
  }

  /** Creates a crisp HUD overlay canvas positioned directly above a WebGL canvas */
  function attachHudCanvas(webglCanvas) {
    const parent = webglCanvas.parentElement;
    if (!parent) return null;
    if (getComputedStyle(parent).position === 'static') {
      parent.style.position = 'relative';
    }
    let hud = parent.querySelector('.kc-3d-hud-layer');
    if (!hud) {
      hud = document.createElement('canvas');
      hud.className = 'kc-3d-hud-layer';
      hud.style.position = 'absolute';
      hud.style.left = '0';
      hud.style.top = '0';
      hud.style.width = '100%';
      hud.style.height = '100%';
      hud.style.pointerEvents = 'none';
      hud.style.zIndex = '4';
      parent.appendChild(hud);
    }
    return hud;
  }

  function prep2dHud(hudCanvas, refCanvas) {
    if (!hudCanvas || !refCanvas) return null;
    const rect = refCanvas.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (hudCanvas.width !== w * dpr || hudCanvas.height !== h * dpr) {
      hudCanvas.width = w * dpr;
      hudCanvas.height = h * dpr;
    }
    const ctx = hudCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  /** Builds a studio-lit Sport-Tourer 3D mesh with rider & hanging-off pivot */
  function createSportTourerMesh() {
    const THREE = window.THREE;
    const root = new THREE.Group();
    const pitchGroup = new THREE.Group();
    const tiltGroup = new THREE.Group();
    root.add(pitchGroup);
    pitchGroup.add(tiltGroup);

    const paintMat = new THREE.MeshPhysicalMaterial({
      color: 0x2a313b,
      roughness: 0.24,
      metalness: 0.82,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xf5b82e,
      emissive: 0xf5b82e,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.5
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.55, metalness: 0.35 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x0b0d10, roughness: 0.88, metalness: 0.08 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.16, metalness: 0.95 });
    const forkGoldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.22, metalness: 0.88 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9ec5e8,
      roughness: 0.06,
      metalness: 0.1,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide
    });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xeef6ff, emissiveIntensity: 1.6 });
    const brakeMat = new THREE.MeshStandardMaterial({ color: 0x6b1020, emissive: 0xff2244, emissiveIntensity: 0.35 });
    const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e2530, roughness: 0.68, metalness: 0.18 });
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.18,
      metalness: 0.2,
      clearcoat: 0.9
    });

    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = tiltGroup) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      parent.add(m);
      return m;
    };

    // Wheels (front z = +0.76, rear z = -0.76, radius = 0.31)
    const wheelGroups = [];
    const tireGeo = new THREE.TorusGeometry(0.245, 0.072, 16, 36);
    tireGeo.rotateY(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.185, 0.185, 0.07, 24);
    rimGeo.rotateZ(Math.PI / 2);
    const discGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.012, 24);
    discGeo.rotateZ(Math.PI / 2);

    for (const z of [0.76, -0.76]) {
      const wg = new THREE.Group();
      wg.position.set(0, 0.317, z);
      tiltGroup.add(wg);
      add(tireGeo, tireMat, 0, 0, 0, 0, 0, 0, wg);
      add(rimGeo, darkMat, 0, 0, 0, 0, 0, 0, wg);
      add(discGeo, chromeMat, 0.048, 0, 0, 0, 0, 0, wg);
      // 5 Spokes
      for (let s = 0; s < 5; s++) {
        const spoke = add(new THREE.BoxGeometry(0.025, 0.34, 0.018), chromeMat, 0, 0, 0, (s / 5) * Math.PI, 0, 0, wg);
        spoke.rotation.x = (s / 5) * Math.PI;
      }
      wheelGroups.push(wg);
    }

    // USD Front Forks & Swingarm
    const forkGeo = new THREE.CylinderGeometry(0.022, 0.02, 0.68, 12);
    for (const x of [-0.095, 0.095]) {
      add(forkGeo, forkGoldMat, x, 0.62, 0.62, -0.36);
    }
    add(new THREE.BoxGeometry(0.045, 0.06, 0.62), chromeMat, -0.105, 0.36, -0.44, -0.14);
    add(new THREE.BoxGeometry(0.045, 0.06, 0.62), chromeMat, 0.105, 0.36, -0.44, -0.14);

    // Engine Block, Belly Pan & Exhaust
    add(new THREE.BoxGeometry(0.28, 0.32, 0.42), darkMat, 0, 0.44, 0.06);
    const belly = add(new THREE.BoxGeometry(0.24, 0.11, 0.56), paintMat, 0, 0.27, 0.12, -0.08);
    belly.scale.set(0.95, 1, 1);
    const exGeo = new THREE.CylinderGeometry(0.042, 0.032, 0.48, 14);
    exGeo.rotateX(Math.PI / 2);
    add(exGeo, chromeMat, -0.17, 0.42, -0.44, 0.24, -0.06, 0);

    // Sculpted Fuel Tank
    const tankGeo = new THREE.CapsuleGeometry(0.155, 0.34, 10, 20);
    tankGeo.rotateX(Math.PI / 2);
    const tank = add(tankGeo, paintMat, 0, 0.84, 0.16, 0.12);
    tank.scale.set(1.18, 0.92, 1.0);
    // Accent stripes on tank sides
    add(new THREE.BoxGeometry(0.37, 0.022, 0.34), accentMat, 0, 0.83, 0.18, 0.12);

    // Front Fairing, Nose, Headlight & Windscreen
    const cowlGeo = new THREE.BoxGeometry(0.32, 0.32, 0.34);
    add(cowlGeo, paintMat, 0, 0.82, 0.48, -0.22);
    const noseGeo = new THREE.ConeGeometry(0.15, 0.28, 4);
    noseGeo.rotateX(Math.PI / 2);
    add(noseGeo, paintMat, 0, 0.77, 0.72, 0.2, 0, Math.PI / 4);
    add(new THREE.BoxGeometry(0.22, 0.048, 0.04), headMat, 0, 0.80, 0.72);
    add(new THREE.PlaneGeometry(0.26, 0.30), glassMat, 0, 1.06, 0.54, -0.58);

    // Seat, Tail Cowling & Brake Light
    add(new THREE.BoxGeometry(0.25, 0.08, 0.42), darkMat, 0, 0.78, -0.24, 0.05);
    add(new THREE.BoxGeometry(0.22, 0.12, 0.36), paintMat, 0, 0.83, -0.58, 0.22);
    add(new THREE.BoxGeometry(0.16, 0.045, 0.03), brakeMat, 0, 0.87, -0.76);

    // Handlebars & Mirrors
    const barGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.68, 12);
    barGeo.rotateZ(Math.PI / 2);
    add(barGeo, darkMat, 0, 0.97, 0.40);
    add(new THREE.BoxGeometry(0.09, 0.045, 0.018), darkMat, -0.26, 1.09, 0.46);
    add(new THREE.BoxGeometry(0.09, 0.045, 0.018), darkMat, 0.26, 1.09, 0.46);

    // Rider Group (leans into the corner - Hanging Off)
    const riderGroup = new THREE.Group();
    riderGroup.position.set(0, 0.82, -0.20);
    tiltGroup.add(riderGroup);

    const thighGeo = new THREE.CapsuleGeometry(0.058, 0.26, 6, 12);
    thighGeo.rotateX(Math.PI / 2);
    add(thighGeo, suitMat, -0.14, 0.02, 0.16, 0.32, 0, 0, riderGroup);
    add(thighGeo, suitMat, 0.14, 0.02, 0.16, 0.32, 0, 0, riderGroup);

    const shinGeo = new THREE.CapsuleGeometry(0.048, 0.28, 6, 12);
    add(shinGeo, darkMat, -0.16, -0.19, 0.18, -0.35, 0, 0, riderGroup);
    add(shinGeo, darkMat, 0.16, -0.19, 0.18, -0.35, 0, 0, riderGroup);

    const torsoGeo = new THREE.CapsuleGeometry(0.13, 0.30, 8, 16);
    const torso = add(torsoGeo, suitMat, 0, 0.26, 0.08, 0.42, 0, 0, riderGroup);
    torso.scale.set(1.22, 1, 0.85);

    const armGeo = new THREE.CapsuleGeometry(0.042, 0.34, 6, 12);
    add(armGeo, suitMat, -0.19, 0.26, 0.34, -0.88, -0.14, 0, riderGroup);
    add(armGeo, suitMat, 0.19, 0.26, 0.34, -0.88, 0.14, 0, riderGroup);

    // Helmet + Dark Visor
    add(new THREE.SphereGeometry(0.135, 22, 18), helmetMat, 0, 0.56, 0.25, 0, 0, 0, riderGroup);
    const visorGeo = new THREE.CylinderGeometry(0.138, 0.138, 0.065, 18, 1, true, -0.85, 1.7);
    add(visorGeo, darkMat, 0, 0.56, 0.255, 0.12, 0, 0, riderGroup);

    return { root, pitchGroup, tiltGroup, riderGroup, wheelGroups, brakeMat, accentMat };
  }

  /** Builds an arrow vector in 3D space from origin (0,0,0) along +Y of unit length 1 */
  function createArrow3D(colorHex) {
    const THREE = window.THREE;
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: colorHex,
      emissiveIntensity: 0.45,
      roughness: 0.3
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 10), mat);
    shaft.position.y = 0.5;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.13, 12), mat);
    head.position.y = 1.0;
    g.add(shaft, head);
    g.userData = { shaft, head };
    g.setVector = (vx, vy, vz) => {
      const len = Math.hypot(vx, vy, vz);
      if (len < 0.02) {
        g.visible = false;
        return;
      }
      g.visible = true;
      const dir = new THREE.Vector3(vx, vy, vz).normalize();
      g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      const shaftLen = Math.max(0.05, len - 0.11);
      shaft.scale.set(1, shaftLen, 1);
      shaft.position.y = shaftLen * 0.5;
      head.position.y = shaftLen + 0.05;
    };
    return g;
  }

  /* ========================================================================
     1. WEBGL 3D MOTORCYCLE, RIDER, KAMM CIRCLE & CURVED ROAD VIEW
     ======================================================================== */
  class Bike3DView {
    constructor(canvas) {
      this.canvas = canvas;
      this.hudCanvas = attachHudCanvas(canvas);
      this.camYaw = 0.42;
      this.camPitch = 0.26;
      this.camDist = 3.55;
      this.leanDeg = 0;
      this.speedKmh = 75;
      this.accX = 0;
      this.roadPhase = 0;
      this.dragging = false;
      this.lastX = 0;
      this.lastY = 0;
      this.kammTrail = [];
      this._bindPointer();
      if (hasThree()) this._initThree();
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
        this.camYaw -= dx * 0.008;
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

    _initThree() {
      const THREE = window.THREE;
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0b1210);
      scene.fog = new THREE.FogExp2(0x0b1210, 0.075);

      const camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 50);
      const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;

      // Studio lighting
      scene.add(new THREE.HemisphereLight(0xf1f5f9, 0x111827, 1.05));
      const keyLight = new THREE.DirectionalLight(0xfff8eb, 1.65);
      keyLight.position.set(4, 7, 5);
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.7);
      rimLight.position.set(-5, 4, -4);
      scene.add(rimLight);

      // Floor grid + Asphalt strip
      const grid = new THREE.GridHelper(10, 20, 0x26332f, 0x151e1b);
      scene.add(grid);

      const roadGeo = new THREE.PlaneGeometry(1.35, 8.5, 8, 28);
      roadGeo.rotateX(-Math.PI / 2);
      const roadMat = new THREE.MeshStandardMaterial({ color: 0x182026, roughness: 0.85, metalness: 0.1 });
      const roadMesh = new THREE.Mesh(roadGeo, roadMat);
      roadMesh.position.y = 0.003;
      scene.add(roadMesh);

      // Dashed center line segments
      const dashes = [];
      const dashGeo = new THREE.PlaneGeometry(0.05, 0.42);
      dashGeo.rotateX(-Math.PI / 2);
      const dashMat = new THREE.MeshBasicMaterial({ color: 0xf5b82e, transparent: true, opacity: 0.65 });
      for (let i = 0; i < 10; i++) {
        const d = new THREE.Mesh(dashGeo, dashMat);
        d.position.y = 0.006;
        scene.add(d);
        dashes.push(d);
      }

      // Kamm's Circle Rings on ground (Dry 0.95G & Wet 0.55G)
      const kammScale = 1.05;
      const dryRing = new THREE.Mesh(
        new THREE.RingGeometry(0.93 * kammScale, 0.96 * kammScale, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
      );
      dryRing.position.y = 0.008;
      scene.add(dryRing);

      const wetRing = new THREE.Mesh(
        new THREE.RingGeometry(0.535 * kammScale, 0.555 * kammScale, 48).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xf5b82e, side: THREE.DoubleSide, transparent: true, opacity: 0.5 })
      );
      wetRing.position.y = 0.008;
      scene.add(wetRing);

      // Lean angle protractor arc behind rear wheel (z = -1.1)
      const arcGeo = new THREE.RingGeometry(1.22, 1.26, 40, 1, Math.PI * 0.22, Math.PI * 0.56);
      const arcMesh = new THREE.Mesh(
        arcGeo,
        new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
      );
      arcMesh.position.set(0, 0.02, -1.12);
      scene.add(arcMesh);

      const bike = createSportTourerMesh();
      scene.add(bike.root);

      // 3D Force Vectors from Center of Gravity
      const arrowFg = createArrow3D(0x10b981);
      const arrowFz = createArrow3D(0xff6b7a);
      const arrowFr = createArrow3D(0xf5b82e);
      const arrowGround = createArrow3D(0x10b981);
      arrowGround.position.y = 0.015;
      scene.add(arrowFg, arrowFz, arrowFr, arrowGround);

      this.gl = { scene, camera, renderer, roadGeo, dashes, bike, arrowFg, arrowFz, arrowFr, arrowGround, kammScale };
    }

    setState(leanDeg, speedKmh, accX) {
      this.leanDeg = leanDeg;
      this.speedKmh = speedKmh;
      this.accX = accX;
      const latG = Math.tan(Math.max(-48, Math.min(48, leanDeg)) * DEG);
      const last = this.kammTrail[this.kammTrail.length - 1];
      if (!last || Math.hypot(last.latG - latG, last.accX - accX) > 0.015) {
        this.kammTrail.push({ latG, accX });
        if (this.kammTrail.length > 24) this.kammTrail.shift();
      }
    }

    render(dt) {
      if (!this.gl || !this.canvas) return;
      const { scene, camera, renderer, roadGeo, dashes, bike, arrowFg, arrowFz, arrowFr, arrowGround, kammScale } = this.gl;

      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));
      if (this.canvas.width !== Math.floor(w * Math.min(window.devicePixelRatio || 1, 2))) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }

      const spdMs = Math.max(0, this.speedKmh) / 3.6;
      this.roadPhase = (this.roadPhase + dt * Math.min(22, spdMs * 0.45)) % 1.0;

      // Spin wheels
      const wheelDelta = dt * Math.min(28, spdMs * 1.6);
      bike.wheelGroups.forEach((wg) => { wg.rotation.x += wheelDelta; });

      // Lean & Pitch (In Three.js: +Z is forward, -X is right -> positive Z-rotation tilts bike to the right)
      const rollRad = this.leanDeg * DEG;
      const pitchRad = Math.max(-0.14, Math.min(0.14, -this.accX * 0.16));
      bike.tiltGroup.rotation.z = rollRad;
      bike.pitchGroup.rotation.x = pitchRad;
      bike.riderGroup.rotation.z = rollRad * 0.24;
      bike.riderGroup.position.x = -Math.sin(rollRad) * 0.07;

      // Dynamic fairing accent & brake light
      const accHex = this.leanDeg < -4 ? 0x38bdf8 : this.leanDeg > 4 ? 0xf5b82e : 0x10b981;
      bike.accentMat.color.setHex(accHex);
      bike.accentMat.emissive.setHex(accHex);
      bike.brakeMat.emissiveIntensity = this.accX < -0.15 ? 2.8 : 0.35;

      // Bend 3D Road & Dashes to match current Curve Radius R
      const latG = Math.tan(Math.max(-48, Math.min(48, this.leanDeg)) * DEG);
      const absLat = Math.abs(latG);
      const radiusM = absLat > 0.03 ? (spdMs * spdMs) / (9.81 * absLat) : 9999;
      const dir = latG >= 0 ? -1 : 1; // -X is right turn
      const rVis = Math.max(2.3, Math.min(55, radiusM * 0.12));

      const posAttr = roadGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const origX = (i % 9) * (1.35 / 8) - 0.675;
        const row = Math.floor(i / 9);
        const z = -4.25 + (row / 28) * 8.5;
        let cx = 0, cz = z, nx = 1, nz = 0;
        if (radiusM < 600) {
          const ang = z / rVis;
          cx = dir * rVis * (1 - Math.cos(ang));
          cz = rVis * Math.sin(ang);
          nx = Math.cos(ang);
          nz = -dir * Math.sin(ang);
        }
        posAttr.setXYZ(i, cx + nx * origX, 0.003, cz + nz * origX);
      }
      posAttr.needsUpdate = true;

      dashes.forEach((d, idx) => {
        const z = -3.8 + idx * 0.85 - this.roadPhase * 0.85;
        if (radiusM < 600) {
          const ang = z / rVis;
          d.position.set(dir * rVis * (1 - Math.cos(ang)), 0.006, rVis * Math.sin(ang));
          d.rotation.y = dir * ang;
        } else {
          d.position.set(0, 0.006, z);
          d.rotation.y = 0;
        }
      });

      // Physics Force Vectors from Center of Gravity
      const cogX = -Math.sin(rollRad) * 0.68;
      const cogY = Math.cos(rollRad) * 0.68;
      arrowFg.position.set(cogX, cogY, 0);
      arrowFz.position.set(cogX, cogY, 0);
      arrowFr.position.set(cogX, cogY, 0);

      arrowFg.setVector(0, -0.62, 0);
      arrowFz.setVector(latG * 0.62, 0, 0); // outward centrifugal (-X is right, so +X is left/outward on right turn)
      arrowFr.setVector(latG * 0.62, -0.62, 0);

      // Ground Kamm Vector
      const totalG = Math.hypot(latG, this.accX);
      const gHex = totalG > 0.78 ? 0xfb7185 : totalG > 0.52 ? 0xf5b82e : 0x10b981;
      arrowGround.children.forEach((c) => {
        c.material.color.setHex(gHex);
        c.material.emissive.setHex(gHex);
      });
      arrowGround.setVector(-latG * kammScale, 0, this.accX * kammScale);

      // Orbit Camera
      const sinPhi = Math.cos(this.camPitch);
      camera.position.set(
        this.camDist * sinPhi * Math.sin(this.camYaw),
        0.58 + this.camDist * Math.sin(this.camPitch),
        this.camDist * sinPhi * Math.cos(this.camYaw)
      );
      camera.lookAt(0, 0.62, 0);

      renderer.render(scene, camera);

      // Crisp 2D HUD Legend above bottom HTML bar
      const hud = prep2dHud(this.hudCanvas, this.canvas);
      if (hud) {
        const { ctx, h: hh } = hud;
        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#10b981'; ctx.fillText('● F_G Schwerkraft', 14, hh - 68);
        ctx.fillStyle = '#ff6b7a'; ctx.fillText('● F_Z Fliehkraft', 14, hh - 52);
        ctx.fillStyle = '#f5b82e'; ctx.fillText('● F_R Resultierende', 152, hh - 68);
        ctx.fillStyle = '#94a3b8';
        const rTxt = radiusM < 600 ? `R ≈ ${Math.round(radiusM)} m · Kamm ${(totalG / 0.95 * 100).toFixed(0)}%` : 'Gerade · Kamm 0%';
        ctx.fillText(rTxt, 152, hh - 52);
      }
    }
  }

  /* ========================================================================
     2. WEBGL 3D CNC TERRAIN BLOCK, BANKED ROAD RIBBON & CURVE FOCUS VIEW
     ======================================================================== */
  class Track3DView {
    constructor(canvas, onSelectIndex = null) {
      this.canvas = canvas;
      this.hudCanvas = attachHudCanvas(canvas);
      this.onSelectIndex = onSelectIndex;

      this.camYaw = 0.62;
      this.camPitch = 0.62;
      this.camDist = 6.4;
      this.camTarget = { x: 0, y: 0.35, z: 0 };

      this.goalYaw = 0.62;
      this.goalPitch = 0.62;
      this.goalDist = 6.4;
      this.goalTarget = { x: 0, y: 0.35, z: 0 };

      this.autoOrbit = true;
      this.colorMode = 'lean';
      this.ride = null;
      this.pts3d = [];
      this.activeIdx = 0;
      this.hitBadges = [];
      this.dragging = false;
      this.movedDist = 0;
      this.lastX = 0;
      this.lastY = 0;

      this._bindControls();
      if (hasThree()) this._initThree();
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
        this.goalYaw -= dx * 0.008;
        this.goalPitch = Math.max(0.18, Math.min(1.38, this.goalPitch + dy * 0.006));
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
          if (hit) this.onSelectIndex(hit.trackIdx);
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
        this.goalDist = Math.max(2.1, Math.min(11.5, this.goalDist * (e.deltaY > 0 ? 1.09 : 0.91)));
        this.camDist = this.goalDist;
      }, { passive: false });
    }

    _initThree() {
      const THREE = window.THREE;
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x0b1210);
      scene.fog = new THREE.FogExp2(0x0b1210, 0.032);

      const camera = new THREE.PerspectiveCamera(40, w / h, 0.08, 80);
      const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;

      scene.add(new THREE.HemisphereLight(0xeef5f2, 0x121816, 0.95));
      const sun = new THREE.DirectionalLight(0xfff7eb, 1.45);
      sun.position.set(5, 9, 6);
      scene.add(sun);
      const rim = new THREE.DirectionalLight(0x7dd3fc, 0.5);
      rim.position.set(-6, 5, -5);
      scene.add(rim);

      const grid = new THREE.GridHelper(12, 16, 0x24332e, 0x131c19);
      grid.position.y = -0.04;
      scene.add(grid);

      const worldGroup = new THREE.Group();
      scene.add(worldGroup);

      // Active rider beacon (sphere + pulsing halo ring)
      const beaconGroup = new THREE.Group();
      const beaconSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 16, 16),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf5b82e, emissiveIntensity: 0.9 })
      );
      const beaconHalo = new THREE.Mesh(
        new THREE.RingGeometry(0.08, 0.135, 28).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0xf5b82e, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      beaconGroup.add(beaconSphere, beaconHalo);
      scene.add(beaconGroup);

      this.gl = { scene, camera, renderer, worldGroup, beaconGroup, beaconHalo, builtMode: null };
    }

    resetCamera() {
      this.goalYaw = 0.62;
      this.goalPitch = 0.62;
      this.goalDist = 6.4;
      this.goalTarget = { x: 0, y: 0.35, z: 0 };
    }

    focusOnIndex(idx) {
      if (!this.pts3d.length) return;
      const clamped = Math.max(0, Math.min(this.pts3d.length - 1, Math.round(idx)));
      const pt = this.pts3d[clamped];
      if (!pt) return;

      this.autoOrbit = false;
      document.getElementById('m3d-orbit-btn')?.classList.remove('active');

      this.goalTarget = { x: pt.x, y: pt.y, z: pt.z };
      this.goalDist = 2.85;
      this.goalPitch = 0.64;

      const prev = this.pts3d[Math.max(0, clamped - 3)];
      const next = this.pts3d[Math.min(this.pts3d.length - 1, clamped + 3)];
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
      this.camDist = this.goalDist;
      this.camTarget = { ...this.goalTarget };

      const tr = (ride && ride.track) || [];
      if (tr.length < 2) {
        this.pts3d = [];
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
      const span = Math.max(0.0005, Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs));
      const minE = Math.min(...elevs);
      const spanE = Math.max(60, Math.max(...elevs) - minE);
      const plinthH = 0.22;

      this.pts3d = tr.map((p, i) => ({
        x: (xs[i] / span) * 4.2,
        y: plinthH + ((p[2] - minE) / spanE) * 1.15 + 0.035,
        z: (zs[i] / span) * 4.2,
        rawEleNorm: (p[2] - minE) / spanE,
        elev: p[2],
        spd: p[3],
        lean: p[4],
        accX: p[5]
      }));

      this._rebuildWorld();
    }

    _rebuildWorld() {
      if (!this.gl || !this.pts3d.length) return;
      const THREE = window.THREE;
      const { worldGroup } = this.gl;
      while (worldGroup.children.length) {
        disposeTree(worldGroup.children.pop());
      }
      this.gl.builtMode = this.colorMode;

      // 1. Synthesize 3D CNC Terrain Relief Block from Track Elevation Field (IDW interpolation)
      const nx = 44, nz = 44;
      const size = 4.9;
      const plinthH = 0.22;
      const heights = new Float32Array(nx * nz);
      const sampleStep = Math.max(1, Math.floor(this.pts3d.length / 160));
      const refs = [];
      for (let i = 0; i < this.pts3d.length; i += sampleStep) refs.push(this.pts3d[i]);

      for (let iz = 0; iz < nz; iz++) {
        const z = (iz / (nz - 1) - 0.5) * size;
        for (let ix = 0; ix < nx; ix++) {
          const x = (ix / (nx - 1) - 0.5) * size;
          let num = 0, den = 0;
          for (let r = 0; r < refs.length; r++) {
            const dx = x - refs[r].x;
            const dz = z - refs[r].z;
            const d2 = dx * dx + dz * dz + 0.06;
            const w = 1 / (d2 * d2);
            num += refs[r].rawEleNorm * w;
            den += w;
          }
          const hNorm = den > 0 ? num / den : 0;
          heights[iz * nx + ix] = plinthH + hNorm * 1.12;
        }
      }

      // Snap track Y cleanly slightly above terrain surface
      this.pts3d.forEach((p) => {
        const fx = ((p.x / size) + 0.5) * (nx - 1);
        const fz = ((p.z / size) + 0.5) * (nz - 1);
        const ix = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
        const iz = Math.max(0, Math.min(nz - 2, Math.floor(fz)));
        const terrY = heights[iz * nx + ix];
        p.y = Math.max(p.y, terrY + 0.032);
      });

      const topGeo = new THREE.BufferGeometry();
      const pos = new Float32Array(nx * nz * 3);
      const col = new Float32Array(nx * nz * 3);
      for (let iz = 0; iz < nz; iz++) {
        for (let ix = 0; ix < nx; ix++) {
          const k = iz * nx + ix;
          const x = (ix / (nx - 1) - 0.5) * size;
          const z = (iz / (nz - 1) - 0.5) * size;
          const y = heights[k];
          const hn = Math.max(0, Math.min(1, (y - plinthH) / 1.12));
          pos[k * 3] = x;
          pos[k * 3 + 1] = y;
          pos[k * 3 + 2] = z;

          // Anthracite-Emerald relief shading + contour lines
          let r = 0.08 + hn * 0.16;
          let g = 0.11 + hn * 0.21;
          let b = 0.10 + hn * 0.19;
          const band = (hn * 10) % 1;
          if (band < 0.08 || band > 0.92) {
            r += 0.07; g += 0.09; b += 0.08;
          }
          col[k * 3] = r; col[k * 3 + 1] = g; col[k * 3 + 2] = b;
        }
      }
      const idx = [];
      for (let iz = 0; iz < nz - 1; iz++) {
        for (let ix = 0; ix < nx - 1; ix++) {
          const a = iz * nx + ix;
          idx.push(a, a + nx, a + 1, a + 1, a + nx, a + nx + 1);
        }
      }
      topGeo.setIndex(idx);
      topGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      topGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      topGeo.computeVertexNormals();
      worldGroup.add(new THREE.Mesh(topGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.18 })));

      // Closed CNC Plinth Walls + Base Frame
      const wallPos = [];
      const xAt = (ix) => (ix / (nx - 1) - 0.5) * size;
      const zAt = (iz) => (iz / (nz - 1) - 0.5) * size;
      const yAt = (ix, iz) => heights[iz * nx + ix];
      const pushQuad = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) => {
        wallPos.push(ax, ay, az, bx, by, bz, cx, cy, cz, ax, ay, az, cx, cy, cz, dx, dy, dz);
      };
      for (let ix = 0; ix < nx - 1; ix++) {
        pushQuad(xAt(ix), 0, zAt(nz - 1), xAt(ix + 1), 0, zAt(nz - 1), xAt(ix + 1), yAt(ix + 1, nz - 1), zAt(nz - 1), xAt(ix), yAt(ix, nz - 1), zAt(nz - 1));
        pushQuad(xAt(ix + 1), 0, zAt(0), xAt(ix), 0, zAt(0), xAt(ix), yAt(ix, 0), zAt(0), xAt(ix + 1), yAt(ix + 1, 0), zAt(0));
      }
      for (let iz = 0; iz < nz - 1; iz++) {
        pushQuad(xAt(0), 0, zAt(iz), xAt(0), 0, zAt(iz + 1), xAt(0), yAt(0, iz + 1), zAt(iz + 1), xAt(0), yAt(0, iz), zAt(iz));
        pushQuad(xAt(nx - 1), 0, zAt(iz + 1), xAt(nx - 1), 0, zAt(iz), xAt(nx - 1), yAt(nx - 1, iz), zAt(iz), xAt(nx - 1), yAt(nx - 1, iz + 1), zAt(iz + 1));
      }
      const wallGeo = new THREE.BufferGeometry();
      wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
      wallGeo.computeVertexNormals();
      worldGroup.add(new THREE.Mesh(wallGeo, new THREE.MeshStandardMaterial({ color: 0x0f1614, roughness: 0.6, metalness: 0.35, side: THREE.DoubleSide })));

      const baseFrame = new THREE.Mesh(
        new THREE.BoxGeometry(size + 0.08, 0.04, size + 0.08),
        new THREE.MeshStandardMaterial({ color: 0x24332e, roughness: 0.35, metalness: 0.7 })
      );
      baseFrame.position.y = -0.02;
      worldGroup.add(baseFrame);

      // North Cone Indicator (-Z)
      const northCone = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.24, 4).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xd8dee6, roughness: 0.3, metalness: 0.7 })
      );
      northCone.position.set(0, 0.04, -size * 0.5 - 0.22);
      worldGroup.add(northCone);

      // 2. Banked 3D Road Ribbon + Lean Sails
      const ribbonPos = [], ribbonCol = [], ribbonIdx = [];
      const sailPos = [], sailCol = [], sailIdx = [];
      const halfW = 0.052;
      const tmpC = new THREE.Color();

      for (let i = 0; i < this.pts3d.length; i++) {
        const cur = this.pts3d[i];
        const prev = this.pts3d[Math.max(0, i - 1)];
        const next = this.pts3d[Math.min(this.pts3d.length - 1, i + 1)];
        let tx = next.x - prev.x, tz = next.z - prev.z;
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        const rx = -tz, rz = tx;

        const bank = Math.sin((cur.lean || 0) * DEG) * halfW * 0.85;
        ribbonPos.push(
          cur.x - rx * halfW, cur.y + bank, cur.z - rz * halfW,
          cur.x + rx * halfW, cur.y - bank, cur.z + rz * halfW
        );

        const hex = this.colorMode === 'speed' ? speedColorHex(cur.spd)
          : this.colorMode === 'gforce' ? gforceColorHex(cur.accX)
            : leanColorHex(cur.lean);
        tmpC.setHex(hex);
        ribbonCol.push(tmpC.r, tmpC.g, tmpC.b, tmpC.r, tmpC.g, tmpC.b);

        // Lean Sail rising from road centerline
        const sailH = 0.095 * Math.max(0, Math.min(1, (Math.abs(cur.lean || 0) - 7) / 14));
        const th = (cur.lean || 0) * DEG;
        sailPos.push(
          cur.x, cur.y, cur.z,
          cur.x + rx * Math.sin(th) * sailH, cur.y + Math.cos(th) * sailH, cur.z + rz * Math.sin(th) * sailH
        );
        sailCol.push(tmpC.r * 0.5, tmpC.g * 0.5, tmpC.b * 0.5, tmpC.r, tmpC.g, tmpC.b);

        if (i > 0) {
          const b = (i - 1) * 2;
          ribbonIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
          sailIdx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
      }

      const ribbonGeo = new THREE.BufferGeometry();
      ribbonGeo.setIndex(ribbonIdx);
      ribbonGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribbonPos, 3));
      ribbonGeo.setAttribute('color', new THREE.Float32BufferAttribute(ribbonCol, 3));
      ribbonGeo.computeVertexNormals();
      worldGroup.add(new THREE.Mesh(ribbonGeo, new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.3, metalness: 0.2, emissive: 0x161b19, emissiveIntensity: 0.35, side: THREE.DoubleSide
      })));

      const sailGeo = new THREE.BufferGeometry();
      sailGeo.setIndex(sailIdx);
      sailGeo.setAttribute('position', new THREE.Float32BufferAttribute(sailPos, 3));
      sailGeo.setAttribute('color', new THREE.Float32BufferAttribute(sailCol, 3));
      worldGroup.add(new THREE.Mesh(sailGeo, new THREE.MeshBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false
      })));

      // 3. Start, Finish & Top-Curve Pins
      const addPin = (pt, hex, hPin = 0.26, rPin = 0.045) => {
        const stem = new THREE.Mesh(
          new THREE.CylinderGeometry(0.009, 0.009, hPin, 8),
          new THREE.MeshBasicMaterial({ color: hex })
        );
        stem.position.set(pt.x, pt.y + hPin * 0.5, pt.z);
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(rPin, 14, 14),
          new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.5, roughness: 0.25 })
        );
        head.position.set(pt.x, pt.y + hPin, pt.z);
        worldGroup.add(stem, head);
      };

      addPin(this.pts3d[0], 0x10b981, 0.28, 0.052);
      addPin(this.pts3d[this.pts3d.length - 1], 0xe2e8f0, 0.28, 0.052);

      const topC = (this.ride && this.ride.topCurves) || [];
      topC.forEach((tc) => {
        const pt = this.pts3d[tc.trackIdx];
        if (!pt) return;
        addPin(pt, tc.dir === 'L' ? 0x38bdf8 : 0xf5b82e, 0.24, 0.046);
      });
    }

    render(dt) {
      if (!this.gl || !this.canvas) return;
      if (this.gl.builtMode !== this.colorMode && this.pts3d.length) {
        this._rebuildWorld();
      }

      const { scene, camera, renderer, beaconGroup, beaconHalo } = this.gl;
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(200, Math.floor(rect.width));
      const h = Math.max(200, Math.floor(rect.height));
      if (this.canvas.width !== Math.floor(w * Math.min(window.devicePixelRatio || 1, 2))) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }

      const damp = Math.min(1, dt * 6.5);
      if (this.autoOrbit && !this.dragging) {
        this.goalYaw += dt * 0.18;
      }
      this.camYaw += (this.goalYaw - this.camYaw) * damp;
      this.camPitch += (this.goalPitch - this.camPitch) * damp;
      this.camDist += (this.goalDist - this.camDist) * damp;
      this.camTarget.x += (this.goalTarget.x - this.camTarget.x) * damp;
      this.camTarget.y += (this.goalTarget.y - this.camTarget.y) * damp;
      this.camTarget.z += (this.goalTarget.z - this.camTarget.z) * damp;

      const sinPhi = Math.cos(this.camPitch);
      camera.position.set(
        this.camTarget.x + this.camDist * sinPhi * Math.sin(this.camYaw),
        this.camTarget.y + this.camDist * Math.sin(this.camPitch),
        this.camTarget.z + this.camDist * sinPhi * Math.cos(this.camYaw)
      );
      camera.lookAt(this.camTarget.x, this.camTarget.y, this.camTarget.z);
      camera.updateMatrixWorld();

      // Update active rider beacon
      if (this.pts3d.length) {
        const ai = Math.max(0, Math.min(this.pts3d.length - 1, Math.round(this.activeIdx)));
        const curPt = this.pts3d[ai];
        beaconGroup.visible = true;
        beaconGroup.position.set(curPt.x, curPt.y + 0.02, curPt.z);
        const pulse = 1 + Math.sin(performance.now() * 0.007) * 0.22;
        beaconHalo.scale.set(pulse, pulse, 1);
      } else {
        beaconGroup.visible = false;
      }

      renderer.render(scene, camera);

      // Project 3D Top-Curve Pin Tops to 2D HUD for crisp de-overlapped badges
      const hud = prep2dHud(this.hudCanvas, this.canvas);
      if (!hud || !this.pts3d.length) return;
      const { ctx, w: hw, h: hh } = hud;
      const THREE = window.THREE;
      const to2d = (x, y, z) => {
        const v = new THREE.Vector3(x, y, z).project(camera);
        if (v.z > 1) return null;
        return [(v.x * 0.5 + 0.5) * hw, (-v.y * 0.5 + 0.5) * hh];
      };

      const topC = (this.ride && this.ride.topCurves) || [];
      const badges = [];
      topC.forEach((tc, idx) => {
        const pt = this.pts3d[tc.trackIdx];
        if (!pt) return;
        const sp = to2d(pt.x, pt.y + 0.26, pt.z);
        if (!sp) return;
        badges.push({
          trackIdx: tc.trackIdx,
          anchorX: sp[0],
          anchorY: sp[1],
          text: `#${idx + 1} ${tc.peakLean}°`,
          accent: tc.dir === 'L' ? '#38bdf8' : '#f5b82e',
          x: sp[0],
          y: Math.max(58, sp[1] - 20)
        });
      });

      const ai = Math.max(0, Math.min(this.pts3d.length - 1, Math.round(this.activeIdx)));
      const curSp = to2d(this.pts3d[ai].x, this.pts3d[ai].y + 0.04, this.pts3d[ai].z);
      const occupied = curSp ? [{ x: curSp[0], y: curSp[1], w: 32, h: 26 }] : [];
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
        ctx.moveTo(b.anchorX, b.anchorY - 3);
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
    }
  }

  return { Bike3DView, Track3DView };
})();
