#!/usr/bin/env python3
"""
Builds compact, rich motorcycle curve & telemetry dataset for Kurvenchronik
from RideLink-2026 JSON exports.
"""
import datetime
import glob
import json
import math
import os
import statistics
from pathlib import Path

SOURCE_DIR = Path("/Users/johannes/Documents/Kurvenchronik/RideLink-2026")
OUTPUT_FILE = Path("/Users/johannes/Documents/Freizeit-Dashboard/kurvenchronik/data/kurven-dataset.json")

HIST_EDGES = list(range(-45, 50, 5))  # 18 bins: [-45,-40), ..., [40,45]
GG_SIZE = 21  # -1.0 to +1.0 G in 0.1 G steps (21x21)
SL_SPEED_BINS = 16  # 10..170 km/h (step 10)
SL_LEAN_BINS = 16   # 0..48 deg (step 3)


def clamp(v, lo, hi):
    return max(lo, min(hi, v))


def angle_diff(a, b):
    return ((a - b + 180.0) % 360.0) - 180.0


def classify_region_group(country, region):
    if country == "Sverige":
        return "Schweden"
    if country in ("Österreich", "Italia") or "Tirol" in (region or "") or "Südtirol" in (region or ""):
        return "Alpen (Tirol & Südtirol)"
    if region == "Bayern":
        return "Bayern"
    return "Deutschland (Nord & Mitte)"


def classify_ride_type(distance_km, curves_per_10km, elev_gain_m, country, region):
    if country in ("Österreich", "Italia") or elev_gain_m >= 950:
        return "Alpen & Pässe"
    if curves_per_10km >= 5.5:
        return "Kurvenjagd"
    if distance_km >= 130:
        return "Langstrecke"
    return "Hausrunde"


def percentile(sorted_vals, p):
    if not sorted_vals:
        return 0.0
    idx = clamp(int(round((len(sorted_vals) - 1) * p)), 0, len(sorted_vals) - 1)
    return sorted_vals[idx]


def process_ride(fp):
    with open(fp, "r", encoding="utf-8") as f:
        raw = json.load(f)

    ride = raw.get("ride") or {}
    summary = ride.get("summary") or {}
    pts = raw.get("data") or []
    if not pts:
        return None

    # 1. Estimate per-ride straight-line gyro lean offset
    straight_leans = []
    for i in range(1, len(pts)):
        p = pts[i]
        prev = pts[i - 1]
        spd = p.get("gpsSpeed") or 0.0
        lean = p.get("gyroLeaningAngle")
        if lean is None or spd < 9.0 or abs(lean) > 25.0:
            continue
        dh = abs(angle_diff(p.get("gpsTrueCourse") or 0.0, prev.get("gpsTrueCourse") or 0.0))
        if dh < 1.5:
            straight_leans.append(float(lean))

    straight_offset = round(statistics.median(straight_leans), 2) if len(straight_leans) >= 15 else -3.4

    # 2. Clean moving samples & smooth lean slightly
    cleaned = []
    prev_lean = None
    elev_gain = 0.0
    elev_max = -9999.0
    elev_min = 9999.0
    last_elev = None

    for p in pts:
        lat = p.get("gpsLat")
        lon = p.get("gpsLon")
        if lat is None or lon is None:
            continue
        spd_ms = float(p.get("gpsSpeed") or 0.0)
        spd_kmh = spd_ms * 3.6
        elev = float(p.get("gpsHeight") or 0.0)
        raw_lean = p.get("gyroLeaningAngle")
        acc_x = float(p.get("accX") or 0.0)
        acc_y = float(p.get("accY") or 0.0)
        heading = float(p.get("gpsTrueCourse") or 0.0)
        ts = int(p.get("date") or 0)

        if elev > 0:
            if elev > elev_max:
                elev_max = elev
            if elev < elev_min:
                elev_min = elev
            if last_elev is not None:
                de = elev - last_elev
                if 2.0 <= de <= 45.0:
                    elev_gain += de
                    last_elev = elev
                elif de <= -2.0:
                    last_elev = elev
            else:
                last_elev = elev

        if raw_lean is None:
            raw_lean = straight_offset
        else:
            raw_lean = float(raw_lean)

        # Reject stationary side-stand leans & single-sample spikes
        if spd_kmh < 12.0:
            cal_lean = 0.0
            valid_lean = False
        else:
            cal_lean = raw_lean - straight_offset
            if abs(cal_lean) > 54.0 or (prev_lean is not None and abs(cal_lean - prev_lean) > 26.0):
                cal_lean = prev_lean if prev_lean is not None else 0.0
                valid_lean = False
            else:
                valid_lean = True
                prev_lean = cal_lean

        cleaned.append({
            "t": ts,
            "lat": lat,
            "lon": lon,
            "elev": elev,
            "spd": spd_kmh,
            "lean": cal_lean,
            "rawLean": raw_lean if spd_kmh >= 12.0 else 0.0,
            "valid": valid_lean,
            "accX": clamp(acc_x, -1.2, 1.2),
            "accY": clamp(acc_y, -1.2, 1.2),
            "hdg": heading,
        })

    n = len(cleaned)
    if n < 10:
        return None

    # 3-point smoothed lean for robust curve segmentation
    smooth_lean = [0.0] * n
    for i in range(n):
        if not cleaned[i]["valid"]:
            smooth_lean[i] = 0.0
            continue
        vals = [cleaned[j]["lean"] for j in range(max(0, i - 1), min(n, i + 2)) if cleaned[j]["valid"]]
        smooth_lean[i] = sum(vals) / len(vals) if vals else 0.0

    # 3. Histograms, G-G grid, Speed-Lean grid, Left/Right stats
    lean_hist = [0] * (len(HIST_EDGES) - 1)
    gg_grid = [[0] * GG_SIZE for _ in range(GG_SIZE)]
    sl_grid = [[0] * SL_LEAN_BINS for _ in range(SL_SPEED_BINS)]

    left_leans = []
    right_leans = []
    raw_left_max = 0.0
    raw_right_max = 0.0
    max_brake_g = 0.0
    max_accel_g = 0.0
    max_lat_g = 0.0
    lean_jerks = []

    for i, c in enumerate(cleaned):
        if not c["valid"] or c["spd"] < 15.0:
            continue
        ln = c["lean"]
        rl = c["rawLean"]
        if rl < 0 and abs(rl) < 55:
            raw_left_max = max(raw_left_max, abs(rl))
        elif rl > 0 and rl < 55:
            raw_right_max = max(raw_right_max, rl)

        if ln < -2.0:
            left_leans.append(abs(ln))
        elif ln > 2.0:
            right_leans.append(ln)

        # Lean histogram
        b = int((ln + 45.0) // 5.0)
        b = clamp(b, 0, len(lean_hist) - 1)
        lean_hist[b] += 1

        # G-G Kamm's circle: latG from calibrated lean angle (tan(theta))
        lat_g = math.tan(math.radians(clamp(ln, -48.0, 48.0)))
        lon_g = c["accX"]
        max_brake_g = min(max_brake_g, lon_g)
        max_accel_g = max(max_accel_g, lon_g)
        max_lat_g = max(max_lat_g, abs(lat_g))

        gx = clamp(int(round((lat_g + 1.0) * 10.0)), 0, GG_SIZE - 1)
        gy = clamp(int(round((lon_g + 1.0) * 10.0)), 0, GG_SIZE - 1)
        gg_grid[gy][gx] += 1

        # Speed vs Lean
        sb = clamp(int((c["spd"] - 10.0) // 10.0), 0, SL_SPEED_BINS - 1)
        lb = clamp(int(abs(ln) // 3.0), 0, SL_LEAN_BINS - 1)
        sl_grid[sb][lb] += 1

        # Lean smoothness (2nd difference during cornering)
        if 1 <= i < n - 1 and abs(ln) >= 10.0 and cleaned[i - 1]["valid"] and cleaned[i + 1]["valid"]:
            d2 = abs(cleaned[i + 1]["lean"] - 2.0 * ln + cleaned[i - 1]["lean"])
            lean_jerks.append(d2)

    left_leans.sort()
    right_leans.sort()
    max_left = round(percentile(left_leans, 0.998), 1) if left_leans else 0.0
    max_right = round(percentile(right_leans, 0.998), 1) if right_leans else 0.0
    p95_left = round(percentile(left_leans, 0.95), 1) if left_leans else 0.0
    p95_right = round(percentile(right_leans, 0.95), 1) if right_leans else 0.0

    # 4. Curve Segmentation
    curves = []
    i = 0
    while i < n:
        if cleaned[i]["valid"] and cleaned[i]["spd"] >= 15.0 and abs(smooth_lean[i]) >= 8.0:
            sign = -1 if smooth_lean[i] < 0 else 1
            start = i
            while i < n and cleaned[i]["valid"] and cleaned[i]["spd"] >= 12.0 and (smooth_lean[i] * sign) >= 4.5:
                i += 1
            end = i - 1
            dur = end - start + 1
            if dur >= 2:
                # Find apex (peak calibrated lean in same direction)
                apex_idx = start
                peak_lean = 0.0
                for j in range(start, end + 1):
                    val = cleaned[j]["lean"] * sign
                    if val > peak_lean:
                        peak_lean = val
                        apex_idx = j
                if peak_lean >= 10.0:
                    apex_pt = cleaned[apex_idx]
                    apex_spd = apex_pt["spd"]
                    # Entry brake & exit accel
                    entry_slice = cleaned[max(0, start - 2): apex_idx + 1]
                    exit_slice = cleaned[apex_idx: min(n, end + 3)]
                    entry_brake = min((x["accX"] for x in entry_slice), default=0.0)
                    exit_accel = max((x["accX"] for x in exit_slice), default=0.0)
                    trail_brake = any(
                        (x["accX"] <= -0.15 and abs(x["lean"]) >= 11.0)
                        for x in entry_slice
                    )

                    # Curve smoothness
                    if dur >= 4:
                        d2s = [
                            abs(cleaned[j + 1]["lean"] - 2 * cleaned[j]["lean"] + cleaned[j - 1]["lean"])
                            for j in range(start + 1, end)
                        ]
                        avg_d2 = sum(d2s) / len(d2s)
                        c_smooth = clamp(round(100.0 - avg_d2 * 9.5), 25, 100)
                    else:
                        c_smooth = 78

                    if apex_spd < 40:
                        spd_cls = "hairpin"
                    elif apex_spd < 65:
                        spd_cls = "tight"
                    elif apex_spd < 95:
                        spd_cls = "flowing"
                    else:
                        spd_cls = "fast"

                    if peak_lean < 15:
                        lean_cls = "gentle"
                    elif peak_lean < 25:
                        lean_cls = "moderate"
                    elif peak_lean < 35:
                        lean_cls = "sport"
                    else:
                        lean_cls = "limit"

                    curves.append({
                        "dir": "L" if sign < 0 else "R",
                        "peakLean": round(peak_lean, 1),
                        "apexSpeed": round(apex_spd, 1),
                        "entryBrakeG": round(abs(min(0.0, entry_brake)), 2),
                        "exitAccelG": round(max(0.0, exit_accel), 2),
                        "trailBrake": trail_brake,
                        "dur": dur,
                        "smooth": c_smooth,
                        "spdCls": spd_cls,
                        "leanCls": lean_cls,
                        "lat": round(apex_pt["lat"], 5),
                        "lon": round(apex_pt["lon"], 5),
                        "elev": round(apex_pt["elev"]),
                        "rawIdx": apex_idx,
                    })
        else:
            i += 1

    # 5. Aggregate curve metrics for ride
    distance_km = round((summary.get("distance") or 0.0) / 1000.0, 1)
    duration_min = round((summary.get("duration") or 0.0) / 60.0, 1)
    speed_max_kmh = round(float(summary.get("speedMax") or 0.0) * 3.6, 1)
    speed_avg_kmh = round(float(summary.get("speedAvg") or 0.0) * 3.6, 1)

    curve_count = len(curves)
    left_count = sum(1 for c in curves if c["dir"] == "L")
    right_count = curve_count - left_count
    hairpin_count = sum(1 for c in curves if c["spdCls"] == "hairpin")
    tight_count = sum(1 for c in curves if c["spdCls"] == "tight")
    flowing_count = sum(1 for c in curves if c["spdCls"] == "flowing")
    fast_count = sum(1 for c in curves if c["spdCls"] == "fast")
    trail_brake_count = sum(1 for c in curves if c["trailBrake"])

    curves_per_10km = round((curve_count / distance_km) * 10.0, 1) if distance_km >= 1.0 else 0.0
    avg_curve_lean = round(sum(c["peakLean"] for c in curves) / curve_count, 1) if curve_count else 0.0

    # Smoothness & Flow score (0-100)
    if lean_jerks:
        avg_jerk = sum(lean_jerks) / len(lean_jerks)
        smoothness_score = int(clamp(round(100.0 - avg_jerk * 8.5), 35, 99))
    else:
        smoothness_score = 75

    asym_p95 = round(p95_left - p95_right, 1)
    sym_component = clamp(100.0 - abs(asym_p95) * 6.5, 40.0, 100.0)
    curve_activity = clamp(curves_per_10km * 9.0, 20.0, 100.0)
    flow_score = int(clamp(round(smoothness_score * 0.55 + sym_component * 0.25 + curve_activity * 0.20), 30, 99))

    # 6. Downsample track (~110 points) while preserving key apexes
    target_pts = 115
    keep_indices = set()
    if n <= target_pts:
        keep_indices = set(range(n))
    else:
        step = (n - 1) / float(target_pts - 1)
        for k in range(target_pts):
            keep_indices.add(int(round(k * step)))
        # Ensure top 5 curves' apexes are in the track
        top_c_sorted = sorted(curves, key=lambda x: x["peakLean"], reverse=True)[:5]
        for tc in top_c_sorted:
            keep_indices.add(tc["rawIdx"])

    sorted_keep = sorted(keep_indices)
    idx_map = {raw_i: new_i for new_i, raw_i in enumerate(sorted_keep)}

    track = []
    for raw_i in sorted_keep:
        c = cleaned[raw_i]
        track.append([
            round(c["lat"], 5),
            round(c["lon"], 5),
            round(c["elev"]),
            round(c["spd"], 1),
            round(c["lean"], 1),
            round(c["accX"], 2),
        ])

    # Top 4 signature curves for this ride
    top_curves = sorted(curves, key=lambda x: x["peakLean"] + (x["apexSpeed"] * 0.08), reverse=True)[:4]
    top_curves_out = []
    for tc in top_curves:
        # Find nearest track index
        t_idx = idx_map.get(tc["rawIdx"])
        if t_idx is None:
            t_idx = min(range(len(sorted_keep)), key=lambda k: abs(sorted_keep[k] - tc["rawIdx"]))
        top_curves_out.append({
            "dir": tc["dir"],
            "peakLean": tc["peakLean"],
            "apexSpeed": tc["apexSpeed"],
            "entryBrakeG": tc["entryBrakeG"],
            "exitAccelG": tc["exitAccelG"],
            "trailBrake": tc["trailBrake"],
            "smooth": tc["smooth"],
            "spdCls": tc["spdCls"],
            "leanCls": tc["leanCls"],
            "lat": tc["lat"],
            "lon": tc["lon"],
            "elev": tc["elev"],
            "trackIdx": t_idx,
        })

    ts_date = ride.get("date") or cleaned[0]["t"]
    dt = datetime.datetime.fromtimestamp(ts_date)
    start_loc = ride.get("startLocation") or {}
    end_loc = ride.get("endLocation") or {}
    country = start_loc.get("country") or "Unbekannt"
    region = start_loc.get("region") or "Unbekannt"
    region_group = classify_region_group(country, region)
    ride_type = classify_ride_type(distance_km, curves_per_10km, elev_gain, country, region)

    return {
        "id": ride.get("id") or os.path.basename(fp),
        "title": ride.get("title") or os.path.basename(fp),
        "date": dt.strftime("%Y-%m-%d"),
        "time": dt.strftime("%H:%M"),
        "month": dt.strftime("%Y-%m"),
        "ts": ts_date,
        "country": country,
        "region": region,
        "regionGroup": region_group,
        "rideType": ride_type,
        "startPlace": start_loc.get("place") or "",
        "endPlace": end_loc.get("place") or "",
        "distanceKm": distance_km,
        "durationMin": duration_min,
        "elevGainM": int(round(elev_gain)),
        "elevMaxM": int(round(elev_max)) if elev_max > -9000 else 0,
        "speedMaxKmh": speed_max_kmh,
        "speedAvgKmh": speed_avg_kmh,
        "straightOffset": straight_offset,
        "maxLeft": max_left,
        "maxRight": max_right,
        "rawMaxLeft": round(raw_left_max, 1),
        "rawMaxRight": round(raw_right_max, 1),
        "p95Left": p95_left,
        "p95Right": p95_right,
        "asymP95": asym_p95,
        "avgCurveLean": avg_curve_lean,
        "curveCount": curve_count,
        "leftCount": left_count,
        "rightCount": right_count,
        "hairpinCount": hairpin_count,
        "tightCount": tight_count,
        "flowingCount": flowing_count,
        "fastCount": fast_count,
        "trailBrakeCount": trail_brake_count,
        "curvesPer10Km": curves_per_10km,
        "smoothnessScore": smoothness_score,
        "flowScore": flow_score,
        "maxBrakeG": round(abs(max_brake_g), 2),
        "maxAccelG": round(max_accel_g, 2),
        "maxLatG": round(max_lat_g, 2),
        "leanHist": lean_hist,
        "topCurves": top_curves_out,
        "track": track,
        "_gg": gg_grid,
        "_sl": sl_grid,
    }


def main():
    files = sorted(glob.glob(str(SOURCE_DIR / "*.json")))
    print(f"Processing {len(files)} RideLink files from {SOURCE_DIR} ...")

    rides = []
    global_gg = [[0] * GG_SIZE for _ in range(GG_SIZE)]
    global_sl = [[0] * SL_LEAN_BINS for _ in range(SL_SPEED_BINS)]
    all_sig_curves = []

    for fp in files:
        r = process_ride(fp)
        if not r:
            continue
        gg = r.pop("_gg")
        sl = r.pop("_sl")
        for y in range(GG_SIZE):
            for x in range(GG_SIZE):
                global_gg[y][x] += gg[y][x]
        for s in range(SL_SPEED_BINS):
            for l in range(SL_LEAN_BINS):
                global_sl[s][l] += sl[s][l]

        for tc in r["topCurves"]:
            all_sig_curves.append({
                **tc,
                "rideId": r["id"],
                "rideTitle": r["title"],
                "date": r["date"],
                "regionGroup": r["regionGroup"],
            })
        rides.append(r)

    rides.sort(key=lambda x: x["ts"], reverse=True)
    all_sig_curves.sort(key=lambda x: x["peakLean"] + x["apexSpeed"] * 0.06, reverse=True)
    signature_curves = all_sig_curves[:30]

    offsets = [r["straightOffset"] for r in rides]
    median_offset = round(statistics.median(offsets), 2) if offsets else -3.4

    dataset = {
        "meta": {
            "generatedAt": datetime.datetime.now().strftime("%Y-%m-%d %H:%M"),
            "source": "RideLink 2026 Export",
            "rideCount": len(rides),
            "medianStraightOffset": median_offset,
            "histEdges": HIST_EDGES,
            "ggSize": GG_SIZE,
            "slSpeedBins": SL_SPEED_BINS,
            "slLeanBins": SL_LEAN_BINS,
        },
        "globalGG": global_gg,
        "globalSpeedLean": global_sl,
        "signatureCurves": signature_curves,
        "rides": rides,
    }

    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
        json.dump(dataset, f, ensure_ascii=False, separators=(",", ":"))

    size_kb = OUTPUT_FILE.stat().st_size / 1024.0
    total_km = sum(r["distanceKm"] for r in rides)
    total_curves = sum(r["curveCount"] for r in rides)
    total_left = sum(r["leftCount"] for r in rides)
    total_right = sum(r["rightCount"] for r in rides)
    print(f"Done! Wrote {OUTPUT_FILE} ({size_kb:.1f} KB)")
    print(f"  Rides: {len(rides)} | Total km: {total_km:.1f} | Curves: {total_curves} (L:{total_left} / R:{total_right})")
    print(f"  Median straight-line sensor offset: {median_offset}°")
    print(f"  Top curve: {signature_curves[0]['rideTitle']} ({signature_curves[0]['dir']} {signature_curves[0]['peakLean']}° @ {signature_curves[0]['apexSpeed']} km/h)")


if __name__ == "__main__":
    main()
