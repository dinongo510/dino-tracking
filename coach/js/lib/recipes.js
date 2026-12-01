// DINO-023 — Công thức & món tự thêm: hàm thuần (không gọi mạng), dùng chung cho Ăn, Công thức, coach.

export const RECIPE_CATS = [
  { key: 'ga', vi: 'Gà', art: 'ga' },
  { key: 'bo', vi: 'Bò', art: 'bo' },
  { key: 'heo', vi: 'Heo', art: 'heo' },
  { key: 'ca_haisan', vi: 'Cá & hải sản', art: 'ca-haisan' },
  { key: 'trung', vi: 'Trứng', art: 'trung' },
  { key: 'com', vi: 'Cơm', art: 'com' },
  { key: 'mi_bun_pho', vi: 'Mì · Bún · Phở', art: 'mi-bun-pho' },
  { key: 'banhmi', vi: 'Bánh mì', art: 'banhmi' },
  { key: 'nui', vi: 'Nui', art: 'nui' },
  { key: 'chay', vi: 'Chay', art: 'chay' },
];
const CAT = Object.fromEntries(RECIPE_CATS.map((c) => [c.key, c]));
export const catVi = (k) => CAT[k]?.vi || k;
export const recipeArt = (k) => `/coach/img/art/food/${CAT[k]?.art || 'com'}.webp`;

export const TAG_VI = {
  'giam-mo': 'Giảm mỡ', 'tang-co': 'Tăng cơ', nhanh: 'Nhanh', 'it-dau': 'Ít dầu', 'nhieu-dam': 'Nhiều đạm',
  'meal-prep': 'Nấu sẵn', 'an-sang': 'Ăn sáng', 'an-trua': 'Ăn trưa', 'an-toi': 'Ăn tối', 'an-vat': 'Ăn vặt',
};

export const normVi = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim();

/** Tìm công thức: không dấu, mọi từ phải khớp (tên, nguyên liệu, nhãn). Món mặn trước, rồi món chay. */
export function searchRecipes(list, { q = '', cat = '', tag = '', veg = null } = {}) {
  const words = normVi(q).split(/[^a-z0-9]+/).filter(Boolean);
  const res = [];
  for (const r of list) {
    if (cat && r.category !== cat) continue;
    if (tag && !(r.tags || []).includes(tag)) continue;
    if (veg === true && !r.is_veg) continue;
    if (veg === false && r.is_veg) continue;
    let score = 1;
    if (words.length) {
      const name = normVi(r.name_vi);
      const hay = `${name} ${normVi((r.ingredients || []).map((i) => i.name).join(' '))} ${normVi(catVi(r.category))} ${(r.tags || []).join(' ')}`;
      if (!words.every((w) => hay.includes(w))) continue;
      score += words.filter((w) => name.includes(w)).length * 10 + (name.startsWith(words[0]) ? 20 : 0);
    }
    res.push([score, r]);
  }
  const catOrder = (k) => RECIPE_CATS.findIndex((c) => c.key === k);
  return res.sort((a, b) => (b[0] - a[0]) || (a[1].is_veg - b[1].is_veg) || (catOrder(a[1].category) - catOrder(b[1].category))
    || a[1].name_vi.localeCompare(b[1].name_vi, 'vi')).map(([, r]) => r);
}

const r1 = (n) => Math.round(Number(n || 0) * 10) / 10;

/** Dinh dưỡng cho `qty` phần của 1 công thức (giá trị trong bảng là MỖI phần). */
export function recipeMacros(r, qty = 1) {
  return { kcal: Math.round(Number(r.kcal || 0) * qty), protein_g: r1(r.protein_g * qty), carb_g: r1(r.carb_g * qty), fat_g: r1(r.fat_g * qty) };
}

/** Nguyên liệu nhân theo số phần muốn nấu (bảng gốc tính cho r.servings phần). */
export function scaleIngredients(r, servings) {
  const k = servings / (r.servings || 1);
  return (r.ingredients || []).map((i) => ({ ...i, grams: Math.round(Number(i.grams) * k) }));
}

/** Dòng meal_extras từ công thức / thực phẩm / tự nhập. kcal… trong meal_extras là TỔNG (đã nhân qty). */
export function extraFromRecipe(r, { clientId, date, slotId = null, qty = 1 }) {
  return { client_id: clientId, check_date: date, slot_id: slotId, source: 'recipe', ref_id: r.id, name: r.name_vi, qty, ...recipeMacros(r, qty) };
}
export function extraFromFood(f, { clientId, date, slotId = null, qty = 1 }) {
  return {
    client_id: clientId, check_date: date, slot_id: slotId, source: 'food', ref_id: f.id, name: f.name_vi, qty,
    kcal: Math.round(Number(f.kcal || 0) * qty), protein_g: r1(f.protein_g * qty), carb_g: r1(f.carb_g * qty), fat_g: r1(f.fat_g * qty),
  };
}
export function extraCustom({ name, kcal, protein_g, carb_g, fat_g, qty = 1 }, { clientId, date, slotId = null }) {
  const n = (v) => (v === '' || v == null || Number.isNaN(Number(v)) ? null : Number(v));
  return { client_id: clientId, check_date: date, slot_id: slotId, source: 'custom', ref_id: null, name: String(name || '').trim().slice(0, 120), qty: Number(qty) || 1,
    kcal: n(kcal), protein_g: n(protein_g), carb_g: n(carb_g), fat_g: n(fat_g) };
}

/** Kiểm tra món tự nhập; trả về chuỗi lỗi (rỗng = hợp lệ). */
export function customError({ name, kcal, protein_g, carb_g, fat_g }) {
  if (!String(name || '').trim()) return 'Nhập tên món.';
  for (const [k, v] of Object.entries({ kcal, protein_g, carb_g, fat_g })) {
    if (v === '' || v == null) continue;
    if (Number.isNaN(Number(v)) || Number(v) < 0) return `${k === 'kcal' ? 'Calo' : 'Macro'} phải là số không âm.`;
  }
  if (kcal !== '' && kcal != null && Number(kcal) > 10000) return 'Calo quá lớn — kiểm tra lại.';
  return '';
}

/**
 * Tổng 1 ngày = phương án đã check (Đúng / Gần đúng; Lệch không tính vì khách không ăn đúng phương án)
 * + món tự thêm. optionTotalsFn(option) → {kcal, proteinG, carbG, fatG}.
 */
export function dayTotals({ checks = [], slots = [], extras = [], optionTotalsFn }) {
  const t = { kcal: 0, protein_g: 0, carb_g: 0, fat_g: 0 };
  for (const c of checks) {
    if (c.level === 'off') continue;
    const s = slots.find((x) => x.id === c.slot_id);
    const o = s?.options?.find((x) => x.id === c.option_id);
    if (!o || !optionTotalsFn) continue;
    const ot = optionTotalsFn(o);
    t.kcal += ot.kcal || 0; t.protein_g += ot.proteinG || 0; t.carb_g += ot.carbG || 0; t.fat_g += ot.fatG || 0;
  }
  for (const e of extras) {
    t.kcal += Number(e.kcal || 0); t.protein_g += Number(e.protein_g || 0); t.carb_g += Number(e.carb_g || 0); t.fat_g += Number(e.fat_g || 0);
  }
  return { kcal: Math.round(t.kcal), protein_g: r1(t.protein_g), carb_g: r1(t.carb_g), fat_g: r1(t.fat_g) };
}

/** % đạt mục tiêu (0..∞), null nếu không có mục tiêu. */
export const pctOf = (v, target) => (target ? Math.round((Number(v) / Number(target)) * 100) : null);
