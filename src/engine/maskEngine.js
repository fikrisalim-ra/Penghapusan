import { createId } from '../utils/id';
import { TOOL_IDS } from '../constants/tools';
import { useEditorStore } from '../store/useEditorStore';
import { renderPerspectiveWarp } from './perspectiveEngine';

/**
 * Penyimpanan in-memory untuk asset non-destruktif setiap layer:
 * - originalAssets: Map<assetId, { img, blob, objectUrl, width, height, cachedImageData? }>
 * - maskAssets: Map<maskId, HTMLCanvasElement> (alpha channel menentukan area yang tampil)
 */
const originalAssets = new Map();
const maskAssets = new Map();

// Reusable scratch canvases untuk performa 60fps saat melukis dengan Live Mask Overlay / Ghost Original / 3D Tilt
let scratchMaskedCanvas = null;
let scratchRedOverlayCanvas = null;
let scratchFlatTiltCanvas = null;

function getScratchCanvas(existing, width, height) {
  const c = existing || document.createElement('canvas');
  if (c.width !== width || c.height !== height) {
    c.width = width;
    c.height = height;
  }
  return c;
}

export function registerOriginalAsset({ img, blob, objectUrl }) {
  const assetId = createId('orig');
  originalAssets.set(assetId, {
    img,
    blob,
    objectUrl,
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    cachedImageData: null,
  });
  return assetId;
}

export function getOriginalAsset(assetId) {
  return originalAssets.get(assetId) || null;
}

export function getOriginalImageData(assetId) {
  const asset = originalAssets.get(assetId);
  if (!asset) return null;
  if (asset.cachedImageData) return asset.cachedImageData;

  const off = document.createElement('canvas');
  off.width = asset.width;
  off.height = asset.height;
  const ctx = off.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(asset.img, 0, 0, asset.width, asset.height);
  const imageData = ctx.getImageData(0, 0, asset.width, asset.height);
  asset.cachedImageData = imageData;
  return imageData;
}

export function registerMaskCanvas(canvasEl) {
  const maskId = createId('mask');
  maskAssets.set(maskId, canvasEl);
  return maskId;
}

export function getMaskCanvas(maskId) {
  return maskAssets.get(maskId) || null;
}

export function cloneMaskAsset(maskId) {
  const src = maskAssets.get(maskId);
  if (!src) return null;
  const copy = document.createElement('canvas');
  copy.width = src.width;
  copy.height = src.height;
  const ctx = copy.getContext('2d');
  ctx.drawImage(src, 0, 0);
  return registerMaskCanvas(copy);
}

export function createFullOpaqueMask(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  return registerMaskCanvas(canvas);
}

/**
 * Copy-on-Write mask baru agar setiap operasi (Brush stroke, Magic Wand, Pen) punya snapshot Undo sendiri
 */
export function prepareWritableMask(fabricObj) {
  if (!fabricObj || !fabricObj.originalAssetId) return null;
  const asset = getOriginalAsset(fabricObj.originalAssetId);
  if (!asset) return null;

  let nextMaskId;
  if (fabricObj.maskAssetId && maskAssets.has(fabricObj.maskAssetId)) {
    nextMaskId = cloneMaskAsset(fabricObj.maskAssetId);
  } else {
    nextMaskId = createFullOpaqueMask(asset.width, asset.height);
  }

  fabricObj.maskAssetId = nextMaskId;
  fabricObj.hasCutout = true;

  return {
    maskId: nextMaskId,
    maskCanvas: getMaskCanvas(nextMaskId),
    width: asset.width,
    height: asset.height,
  };
}

export function createMaskFromAlphaImage(cutoutImg, targetWidth, targetHeight) {
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = targetWidth;
  maskCanvas.height = targetHeight;
  const ctx = maskCanvas.getContext('2d');

  ctx.clearRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(cutoutImg, 0, 0, targetWidth, targetHeight);

  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.globalCompositeOperation = 'source-over';

  return registerMaskCanvas(maskCanvas);
}

function traceRoundedRect(ctx, x, y, w, h, radius) {
  const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Hitung opsi visual preview untuk sebuah layer berdasarkan state editor saat ini:
 * - Hold Original (` / \): selalu menampilkan gambar asli 100% tanpa overlay.
 * - Saat Export: murni cutout tanpa overlay merah / ghost original.
 * - Saat Brush (B / E) aktif pada layer target:
 *   - Live Mask Overlay (toggle M): tampilkan overlay merah tipis pada area terhapus.
 *   - Ghost Original (30%) pada Restore Brush (B): tampilkan gambar asli samar 30% di area terhapus.
 */
export function getLayerRenderOptions(fabricObj, overrides = {}) {
  if (overrides.isExporting) {
    return {
      showOriginal: false,
      showMaskOverlay: false,
      showGhostOriginal: false,
    };
  }

  const state = useEditorStore.getState();
  const showOriginal =
    overrides.showOriginal !== undefined ? overrides.showOriginal : state.holdOriginal;

  if (showOriginal) {
    return {
      showOriginal: true,
      showMaskOverlay: false,
      showGhostOriginal: false,
    };
  }

  const isBrushActive =
    state.activeTool === TOOL_IDS.BRUSH || state.activeTool === TOOL_IDS.ERASER;
  const isRestoreBrush = state.activeTool === TOOL_IDS.BRUSH;
  const isTargetLayer =
    fabricObj &&
    (state.selectedIds.includes(fabricObj.layerId) ||
      state.lastActiveImageLayerId === fabricObj.layerId);

  const showMaskOverlay =
    overrides.showMaskOverlay !== undefined
      ? overrides.showMaskOverlay
      : Boolean(
          isTargetLayer &&
            ((isBrushActive && state.brushSettings.showMaskOverlay) ||
              (!isBrushActive && state.brushSettings.pinnedMaskOverlay))
        );

  const showGhostOriginal =
    overrides.showGhostOriginal !== undefined
      ? overrides.showGhostOriginal
      : Boolean(isRestoreBrush && isTargetLayer && state.brushSettings.ghostOriginal);

  return {
    showOriginal: false,
    showMaskOverlay,
    showGhostOriginal,
  };
}

/**
 * Menghasilkan composite HTMLCanvasElement untuk sebuah FabricImage layer:
 * Original Image + Non-Destructive Alpha Mask + Rounded Corners + PhotoKit Overlays (optional)
 */
export function buildCompositeCanvas({
  originalAssetId,
  maskAssetId,
  cornerRadius = 0,
  pitch3d = 0,
  yaw3d = 0,
  showOriginal = false,
  showMaskOverlay = false,
  showGhostOriginal = false,
  targetCanvas = null,
}) {
  const asset = getOriginalAsset(originalAssetId);
  if (!asset) return null;

  const { img, width, height } = asset;
  const needsTilt = !showOriginal && (Math.abs(pitch3d) > 0.1 || Math.abs(yaw3d) > 0.1);

  const out =
    targetCanvas && targetCanvas.width === width && targetCanvas.height === height
      ? targetCanvas
      : document.createElement('canvas');

  if (out.width !== width || out.height !== height) {
    out.width = width;
    out.height = height;
  }

  // Jika ada 3D Perspective Tilt (Pitch/Yaw), gambar dulu versi datar ke scratch canvas lalu warp ke `out`
  const drawTarget = needsTilt
    ? (scratchFlatTiltCanvas = getScratchCanvas(scratchFlatTiltCanvas, width, height))
    : out;

  const ctx = drawTarget.getContext('2d');
  ctx.clearRect(0, 0, width, height);

  if (cornerRadius > 0 && !showOriginal) {
    ctx.save();
    traceRoundedRect(ctx, 0, 0, width, height, cornerRadius);
    ctx.clip();
  }

  const maskCanvas = !showOriginal && maskAssetId ? getMaskCanvas(maskAssetId) : null;

  if (!maskCanvas) {
    ctx.drawImage(img, 0, 0, width, height);
  } else if (!showMaskOverlay && !showGhostOriginal) {
    ctx.drawImage(img, 0, 0, width, height);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(maskCanvas, 0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
  } else {
    if (showGhostOriginal) {
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.drawImage(img, 0, 0, width, height);
      ctx.restore();
    }

    if (showMaskOverlay) {
      scratchRedOverlayCanvas = getScratchCanvas(scratchRedOverlayCanvas, width, height);
      const rCtx = scratchRedOverlayCanvas.getContext('2d');
      rCtx.clearRect(0, 0, width, height);
      rCtx.fillStyle = 'rgba(239, 68, 68, 0.36)';
      rCtx.fillRect(0, 0, width, height);
      rCtx.globalCompositeOperation = 'destination-out';
      rCtx.drawImage(maskCanvas, 0, 0, width, height);
      rCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(scratchRedOverlayCanvas, 0, 0, width, height);
    }

    scratchMaskedCanvas = getScratchCanvas(scratchMaskedCanvas, width, height);
    const mCtx = scratchMaskedCanvas.getContext('2d');
    mCtx.clearRect(0, 0, width, height);
    mCtx.drawImage(img, 0, 0, width, height);
    mCtx.globalCompositeOperation = 'destination-in';
    mCtx.drawImage(maskCanvas, 0, 0, width, height);
    mCtx.globalCompositeOperation = 'source-over';

    ctx.drawImage(scratchMaskedCanvas, 0, 0, width, height);
  }

  if (cornerRadius > 0 && !showOriginal) {
    ctx.restore();
  }

  if (needsTilt) {
    renderPerspectiveWarp(drawTarget, out, pitch3d, yaw3d);
  }

  return out;
}

/**
 * Terapkan ulang composite canvas ke satu objek FabricImage (reuse buffer untuk 60fps)
 */
export function applyCompositeToFabricImage(fabricObj, overrides = {}) {
  if (!fabricObj || !fabricObj.originalAssetId) return false;
  const asset = getOriginalAsset(fabricObj.originalAssetId);
  if (!asset) return false;

  const opts = getLayerRenderOptions(fabricObj, overrides);

  const existingEl = fabricObj.getElement?.();
  const reusableCanvas =
    existingEl instanceof HTMLCanvasElement &&
    existingEl.width === asset.width &&
    existingEl.height === asset.height
      ? existingEl
      : null;

  const composite = buildCompositeCanvas({
    originalAssetId: fabricObj.originalAssetId,
    maskAssetId: fabricObj.maskAssetId,
    cornerRadius: fabricObj.cornerRadius || 0,
    pitch3d: fabricObj.pitch3d || 0,
    yaw3d: fabricObj.yaw3d || 0,
    showOriginal: opts.showOriginal,
    showMaskOverlay: opts.showMaskOverlay,
    showGhostOriginal: opts.showGhostOriginal,
    targetCanvas: reusableCanvas,
  });

  if (!composite) return false;

  composite.dataset.assetUrl = asset.objectUrl;
  if (composite !== existingEl) {
    fabricObj.setElement(composite);
  }
  fabricObj.set({
    width: asset.width,
    height: asset.height,
    dirty: true,
  });

  return true;
}

export function traverseCanvasObjects(objects, callback) {
  if (!Array.isArray(objects)) return;
  for (const obj of objects) {
    callback(obj);
    if (typeof obj.getObjects === 'function') {
      traverseCanvasObjects(obj.getObjects(), callback);
    }
  }
}

export function refreshAllLayerComposites(canvas, overrides = {}) {
  if (!canvas) return;
  traverseCanvasObjects(canvas.getObjects(), (obj) => {
    if (obj.originalAssetId) {
      applyCompositeToFabricImage(obj, overrides);
    }
    if (typeof obj.getObjects === 'function') {
      obj.set('dirty', true);
    }
  });
  canvas.requestRenderAll();
}

export function generateLayerThumbnail(fabricObj) {
  if (!fabricObj) return null;
  if (fabricObj.originalAssetId) {
    const composite = buildCompositeCanvas({
      originalAssetId: fabricObj.originalAssetId,
      maskAssetId: fabricObj.maskAssetId,
      cornerRadius: fabricObj.cornerRadius || 0,
      pitch3d: fabricObj.pitch3d || 0,
      yaw3d: fabricObj.yaw3d || 0,
      showOriginal: false,
      showMaskOverlay: false,
      showGhostOriginal: false,
    });
    if (!composite) return null;
    const thumb = document.createElement('canvas');
    const maxDim = 40;
    const ratio = Math.min(maxDim / composite.width, maxDim / composite.height, 1);
    thumb.width = Math.max(1, Math.round(composite.width * ratio));
    thumb.height = Math.max(1, Math.round(composite.height * ratio));
    const ctx = thumb.getContext('2d');
    ctx.drawImage(composite, 0, 0, thumb.width, thumb.height);
    return thumb.toDataURL('image/png');
  }
  return null;
}
