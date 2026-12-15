import { getCanvasInstance } from './canvasRegistry';
import { fitArtboardToView } from './artboardManager';
import { syncLayersFromCanvas } from './layerSync';
import { pushHistory } from './historyManager';
import { TOOL_IDS } from '../constants/tools';
import { useEditorStore } from '../store/useEditorStore';

export const CROP_RATIOS = [
  { id: 'free', label: 'Free', value: null },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '16:9', label: '16:9', value: 16 / 9 },
  { id: '4:5', label: '4:5', value: 4 / 5 },
  { id: '9:16', label: '9:16', value: 9 / 16 },
];

export function getCropRatioValue(ratioId) {
  return CROP_RATIOS.find((r) => r.id === ratioId)?.value || null;
}

/**
 * Inisialisasi kotak crop selebar artboard aktif saat tool Crop (C) dibuka
 */
export function initCropSession() {
  const store = useEditorStore.getState();
  const { width, height } = store.artboard;
  store.setCropState({
    active: true,
    x: 0,
    y: 0,
    width,
    height,
    ratio: 'free',
  });
}

/**
 * Terapkan preset rasio crop dan posisikan di tengah artboard
 */
export function setCropRatioPreset(ratioId) {
  const store = useEditorStore.getState();
  const { width: abW, height: abH } = store.artboard;
  const targetRatio = getCropRatioValue(ratioId);

  if (!targetRatio) {
    store.setCropState({ ratio: 'free' });
    return;
  }

  let newW = abW;
  let newH = abW / targetRatio;
  if (newH > abH) {
    newH = abH;
    newW = abH * targetRatio;
  }

  newW = Math.max(16, Math.round(newW));
  newH = Math.max(16, Math.round(newH));

  store.setCropState({
    active: true,
    ratio: ratioId,
    width: newW,
    height: newH,
    x: Math.round((abW - newW) / 2),
    y: Math.round((abH - newH) / 2),
  });
}

/**
 * Update manual dimensi Width / Height (px) kotak crop dari Properties Panel
 */
export function updateCropBoxSize(nextW, nextH) {
  const store = useEditorStore.getState();
  const { cropState } = store;
  const w = Math.max(16, Math.min(8192, Math.round(Number(nextW) || cropState.width)));
  const h = Math.max(16, Math.min(8192, Math.round(Number(nextH) || cropState.height)));

  store.setCropState({ width: w, height: h });
}

/**
 * Terapkan Crop: geser semua layer agar relatif ke (crop.x, crop.y), ubah ukuran Artboard,
 * dan simpan Undo snapshot (Ctrl+Z mengembalikan artboard + posisi layer sekaligus!)
 */
export function applyCrop() {
  const store = useEditorStore.getState();
  const canvas = getCanvasInstance();
  const { cropState } = store;

  if (!canvas || !cropState.active) return false;

  const cropX = Math.round(cropState.x);
  const cropY = Math.round(cropState.y);
  const cropW = Math.max(16, Math.round(cropState.width));
  const cropH = Math.max(16, Math.round(cropState.height));

  canvas.discardActiveObject();

  // Geser seluruh top-level object agar posisi visualnya tepat masuk ke area crop baru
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

  store.showToast(`Crop diterapkan: ${cropW} × ${cropH} px`, 'success');
  return true;
}

export function cancelCrop() {
  const store = useEditorStore.getState();
  store.setCropState({ active: false });
  if (store.activeTool === TOOL_IDS.CROP) {
    store.setActiveTool(TOOL_IDS.SELECT);
  }
}
