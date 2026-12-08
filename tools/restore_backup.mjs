#!/usr/bin/env node
// DINO-039 — Đọc file sao lưu JSON của Coach và in ra SQL khôi phục (INSERT ... ON CONFLICT DO NOTHING) để Claude chạy.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BACKUP_TABLES } from '../coach/js/lib/backup.js';

const IDENT_RE = /^[a-z_][a-z0-9_]*$/;

export function quoteIdent(name) {
  const clean = String(name || '').trim();
  if (!IDENT_RE.test(clean)) throw new Error(`Tên cột/bảng không hợp lệ: ${name}`);
  return `"${clean}"`;
}

export function sqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return 'NULL';
    return String(val);
  }
  if (Array.isArray(val)) {
    // Mảng chuỗi đơn giản hoặc mảng jsonb
    if (val.every((x) => typeof x === 'string')) {
      if (!val.length) return `'{}'::text[]`;
      return `ARRAY[${val.map((x) => sqlLiteral(x)).join(', ')}]::text[]`;
    }
    return `${sqlLiteral(JSON.stringify(val))}::jsonb`;
  }
  if (typeof val === 'object') {
    return `${sqlLiteral(JSON.stringify(val))}::jsonb`;
  }
  const s = String(val).replace(/\u0000/g, '').replace(/'/g, "''");
  return `'${s}'`;
}

/**
 * Sinh chuỗi SQL PostgreSQL (BEGIN; ... INSERT ... ON CONFLICT DO NOTHING; ... COMMIT;)
 * theo đúng thứ tự khóa ngoại trong BACKUP_TABLES.
 */
export function backupToSql(backup, { tablesOrder = BACKUP_TABLES } = {}) {
  if (!backup || typeof backup !== 'object' || !backup.tables || typeof backup.tables !== 'object') {
    throw new Error('File backup JSON không hợp lệ (thiếu trường tables).');
  }
  const known = [...tablesOrder];
  for (const k of Object.keys(backup.tables)) {
    if (!known.includes(k)) known.push(k);
  }

  const lines = [
    `-- DINOMET Restore SQL (tạo lúc ${new Date().toISOString()})`,
    `-- Bản sao lưu ngày: ${String(backup.exported_at || 'không rõ')} · phiên bản ${String(backup.version || '0.39')}`,
    'BEGIN;',
    '',
  ];

  let totalRows = 0;
  for (const tbl of known) {
    const rows = backup.tables[tbl];
    if (!Array.isArray(rows) || !rows.length) continue;
    const safeTbl = quoteIdent(tbl);
    lines.push(`-- Bảng ${tbl} (${rows.length} dòng)`);
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const cols = Object.keys(row).filter((c) => IDENT_RE.test(c));
      if (!cols.length) continue;
      const colList = cols.map(quoteIdent).join(', ');
      const valList = cols.map((c) => sqlLiteral(row[c])).join(', ');
      lines.push(`INSERT INTO public.${safeTbl} (${colList}) VALUES (${valList}) ON CONFLICT DO NOTHING;`);
      totalRows += 1;
    }
    lines.push('');
  }

  lines.push(`-- Tổng cộng: ${totalRows} dòng dữ liệu`);
  lines.push('COMMIT;');
  return lines.join('\n');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.error('Cách dùng: node tools/restore_backup.mjs <duong-dan-file-backup.json>');
    process.exit(1);
  }
  const raw = fs.readFileSync(path.resolve(fileArg), 'utf8');
  const parsed = JSON.parse(raw);
  process.stdout.write(backupToSql(parsed) + '\n');
}
