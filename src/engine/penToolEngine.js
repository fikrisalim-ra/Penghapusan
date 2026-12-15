import { getCanvasInstance } from './canvasRegistry';
import { applyCompositeToFabricImage, prepareWritableMask } from './maskEngine';
import { findLayerById, syncLayersFromCanvas } from './layerSync';
import { layerLocalToScenePoint } from './coordinateMapper';
import { createVectorShapeFromScenePoints } from './shapeEngine';
import { pushHistory } from './historyManager';
import { useEditorStore } from '../store/useEditorStore';

function clonePenSnapshot(penPath) {
  return {
    mode: penPath.mode || 'mask',
    layerId: penPath.layerId,
    points: penPath.points.map((p) => ({ ...p })),
    closed: penPath.closed,
    selectedPointIndex: penPath.selectedPointIndex,
  };
}

/**
 * Tracing vector path Bézier ke 2D Canvas Context dalam koordinat lokal mask.
 */
export function traceBezierPath(ctx, points, closed = true) {
  if (!points || points.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    ctx.bezierCurveTo(prev.outX, prev.outY, curr.inX, curr.inY, curr.x, curr.y);
  }

  if (closed && points.length >= 3) {
    const last = points[points.length - 1];
    const first = points[0];
    ctx.bezierCurveTo(last.outX, last.outY, first.inX, first.inY, first.x, first.y);
    ctx.closePath();
  }
}

/**
 * Konversi Pen Path aktif (baik mode 'shape' maupun mode 'mask') menjadi Vector Shape Layer (fabric.Path)
 */
export function convertPenPathToVectorShape() {
  const store = useEditorStore.getState();
  const { mode, layerId, points, closed } = store.penPath;

  if (!points || points.length < 2) {
    store.showToast('Buat minimal 2 titik path terlebih dahulu', 'info');
    return false;
  }

  let scenePoints = points;
  if (mode === 'mask' && layerId) {
    const found = findLayerById(layerId);
    const fabricObj = found?.obj;
    if (!fabricObj) {
      store.showToast('Layer referensi tidak ditemukan', 'error');
      return false;
    }
    scenePoints = points.map((p) => {
      const a = layerLocalToScenePoint(fabricObj, p.x, p.y);
      const ih = layerLocalToScenePoint(fabricObj, p.inX, p.inY);
      const oh = layerLocalToScenePoint(fabricObj, p.outX, p.outY);
      return {
        x: a.x,
        y: a.y,
        inX: ih.x,
        inY: ih.y,
        outX: oh.x,
        outY: oh.y,
      };
    });
  }

  const created = createVectorShapeFromScenePoints(scenePoints, closed || points.length >= 3);
  if (created) {
    store.clearPenPath();
    return true;
  }
  return false;
}

/**
 * Tutup path Pen Tool (tombol Enter atau klik titik pertama).
 * Dual-Mode ala Adobe Illustrator:
 * - Mode 'shape' (tidak ada gambar terpilih) -> otomatis ubah menjadi Vector Shape Layer (fabric.Path)!
 * - Mode 'mask' (ada layer gambar terpilih) -> tutup path dan tampilkan opsi Cutout Mask + Convert to Shape.
 */
export function closePenPath() {
  const store = useEditorStore.getState();
  const { mode, points, closed } = store.penPath;
  if (closed) return true;
  if (points.length < 3) {
    store.showToast('Minimal butuh 3 titik anchor untuk menutup path', 'info');
    return false;
  }

  if (mode === 'shape') {
    store.setPenPath({ closed: true });
    return convertPenPathToVectorShape();
  }

  store.pushPenHistorySnapshot();
  store.setPenPath({ closed: true });
  return true;
}

/**
 * Hapus titik terakhir (tombol Backspace saat Pen Tool aktif)
 */
export function removeLastPenPoint() {
  const store = useEditorStore.getState();
  const { points, closed } = store.penPath;
  if (points.length === 0) return;

  store.pushPenHistorySnapshot();

  if (closed) {
    store.setPenPath({ closed: false });
    return;
  }

  const next = points.slice(0, -1);
  if (next.length === 0) {
    useEditorStore.setState((s) => ({
      penPath: {
        mode: 'mask',
        layerId: null,
        points: [],
        closed: false,
        selectedPointIndex: -1,
      },
      penHistory: s.penHistory,
      penRedoHistory: [],
    }));
  } else {
    store.setPenPath({
      points: next,
      selectedPointIndex: Math.min(store.penPath.selectedPointIndex, next.length - 1),
    });
  }
}

/**
 * Context-Aware Smart Undo untuk Pen Tool & Direct Select
 */
export function undoPenPath() {
  const state = useEditorStore.getState();
  const { penPath, penHistory, penRedoHistory } = state;

  if (penPath.points.length === 0) {
    return false;
  }

  const currentSnap = clonePenSnapshot(penPath);

  if (penHistory.length > 0) {
    const prevSnap = penHistory[penHistory.length - 1];
    const nextHistory = penHistory.slice(0, -1);
    const nextRedo = [...penRedoHistory, currentSnap];

    useEditorStore.setState({
      penPath: clonePenSnapshot(prevSnap),
      penHistory: nextHistory,
      penRedoHistory: nextRedo,
    });
    state.showToast(
      prevSnap.points.length === 0 ? 'Pen path kosong (Undo)' : 'Undo titik Pen',
      'info'
    );
    return true;
  }

  const nextPoints = penPath.closed ? penPath.points : penPath.points.slice(0, -1);
  useEditorStore.setState({
    penPath:
      nextPoints.length === 0
        ? { mode: 'mask', layerId: null, points: [], closed: false, selectedPointIndex: -1 }
        : {
            ...penPath,
            points: nextPoints,
            closed: false,
            selectedPointIndex: nextPoints.length - 1,
          },
    penRedoHistory: [...penRedoHistory, currentSnap],
  });
  state.showToast('Undo titik Pen', 'info');
  return true;
}

/**
 * Context-Aware Smart Redo untuk Pen Tool & Direct Select
 */
export function redoPenPath() {
  const state = useEditorStore.getState();
  const { penPath, penHistory, penRedoHistory } = state;

  if (penRedoHistory.length === 0) {
    return false;
  }

  const nextSnap = penRedoHistory[penRedoHistory.length - 1];
  const remainingRedo = penRedoHistory.slice(0, -1);
  const currentSnap = clonePenSnapshot(penPath);

  useEditorStore.setState({
    penPath: clonePenSnapshot(nextSnap),
    penHistory: [...penHistory, currentSnap],
    penRedoHistory: remainingRedo,
  });
  state.showToast('Redo titik Pen', 'info');
  return true;
}

/**
 * Terapkan path Pen Tool (mode mask) ke maskCanvas milik layer target.
 */
export function applyPenPathToMask(action = 'erase') {
  const store = useEditorStore.getState();
  const canvas = getCanvasInstance();
  const { mode, layerId, points, closed } = store.penPath;

  if (mode !== 'mask' || !canvas || !layerId || points.length < 3 || !closed) {
    store.showToast('Tutup path terlebih dahulu pada layer gambar', 'info');
    return false;
  }

  const found = findLayerById(layerId);
  const fabricObj = found?.obj;
  if (!fabricObj || !fabricObj.originalAssetId) {
    store.showToast('Layer target untuk Pen Tool tidak ditemukan', 'error');
    store.clearPenPath();
    return false;
  }

  const writable = prepareWritableMask(fabricObj);
  if (!writable) return false;

  const { width, height, maskCanvas } = writable;
  const feather = Math.max(0, Math.min(5, Number(store.penSettings.feather) || 0));

  const shapeCanvas = document.createElement('canvas');
  shapeCanvas.width = width;
  shapeCanvas.height = height;
  const sCtx = shapeCanvas.getContext('2d');

  if (feather > 0) {
    sCtx.filter = `blur(${feather}px)`;
  }
  sCtx.fillStyle = '#ffffff';
  traceBezierPath(sCtx, points, true);
  sCtx.fill();
  sCtx.filter = 'none';

  const maskCtx = maskCanvas.getContext('2d');
  maskCtx.save();
  if (action === 'erase') {
    maskCtx.globalCompositeOperation = 'destination-out';
  } else if (action === 'restore') {
    maskCtx.globalCompositeOperation = 'source-over';
  } else if (action === 'clip') {
    maskCtx.globalCompositeOperation = 'destination-in';
  }
  maskCtx.drawImage(shapeCanvas, 0, 0);
  maskCtx.restore();

  applyCompositeToFabricImage(fabricObj, {
    showOriginal: store.holdOriginal,
  });

  store.clearPenPath();
  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();

  const labelMap = {
    erase: 'Erase Inside (Subtract)',
    restore: 'Restore Inside',
    clip: 'Keep Only Inside (Clip)',
  };
  store.showToast(`Pen Cutout diterapkan: ${labelMap[action] || action}`, 'success');
  return true;
}
