// DINO-029 — Web Worker đọc & parse file .gpx / .tcx / .fit không chặn giao diện chính
import { parseRunBuffer } from './index.js';

self.onmessage = (e) => {
  try {
    const { buffer, filename } = e.data || {};
    const data = parseRunBuffer(buffer, filename);
    self.postMessage({ ok: true, data });
  } catch (err) {
    self.postMessage({ ok: false, error: err?.message || 'Không đọc được file chạy.' });
  }
};
