/* ==========================================================================
   Kurvenchronik · Client-Side RideLink JSON & GPX Importer + Moppedtagebuch Cloud-Sync
   Parses RideLink .json (full gyro/acc telemetry) AND .gpx (physics lean!)
   ========================================================================== */

window.KurvenImport = (() => {
  const IMPORT_KEY = 'kurvenchronik_imported_rides_v1';
  const SYNC_META_KEY = 'kurvenchronik_cloud_sync_meta_v1';
  const CLOUD_SYNC_URL = "https://script.google.com/macros/s/AKfycbyy7tpNK1lErlgQfKZr4NZSxN8WfpLfLBeLKdbkBL40LqCXMOrl83r1tgZZxWiVwoWPWA/exec?token=KC-QcYAktLGcnft8AN6bnxlKa8r3YcK&action=get_rides";
  const DEG = Math.PI / 180;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function angleDiff(a, b) { return ((a - b + 180) % 360 + 360) % 360 - 180; }

  function classifyRegionGroup(country, region) {
    if (country === 'Sverige') return 'Schweden';
    if (
      country === 'Österreich' ||
      country === 'Italia' ||
      (region && (region.includes('Tirol') || region.includes('Südtirol')))
    ) {
      return 'Alpen (Tirol & Südtirol)';
    }
    if (region === 'Bayern') return 'Bayern';
    if (country === 'Deutschland') return 'Deutschland (Nord & Mitte)';
    return country && country !== 'Import' ? country : 'Importiert';
  }

  function classifyRideType(distanceKm, curvesPer10Km, elevGainM, country) {
    if (country === 'Österreich' || country === 'Italia' || elevGainM >= 950) return 'Alpen & Pässe';
    if (curvesPer10Km >= 5.5) return 'Kurvenjagd';
    if (distanceKm >= 130) return 'Langstrecke';
    return 'Hausrunde';
  }

  function haversineM(lat1, lon1, lat2, lon2) {
    const R = 6371000;
    const dLat = (lat2 - lat1) * DEG;
    const dLon = (lon2 - lon1) * DEG;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    const y = Math.sin((lon2 - lon1) * DEG) * Math.cos(lat2 * DEG);
    const x = Math.cos(lat1 * DEG) * Math.sin(lat2 * DEG) - Math.sin(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.cos((lon2 - lon1) * DEG);
    return (Math.atan2(y, x) / DEG + 360) % 360;
  }

  function percentile(sorted, p) {
    if (!sorted.length) return 0;
    const idx = clamp(Math.round((sorted.length - 1) * p), 0, sorted.length - 1);
    return sorted[idx];
  }

  function loadImportedRides() {
    try {
      const raw = JSON.parse(localStorage.getItem(IMPORT_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function saveImportedRides(list) {
    try {
      localStorage.setItem(IMPORT_KEY, JSON.stringify(list));
    } catch (e) {
      console.warn('LocalStorage quota reached for imported rides:', e);
    }
  }

  function loadSyncMeta() {
    try {
      return JSON.parse(localStorage.getItem(SYNC_META_KEY) || 'null');
    } catch {
      return null;
    }
  }

  function saveSyncMeta(meta) {
    try {
      localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
    } catch {}
  }

  function buildRideFromSamples(meta, samples) {
    if (!samples || samples.length < 10) {
      throw new Error('Zu wenige GPS-/Telemetriepunkte in der Datei.');
    }

    let straightOffset = 0;
    if (meta.hasGyro) {
      const straight = [];
      for (let i = 1; i < samples.length; i++) {
        const p = samples[i], prev = samples[i - 1];
        if (p.spd >= 32 && Math.abs(p.rawLean) <= 25 && Math.abs(angleDiff(p.hdg, prev.hdg)) < 1.5) {
          straight.push(p.rawLean);
        }
      }
      if (straight.length >= 10) {
        straight.sort((a, b) => a - b);
        straightOffset = +straight[Math.floor(straight.length / 2)].toFixed(2);
      } else {
        straightOffset = -3.1;
      }
    }

    const leanHist = new Array(18).fill(0);
    const leftLeans = [], rightLeans = [];
    const leanJerks = [];
    let rawMaxLeft = 0, rawMaxRight = 0;
    let maxBrakeG = 0, maxAccelG = 0, maxLatG = 0;
    let elevGain = 0, elevMax = -9999, lastElev = null;
    let distM = 0;
    const cleaned = [];
    let prevLean = null;

    for (let i = 0; i < samples.length; i++) {
      const p = samples[i];
      if (i > 0) distM += haversineM(samples[i - 1].lat, samples[i - 1].lon, p.lat, p.lon);
      if (p.elev > 0) {
        if (p.elev > elevMax) elevMax = p.elev;
        if (lastElev !== null) {
          const de = p.elev - lastElev;
          if (de >= 2 && de <= 45) { elevGain += de; lastElev = p.elev; }
          else if (de <= -2) lastElev = p.elev;
        } else lastElev = p.elev;
      }

      let calLean = 0, valid = false;
      if (p.spd >= 12) {
        calLean = p.rawLean - straightOffset;
        if (Math.abs(calLean) <= 54 && (prevLean === null || Math.abs(calLean - prevLean) <= 26)) {
          valid = true;
          prevLean = calLean;
        } else {
          calLean = prevLean || 0;
        }
      }

      cleaned.push({ ...p, lean: calLean, valid });
    }

    const n = cleaned.length;
    for (let i = 0; i < n; i++) {
      const c = cleaned[i];
      if (!c.valid || c.spd < 15) continue;
      const ln = c.lean;
      if (c.rawLean < 0 && Math.abs(c.rawLean) < 55) rawMaxLeft = Math.max(rawMaxLeft, Math.abs(c.rawLean));
      if (c.rawLean > 0 && c.rawLean < 55) rawMaxRight = Math.max(rawMaxRight, c.rawLean);
      if (ln < -2) leftLeans.push(Math.abs(ln));
      else if (ln > 2) rightLeans.push(ln);

      const bin = clamp(Math.floor((ln + 45) / 5), 0, 17);
      leanHist[bin]++;
      const latG = Math.tan(clamp(ln, -48, 48) * DEG);
      maxBrakeG = Math.min(maxBrakeG, c.accX);
      maxAccelG = Math.max(maxAccelG, c.accX);
      maxLatG = Math.max(maxLatG, Math.abs(latG));

      if (i >= 1 && i < n - 1 && Math.abs(ln) >= 10 && cleaned[i - 1].valid && cleaned[i + 1].valid) {
        leanJerks.push(Math.abs(cleaned[i + 1].lean - 2 * ln + cleaned[i - 1].lean));
      }
    }

    const smoothLean = cleaned.map((_, i) => {
      if (!cleaned[i].valid) return 0;
      let sum = 0, cnt = 0;
      for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) {
        if (cleaned[j].valid) { sum += cleaned[j].lean; cnt++; }
      }
      return cnt ? sum / cnt : 0;
    });

    const curves = [];
    let i = 0;
    while (i < n) {
      if (cleaned[i].valid && cleaned[i].spd >= 15 && Math.abs(smoothLean[i]) >= 8) {
        const sign = smoothLean[i] < 0 ? -1 : 1;
        const start = i;
        while (i < n && cleaned[i].valid && cleaned[i].spd >= 12 && smoothLean[i] * sign >= 4.5) i++;
        const end = i - 1;
        const dur = end - start + 1;
        if (dur >= 2) {
          let apexIdx = start, peak = 0;
          for (let j = start; j <= end; j++) {
            const v = cleaned[j].lean * sign;
            if (v > peak) { peak = v; apexIdx = j; }
          }
          if (peak >= 10) {
            const ap = cleaned[apexIdx];
            let entryBrake = 0, exitAccel = 0, trailBrake = false;
            for (let j = Math.max(0, start - 2); j <= apexIdx; j++) {
              entryBrake = Math.min(entryBrake, cleaned[j].accX);
              if (cleaned[j].accX <= -0.15 && Math.abs(cleaned[j].lean) >= 11) trailBrake = true;
            }
            for (let j = apexIdx; j <= Math.min(n - 1, end + 2); j++) {
              exitAccel = Math.max(exitAccel, cleaned[j].accX);
            }
            let cSmooth = 78;
            if (dur >= 4) {
              let d2Sum = 0, d2Cnt = 0;
              for (let j = start + 1; j < end; j++) {
                d2Sum += Math.abs(cleaned[j + 1].lean - 2 * cleaned[j].lean + cleaned[j - 1].lean);
                d2Cnt++;
              }
              if (d2Cnt > 0) cSmooth = clamp(Math.round(100 - (d2Sum / d2Cnt) * 9.5), 25, 100);
            }
            const spdCls = ap.spd < 40 ? 'hairpin' : ap.spd < 65 ? 'tight' : ap.spd < 95 ? 'flowing' : 'fast';
            const leanCls = peak < 15 ? 'gentle' : peak < 25 ? 'moderate' : peak < 35 ? 'sport' : 'limit';
            curves.push({
              dir: sign < 0 ? 'L' : 'R',
              peakLean: +peak.toFixed(1),
              apexSpeed: +ap.spd.toFixed(1),
              entryBrakeG: +Math.abs(Math.min(0, entryBrake)).toFixed(2),
              exitAccelG: +Math.max(0, exitAccel).toFixed(2),
              trailBrake,
              smooth: cSmooth,
              spdCls,
              leanCls,
              lat: +ap.lat.toFixed(5),
              lon: +ap.lon.toFixed(5),
              elev: Math.round(ap.elev),
              rawIdx: apexIdx
            });
          }
        }
      } else i++;
    }

    leftLeans.sort((a, b) => a - b);
    rightLeans.sort((a, b) => a - b);
    const maxLeft = +percentile(leftLeans, 0.998).toFixed(1);
    const maxRight = +percentile(rightLeans, 0.998).toFixed(1);
    const p95Left = +percentile(leftLeans, 0.95).toFixed(1);
    const p95Right = +percentile(rightLeans, 0.95).toFixed(1);
    const distanceKm = +(meta.distanceKm || distM / 1000).toFixed(1);
    const durationMin = +(meta.durationMin || Math.max(1, (cleaned[n - 1].t - cleaned[0].t) / 60)).toFixed(1);
    const speedMaxKmh = +(meta.speedMaxKmh || Math.max(...cleaned.map((c) => c.spd))).toFixed(1);
    const speedAvgKmh = +(meta.speedAvgKmh || (distanceKm / Math.max(0.05, durationMin / 60))).toFixed(1);
    const curvesPer10Km = distanceKm >= 1 ? +((curves.length / distanceKm) * 10).toFixed(1) : 0;

    const target = 115;
    const keep = new Set();
    if (n <= target) { for (let k = 0; k < n; k++) keep.add(k); }
    else {
      const step = (n - 1) / (target - 1);
      for (let k = 0; k < target; k++) keep.add(Math.round(k * step));
      curves.slice().sort((a, b) => b.peakLean - a.peakLean).slice(0, 5).forEach((c) => keep.add(c.rawIdx));
    }
    const sortedKeep = [...keep].sort((a, b) => a - b);
    const track = sortedKeep.map((idx) => {
      const c = cleaned[idx];
      return [+c.lat.toFixed(5), +c.lon.toFixed(5), Math.round(c.elev), +c.spd.toFixed(1), +c.lean.toFixed(1), +c.accX.toFixed(2)];
    });

    const topCurves = curves
      .slice()
      .sort((a, b) => (b.peakLean + b.apexSpeed * 0.08) - (a.peakLean + a.apexSpeed * 0.08))
      .slice(0, 4)
      .map((tc) => {
        const tIdx = sortedKeep.reduce((best, val, k) => (Math.abs(val - tc.rawIdx) < Math.abs(sortedKeep[best] - tc.rawIdx) ? k : best), 0);
        const { rawIdx, ...rest } = tc;
        return { ...rest, trackIdx: tIdx };
      });

    const asymP95 = +(p95Left - p95Right).toFixed(1);
    const smoothnessScore = leanJerks.length
      ? Math.round(clamp(100 - (leanJerks.reduce((s, v) => s + v, 0) / leanJerks.length) * 8.5, 35, 99))
      : 75;
    const symComp = clamp(100 - Math.abs(asymP95) * 6.5, 40, 100);
    const curveAct = clamp(curvesPer10Km * 9, 20, 100);
    const flowScore = Math.round(clamp(smoothnessScore * 0.55 + symComp * 0.25 + curveAct * 0.20, 30, 99));

    const dt = new Date((meta.ts || Math.floor(Date.now() / 1000)) * 1000);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const country = meta.country || 'Import';
    const region = meta.region || 'Lokal importiert';
    const regionGroup = meta.regionGroup || classifyRegionGroup(country, region);

    return {
      id: meta.rideId ? String(meta.rideId) : ('imp-' + Date.now() + '-' + Math.floor(Math.random() * 999)),
      imported: true,
      source: meta.source || 'local',
      title: meta.title || 'Importierte Tour',
      date: `${yyyy}-${mm}-${dd}`,
      time: `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`,
      month: `${yyyy}-${mm}`,
      ts: Math.floor(dt.getTime() / 1000),
      country,
      region,
      regionGroup,
      rideType: classifyRideType(distanceKm, curvesPer10Km, elevGain, country),
      startPlace: meta.startPlace || '',
      endPlace: meta.endPlace || '',
      distanceKm,
      durationMin,
      elevGainM: Math.round(elevGain),
      elevMaxM: elevMax > -9000 ? Math.round(elevMax) : 0,
      speedMaxKmh,
      speedAvgKmh,
      straightOffset,
      maxLeft,
      maxRight,
      rawMaxLeft: +rawMaxLeft.toFixed(1),
      rawMaxRight: +rawMaxRight.toFixed(1),
      p95Left,
      p95Right,
      asymP95,
      avgCurveLean: curves.length ? +(curves.reduce((s, c) => s + c.peakLean, 0) / curves.length).toFixed(1) : 0,
      curveCount: curves.length,
      leftCount: curves.filter((c) => c.dir === 'L').length,
      rightCount: curves.filter((c) => c.dir === 'R').length,
      hairpinCount: curves.filter((c) => c.spdCls === 'hairpin').length,
      tightCount: curves.filter((c) => c.spdCls === 'tight').length,
      flowingCount: curves.filter((c) => c.spdCls === 'flowing').length,
      fastCount: curves.filter((c) => c.spdCls === 'fast').length,
      trailBrakeCount: curves.filter((c) => c.trailBrake).length,
      curvesPer10Km,
      smoothnessScore,
      flowScore,
      maxBrakeG: +Math.abs(maxBrakeG).toFixed(2),
      maxAccelG: +maxAccelG.toFixed(2),
      maxLatG: +maxLatG.toFixed(2),
      leanHist,
      topCurves,
      track
    };
  }

  function parseRideLinkJson(text, filename, source = 'local') {
    const raw = typeof text === 'string' ? JSON.parse(text) : text;
    const r = raw.ride || {};
    const s = r.summary || {};
    const pts = raw.data || [];
    if (!pts.length) throw new Error('RideLink JSON enthält kein data[] Telemetrie-Array.');
    const samples = pts.filter((p) => p.gpsLat != null && p.gpsLon != null).map((p) => ({
      t: Number(p.date || 0),
      lat: Number(p.gpsLat),
      lon: Number(p.gpsLon),
      elev: Number(p.gpsHeight || 0),
      spd: Number(p.gpsSpeed || 0) * 3.6,
      rawLean: p.gyroLeaningAngle != null ? Number(p.gyroLeaningAngle) : 0,
      accX: clamp(Number(p.accX || 0), -1.2, 1.2),
      hdg: Number(p.gpsTrueCourse || 0)
    }));

    // Fallback: if RideLink JSON has no accX sensor stream (all ~0), derive longitudinal G from GPS speed delta
    let maxAbsAcc = 0;
    for (let i = 0; i < samples.length; i++) maxAbsAcc = Math.max(maxAbsAcc, Math.abs(samples[i].accX));
    if (maxAbsAcc < 0.02 && samples.length > 2) {
      const derived = new Array(samples.length).fill(0);
      for (let i = 1; i < samples.length; i++) {
        const dv = (samples[i].spd - samples[i - 1].spd) / 3.6;
        const dt = samples[i].t > samples[i - 1].t ? (samples[i].t - samples[i - 1].t) : 1;
        if (dt > 0 && dt <= 10) {
          derived[i] = clamp(dv / (dt * 9.81), -0.85, 0.65);
        } else {
          const dm = haversineM(samples[i - 1].lat, samples[i - 1].lon, samples[i].lat, samples[i].lon);
          if (dm >= 3) {
            const v0 = samples[i - 1].spd / 3.6;
            const v1 = samples[i].spd / 3.6;
            derived[i] = clamp(((v1 * v1 - v0 * v0) / (2 * dm)) / 9.81, -0.85, 0.65);
          }
        }
      }
      for (let i = 1; i < samples.length - 1; i++) {
        samples[i].accX = +(0.25 * derived[i - 1] + 0.5 * derived[i] + 0.25 * derived[i + 1]).toFixed(3);
      }
    }

    const country = r.startLocation?.country || 'Deutschland';
    const region = r.startLocation?.region || 'Unbekannt';

    return buildRideFromSamples({
      rideId: r.id || null,
      source,
      hasGyro: true,
      title: r.title || (filename || 'RideLink Tour').replace(/\.json$/i, ''),
      ts: r.date || samples[0].t,
      country,
      region,
      regionGroup: classifyRegionGroup(country, region),
      startPlace: r.startLocation?.place || '',
      endPlace: r.endLocation?.place || '',
      distanceKm: s.distance ? Number(s.distance) / 1000 : 0,
      durationMin: s.duration ? Number(s.duration) / 60 : 0,
      speedMaxKmh: s.speedMax ? Number(s.speedMax) * 3.6 : 0,
      speedAvgKmh: s.speedAvg ? Number(s.speedAvg) * 3.6 : 0
    }, samples);
  }

  function parseGpx(text, filename, source = 'local') {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const trkpts = Array.from(doc.querySelectorAll('trkpt'));
    if (trkpts.length < 10) throw new Error('GPX enthält zu wenige Trackpunkte (< 10).');
    const title = doc.querySelector('trk > name')?.textContent?.trim() || filename.replace(/\.gpx$/i, '');

    const rawPts = trkpts.map((el, idx) => {
      const lat = parseFloat(el.getAttribute('lat'));
      const lon = parseFloat(el.getAttribute('lon'));
      const elev = parseFloat(el.querySelector('ele')?.textContent || '0') || 0;
      const timeStr = el.querySelector('time')?.textContent;
      const t = timeStr ? Math.floor(new Date(timeStr).getTime() / 1000) : Math.floor(Date.now() / 1000) + idx;
      return { lat, lon, elev, t };
    });

    const samples = rawPts.map((p, i) => {
      const prev = rawPts[Math.max(0, i - 1)];
      const next = rawPts[Math.min(rawPts.length - 1, i + 1)];
      const dt = Math.max(1, p.t - prev.t);
      const dm = haversineM(prev.lat, prev.lon, p.lat, p.lon);
      const spdMs = clamp(dm / dt, 0, 75);
      const hdg1 = bearingDeg(prev.lat, prev.lon, p.lat, p.lon);
      const hdg2 = bearingDeg(p.lat, p.lon, next.lat, next.lon);
      const dHdg = angleDiff(hdg2, hdg1);
      const omega = (dHdg * DEG) / Math.max(1, (next.t - prev.t) / 2);
      const leanDeg = clamp((Math.atan((spdMs * omega) / 9.81) / DEG), -46, 46);
      return {
        t: p.t,
        lat: p.lat,
        lon: p.lon,
        elev: p.elev,
        spd: spdMs * 3.6,
        rawLean: leanDeg,
        accX: 0,
        hdg: hdg2
      };
    });

    for (let i = 1; i < samples.length; i++) {
      const dv = (samples[i].spd - samples[i - 1].spd) / 3.6;
      const dt = Math.max(1, samples[i].t - samples[i - 1].t);
      samples[i].accX = clamp(dv / (dt * 9.81), -0.8, 0.6);
    }

    return buildRideFromSamples({
      source,
      hasGyro: false,
      title,
      ts: rawPts[0].t,
      country: 'GPX-Import',
      region: 'GPX-Track',
      regionGroup: 'Importiert'
    }, samples);
  }

  async function importFiles(fileList) {
    const results = [];
    for (const file of Array.from(fileList)) {
      try {
        const text = await file.text();
        let ride;
        if (file.name.toLowerCase().endsWith('.gpx') || text.trim().startsWith('<')) {
          ride = parseGpx(text, file.name, 'local');
        } else {
          ride = parseRideLinkJson(text, file.name, 'local');
        }
        results.push({ ok: true, filename: file.name, ride });
      } catch (err) {
        results.push({ ok: false, filename: file.name, error: err.message || 'Ungültige Datei' });
      }
    }
    return results;
  }

  function fetchJsonp(url, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const cbName = `__kurvenJsonpCb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const script = document.createElement('script');
      const cleanup = () => {
        clearTimeout(timer);
        delete window[cbName];
        if (script.parentNode) script.parentNode.removeChild(script);
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('JSONP Timeout'));
      }, timeoutMs);

      window[cbName] = (payload) => {
        cleanup();
        resolve(payload);
      };
      script.onerror = () => {
        cleanup();
        reject(new Error('JSONP Script-Fehler'));
      };

      const sep = url.includes('?') ? '&' : '?';
      script.src = `${url}${sep}callback=${encodeURIComponent(cbName)}`;
      document.head.appendChild(script);
    });
  }

  async function syncFromCloud(baseRides, options = {}) {
    const forceReparse = Boolean(options.forceReparse);
    try {
      const reqUrl = `${CLOUD_SYNC_URL}&t=${Date.now()}`;
      let data = null;
      try {
        const res = await fetch(reqUrl, { cache: 'no-store' });
        if (res.ok) data = await res.json();
      } catch (_) {
        data = await fetchJsonp(reqUrl);
      }
      if (!data || !data.ok || !Array.isArray(data.rides)) {
        return { ok: false, added: 0, totalCloud: 0, rides: loadImportedRides(), error: 'Ungültige Cloud-Antwort' };
      }

      const baseIds = new Set((baseRides || []).map((r) => String(r.id)));
      const currentImported = loadImportedRides().filter((r) => !baseIds.has(String(r.id)));
      const existingById = new Map(currentImported.map((r) => [String(r.id), r]));

      let added = 0;
      let updated = 0;
      for (const item of data.rides) {
        const rId = String(item.rideId || '');
        if (!rId || baseIds.has(rId) || !item.rawJson) continue;

        const existing = existingById.get(rId);
        // Re-parse if new, forced, or missing upgraded telemetry fields (source/smooth)
        const needsUpgrade = existing && (!existing.source || existing.source !== 'cloud');
        if (existing && !forceReparse && !needsUpgrade) continue;

        try {
          const parsedRide = parseRideLinkJson(item.rawJson, `ridelink-${rId}.json`, 'cloud');
          parsedRide.id = rId;
          if (existing) {
            const idx = currentImported.findIndex((r) => String(r.id) === rId);
            if (idx >= 0) currentImported[idx] = parsedRide;
            updated++;
          } else {
            currentImported.unshift(parsedRide);
            added++;
          }
          existingById.set(rId, parsedRide);
        } catch (parseErr) {
          console.warn('Cloud-Tour konnte nicht geparst werden:', rId, parseErr);
        }
      }

      if (added > 0 || updated > 0) {
        saveImportedRides(currentImported);
      }

      const cloudCount = currentImported.filter((r) => r.source === 'cloud').length;
      const syncMeta = {
        lastSyncTs: Date.now(),
        cloudTotalRemote: data.rides.length,
        cloudSyncedCount: cloudCount,
        ok: true
      };
      saveSyncMeta(syncMeta);

      return {
        ok: true,
        added,
        updated,
        totalCloud: data.rides.length,
        cloudSyncedCount: cloudCount,
        rides: currentImported,
        meta: syncMeta
      };
    } catch (err) {
      console.warn('Kurvenchronik Cloud-Sync nicht erreichbar:', err);
      return {
        ok: false,
        added: 0,
        updated: 0,
        totalCloud: 0,
        rides: loadImportedRides(),
        error: err.message || 'Netzwerkfehler'
      };
    }
  }

  return {
    loadImportedRides,
    saveImportedRides,
    loadSyncMeta,
    importFiles,
    parseRideLinkJson,
    parseGpx,
    syncFromCloud
  };
})();
