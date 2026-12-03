// DINO-029 — Parser thuần TCX (Garmin Training Center XML, chạy được trong Web Worker & Node)
import { computeRunMetrics } from './metrics.js';

function innerTag(block, names) {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
    if (m) return m[1].trim();
  }
  return null;
}

export function parseTcx(text) {
  const xml = String(text || '').trim();
  if (!xml || !/<(TrainingCenterDatabase|Activity|Trackpoint)\b/i.test(xml)) {
    throw new Error('File TCX không hợp lệ.');
  }

  // Tổng hợp thông số dự phòng từ <Lap>
  let lapDistM = 0;
  let lapTimeS = 0;
  let lapAvgHrSum = 0;
  let lapAvgHrCnt = 0;
  let lapMaxHr = 0;
  let firstLapStartMs = NaN;

  const laps = [...xml.matchAll(/<Lap\b([^>]*)>([\s\S]*?)<\/Lap>/gi)];
  for (const l of laps) {
    const attrM = (l[1] || '').match(/StartTime\s*=\s*["']([^"']+)["']/i);
    if (attrM && !Number.isFinite(firstLapStartMs)) {
      const t = Date.parse(attrM[1]);
      if (Number.isFinite(t)) firstLapStartMs = t;
    }
    const body = l[2] || '';
    const d = Number(innerTag(body, ['DistanceMeters']));
    const s = Number(innerTag(body, ['TotalTimeSeconds']));
    if (Number.isFinite(d) && d > 0) lapDistM += d;
    if (Number.isFinite(s) && s > 0) lapTimeS += s;
    const avgBlock = innerTag(body, ['AverageHeartRateBpm']);
    const avgVal = avgBlock ? Number(innerTag(avgBlock, ['Value'])) : NaN;
    if (Number.isFinite(avgVal) && avgVal > 0) { lapAvgHrSum += avgVal; lapAvgHrCnt += 1; }
    const maxBlock = innerTag(body, ['MaximumHeartRateBpm']);
    const maxVal = maxBlock ? Number(innerTag(maxBlock, ['Value'])) : NaN;
    if (Number.isFinite(maxVal) && maxVal > lapMaxHr) lapMaxHr = maxVal;
  }

  const tpMatches = [...xml.matchAll(/<Trackpoint\b[^>]*>([\s\S]*?)<\/Trackpoint>/gi)];
  if (!tpMatches.length && !(lapDistM > 0)) {
    throw new Error('File TCX không có dữ liệu buổi chạy.');
  }

  const points = [];
  for (const m of tpMatches) {
    const body = m[1] || '';
    const timeStr = innerTag(body, ['Time']);
    const latStr = innerTag(body, ['LatitudeDegrees']);
    const lonStr = innerTag(body, ['LongitudeDegrees']);
    const altStr = innerTag(body, ['AltitudeMeters']);
    const distStr = innerTag(body, ['DistanceMeters']);
    const hrBlock = innerTag(body, ['HeartRateBpm']);
    const hrStr = hrBlock ? innerTag(hrBlock, ['Value']) : null;

    const timeMs = timeStr ? Date.parse(timeStr) : NaN;
    points.push({
      lat: latStr != null ? Number(latStr) : NaN,
      lon: lonStr != null ? Number(lonStr) : NaN,
      ele: altStr != null ? Number(altStr) : NaN,
      distM: distStr != null ? Number(distStr) : NaN,
      timeMs: Number.isFinite(timeMs) ? timeMs : NaN,
      hr: hrStr != null ? Number(hrStr) : NaN,
    });
  }

  const summary = lapDistM > 0 ? {
    startedAtMs: Number.isFinite(firstLapStartMs) ? firstLapStartMs : undefined,
    distanceM: lapDistM,
    elapsedS: lapTimeS,
    movingS: lapTimeS,
    avgHr: lapAvgHrCnt ? lapAvgHrSum / lapAvgHrCnt : undefined,
    maxHr: lapMaxHr || undefined,
  } : null;

  return { source: 'tcx', ...computeRunMetrics(points, summary) };
}
