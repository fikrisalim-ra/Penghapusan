import { Point } from 'fabric';
import { getCanvasInstance } from './canvasRegistry';
import { useEditorStore } from '../store/useEditorStore';

const MIN_ZOOM = 0.05;
const MAX_ZOOM = 16;

let checkerboardPatternCanvas = null;

function getCheckerboardTile() {
  if (checkerboardPatternCanvas) return checkerboardPatternCanvas;
  const tile = document.createElement('canvas');
  const size = 16;
  tile.width = size * 2;
  tile.height = size * 2;
  const ctx = tile.getContext('2d');
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(0, 0, size * 2, size * 2);
  ctx.fillStyle = '#363636';
  ctx.fillRect(0, 0, size, size);
  ctx.fillRect(size, size, size, size);
  checkerboardPatternCanvas = tile;
  return tile;
}

/**
 * Gambar Artboard transparan (checkerboard + subtle shadow + border)
 * langsung di bawah objek canvas, mengikuti pan & zoom secara real-time.
 */
export function renderArtboardBackdrop(canvas, ctx) {
  if (!canvas || !ctx || canvas.__isExporting) return;
  const { width, height } = useEditorStore.getState().artboard;
  const vpt = canvas.viewportTransform;
  if (!vpt) return;

  ctx.save();
  ctx.transform(vpt[0], vpt[1], vpt[2], vpt[3], vpt[4], vpt[5]);

  // Subtle drop shadow around artboard
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 24 / Math.max(vpt[0], 0.25);
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 6 / Math.max(vpt[0], 0.25);
  ctx.fillStyle = '#2a2a2a';
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // Checkerboard fill (skala pola agar tetap nyaman dilihat saat zoom in/out)
  const tile = getCheckerboardTile();
  const pattern = ctx.createPattern(tile, 'repeat');
  if (pattern) {
    const invScale = 1 / Math.max(vpt[0], 0.15);
    const matrix = new DOMMatrix().scale(invScale, invScale);
    pattern.setTransform(matrix);
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

/**
 * Gambar outline artboard tipis di atas objek agar batas area export selalu jelas
 */
export function renderArtboardFrame(canvas, ctx) {
  if (!canvas || !ctx || canvas.__isExporting) return;
  const { width, height } = useEditorStore.getState().artboard;
  const vpt = canvas.viewportTransform;
  if (!vpt) return;

  ctx.save();
  ctx.transform(vpt[0], vpt[1], vpt[2], vpt[3], vpt[4], vpt[5]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
  ctx.lineWidth = 1 / Math.max(vpt[0], 0.1);
  ctx.strokeRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Zoom presisi ke titik kursor (persis feel Illustrator & Penghitaman)
 */
export function zoomToScreenPoint(newZoom, offsetX, offsetY) {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, newZoom));
  canvas.zoomToPoint(new Point(offsetX, offsetY), clamped);
  useEditorStore.getState().setZoom(clamped);
  canvas.requestRenderAll();
}

/**
 * Zoom ke tengah viewport
 */
export function zoomToCenter(newZoom) {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  zoomToScreenPoint(newZoom, canvas.getWidth() / 2, canvas.getHeight() / 2);
}

/**
 * Fit seluruh Artboard ke tengah layar dengan padding nyaman
 */
export function fitArtboardToView(padding = 48) {
  const canvas = getCanvasInstance();
  if (!canvas) return;

  const { width: abW, height: abH } = useEditorStore.getState().artboard;
  const cw = canvas.getWidth();
  const ch = canvas.getHeight();
  if (!cw || !ch || !abW || !abH) return;

  const availW = Math.max(120, cw - padding * 2);
  const availH = Math.max(120, ch - padding * 2);
  const scale = Math.max(MIN_ZOOM, Math.min(availW / abW, availH / abH, 1.5));

  const panX = (cw - abW * scale) / 2;
  const panY = (ch - abH * scale) / 2;

  canvas.setViewportTransform([scale, 0, 0, scale, panX, panY]);
  useEditorStore.getState().setZoom(scale);
  canvas.requestRenderAll();
}

/**
 * Reset zoom ke 100% dan posisikan artboard di tengah
 */
export function resetZoom100() {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const { width: abW, height: abH } = useEditorStore.getState().artboard;
  const cw = canvas.getWidth();
  const ch = canvas.getHeight();
  const panX = (cw - abW) / 2;
  const panY = (ch - abH) / 2;

  canvas.setViewportTransform([1, 0, 0, 1, panX, panY]);
  useEditorStore.getState().setZoom(1);
  canvas.requestRenderAll();
}

/**
 * Ubah ukuran artboard dokumen
 */
export function resizeArtboard(width, height, { shouldFit = true } = {}) {
  const w = Math.max(16, Math.min(8192, Math.round(Number(width) || 1080)));
  const h = Math.max(16, Math.min(8192, Math.round(Number(height) || 1080)));
  useEditorStore.getState().setArtboard({ width: w, height: h });

  const canvas = getCanvasInstance();
  if (canvas) {
    if (shouldFit) {
      fitArtboardToView();
    } else {
      canvas.requestRenderAll();
    }
  }
}
