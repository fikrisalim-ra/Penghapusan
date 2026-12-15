import { Point, util } from 'fabric';
import { getCanvasInstance } from './canvasRegistry';
import { findLayerById, isLayerGroup, isSelectionGroup, syncLayersFromCanvas } from './layerSync';
import { useEditorStore } from '../store/useEditorStore';

function isEditableImageObj(obj) {
  return Boolean(obj && obj.originalAssetId && obj.visible !== false && !obj.layerLocked);
}

/**
 * Kumpulkan semua root image layer yang visible & unlocked (urut dari paling atas/terbaru ke bawah)
 */
function getEditableTopLevelImageLayers(canvas) {
  if (!canvas) return [];
  return [...canvas.getObjects()]
    .reverse()
    .filter((obj) => !isLayerGroup(obj) && isEditableImageObj(obj));
}

/**
 * Ambil 1 layer gambar yang sedang aktif untuk operasi Cutout (Brush, Magic Wand, Pen)
 * dengan Auto-Target fallback (anti ribet pilih layer manual):
 * 1. Jika preferredLayerId valid -> pakai itu.
 * 2. Jika activeObject adalah layer gambar valid -> pakai itu.
 * 3. Jika lastActiveImageLayerId di store masih valid -> pakai itu.
 * 4. Jika ada layer gambar di kanvas (misal cuma 1, atau layer gambar teratas) -> pakai itu!
 */
export function getActiveImageLayer(preferredLayerId = null) {
  const canvas = getCanvasInstance();
  if (!canvas) return null;

  if (preferredLayerId) {
    const found = findLayerById(preferredLayerId);
    if (isEditableImageObj(found?.obj)) {
      return found.obj;
    }
  }

  const active = canvas.getActiveObject();
  if (active && !isSelectionGroup(active) && !isLayerGroup(active) && isEditableImageObj(active)) {
    return active;
  }

  const lastId = useEditorStore.getState().lastActiveImageLayerId;
  if (lastId) {
    const found = findLayerById(lastId);
    if (isEditableImageObj(found?.obj)) {
      return found.obj;
    }
  }

  const topImages = getEditableTopLevelImageLayers(canvas);
  if (topImages.length > 0) {
    return topImages[0];
  }

  return null;
}

/**
 * Auto-select layer gambar target di Fabric Canvas & Store saat user berpindah ke tool cutout (W, B, E, P, A)
 * sehingga user tidak perlu klik layer di Layers Panel dulu.
 */
export function ensureAutoTargetImageLayer() {
  const canvas = getCanvasInstance();
  if (!canvas) return null;

  const active = canvas.getActiveObject();
  if (active && !isSelectionGroup(active) && !isLayerGroup(active) && isEditableImageObj(active)) {
    useEditorStore.getState().setLastActiveImageLayerId(active.layerId);
    return active;
  }

  const target = getActiveImageLayer();
  if (!target) return null;

  // Hanya set active di canvas kalau target berada di root canvas
  if (canvas.getObjects().includes(target)) {
    canvas.setActiveObject(target);
    canvas.requestRenderAll();
  }
  useEditorStore.getState().setLastActiveImageLayerId(target.layerId);
  syncLayersFromCanvas();
  return target;
}

/**
 * Konversi koordinat client (mouse event) relatif terhadap stage element -> koordinat screen canvas
 */
export function clientToStagePoint(stageEl, clientX, clientY) {
  const rect = stageEl.getBoundingClientRect();
  return {
    x: clientX - rect.left,
    y: clientY - rect.top,
  };
}

/**
 * Konversi koordinat screen stage -> koordinat scene/artboard (px)
 */
export function screenToScenePoint(canvas, screenX, screenY) {
  if (!canvas || !canvas.viewportTransform) return null;
  const invVpt = util.invertTransform(canvas.viewportTransform);
  const pt = util.transformPoint(new Point(screenX, screenY), invVpt);
  return { x: pt.x, y: pt.y };
}

/**
 * Konversi koordinat scene/artboard (px) -> koordinat screen stage
 */
export function sceneToScreenPoint(canvas, sceneX, sceneY) {
  if (!canvas || !canvas.viewportTransform) return null;
  const pt = util.transformPoint(new Point(sceneX, sceneY), canvas.viewportTransform);
  return { x: pt.x, y: pt.y };
}

/**
 * Konversi koordinat screen (relatif stage canvas) -> koordinat lokal piksel mask (0..naturalWidth, 0..naturalHeight).
 */
export function screenToLayerLocalPoint(canvas, fabricObj, screenX, screenY) {
  if (!canvas || !fabricObj) return null;
  const vpt = canvas.viewportTransform;
  if (!vpt) return null;

  const invVpt = util.invertTransform(vpt);
  const scenePt = util.transformPoint(new Point(screenX, screenY), invVpt);

  const objMatrix = fabricObj.calcTransformMatrix();
  const invObjMatrix = util.invertTransform(objMatrix);
  const localCentered = util.transformPoint(scenePt, invObjMatrix);

  const width = fabricObj.width || 0;
  const height = fabricObj.height || 0;

  return {
    x: localCentered.x + width / 2,
    y: localCentered.y + height / 2,
  };
}

/**
 * Konversi arah balik: koordinat lokal piksel mask -> koordinat scene/artboard (px).
 */
export function layerLocalToScenePoint(fabricObj, localX, localY) {
  if (!fabricObj) return null;
  const width = fabricObj.width || 0;
  const height = fabricObj.height || 0;
  const localCentered = new Point(localX - width / 2, localY - height / 2);
  const scenePt = util.transformPoint(localCentered, fabricObj.calcTransformMatrix());
  return { x: scenePt.x, y: scenePt.y };
}

/**
 * Konversi arah balik: koordinat lokal piksel mask -> koordinat screen stage (px).
 */
export function layerLocalToScreenPoint(canvas, fabricObj, localX, localY) {
  if (!canvas || !fabricObj) return null;
  const vpt = canvas.viewportTransform;
  if (!vpt) return null;

  const scenePt = layerLocalToScenePoint(fabricObj, localX, localY);
  if (!scenePt) return null;
  const screenPt = util.transformPoint(new Point(scenePt.x, scenePt.y), vpt);

  return {
    x: screenPt.x,
    y: screenPt.y,
  };
}

/**
 * Menghitung skala tampilan (pixel screen per 1 pixel lokal layer) untuk ukuran brush cursor yang presisi.
 */
export function getLayerScreenScale(canvas, fabricObj) {
  if (!canvas || !fabricObj) return 1;
  const zoom = canvas.getZoom() || 1;
  const decomposed = util.qrDecompose(fabricObj.calcTransformMatrix());
  const avgObjScale = (Math.abs(decomposed.scaleX) + Math.abs(decomposed.scaleY)) / 2;
  return zoom * avgObjScale;
}
