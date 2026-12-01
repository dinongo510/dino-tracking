// DINO-023 — Đọc/ghi công thức & món tự thêm trên Supabase
import { sb } from '../supabaseClient.js';

const must = ({ data, error }) => { if (error) throw error; return data; };
const COLS = 'id, name_vi, category, is_veg, servings, prep_min, cook_min, ingredients, steps, kcal, protein_g, carb_g, fat_g, tags';
let cache = null;

/** Toàn bộ công thức (350+ món, ~240 KB) — tải 1 lần mỗi phiên. */
export async function listRecipes({ fresh = false } = {}) {
  if (cache && !fresh) return cache;
  const d = await sb();
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const page = must(await d.from('recipes').select(COLS).order('name_vi').range(from, from + 999));
    rows.push(...page);
    if (page.length < 1000) break;
  }
  cache = rows;
  return rows;
}
export async function getRecipe(id) {
  if (cache) { const r = cache.find((x) => x.id === id); if (r) return r; }
  return must(await (await sb()).from('recipes').select(COLS).eq('id', id).single());
}

export async function listExtras(clientId, from, to) {
  return must(await (await sb()).from('meal_extras').select('*').eq('client_id', clientId)
    .gte('check_date', from).lte('check_date', to).order('created_at'));
}
export async function addExtra(row) {
  return must(await (await sb()).from('meal_extras').insert(row).select().single());
}
export async function deleteExtra(id) {
  must(await (await sb()).from('meal_extras').delete().eq('id', id));
}
