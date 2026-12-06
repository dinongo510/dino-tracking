// DINO-022 — Màn đăng nhập động "DINOMETRIC"
// Isometric athletic telemetry & metric pulse grid (DINOMET red -> orange)
// Dung lượng < 30 KB, tự động tạm dừng khi tab ẩn, vẽ tĩnh khi prefers-reduced-motion.

export function initDinometric(canvas) {
  if (!canvas || typeof window === 'undefined') return { destroy: () => {} };

  const ctx = canvas.getContext('2d');
  if (!ctx) return { destroy: () => {} };

  let animId = null;
  let isDestroyed = false;
  let width = 0;
  let height = 0;

  // Kiểm tra prefers-reduced-motion
  const isReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Kích thước ô lưới isometric
  const tileW = 44;
  const tileH = 22;

  // Danh sách các xung nhịp năng lượng chạy trên đường đo đạc
  const pulses = [];
  const MAX_PULSES = 16;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.parentElement ? canvas.parentElement.clientWidth : window.innerWidth;
    height = canvas.parentElement ? canvas.parentElement.clientHeight : window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.scale(dpr, dpr);
  }

  window.addEventListener('resize', resize);
  resize();

  // Khởi tạo các xung nhịp
  for (let i = 0; i < MAX_PULSES; i++) {
    pulses.push({
      x: (Math.random() - 0.5) * 24,
      y: (Math.random() - 0.5) * 24,
      speed: 0.015 + Math.random() * 0.02,
      axis: Math.random() > 0.5 ? 'x' : 'y',
      length: 2 + Math.floor(Math.random() * 3),
      hue: Math.random() > 0.5 ? 355 : 24, // DINOMET red (355) / flame orange (24)
      alpha: 0.3 + Math.random() * 0.5,
    });
  }

  let time = 0;

  function draw() {
    if (isDestroyed) return;

    ctx.clearRect(0, 0, width, height);

    const cx = width / 2;
    const cy = height * 0.38;

    const cols = Math.ceil(width / tileW) + 6;
    const rows = Math.ceil(height / tileH) + 6;

    const isLight = document.documentElement?.getAttribute('data-theme') === 'light';
    // 1. Vẽ các đường đo isometric góc 30 độ
    ctx.lineWidth = 1;
    ctx.strokeStyle = isLight ? 'rgba(180, 24, 34, 0.10)' : 'rgba(255, 59, 48, 0.07)';

    ctx.beginPath();
    for (let i = -cols; i <= cols; i++) {
      // Trục u
      const x1 = cx + i * tileW - rows * tileW;
      const y1 = cy + i * tileH + rows * tileH;
      const x2 = cx + i * tileW + rows * tileW;
      const y2 = cy + i * tileH - rows * tileH;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);

      // Trục v
      const x3 = cx + i * tileW - rows * tileW;
      const y3 = cy - i * tileH - rows * tileH;
      const x4 = cx + i * tileW + rows * tileW;
      const y4 = cy - i * tileH + rows * tileH;
      ctx.moveTo(x3, y3);
      ctx.lineTo(x4, y4);
    }
    ctx.stroke();

    // 2. Điểm giao cắt radar phát quang nhẹ
    const pulsePhase = Math.sin(time * 0.002) * 0.5 + 0.5;
    for (let r = -4; r <= 4; r += 2) {
      for (let c = -4; c <= 4; c += 2) {
        const sx = cx + (c - r) * tileW;
        const sy = cy + (c + r) * tileH * 0.5;
        const distFromCenter = Math.hypot(c, r);
        const dotAlpha = Math.max(0, (1 - distFromCenter / 6) * 0.25 * (0.8 + 0.2 * pulsePhase));
        if (dotAlpha > 0.02) {
          ctx.fillStyle = `rgba(255, 60, 40, ${dotAlpha.toFixed(3)})`;
          ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
        }
      }
    }

    // 3. Xung nhịp metric (Data pulses running along metric telemetry lines)
    if (!isReduced) {
      for (const p of pulses) {
        if (p.axis === 'x') {
          p.x += p.speed;
          if (p.x > 14) p.x = -14;
        } else {
          p.y += p.speed;
          if (p.y > 14) p.y = -14;
        }

        const headX = cx + (p.x - p.y) * tileW;
        const headY = cy + (p.x + p.y) * tileH * 0.5;

        // Vệt sáng theo trục
        const tailX = cx + ((p.axis === 'x' ? p.x - p.length : p.x) - (p.axis === 'y' ? p.y - p.length : p.y)) * tileW;
        const tailY = cy + ((p.axis === 'x' ? p.x - p.length : p.x) + (p.axis === 'y' ? p.y - p.length : p.y)) * tileH * 0.5;

        const grad = ctx.createLinearGradient(tailX, tailY, headX, headY);
        grad.addColorStop(0, `hsla(${p.hue}, 95%, 60%, 0)`);
        grad.addColorStop(1, `hsla(${p.hue}, 95%, 60%, ${p.alpha})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(tailX, tailY);
        ctx.lineTo(headX, headY);
        ctx.stroke();

        // Đầu xung nhịp phát sáng
        ctx.fillStyle = `hsla(${p.hue}, 100%, 75%, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(headX, headY, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 4. Lớp gradient mờ nhẹ ở 4 góc để hòa vào nền ứng dụng
    const bgGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(width, height) * 0.65);
    if (isLight) {
      bgGrad.addColorStop(0, 'rgba(245, 243, 241, 0)');
      bgGrad.addColorStop(0.7, 'rgba(245, 243, 241, 0.45)');
      bgGrad.addColorStop(1, 'rgba(245, 243, 241, 0.94)');
    } else {
      bgGrad.addColorStop(0, 'rgba(8, 8, 11, 0)');
      bgGrad.addColorStop(0.7, 'rgba(8, 8, 11, 0.45)');
      bgGrad.addColorStop(1, 'rgba(8, 8, 11, 0.95)');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    if (!isReduced) {
      time += 16;
      animId = requestAnimationFrame(draw);
    }
  }

  // Tạm dừng khi tab ẩn để tiết kiệm tài nguyên
  function onVisibilityChange() {
    if (document.hidden) {
      if (animId) {
        cancelAnimationFrame(animId);
        animId = null;
      }
    } else {
      if (!animId && !isReduced && !isDestroyed) {
        animId = requestAnimationFrame(draw);
      }
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange);

  // Khởi động vòng lặp vẽ
  draw();

  return {
    destroy: () => {
      isDestroyed = true;
      if (animId) cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    },
  };
}
