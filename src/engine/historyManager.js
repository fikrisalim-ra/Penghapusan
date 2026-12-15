import { FabricObject } from 'fabric';
import { getCanvasInstance } from './canvasRegistry';
import { getOriginalAsset, refreshAllLayerComposites } from './maskEngine';
import { useEditorStore } from '../store/useEditorStore';

export const CUSTOM_SERIALIZE_PROPS = [
  'layerId',
  'layerName',
  'layerLocked',
  'originalAssetId',
  'maskAssetId',
  'cornerRadius',
  'hasCutout',
  'pitch3d',
  'yaw3d',
  'shadowColorHex',
  'shadowOpacity',
  'shapeKind',
  'selectable',
  'evented',
  'lockMovementX',
  'lockMovementY',
  'lockScalingX',
  'lockScalingY',
  'lockRotation',
  'hasControls',
  'subTargetCheck',
  'interactive',
];

// Daftarkan secara global di Fabric v6 agar toObject/clone pada nested Group selalu menyertakan metadata layer
FabricObject.customProperties = Array.from(
  new Set([...(FabricObject.customProperties || []), ...CUSTOM_SERIALIZE_PROPS])
);

const MAX_HISTORY = 40;
let undoStack = [];
let redoStack = [];
let isRestoring = false;
let onAfterRestoreCallback = null;

export function setHistoryRestoreListener(cb) {
  onAfterRestoreCallback = cb;
}

export function isHistoryRestoring() {
  return isRestoring;
}

/**
 * Mengganti dataURL besar di JSON hasil toObject dengan objectUrl ringan dari assetStore
 * agar snapshot Undo/Redo super cepat dan hemat memori.
 */
function sanitizeSerializedObjects(objList) {
  if (!Array.isArray(objList)) return;
  for (const item of objList) {
    if (item.originalAssetId) {
      const asset = getOriginalAsset(item.originalAssetId);
      if (asset?.objectUrl) {
        item.src = asset.objectUrl;
      }
    }
    if (Array.isArray(item.objects)) {
      sanitizeSerializedObjects(item.objects);
    }
  }
}

function createSnapshot(canvas) {
  const raw = canvas.toObject(CUSTOM_SERIALIZE_PROPS);
  sanitizeSerializedObjects(raw.objects);
  const { width, height } = useEditorStore.getState().artboard;
  return JSON.stringify({
    canvas: raw,
    artboard: { width, height },
  });
}

function syncHistoryFlags() {
  useEditorStore.getState().setHistoryState(undoStack.length > 1, redoStack.length > 0);
}

export function resetHistory() {
  undoStack = [];
  redoStack = [];
  const canvas = getCanvasInstance();
  if (canvas) {
    undoStack.push(createSnapshot(canvas));
  }
  syncHistoryFlags();
}

export function pushHistory() {
  if (isRestoring) return;
  const canvas = getCanvasInstance();
  if (!canvas) return;

  const snap = createSnapshot(canvas);
  if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snap) {
    return;
  }

  undoStack.push(snap);
  if (undoStack.length > MAX_HISTORY) {
    undoStack.shift();
  }
  redoStack = [];
  syncHistoryFlags();
}

async function restoreSnapshot(snapString) {
  const canvas = getCanvasInstance();
  if (!canvas || !snapString) return;

  isRestoring = true;
  try {
    const parsed = JSON.parse(snapString);
    if (parsed.artboard) {
      useEditorStore.getState().setArtboard({
        width: parsed.artboard.width,
        height: parsed.artboard.height,
      });
    }

    await canvas.loadFromJSON(parsed.canvas);

    // Hydrate ulang non-destructive mask & rounded corners
    const { holdOriginal } = useEditorStore.getState();
    refreshAllLayerComposites(canvas, { showOriginal: holdOriginal });

    canvas.discardActiveObject();
    canvas.requestRenderAll();
    if (onAfterRestoreCallback) {
      onAfterRestoreCallback();
    }
  } catch (err) {
    console.error('[Penghapusan] Gagal restore history:', err);
  } finally {
    isRestoring = false;
    syncHistoryFlags();
  }
}

export async function undo() {
  if (undoStack.length <= 1 || isRestoring) return false;
  const current = undoStack.pop();
  redoStack.push(current);
  const previous = undoStack[undoStack.length - 1];
  await restoreSnapshot(previous);
  useEditorStore.getState().showToast('Undo', 'info');
  return true;
}

export async function redo() {
  if (redoStack.length === 0 || isRestoring) return false;
  const next = redoStack.pop();
  undoStack.push(next);
  await restoreSnapshot(next);
  useEditorStore.getState().showToast('Redo', 'info');
  return true;
}
