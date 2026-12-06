/* ==========================================================================
   Kurvenchronik · Client-Side RideLink JSON & GPX Importer + Cloud-Sync
   Parses RideLink .json (full gyro/acc telemetry) AND .gpx (physics lean!)
   ========================================================================== */

window.KurvenImport = (() => {
  const IMPORT_KEY = 'kurvenchronik_imported_rides_v1';
  const CLOUD_SYNC_URL = "https://script.google.com/macros/s/AKfycbyy7tpNK1lErlgQfKZr4NZSxN8WfpLfLBeLKdbkBL40LqCXMOrl83r1tgZZxWiVwoWPWA/exec?token=KC-QcYAktLGcnft8AN6bnxlKa8r3YcK&action=get_rides";
  const DEG = Math.PI / 180;

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function angleDiff(a, b) { return ((a - b + 180) % 360 + 360) % 360 - 180; }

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

      if (valid && p.spd >= 15) {
        if (p.rawLean < 0 && Math.abs(p.rawLean) < 55) rawMaxLeft = Math.max(rawMaxLeft, Math.abs(p.rawLean));
        if (p.rawLean > 0 && p.rawLean < 55) rawMaxRight = Math.max(rawMaxRight, p.rawLean);
        if (calLean < -2) leftLeans.push(Math.abs(calLean));
        else if (calLean > 2) rightLeans.push(calLean);

        const bin = clamp(Math.floor((calLean + 45) / 5), 0, 17);
        leanHist[bin]++;
        const latG = Math.tan(clamp(calLean, -48, 48) * DEG);
        maxBrakeG = Math.min(maxBrakeG, p.accX);
        maxAccelG = Math.max(maxAccelG, p.accX);
        maxLatG = Math.max(maxLatG, Math.abs(latG));
      }
    }

    const n = cleaned.length;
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
        if (end - start + 1 >= 2) {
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
            const spdCls = ap.spd < 40 ? 'hairpin' : ap.spd < 65 ? 'tight' : ap.spd < 95 ? 'flowing' : 'fast';
            curves.push({
              dir: sign < 0 ? 'L' : 'R',
              peakLean: +peak.toFixed(1),
              apexSpeed: +ap.spd.toFixed(1),
              entryBrakeG: +Math.abs(Math.min(0, entryBrake)).toFixed(2),
              exitAccelG: +Math.max(0, exitAccel).toFixed(2),
              trailBrake,
              spdCls,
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
      curves.slice().sort((a, b) => b.peakLean - a.peakLean).slice(0, 4).forEach((c) => keep.add(c.rawIdx));
    }
    const sortedKeep = [...keep].sort((a, b) => a - b);
    const track = sortedKeep.map((idx) => {
      const c = cleaned[idx];
      return [+c.lat.toFixed(5), +c.lon.toFixed(5), Math.round(c.elev), +c.spd.toFixed(1), +c.lean.toFixed(1), +c.accX.toFixed(2)];
    });

    const topCurves = curves.slice().sort((a, b) => b.peakLean - a.peakLean).slice(0, 4).map((tc) => {
      const tIdx = sortedKeep.reduce((best, val, k) => (Math.abs(val - tc.rawIdx) < Math.abs(sortedKeep[best] - tc.rawIdx) ? k : best), 0);
      return { ...tc, trackIdx: tIdx };
    });

    const asymP95 = +(p95Left - p95Right).toFixed(1);
    const smoothnessScore = 82;
    const flowScore = Math.round(clamp(smoothnessScore * 0.55 + clamp(100 - Math.abs(asymP95) * 6.5, 45, 100) * 0.25 + clamp(curvesPer10Km * 9, 25, 100) * 0.2, 40, 98));

    const dt = new Date((meta.ts || Math.floor(Date.now() / 1000)) * 1000);
    const yyyy = dt.getFullYear();
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');

    return {
      id: meta.rideId ? String(meta.rideId) : ('imp-' + Date.now() + '-' + Math.floor(Math.random() * 999)),
      imported: true,
      title: meta.title || 'Importierte Tour',
      date: `${yyyy}-${mm}-${dd}`,
      time: `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`,
      month: `${yyyy}-${mm}`,
      ts: Math.floor(dt.getTime() / 1000),
      country: meta.country || 'Import',
      region: meta.region || 'Lokal importiert',
      regionGroup: meta.regionGroup || 'Importiert',
      rideType: elevGain >= 950 ? 'Alpen & Pässe' : curvesPer10Km >= 5.5 ? 'Kurvenjagd' : distanceKm >= 130 ? 'Langstrecke' : 'Hausrunde',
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

  function parseRideLinkJson(text, filename) {
    const raw = JSON.parse(text);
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

    return buildRideFromSamples({
      rideId: r.id || null,
      hasGyro: true,
      title: r.title || filename.replace(/\.json$/i, ''),
      ts: r.date || samples[0].t,
      country: r.startLocation?.country || 'Import',
      region: r.startLocation?.region || 'Lokal importiert',
      regionGroup: r.startLocation?.country === 'Sverige' ? 'Schweden' : r.startLocation?.region === 'Bayern' ? 'Bayern' : 'Importiert',
      startPlace: r.startLocation?.place || '',
      endPlace: r.endLocation?.place || '',
      distanceKm: s.distance ? s.distance / 1000 : 0,
      durationMin: s.duration ? s.duration / 60 : 0,
      speedMaxKmh: s.speedMax ? Number(s.speedMax) * 3.6 : 0,
      speedAvgKmh: s.speedAvg ? Number(s.speedAvg) * 3.6 : 0
    }, samples);
  }

  function parseGpx(text, filename) {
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
          ride = parseGpx(text, file.name);
        } else {
          ride = parseRideLinkJson(text, file.name);
        }
        results.push({ ok: true, filename: file.name, ride });
      } catch (err) {
        results.push({ ok: false, filename: file.name, error: err.message || 'Ungültige Datei' });
      }
    }
    return results;
  }

  function fetchJsonp(url, timeoutMs = 12000) {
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

  function fetchJsonp(url, timeoutMs = 12000) {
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

  async function syncFromCloud(baseRides) {
    try {
      const reqUrl = `${CLOUD_SYNC_URL}&t=${Date.now()}`;
      let data = null;
      try {
        const res = await fetch(reqUrl);
        if (res.ok) data = await res.json();
      } catch (_) {
        data = await fetchJsonp(reqUrl);
      }
      if (!data || !data.ok || !Array.isArray(data.rides)) {
        return { added: 0, rides: loadImportedRides() };
      }

      const currentImported = loadImportedRides();
      const knownIds = new Set([
        ...(baseRides || []).map((r) => String(r.id)),
        ...currentImported.map((r) => String(r.id))
      ]);

      let added = 0;
      for (const item of data.rides) {
        const rId = String(item.rideId || '');
        if (!rId || knownIds.has(rId) || !item.rawJson) continue;
        try {
          const parsedRide = parseRideLinkJson(item.rawJson, `ridelink-${rId}.json`);
          parsedRide.id = rId;
          currentImported.unshift(parsedRide);
          knownIds.add(rId);
          added++;
        } catch (parseErr) {
          console.warn('Cloud-Tour konnte nicht geparst werden:', rId, parseErr);
        }
      }

      if (added > 0) {
        saveImportedRides(currentImported);
      }
      return { added, rides: currentImported };
    } catch (err) {
      console.warn('Kurvenchronik Cloud-Sync nicht erreichbar:', err);
      return { added: 0, rides: loadImportedRides() };
    }
  }

  return { loadImportedRides, saveImportedRides, importFiles, syncFromCloud };
})();
