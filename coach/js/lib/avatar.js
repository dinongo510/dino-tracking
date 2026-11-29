// DINO-021 — Ảnh đại diện (Avatar): Cắt tròn 256x256 WebP, upload bucket avatars, cache signed URL
import { sb } from '../supabaseClient.js';
import { getInitials, esc } from '../ui.js';

const BUCKET = 'avatars';
const CACHE_KEY = 'dcoach_avatar_cache';

function getMemoryCache() {
  try {
    return JSON.parse(sessionStorage.getItem(CACHE_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveMemoryCache(cache) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch {
    /* private mode / quota exceeded */
  }
}

/**
 * Lấy signed URL cho 1 avatar_path, có bộ nhớ đệm
 * @param {string} path - ví dụ "c1/avatar_12345.webp"
 * @param {number} [seconds=86400] - 24 giờ
 */
export async function getAvatarUrl(path, seconds = 86400) {
  if (!path) return null;
  const cache = getMemoryCache();
  const entry = cache[path];
  const now = Date.now();
  if (entry && entry.url && entry.expiresAt > now + 60000) {
    return entry.url;
  }

  try {
    const client = await sb();
    const { data, error } = await client.storage.from(BUCKET).createSignedUrls([path], seconds);
    if (error || !data || !data[0]?.signedUrl) return null;

    const url = data[0].signedUrl;
    cache[path] = { url, expiresAt: now + (seconds * 1000) };
    saveMemoryCache(cache);
    return url;
  } catch (err) {
    console.warn('Lỗi lấy signed avatar URL:', err);
    return null;
  }
}

/**
 * Lấy signed URLs hàng loạt cho danh sách avatar_path
 * @param {string[]} paths
 */
export async function resolveAvatarUrls(paths, seconds = 86400) {
  const cleanPaths = [...new Set((paths || []).filter(Boolean))];
  if (!cleanPaths.length) return {};

  const cache = getMemoryCache();
  const now = Date.now();
  const missing = [];
  const result = {};

  for (const p of cleanPaths) {
    const entry = cache[p];
    if (entry && entry.url && entry.expiresAt > now + 60000) {
      result[p] = entry.url;
    } else {
      missing.push(p);
    }
  }

  if (missing.length) {
    try {
      const client = await sb();
      const { data, error } = await client.storage.from(BUCKET).createSignedUrls(missing, seconds);
      if (!error && data) {
        for (const item of data) {
          if (item.signedUrl) {
            result[item.path] = item.signedUrl;
            cache[item.path] = { url: item.signedUrl, expiresAt: now + (seconds * 1000) };
          }
        }
        saveMemoryCache(cache);
      }
    } catch (err) {
      console.warn('Lỗi resolve avatar URLs:', err);
    }
  }

  return result;
}

/**
 * Trả về HTML hiển thị avatar hoặc chữ viết tắt
 */
export function avatarHtml({ full_name = '', avatar_url = '' } = {}, size = 40, extraClass = '') {
  const initials = getInitials(full_name);
  if (avatar_url) {
    return `<div class="avatar-btn ${extraClass}" style="width:${size}px;height:${size}px;padding:0;overflow:hidden">
      <img src="${esc(avatar_url)}" alt="${esc(full_name)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%">
    </div>`;
  }
  return `<div class="avatar-btn ${extraClass}" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.36)}px">
    ${esc(initials)}
  </div>`;
}

/**
 * Đọc file ảnh người dùng chọn thành HTMLImageElement
 */
function readImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) {
      return reject(new Error('Vui lòng chọn file hình ảnh (JPG, PNG, WebP).'));
    }
    if (file.size > 10 * 1024 * 1024) {
      return reject(new Error('Ảnh gốc vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.'));
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Không tải được ảnh.'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Lỗi đọc file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Mở modal cắt ảnh tròn 256x256
 * @param {File} file
 * @returns {Promise<Blob>}
 */
export async function openAvatarCropModal(file) {
  const img = await readImageFile(file);

  return new Promise((resolve, reject) => {
    let dlg = document.getElementById('avatarCropDlg');
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'avatarCropDlg';
      dlg.className = 'sheet';
      document.body.appendChild(dlg);
    }

    dlg.innerHTML = `
      <div class="sheet-handle"></div>
      <div class="row row--between" style="margin-bottom:12px">
        <strong>Cắt ảnh đại diện</strong>
        <button type="button" class="btn btn--ghost small" id="cropCancel">✕ Hủy</button>
      </div>
      
      <div style="position:relative;width:260px;height:260px;margin:0 auto 16px;overflow:hidden;border-radius:50%;border:2px solid var(--tint);box-shadow:0 0 20px var(--glow);background:#000">
        <canvas id="cropCanvas" width="260" height="260" style="width:100%;height:100%;cursor:grab"></canvas>
      </div>

      <div class="field" style="margin-bottom:16px">
        <span class="small muted">Thu phóng ảnh:</span>
        <input type="range" id="cropZoom" min="1" max="3" step="0.05" value="1" style="width:100%">
      </div>

      <button type="button" class="btn btn--primary btn--block" id="cropApply">
        Áp dụng & Lưu ảnh
      </button>
    `;

    const canvas = dlg.querySelector('#cropCanvas');
    const ctx = canvas.getContext('2d');
    const zoomInput = dlg.querySelector('#cropZoom');
    const cancelBtn = dlg.querySelector('#cropCancel');
    const applyBtn = dlg.querySelector('#cropApply');

    const CSIZE = 260; // Kích thước khung hiển thị
    const OUT_SIZE = 256; // Kích thước xuất

    // Tính kích thước phủ khung ban đầu
    const baseScale = Math.max(CSIZE / img.naturalWidth, CSIZE / img.naturalHeight);
    let scale = baseScale;
    let offsetX = (CSIZE - img.naturalWidth * scale) / 2;
    let offsetY = (CSIZE - img.naturalHeight * scale) / 2;

    function draw() {
      ctx.clearRect(0, 0, CSIZE, CSIZE);
      const w = img.naturalWidth * scale;
      const h = img.naturalHeight * scale;
      ctx.drawImage(img, offsetX, offsetY, w, h);
    }

    draw();

    // Thu phóng bằng slider
    zoomInput.oninput = () => {
      const z = Number(zoomInput.value);
      const newScale = baseScale * z;
      // Thu phóng quanh tâm
      offsetX -= ((img.naturalWidth * newScale) - (img.naturalWidth * scale)) / 2;
      offsetY -= ((img.naturalHeight * newScale) - (img.naturalHeight * scale)) / 2;
      scale = newScale;
      draw();
    };

    // Kéo di chuyển ảnh (pan)
    let isDragging = false;
    let startX = 0, startY = 0;

    const onPointerDown = (e) => {
      isDragging = true;
      startX = e.clientX || e.touches?.[0]?.clientX || 0;
      startY = e.clientY || e.touches?.[0]?.clientY || 0;
      canvas.style.cursor = 'grabbing';
    };

    const onPointerMove = (e) => {
      if (!isDragging) return;
      const x = e.clientX || e.touches?.[0]?.clientX || 0;
      const y = e.clientY || e.touches?.[0]?.clientY || 0;
      offsetX += x - startX;
      offsetY += y - startY;
      startX = x;
      startY = y;
      draw();
    };

    const onPointerUp = () => {
      isDragging = false;
      canvas.style.cursor = 'grab';
    };

    canvas.addEventListener('mousedown', onPointerDown);
    canvas.addEventListener('mousemove', onPointerMove);
    window.addEventListener('mouseup', onPointerUp);

    canvas.addEventListener('touchstart', onPointerDown, { passive: true });
    canvas.addEventListener('touchmove', onPointerMove, { passive: true });
    window.addEventListener('touchend', onPointerUp);

    dlg.showModal();

    cancelBtn.onclick = () => {
      dlg.close();
      reject(new Error('Đã hủy chọn ảnh.'));
    };

    applyBtn.onclick = () => {
      applyBtn.disabled = true;
      applyBtn.textContent = 'Đang xử lý…';

      // Vẽ lên canvas xuất 256x256
      const outCanvas = document.createElement('canvas');
      outCanvas.width = OUT_SIZE;
      outCanvas.height = OUT_SIZE;
      const outCtx = outCanvas.getContext('2d');

      const ratio = OUT_SIZE / CSIZE;
      outCtx.drawImage(
        img,
        offsetX * ratio,
        offsetY * ratio,
        img.naturalWidth * scale * ratio,
        img.naturalHeight * scale * ratio
      );

      outCanvas.toBlob(
        (blob) => {
          dlg.close();
          if (blob) {
            if (blob.size > 1048576) {
              reject(new Error('Dung lượng ảnh vượt quá 1 MB.'));
            } else {
              resolve(blob);
            }
          } else {
            reject(new Error('Không tạo được file ảnh cắt.'));
          }
        },
        'image/webp',
        0.88
      );
    };
  });
}

/**
 * Tải avatar lên storage và lưu vào profiles.avatar_path
 * @param {string} userId
 * @param {Blob} blob
 */
export async function uploadAvatar(userId, blob) {
  if (blob.size > 1048576) {
    throw new Error('Dung lượng ảnh vượt quá 1 MB.');
  }
  const client = await sb();
  const ext = blob.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `${userId}/avatar_${Date.now()}.${ext}`;

  // 1. Tải lên bucket avatars
  const { error: upErr } = await client.storage.from(BUCKET).upload(path, blob, {
    contentType: blob.type || 'image/webp',
    upsert: true,
  });
  if (upErr) throw upErr;

  // 2. Cập nhật bảng profiles
  const { error: dbErr } = await client.from('profiles').update({ avatar_path: path }).eq('id', userId);
  if (dbErr) throw dbErr;

  // 3. Xóa cache cũ & lấy signed URL mới
  const cache = getMemoryCache();
  delete cache[path];
  saveMemoryCache(cache);

  const newUrl = await getAvatarUrl(path);
  return { path, url: newUrl };
}
