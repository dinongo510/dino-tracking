// DINO-045b — Parse migrations để kiểm mọi .select() trên session_feedback & toàn bộ coach/js dùng cột có thật
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectTodayDone } from '../../coach/js/lib/homeLayout.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function parseMigrationSchema() {
  const migDir = path.join(ROOT, 'supabase/migrations');
  const files = fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort();
  const schema = {};

  const addCol = (table, col) => {
    const t = table.replace(/^public\./, '').replace(/"/g, '').toLowerCase();
    const c = col.replace(/"/g, '').toLowerCase();
    if (!schema[t]) schema[t] = new Set();
    schema[t].add(c);
  };

  for (const f of files) {
    const sql = fs.readFileSync(path.join(migDir, f), 'utf8').replace(/--[^\r\n]*/g, ' ');

    const ctRe = /create\s+table\s+(?:if\s+not\s+exists\s+)?([a-z0-9_."]+)\s*\(/gi;
    let m;
    while ((m = ctRe.exec(sql)) !== null) {
      const table = m[1];
      let depth = 1;
      let i = m.index + m[0].length;
      const start = i;
      while (i < sql.length && depth > 0) {
        if (sql[i] === '(') depth++;
        else if (sql[i] === ')') depth--;
        i++;
      }
      const body = sql.slice(start, i - 1);
      const parts = [];
      let cur = '';
      let d = 0;
      let inStr = false;
      for (let j = 0; j < body.length; j++) {
        const ch = body[j];
        if (ch === "'") { inStr = !inStr; cur += ch; continue; }
        if (!inStr) {
          if (ch === '(') d++;
          else if (ch === ')') d--;
          else if (ch === ',' && d === 0) { parts.push(cur); cur = ''; continue; }
        }
        cur += ch;
      }
      if (cur.trim()) parts.push(cur);
      for (const p of parts) {
        const tr = p.trim();
        if (!tr || /^(constraint|primary|unique|foreign|check|exclude)\b/i.test(tr)) continue;
        const cm = tr.match(/^"?([a-z0-9_]+)"?\s+/i);
        if (cm) addCol(table, cm[1]);
      }
    }

    const atRe = /alter\s+table\s+(?:if\s+exists\s+)?([a-z0-9_."]+)\s+([\s\S]*?);/gi;
    while ((m = atRe.exec(sql)) !== null) {
      const table = m[1];
      const rest = m[2];
      for (const ap of rest.split(/,\s*(?=add\s)/i)) {
        const am = ap.match(/add\s+(?:column\s+)?(?:if\s+not\s+exists\s+)?"?([a-z0-9_]+)"?\s+[a-z]/i);
        if (am && !['constraint', 'primary', 'unique', 'foreign', 'check'].includes(am[1].toLowerCase())) {
          addCol(table, am[1]);
        }
      }
    }
  }
  return schema;
}

function walkJs(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...walkJs(p));
    else if (p.endsWith('.js')) out.push(p);
  }
  return out;
}

function splitTopComma(str) {
  const items = [];
  let cur = '';
  let d = 0;
  for (const ch of str) {
    if (ch === '(') d++;
    else if (ch === ')') d--;
    if (ch === ',' && d === 0) { items.push(cur); cur = ''; }
    else cur += ch;
  }
  if (cur.trim()) items.push(cur);
  return items;
}

test('DINO-045b: mọi .select() trên session_feedback trong coach/js chỉ dùng cột tồn tại trong migrations', () => {
  const schema = parseMigrationSchema();
  const fbCols = schema.session_feedback;
  assert.ok(fbCols && fbCols.has('session_id') && fbCols.has('completed'));
  assert.equal(fbCols.has('duration_min'), false, 'session_feedback không có cột duration_min');

  const jsFiles = walkJs(path.join(ROOT, 'coach/js'));
  let checked = 0;
  for (const file of jsFiles) {
    const txt = fs.readFileSync(file, 'utf8');
    const re = /(?:\.from|\bq)\(\s*['"]session_feedback['"]\s*(?:,\s*['"]([^'"]+)['"]|\)\s*(?:\.[a-zA-Z0-9_]+\([^)]*\)\s*)*?\.select\(\s*(['"`])([\s\S]*?)\2)/g;
    let m;
    while ((m = re.exec(txt)) !== null) {
      checked++;
      const raw = (m[1] || m[3] || '').trim();
      for (const item of splitTopComma(raw)) {
        const col = item.trim();
        if (!col || col === '*') continue;
        assert.ok(fbCols.has(col.toLowerCase()), `${path.relative(ROOT, file)} select cột không tồn tại: session_feedback.${col}`);
      }
    }
  }
  assert.ok(checked >= 5, 'Phải kiểm tra được ít nhất 5 truy vấn session_feedback');
});

test('DINO-045b: toàn bộ .from(bảng).select(cột) trong coach/js khớp cột trong migrations', () => {
  const schema = parseMigrationSchema();
  const jsFiles = walkJs(path.join(ROOT, 'coach/js'));
  let checked = 0;
  for (const file of jsFiles) {
    const txt = fs.readFileSync(file, 'utf8');
    const consts = {};
    for (const cm of txt.matchAll(/(?:const|let)\s+([A-Z0-9_]+)\s*=\s*(['"`])([\s\S]*?)\2/g)) {
      consts[cm[1]] = cm[3];
    }
    const re = /\.from\(\s*['"]([a-z0-9_]+)['"]\s*\)\s*(?:\.[a-zA-Z0-9_]+\([^)]*\)\s*)*?\.select\(\s*(?:(['"`])([\s\S]*?)\2|([A-Z0-9_]+))/g;
    let m;
    while ((m = re.exec(txt)) !== null) {
      const table = m[1].toLowerCase();
      const raw = m[3] !== undefined ? m[3] : consts[m[4]];
      if (!raw) continue;
      checked++;
      const cols = schema[table];
      assert.ok(cols, `${path.relative(ROOT, file)} dùng bảng chưa có trong migrations: ${table}`);
      for (const item of splitTopComma(raw)) {
        const tr = item.trim();
        if (!tr || tr === '*' || tr.includes('(')) continue;
        const col = (tr.includes(':') && !tr.includes('::')) ? tr.split(':')[1].trim() : tr.split('::')[0].trim();
        if (col === '*') continue;
        assert.ok(cols.has(col.toLowerCase()), `${path.relative(ROOT, file)} select cột không tồn tại: ${table}.${col}`);
      }
    }
  }
  assert.ok(checked >= 100);
});

test('DINO-045b: collectTodayDone trả durationMin = null khi feedback không có duration_min', () => {
  const res = collectTodayDone({
    sessions: [{ id: 's1', title: 'Buổi tập A', scheduled_on: '2026-12-10', session_type: 'strength' }],
    adhocToday: [],
    doneIds: new Set(['s1']),
    feedback: [{ session_id: 's1', completed: true }],
    today: '2026-12-10',
  });
  assert.equal(res.count, 1);
  assert.equal(res.items[0].durationMin, null);
});
