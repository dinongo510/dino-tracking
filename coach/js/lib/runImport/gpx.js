// DINO-029 — Parser thuần GPX (không dùng DOMParser để chạy được cả trong Web Worker và Node)
import { computeRunMetrics } from './metrics.js';

function attr(tag, name) {
  const m = tag.match(new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return m ? m[1] : null;
}

function innerTag(block, names) {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}[^>]*>([^<]+)</${name}>`, 'i'));
    if (m) return m[1].trim();
  }
  return null;
}

export function parseGpx(text) {
  const xml = String(text || '').trim();
  if (!xml || !/<gpx[\s>]/i.test(xml)) {
    throw new Error('File GPX không hợp lệ (thiếu thẻ <gpx>).');
  }

  let ptMatches = [...xml.matchAll(/<trkpt\b([^>]*)(?:\/>|>([\s\S]*?)<\/trkpt>)/gi)];
  if (!ptMatches.length) {
    ptMatches = [...xml.matchAll(/<rtept\b([^>]*)(?:\/>|>([\s\S]*?)<\/rtept>)/gi)];
  }
  if (!ptMatches.length) {
    throw new Error('File GPX không có điểm GPS nào (<trkpt>).');
  }

  const points = [];
  for (const m of ptMatches) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    const lat = Number(attr(attrs, 'lat'));
    const lon = Number(attr(attrs, 'lon'));
    const eleStr = innerTag(body, ['ele']);
    const timeStr = innerTag(body, ['time']);
    const hrStr = innerTag(body, ['gpxtpx:hr', 'ns3:hr', 'ns2:hr', 'hr']);
    const distStr = innerTag(body, ['gpxdata:distance', 'distance']);

    const timeMs = timeStr ? Date.parse(timeStr) : NaN;
    points.push({
      lat: Number.isFinite(lat) ? lat : NaN,
      lon: Number.isFinite(lon) ? lon : NaN,
      ele: eleStr != null ? Number(eleStr) : NaN,
      timeMs: Number.isFinite(timeMs) ? timeMs : NaN,
      hr: hrStr != null ? Number(hrStr) : NaN,
      distM: distStr != null ? Number(distStr) : NaN,
    });
  }

  return { source: 'gpx', ...computeRunMetrics(points) };
}
