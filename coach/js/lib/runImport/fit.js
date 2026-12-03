// DINO-029 — Parser nhị phân thuần FIT (Garmin/Amazfit/Zepp, hỗ trợ compressed timestamp & bỏ qua developer fields)
import { computeRunMetrics } from './metrics.js';

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31, 0, 0, 0);
const SEMICIRCLE_TO_DEG = 180 / 2147483648;

function readField(view, offset, size, baseType, littleEndian) {
  if (offset + size > view.byteLength) return null;
  const bt = baseType & 0x1F;
  if (bt === 0 || bt === 2 || bt === 10 || bt === 13) {
    if (size === 1) {
      const v = view.getUint8(offset);
      const invalid = bt === 13 ? 0 : 0xFF;
      return v === invalid ? null : v;
    }
  } else if (bt === 1 && size === 1) {
    const v = view.getInt8(offset);
    return v === 0x7F ? null : v;
  } else if (bt === 3 && size === 2) {
    const v = view.getInt16(offset, littleEndian);
    return v === 0x7FFF ? null : v;
  } else if ((bt === 4 || bt === 11) && size === 2) {
    const v = view.getUint16(offset, littleEndian);
    return v === (bt === 11 ? 0 : 0xFFFF) ? null : v;
  } else if (bt === 5 && size === 4) {
    const v = view.getInt32(offset, littleEndian);
    return v === 0x7FFFFFFF ? null : v;
  } else if ((bt === 6 || bt === 12) && size === 4) {
    const v = view.getUint32(offset, littleEndian);
    return v === (bt === 12 ? 0 : 0xFFFFFFFF) ? null : v;
  } else if (bt === 8 && size === 4) {
    const v = view.getFloat32(offset, littleEndian);
    return Number.isFinite(v) ? v : null;
  }
  return null;
}

export function parseFit(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength < 14) {
    throw new Error('File FIT quá nhỏ hoặc bị hỏng.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const headerSize = view.getUint8(0);
  if (headerSize < 12 || headerSize > bytes.byteLength) {
    throw new Error('File FIT bị lỗi header.');
  }
  const sig = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (sig !== '.FIT') {
    throw new Error('Không phải file FIT chuẩn (.FIT header không khớp).');
  }
  const dataSize = view.getUint32(4, true);
  const endOffset = headerSize + dataSize;
  if (!dataSize || endOffset > bytes.byteLength) {
    throw new Error('File FIT bị cắt cụt dữ liệu.');
  }

  let pos = headerSize;
  const defs = new Map();
  const points = [];
  let lastTimestamp = null;
  let sessionSummary = null;
  let lapDist = 0, lapElapsed = 0, lapTimer = 0, lapAscent = 0, lapHrSum = 0, lapHrCnt = 0, lapMaxHr = 0, lapStartMs = null;

  while (pos < endOffset) {
    const hdr = view.getUint8(pos++);
    if (hdr & 0x80) {
      // Compressed timestamp header
      const localType = (hdr >> 5) & 0x03;
      const offset5 = hdr & 0x1F;
      const def = defs.get(localType);
      if (!def) throw new Error('File FIT hỏng (compressed record không có definition).');
      if (lastTimestamp != null) {
        let ts = (lastTimestamp & ~0x1F) + offset5;
        if (offset5 < (lastTimestamp & 0x1F)) ts += 32;
        lastTimestamp = ts;
      }
      const rec = decodeRecord(view, pos, def, endOffset);
      pos = rec.nextPos;
      applyMsg(def.globalMsg, rec.vals, lastTimestamp);
      continue;
    }

    const isDef = Boolean(hdr & 0x40);
    const hasDev = Boolean(hdr & 0x20);
    const localType = hdr & 0x0F;

    if (isDef) {
      if (pos + 5 > endOffset) throw new Error('File FIT bị lỗi definition message.');
      pos += 1; // reserved
      const arch = view.getUint8(pos++);
      const littleEndian = arch === 0;
      const globalMsg = view.getUint16(pos, littleEndian);
      pos += 2;
      const numFields = view.getUint8(pos++);
      if (pos + numFields * 3 > endOffset) throw new Error('File FIT bị lỗi số trường definition.');
      const fields = [];
      let recSize = 0;
      for (let i = 0; i < numFields; i++) {
        const num = view.getUint8(pos++);
        const size = view.getUint8(pos++);
        const baseType = view.getUint8(pos++);
        fields.push({ num, size, baseType });
        recSize += size;
      }
      let devSize = 0;
      if (hasDev) {
        if (pos + 1 > endOffset) throw new Error('File FIT bị lỗi developer fields.');
        const numDev = view.getUint8(pos++);
        if (pos + numDev * 3 > endOffset) throw new Error('File FIT bị lỗi developer field defs.');
        for (let i = 0; i < numDev; i++) {
          pos += 1; // field_num
          devSize += view.getUint8(pos++);
          pos += 1; // developer_data_index
        }
      }
      defs.set(localType, { globalMsg, littleEndian, fields, recSize, devSize });
    } else {
      const def = defs.get(localType);
      if (!def) throw new Error('File FIT bị hỏng (thiếu definition message).');
      const rec = decodeRecord(view, pos, def, endOffset);
      pos = rec.nextPos;
      if (rec.vals[253] != null) lastTimestamp = rec.vals[253];
      applyMsg(def.globalMsg, rec.vals, rec.vals[253] ?? lastTimestamp);
    }
  }

  function decodeRecord(v, start, def, limit) {
    if (start + def.recSize + def.devSize > limit) {
      throw new Error('File FIT bị hỏng (dữ liệu record bị thiếu byte).');
    }
    const vals = {};
    let cur = start;
    for (const f of def.fields) {
      const val = readField(v, cur, f.size, f.baseType, def.littleEndian);
      if (val != null) vals[f.num] = val;
      cur += f.size;
    }
    return { vals, nextPos: start + def.recSize + def.devSize };
  }

  function applyMsg(globalMsg, v, ts) {
    if (globalMsg === 20) {
      // record
      const rawAlt = v[78] != null ? v[78] : v[2];
      const rawSpd = v[73] != null ? v[73] : v[6];
      points.push({
        timeMs: ts != null ? FIT_EPOCH_MS + ts * 1000 : NaN,
        lat: v[0] != null ? v[0] * SEMICIRCLE_TO_DEG : NaN,
        lon: v[1] != null ? v[1] * SEMICIRCLE_TO_DEG : NaN,
        ele: rawAlt != null ? (rawAlt / 5 - 500) : NaN,
        hr: v[3] != null ? v[3] : NaN,
        distM: v[5] != null ? v[5] / 100 : NaN,
        speedMps: rawSpd != null ? rawSpd / 1000 : NaN,
      });
    } else if (globalMsg === 18) {
      // session
      sessionSummary = {
        startedAtMs: v[2] != null ? FIT_EPOCH_MS + v[2] * 1000 : undefined,
        elapsedS: v[7] != null ? v[7] / 1000 : undefined,
        movingS: v[8] != null ? v[8] / 1000 : undefined,
        distanceM: v[9] != null ? v[9] / 100 : undefined,
        avgHr: v[16] ?? undefined,
        maxHr: v[17] ?? undefined,
        elevGainM: v[22] ?? undefined,
      };
    } else if (globalMsg === 19) {
      // lap fallback
      if (v[2] != null && lapStartMs == null) lapStartMs = FIT_EPOCH_MS + v[2] * 1000;
      if (v[7] != null) lapElapsed += v[7] / 1000;
      if (v[8] != null) lapTimer += v[8] / 1000;
      if (v[9] != null) lapDist += v[9] / 100;
      if (v[15] != null) { lapHrSum += v[15]; lapHrCnt += 1; }
      if (v[16] != null && v[16] > lapMaxHr) lapMaxHr = v[16];
      if (v[21] != null) lapAscent += v[21];
    }
  }

  const fallbackLap = lapDist > 0 ? {
    startedAtMs: lapStartMs ?? undefined,
    elapsedS: lapElapsed || undefined,
    movingS: lapTimer || undefined,
    distanceM: lapDist,
    avgHr: lapHrCnt ? lapHrSum / lapHrCnt : undefined,
    maxHr: lapMaxHr || undefined,
    elevGainM: lapAscent || undefined,
  } : null;

  return { source: 'fit', ...computeRunMetrics(points, sessionSummary || fallbackLap) };
}
