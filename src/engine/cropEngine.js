import { Point } from 'fabric';
import { getCanvasInstance } from './canvasRegistry';
import { fitArtboardToView } from './artboardManager';
import {
  findLayerById,
  isLayerGroup,
  isSelectionGroup,
  syncLayersFromCanvas,
} from './layerSync';
import {
  applyCompositeToFabricImage,
  getMaskCanvas,
  getOriginalAsset,
  registerMaskCanvas,
  registerOriginalAsset,
} from './maskEngine';
import { getActiveImageLayer, layerLocalToScenePoint } from './coordinateMapper';
import { pushHistory } from './historyManager';
import { TOOL_IDS } from '../constants/tools';
import { useEditorStore } from '../store/useEditorStore';
import { loadImageFromUrl } from '../utils/imageLoader';

export const CROP_RATIOS = [
  { id: 'free', label: 'Free', value: null },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '16:9', label: '16:9', value: 16 / 9 },
  { id: '4:5', label: '4:5', value: 4 / 5 },
  { id: '9:16', label: '9:16', value: 9 / 16 },
];

const MIN_CROP_PX = 16;
let isApplyingCrop = false;

export function getCropRatioValue(ratioId) {
  return CROP_RATIOS.find((r) => r.id === ratioId)?.value || null;
}

/**
 * Cari layer gambar yang sedang terpilih langsung di kanvas (tidak terkunci & terlihat)
 */
function getDirectlySelectedImageLayer() {
  const canvas = getCanvasInstance();
  if (!canvas) return null;
  const active = canvas.getActiveObject();
  if (
    active &&
    !isSelectionGroup(active) &&
    !isLayerGroup(active) &&
    active.originalAssetId &&
    active.visible !== false &&
    !active.layerLocked
  ) {
    return active;
  }
  return null;
}

/**
 * Inisialisasi sesi Crop (Dual-Target):
 * - Jika ada 1 layer gambar yang sedang dipilih (atau preferredTarget === 'image') -> Crop Image Layer tersebut!
 * - Jika tidak ada layer gambar dipilih (atau preferredTarget === 'artboard') -> Crop Artboard!
 */
export function initCropSession(preferredTarget = null) {
  const store = useEditorStore.getState();

  const directImg = getDirectlySelectedImageLayer();
  const targetImg =
    preferredTarget === 'artboard'
      ? null
      : preferredTarget === 'image'
        ? directImg || getActiveImageLayer()
        : directImg;

  if (targetImg) {
    const asset = getOriginalAsset(targetImg.originalAssetId);
    if (asset) {
      store.setCropState({
        active: true,
        target: 'image',
        layerId: targetImg.layerId,
        maxWidth: asset.width,
        maxHeight: asset.height,
        x: 0,
        y: 0,
        width: asset.width,
        height: asset.height,
        ratio: 'free',
      });
      return;
    }
  }

  const { width, height } = store.artboard;
  store.setCropState({
    active: true,
    target: 'artboard',
    layerId: null,
    maxWidth: width,
    maxHeight: height,
    x: 0,
    y: 0,
    width,
    height,
    ratio: 'free',
  });
}

/**
 * Berpindah cepat antara mode Crop Image Layer dan Crop Artboard
 */
export function switchCropTarget(nextTarget) {
  const store = useEditorStore.getState();
  if (nextTarget === 'image') {
    const imgObj = getDirectlySelectedImageLayer() || getActiveImageLayer();
    if (!imgObj) {
      store.showToast('Tidak ada layer gambar yang bisa di-crop', 'info');
      return;
    }
    const canvas = getCanvasInstance();
    if (canvas && canvas.getObjects().includes(imgObj)) {
      canvas.setActiveObject(imgObj);
      canvas.requestRenderAll();
      syncLayersFromCanvas();
    }
    initCropSession('image');
  } else {
    initCropSession('artboard');
  }
}

/**
 * Terapkan preset rasio crop dan posisikan di tengah gambar (mode image) atau tengah artboard (mode artboard)
 */
export function setCropRatioPreset(ratioId) {
  const store = useEditorStore.getState();
  const { cropState, artboard } = store;
  const boundW = cropState.target === 'image' ? cropState.maxWidth : artboard.width;
  const boundH = cropState.target === 'image' ? cropState.maxHeight : artboard.height;
  const targetRatio = getCropRatioValue(ratioId);

  if (!targetRatio) {
    store.setCropState({ ratio: 'free' });
    return;
  }

  let newW = boundW;
  let newH = boundW / targetRatio;
  if (newH > boundH) {
    newH = boundH;
    newW = boundH * targetRatio;
  }

  newW = Math.max(MIN_CROP_PX, Math.round(newW));
  newH = Math.max(MIN_CROP_PX, Math.round(newH));

  store.setCropState({
    active: true,
    ratio: ratioId,
    width: newW,
    height: newH,
    x: Math.round((boundW - newW) / 2),
    y: Math.round((boundH - newH) / 2),
  });
}

/**
 * Update manual dimensi Width / Height (px) kotak crop dari Properties Panel
 */
export function updateCropBoxSize(nextW, nextH) {
  const store = useEditorStore.getState();
  const { cropState } = store;
  const isImg = cropState.target === 'image';
  const limitW = isImg ? cropState.maxWidth : 8192;
  const limitH = isImg ? cropState.maxHeight : 8192;

  const w = Math.max(MIN_CROP_PX, Math.min(limitW, Math.round(Number(nextW) || cropState.width)));
  const h = Math.max(MIN_CROP_PX, Math.min(limitH, Math.round(Number(nextH) || cropState.height)));

  let x = cropState.x;
  let y = cropState.y;
  if (isImg) {
    x = Math.max(0, Math.min(limitW - w, x));
    y = Math.max(0, Math.min(limitH - h, y));
  }

  store.setCropState({ x, y, width: w, height: h });
}

function canvasToPngBlob(canvasEl) {
  return new Promise((resolve, reject) => {
    canvasEl.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Gagal memproses hasil crop gambar.'));
    }, 'image/png');
  });
}

/**
 * Crop khusus untuk 1 layer gambar terpilih (non-destruktif terhadap Undo stack!):
 * - Memotong original image & cutout mask (jika ada) ke asset ID baru, sehingga Ctrl+Z mengembalikan gambar penuh utuh.
 * - Menjaga posisi visual bagian gambar yang tersisa tetap diam presisi di tempatnya walau sudah di-scale/rotate/flip!
 */
async function applyImageLayerCrop() {
  const store = useEditorStore.getState();
  const canvas = getCanvasInstance();
  const { cropState } = store;

  const found = findLayerById(cropState.layerId);
  const fabricObj = found?.obj;
  if (!canvas || !fabricObj || !fabricObj.originalAssetId) {
    store.showToast('Layer gambar target crop tidak ditemukan', 'error');
    cancelCrop();
    return false;
  }

  const asset = getOriginalAsset(fabricObj.originalAssetId);
  if (!asset) {
    cancelCrop();
    return false;
  }

  const cx = Math.max(0, Math.min(asset.width - MIN_CROP_PX, Math.round(cropState.x)));
  const cy = Math.max(0, Math.min(asset.height - MIN_CROP_PX, Math.round(cropState.y)));
  const cw = Math.max(MIN_CROP_PX, Math.min(asset.width - cx, Math.round(cropState.width)));
  const ch = Math.max(MIN_CROP_PX, Math.min(asset.height - cy, Math.round(cropState.height)));

  if (cx === 0 && cy === 0 && cw === asset.width && ch === asset.height) {
    store.setCropState({ active: false });
    store.setActiveTool(TOOL_IDS.SELECT);
    store.showToast('Ukuran gambar tidak berubah', 'info');
    return true;
  }

  // 1. Hitung titik pusat kotak crop di koordinat scene SEBELUM dimensi objek berubah
  const cropCenterScene = layerLocalToScenePoint(fabricObj, cx + cw / 2, cy + ch / 2);

  // 2. Potong Original Image ke asset baru (old originalAssetId tetap utuh untuk Undo!)
  const croppedImgCanvas = document.createElement('canvas');
  croppedImgCanvas.width = cw;
  croppedImgCanvas.height = ch;
  const imgCtx = croppedImgCanvas.getContext('2d');
  imgCtx.drawImage(asset.img, cx, cy, cw, ch, 0, 0, cw, ch);

  const blob = await canvasToPngBlob(croppedImgCanvas);
  const objectUrl = URL.createObjectURL(blob);
  const newImg = await loadImageFromUrl(objectUrl);
  const newOriginalAssetId = registerOriginalAsset({ img: newImg, blob, objectUrl });

  // 3. Jika layer punya Cutout Mask, potong juga maskCanvas di koordinat persis sama!
  let newMaskAssetId = null;
  if (fabricObj.maskAssetId) {
    const oldMask = getMaskCanvas(fabricObj.maskAssetId);
    if (oldMask) {
      const croppedMaskCanvas = document.createElement('canvas');
      croppedMaskCanvas.width = cw;
      croppedMaskCanvas.height = ch;
      const mCtx = croppedMaskCanvas.getContext('2d');
      mCtx.drawImage(oldMask, cx, cy, cw, ch, 0, 0, cw, ch);
      newMaskAssetId = registerMaskCanvas(croppedMaskCanvas);
    }
  }

  // 4. Terapkan asset hasil crop & kembalikan pusatnya persis ke posisi visual sebelum crop
  fabricObj.originalAssetId = newOriginalAssetId;
  fabricObj.maskAssetId = newMaskAssetId;

  // Clamp cornerRadius jika lebih besar dari setengah sisi baru
  if (fabricObj.cornerRadius > 0) {
    fabricObj.cornerRadius = Math.min(fabricObj.cornerRadius, Math.floor(Math.min(cw, ch) / 2));
  }

  applyCompositeToFabricImage(fabricObj, { showOriginal: store.holdOriginal });

  if (cropCenterScene) {
    fabricObj.setPositionByOrigin(
      new Point(cropCenterScene.x, cropCenterScene.y),
      'center',
      'center'
    );
  }
  fabricObj.setCoords();

  if (canvas.getObjects().includes(fabricObj)) {
    canvas.setActiveObject(fabricObj);
  }

  store.setCropState({ active: false });
  store.setActiveTool(TOOL_IDS.SELECT);

  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();

  store.showToast(`Image di-crop: ${cw} × ${ch} px`, 'success');
  return true;
}

/**
 * Terapkan Crop (otomatis jalankan Image Layer Crop atau Artboard Crop sesuai target)
 */
export async function applyCrop() {
  if (isApplyingCrop) return false;
  const store = useEditorStore.getState();
  const canvas = getCanvasInstance();
  const { cropState } = store;

  if (!canvas || !cropState.active) return false;

  isApplyingCrop = true;
  try {
    if (cropState.target === 'image' && cropState.layerId) {
      return await applyImageLayerCrop();
    }

    // Artboard Crop
    const cropX = Math.round(cropState.x);
    const cropY = Math.round(cropState.y);
    const cropW = Math.max(MIN_CROP_PX, Math.round(cropState.width));
    const cropH = Math.max(MIN_CROP_PX, Math.round(cropState.height));

    canvas.discardActiveObject();

    for (const obj of canvas.getObjects()) {
      obj.set({
        left: (obj.left ?? 0) - cropX,
        top: (obj.top ?? 0) - cropY,
      });
      obj.setCoords();
    }

    store.setArtboard({ width: cropW, height: cropH });
    store.setCropState({ active: false });
    store.setActiveTool(TOOL_IDS.SELECT);

    fitArtboardToView(48);
    syncLayersFromCanvas();
    pushHistory();

    store.showToast(`Artboard di-crop: ${cropW} × ${cropH} px`, 'success');
    return true;
  } catch (err) {
    console.error('[Penghapusan] Crop error:', err);
    store.showToast('Gagal menerapkan crop', 'error');
    return false;
  } finally {
    isApplyingCrop = false;
  }
}

export function cancelCrop() {
  const store = useEditorStore.getState();
  store.setCropState({ active: false });
  if (store.activeTool === TOOL_IDS.CROP) {
    store.setActiveTool(TOOL_IDS.SELECT);
  }
}
