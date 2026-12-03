// DINO-029 — Tính chỉ số chạy bộ (quãng đường, moving time, pace, HR, elev gain, split từng km)

const R_EARTH = 6371000;
const toRad = (deg) => (deg * Math.PI) / 180;

export function haversineM(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((v) => !Number.isFinite(v))) return 0;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

export function vnDateFromIso(iso) {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);
}

/**
 * Nhận danh sách điểm trackpoint và/hoặc session summary từ parser GPX/TCX/FIT.
 * Trả về số liệu tổng hợp sạch + splits (TUYỆT ĐỐI không giữ tọa độ GPS).
 */
export function computeRunMetrics(rawPoints = [], summary = null) {
  const pts = [...(rawPoints || [])]
    .filter((p) => p && (Number.isFinite(p.lat) || Number.isFinite(p.distM) || Number.isFinite(p.timeMs)))
    .sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0));

  const validFileDist = pts.some((p) => Number.isFinite(p.distM) && p.distM > 0);
  const hasGps = pts.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)).length >= 2;

  if (!validFileDist && !hasGps && !(summary?.distanceM > 0)) {
    throw new Error('File không có dữ liệu tọa độ GPS hoặc quãng đường hợp lệ.');
  }

  // Tính chuỗi quãng đường tích lũy (ưu tiên distance của file; thiếu thì Haversine)
  const cum = new Array(pts.length).fill(0);
  let lastValidDist = 0;
  let prevGps = null;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (validFileDist && Number.isFinite(p.distM) && p.distM >= lastValidDist) {
      lastValidDist = p.distM;
      cum[i] = lastValidDist;
    } else if (i > 0 && prevGps && Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
      lastValidDist += haversineM(prevGps.lat, prevGps.lon, p.lat, p.lon);
      cum[i] = lastValidDist;
    } else {
      cum[i] = i > 0 ? cum[i - 1] : 0;
    }
    if (Number.isFinite(p.lat) && Number.isFinite(p.lon)) prevGps = p;
  }

  let totalDistM = pts.length ? cum[pts.length - 1] : 0;
  if (!(totalDistM > 0) && summary?.distanceM > 0) totalDistM = Number(summary.distanceM);

  if (!(totalDistM > 0)) {
    throw new Error('Quãng đường trong file bằng 0 — không thể nhập buổi chạy.');
  }

  // Moving time vs Elapsed time: bỏ đoạn dừng (> 10s với tốc độ < 0.5 m/s)
  let elapsedS = 0;
  let movingS = 0;
  let elevGainM = 0;
  let lastEle = null;
  let hrSum = 0;
  let hrCnt = 0;
  let maxHr = Number.isFinite(summary?.maxHr) && summary.maxHr > 0 ? Math.round(summary.maxHr) : 0;

  // Xây splits theo từng mốc 1000 m
  const splits = [];
  let splitStartKm = 1;
  let splitTargetM = 1000;
  let splitStartDist = 0;
  let splitMovS = 0;
  let splitHrSum = 0;
  let splitHrCnt = 0;

  const flushSplit = (endDistM) => {
    const dist = endDistM - splitStartDist;
    if (dist < 1) return;
    const labelKm = dist >= 995 ? splitStartKm : Number(((splitStartDist + dist) / 1000).toFixed(2));
    const paceSec = dist > 0 && splitMovS > 0 ? Math.round((splitMovS / dist) * 1000) : null;
    splits.push({
      km: labelKm,
      dist_m: Math.round(dist),
      moving_s: Math.round(splitMovS),
      pace_sec: paceSec,
      avg_hr: splitHrCnt ? Math.round(splitHrSum / splitHrCnt) : null,
    });
    splitStartKm += 1;
    splitStartDist = endDistM;
    splitTargetM = splitStartDist + 1000;
    splitMovS = 0;
    splitHrSum = 0;
    splitHrCnt = 0;
  };

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (Number.isFinite(p.hr) && p.hr >= 30 && p.hr <= 240) {
      hrSum += p.hr;
      hrCnt += 1;
      if (p.hr > maxHr) maxHr = Math.round(p.hr);
    }
    if (Number.isFinite(p.ele) && p.ele > -500 && p.ele < 9000) {
      if (lastEle !== null) {
        const diff = p.ele - lastEle;
        if (diff > 0.3) elevGainM += diff;
      }
      lastEle = p.ele;
    }

    if (i > 0) {
      const prev = pts[i - 1];
      const dt = (Number.isFinite(p.timeMs) && Number.isFinite(prev.timeMs)) ? (p.timeMs - prev.timeMs) / 1000 : 0;
      const ds = Math.max(0, cum[i] - cum[i - 1]);
      if (dt > 0) {
        elapsedS += dt;
        const spd = Number.isFinite(p.speedMps) ? p.speedMps : (ds / dt);
        const isStopped = dt > 10 && spd < 0.5;
        if (!isStopped) {
          movingS += dt;
          // Phân bổ thời gian di chuyển qua các ranh giới 1000m
          let curD = cum[i - 1];
          const endD = cum[i];
          if (ds > 0) {
            while (endD >= splitTargetM) {
              const frac = (splitTargetM - curD) / Math.max(0.001, endD - cum[i - 1]);
              const chunkT = dt * Math.max(0, Math.min(1, frac));
              splitMovS += chunkT;
              if (Number.isFinite(p.hr) && p.hr >= 30) { splitHrSum += p.hr; splitHrCnt += 1; }
              flushSplit(splitTargetM);
              curD = splitTargetM;
            }
            const remFrac = (endD - curD) / Math.max(0.001, endD - cum[i - 1]);
            splitMovS += dt * Math.max(0, Math.min(1, remFrac));
          } else {
            splitMovS += dt;
          }
          if (Number.isFinite(p.hr) && p.hr >= 30) { splitHrSum += p.hr; splitHrCnt += 1; }
        }
      } else {
        while (cum[i] >= splitTargetM) flushSplit(splitTargetM);
      }
    }
  }

  if (totalDistM - splitStartDist >= 50) {
    flushSplit(totalDistM);
  }

  if (!(elapsedS > 0) && summary?.elapsedS > 0) elapsedS = Number(summary.elapsedS);
  if (!(movingS > 0)) movingS = Number(summary?.movingS || elapsedS || 0);
  if (!(elevGainM > 0) && summary?.elevGainM > 0) elevGainM = Number(summary.elevGainM);

  const avgHr = hrCnt ? Math.round(hrSum / hrCnt) : (Number.isFinite(summary?.avgHr) && summary.avgHr > 0 ? Math.round(summary.avgHr) : null);
  const firstTimeMs = pts.find((p) => Number.isFinite(p.timeMs))?.timeMs ?? summary?.startedAtMs ?? null;
  const startedAt = Number.isFinite(firstTimeMs) ? new Date(firstTimeMs).toISOString() : new Date().toISOString();
  const avgPaceSec = totalDistM > 0 && movingS > 0 ? Math.round((movingS / totalDistM) * 1000) : null;

  return {
    startedAt,
    vnDate: vnDateFromIso(startedAt),
    distanceM: Math.round(totalDistM),
    movingS: Math.round(movingS),
    elapsedS: Math.round(Math.max(elapsedS, movingS)),
    avgPaceSec,
    avgHr,
    maxHr: maxHr > 0 ? maxHr : null,
    elevGainM: Math.round(elevGainM * 10) / 10,
    splits,
  };
}
