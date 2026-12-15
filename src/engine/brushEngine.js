import { getCanvasInstance } from './canvasRegistry';
import { applyCompositeToFabricImage, prepareWritableMask } from './maskEngine';
import { syncLayersFromCanvas } from './layerSync';
import { pushHistory } from './historyManager';
import { useEditorStore } from '../store/useEditorStore';

let activeStroke = null;

/**
 * Gambar 1 dab brush ke maskCanvas dengan hardness (0..100%)
 * mode: 'restore' (alpha 255) | 'erase' (alpha 0)
 */
function paintBrushDab(ctx, x, y, radius, hardness, mode) {
  ctx.save();
  ctx.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';

  if (hardness >= 99 || radius <= 1.5) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const innerRadius = Math.max(0, radius * (hardness / 100));
    const grad = ctx.createRadialGradient(x, y, innerRadius, x, y, radius);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
    grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Mulai 1 stroke brush (Copy-on-Write mask baru agar 1 stroke = 1 langkah Undo)
 */
export function startBrushStroke(fabricObj, localPt, mode) {
  const canvas = getCanvasInstance();
  if (!canvas || !fabricObj || !localPt) return false;

  const writable = prepareWritableMask(fabricObj);
  if (!writable) return false;

  const { size, hardness } = useEditorStore.getState().brushSettings;
  const radius = Math.max(1, size / 2);
  const maskCtx = writable.maskCanvas.getContext('2d');

  activeStroke = {
    fabricObj,
    maskCanvas: writable.maskCanvas,
    maskCtx,
    mode,
    radius,
    hardness,
    lastX: localPt.x,
    lastY: localPt.y,
  };

  paintBrushDab(maskCtx, localPt.x, localPt.y, radius, hardness, mode);
  applyCompositeToFabricImage(fabricObj);
  canvas.requestRenderAll();
  return true;
}

/**
 * Lanjutkan stroke brush dengan interpolasi titik rapat agar sapuan cepat tidak putus-putus
 */
export function continueBrushStroke(localPoints) {
  if (!activeStroke) return;
  const canvas = getCanvasInstance();
  if (!canvas) return;

  const pts = Array.isArray(localPoints) ? localPoints : [localPoints];
  const { fabricObj, maskCtx, mode, radius, hardness } = activeStroke;

  // Spacing rapat ala PhotoKit (0.14 * radius untuk tepi halus, 0.18 * radius untuk keras)
  const spacing = Math.max(0.75, radius * (hardness < 85 ? 0.14 : 0.18));
  let painted = false;

  for (const pt of pts) {
    if (!pt) continue;
    const dx = pt.x - activeStroke.lastX;
    const dy = pt.y - activeStroke.lastY;
    const dist = Math.hypot(dx, dy);

    if (dist < spacing * 0.4) continue;

    const steps = Math.max(1, Math.ceil(dist / spacing));
    for (let i = 1; i <= steps; i += 1) {
      const t = i / steps;
      const x = activeStroke.lastX + dx * t;
      const y = activeStroke.lastY + dy * t;
      paintBrushDab(maskCtx, x, y, radius, hardness, mode);
    }

    activeStroke.lastX = pt.x;
    activeStroke.lastY = pt.y;
    painted = true;
  }

  if (painted) {
    applyCompositeToFabricImage(fabricObj);
    canvas.requestRenderAll();
  }
}

/**
 * Akhiri stroke brush -> update Layers thumbnail & simpan 1 snapshot ke historyManager
 */
export function endBrushStroke() {
  if (!activeStroke) return;
  activeStroke = null;
  syncLayersFromCanvas();
  pushHistory();
}

export function isBrushStrokeActive() {
  return Boolean(activeStroke);
}
