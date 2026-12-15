/**
 * 3D Perspective Projection (Pitch & Yaw) berbasis Homography / 3D Rotation + Affine Triangle Subdivision.
 * Menghasilkan efek trapesium 3D sejati (sisi jauh mengecil, sisi dekat membesar) di HTML5 2D Canvas
 * dengan kecepatan real-time (< 4ms) dan transparansi penuh.
 */

function projectPoint3D(u, v, width, height, pitchDeg, yawDeg, focal) {
  // Koordinat terpusat [-w/2..w/2, -h/2..h/2]
  const x = (u - 0.5) * width;
  const y = (v - 0.5) * height;

  const rx = (pitchDeg * Math.PI) / 180;
  const ry = (yawDeg * Math.PI) / 180;

  // 1. Rotasi X (Pitch: miring vertikal depan/belakang)
  const cosX = Math.cos(rx);
  const sinX = Math.sin(rx);
  const y1 = y * cosX;
  const z1 = y * sinX;
  const x1 = x;

  // 2. Rotasi Y (Yaw: miring horizontal kiri/kanan)
  const cosY = Math.cos(ry);
  const sinY = Math.sin(ry);
  const x2 = x1 * cosY + z1 * sinY;
  const z2 = -x1 * sinY + z1 * cosY;
  const y2 = y1;

  // 3. Proyeksi Perspektif
  const safeDenom = Math.max(focal * 0.25, focal - z2);
  const scale = focal / safeDenom;

  return {
    x: x2 * scale,
    y: y2 * scale,
  };
}

function drawTexturedTriangle(ctx, img, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
  const denom = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
  if (Math.abs(denom) < 1e-6) return;

  const a = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / denom;
  const c = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / denom;
  const e =
    (dx0 * (sx1 * sy2 - sx2 * sy1) +
      dx1 * (sx2 * sy0 - sx0 * sy2) +
      dx2 * (sx0 * sy1 - sx1 * sy0)) /
    denom;

  const b = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / denom;
  const d = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / denom;
  const f =
    (dy0 * (sx1 * sy2 - sx2 * sy1) +
      dy1 * (sx2 * sy0 - sx0 * sy2) +
      dy2 * (sx0 * sy1 - sx1 * sy0)) /
    denom;

  // Ekspansi tipis 0.55px dari centroid segitiga untuk menghilangkan celah sub-piksel antar segitiga
  const cx = (dx0 + dx1 + dx2) / 3;
  const cy = (dy0 + dy1 + dy2) / 3;
  const expand = (px, py) => {
    const vx = px - cx;
    const vy = py - cy;
    const len = Math.hypot(vx, vy) || 1;
    return [px + (vx / len) * 0.55, py + (vy / len) * 0.55];
  };
  const [ex0, ey0] = expand(dx0, dy0);
  const [ex1, ey1] = expand(dx1, dy1);
  const [ex2, ey2] = expand(dx2, dy2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ex0, ey0);
  ctx.lineTo(ex1, ey1);
  ctx.lineTo(ex2, ey2);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/**
 * Render sourceCanvas dengan proyeksi 3D perspektif (Pitch & Yaw) ke targetCanvas
 * sambil otomatis melakukan fit agar sudut yang membesar tidak terpotong di tepi.
 */
export function renderPerspectiveWarp(sourceCanvas, targetCanvas, pitchDeg = 0, yawDeg = 0) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (!w || !h) return;

  const ctx = targetCanvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  const focal = Math.max(w, h) * 1.9;
  const cols = 12;
  const rows = 12;

  // Hitung 4 sudut untuk auto-fit scale supaya hasil tilt tetap utuh dalam dimensi (w, h)
  const corners = [
    projectPoint3D(0, 0, w, h, pitchDeg, yawDeg, focal),
    projectPoint3D(1, 0, w, h, pitchDeg, yawDeg, focal),
    projectPoint3D(1, 1, w, h, pitchDeg, yawDeg, focal),
    projectPoint3D(0, 1, w, h, pitchDeg, yawDeg, focal),
  ];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const pt of corners) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const projW = Math.max(1, maxX - minX);
  const projH = Math.max(1, maxY - minY);
  const fitScale = Math.min(1, (w * 0.98) / projW, (h * 0.98) / projH);
  const offsetX = w / 2 - ((minX + maxX) / 2) * fitScale;
  const offsetY = h / 2 - ((minY + maxY) / 2) * fitScale;

  // Bangun grid vertex (cols+1) x (rows+1)
  const grid = new Array(rows + 1);
  for (let r = 0; r <= rows; r += 1) {
    grid[r] = new Array(cols + 1);
    const v = r / rows;
    for (let c = 0; c <= cols; c += 1) {
      const u = c / cols;
      const p = projectPoint3D(u, v, w, h, pitchDeg, yawDeg, focal);
      grid[r][c] = {
        sx: u * w,
        sy: v * h,
        dx: p.x * fitScale + offsetX,
        dy: p.y * fitScale + offsetY,
      };
    }
  }

  // Gambar 2 segitiga per quad
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const p00 = grid[r][c];
      const p10 = grid[r][c + 1];
      const p11 = grid[r + 1][c + 1];
      const p01 = grid[r + 1][c];

      drawTexturedTriangle(
        ctx,
        sourceCanvas,
        p00.sx,
        p00.sy,
        p10.sx,
        p10.sy,
        p11.sx,
        p11.sy,
        p00.dx,
        p00.dy,
        p10.dx,
        p10.dy,
        p11.dx,
        p11.dy
      );
      drawTexturedTriangle(
        ctx,
        sourceCanvas,
        p00.sx,
        p00.sy,
        p11.sx,
        p11.sy,
        p01.sx,
        p01.sy,
        p00.dx,
        p00.dy,
        p11.dx,
        p11.dy,
        p01.dx,
        p01.dy
      );
    }
  }
}
