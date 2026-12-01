// DINO-023 — Kiểm tra docs/dino-coach/recipes/*.json rồi sinh migration seed công thức.
// Chạy: node scripts/recipes_to_sql.mjs [thư mục json] [file sql ra]
// Kiểm: đủ trường, category hợp lệ, gram > 0, không trùng tên, |kcal − (4P+4C+9F)| ≤ 10%.
import fs from 'node:fs';
import path from 'node:path';

const CATS = ['ga', 'bo', 'heo', 'ca_haisan', 'trung', 'banhmi', 'nui', 'mi_bun_pho', 'com', 'chay'];
const dir = process.argv[2] || 'docs/dino-coach/recipes';
const out = process.argv[3] || 'supabase/migrations/0017_recipes_seed.sql';

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const num = (n) => (n == null || Number.isNaN(Number(n)) ? 'null' : String(Number(n)));

export function validate(r) {
  const errs = [];
  for (const k of ['name_vi', 'category', 'servings', 'ingredients', 'steps', 'kcal', 'protein_g', 'carb_g', 'fat_g']) if (r[k] == null) errs.push(`thiếu ${k}`);
  if (r.category && !CATS.includes(r.category)) errs.push(`category lạ: ${r.category}`);
  if (!Array.isArray(r.ingredients) || !r.ingredients.length) errs.push('không có nguyên liệu');
  else for (const i of r.ingredients) if (!i.name || !(Number(i.grams) > 0)) errs.push(`nguyên liệu sai: ${JSON.stringify(i)}`);
  if (!Array.isArray(r.steps) || !r.steps.length) errs.push('không có bước làm');
  const calc = 4 * r.protein_g + 4 * r.carb_g + 9 * r.fat_g;
  if (calc > 0 && Math.abs(r.kcal - calc) / calc > 0.1) errs.push(`kcal ${r.kcal} lệch macro (${Math.round(calc)})`);
  return errs;
}

function main() {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  const seen = new Set(); const rows = []; let bad = 0;
  for (const f of files) {
    const list = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^﻿/, ''));
    for (const r of list) {
      const key = String(r.name_vi || '').trim().toLowerCase();
      const errs = validate(r);
      if (seen.has(key)) errs.push('trùng tên');
      if (errs.length) { bad++; console.warn(`[${f}] ${r.name_vi}: ${errs.join('; ')}`); continue; }
      seen.add(key);
      rows.push(r);
    }
  }
  const values = rows.map((r) => `(${[
    q(r.name_vi.trim()), q(r.category), r.is_veg || r.category === 'chay' ? 'true' : 'false', num(r.servings || 1),
    num(r.prep_min), num(r.cook_min),
    q(JSON.stringify(r.ingredients)) + '::jsonb', q(JSON.stringify(r.steps)) + '::jsonb',
    num(r.kcal), num(r.protein_g), num(r.carb_g), num(r.fat_g),
    `array[${(r.tags || []).map(q).join(',')}]::text[]`,
  ].join(', ')})`);
  const sql = `-- DINO-023: seed ${rows.length} công thức healthy (sinh bởi scripts/recipes_to_sql.mjs — KHÔNG sửa tay)
-- Chạy lại an toàn: trùng tên thì bỏ qua.
insert into public.recipes (name_vi, category, is_veg, servings, prep_min, cook_min, ingredients, steps, kcal, protein_g, carb_g, fat_g, tags) values
${values.join(',\n')}
on conflict (name_vi) do nothing;

select category, count(*) from public.recipes group by category order by 1;
`;
  fs.writeFileSync(out, sql);
  console.log(`OK: ${rows.length} công thức → ${out}${bad ? ` (bỏ ${bad} món lỗi)` : ''}`);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('recipes_to_sql.mjs')) main();
