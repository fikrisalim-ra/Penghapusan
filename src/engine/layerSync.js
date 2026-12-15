import { ActiveSelection, Ellipse, FabricImage, Group, IText, Path, Rect, Shadow } from 'fabric';
import { getCanvasInstance } from './canvasRegistry';
import {
  applyCompositeToFabricImage,
  cloneMaskAsset,
  generateLayerThumbnail,
  registerOriginalAsset,
} from './maskEngine';
import { fitArtboardToView, resizeArtboard } from './artboardManager';
import { pushHistory } from './historyManager';
import { useEditorStore } from '../store/useEditorStore';
import { createId } from '../utils/id';
import { loadImageFromUrl } from '../utils/imageLoader';

let layerCounter = 1;
let groupCounter = 1;

export function isLayerGroup(obj) {
  return obj instanceof Group && !(obj instanceof ActiveSelection);
}

export function isSelectionGroup(obj) {
  return obj instanceof ActiveSelection;
}

export function isShapeObject(obj) {
  return (
    obj instanceof Rect ||
    obj instanceof Ellipse ||
    obj instanceof Path ||
    obj?.type === 'rect' ||
    obj?.type === 'ellipse' ||
    obj?.type === 'path'
  );
}

function hexToRgba(hex, alpha = 0.5) {
  const clean = (hex || '#000000').replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(2)})`;
}

function parseShadowInfo(obj) {
  const sh = obj?.shadow;
  if (!sh) {
    return {
      shadowEnabled: false,
      shadowColor: obj?.shadowColorHex || '#000000',
      shadowOpacity: obj?.shadowOpacity ?? 50,
      shadowBlur: 18,
      shadowOffsetX: 0,
      shadowOffsetY: 10,
    };
  }
  let hex = obj.shadowColorHex || '#000000';
  let opacity = obj.shadowOpacity ?? 50;
  if (typeof sh.color === 'string') {
    const match = sh.color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
    if (match) {
      const toHex = (n) => Number(n).toString(16).padStart(2, '0');
      hex = `#${toHex(match[1])}${toHex(match[2])}${toHex(match[3])}`;
      if (match[4] !== undefined) opacity = Math.round(Number(match[4]) * 100);
    } else if (sh.color.startsWith('#')) {
      hex = sh.color;
    }
  }
  return {
    shadowEnabled: true,
    shadowColor: hex,
    shadowOpacity: opacity,
    shadowBlur: Math.round(sh.blur ?? 18),
    shadowOffsetX: Math.round(sh.offsetX ?? 0),
    shadowOffsetY: Math.round(sh.offsetY ?? 10),
  };
}

/**
 * Cari objek Fabric berdasarkan layerId secara rekursif (root & dalam group)
 */
export function findLayerById(layerId, container = null) {
  const root = container || getCanvasInstance();
  if (!root || !layerId) return null;

  const list = typeof root.getObjects === 'function' ? root.getObjects() : [];
  for (const obj of list) {
    if (obj.layerId === layerId) {
      return { obj, parent: root };
    }
    if (isLayerGroup(obj)) {
      const found = findLayerById(layerId, obj);
      if (found) return found;
    }
  }
  return null;
}

function isDescendant(possibleParent, possibleChild) {
  if (!isLayerGroup(possibleParent)) return false;
  for (const child of possibleParent.getObjects()) {
    if (child === possibleChild) return true;
    if (isLayerGroup(child) && isDescendant(child, possibleChild)) return true;
  }
  return false;
}

/**
 * Konversi objek Fabric menjadi node pohon untuk Layers Panel (top-to-bottom = z-order tertinggi di atas)
 */
function buildLayerNode(obj, depth = 0, parentId = null) {
  if (!obj.layerId) {
    obj.layerId = createId('layer');
  }
  if (!obj.layerName) {
    obj.layerName = isLayerGroup(obj) ? `Group ${groupCounter++}` : `Layer ${layerCounter++}`;
  }

  const groupFlag = isLayerGroup(obj);
  const textFlag = obj instanceof IText || obj.type === 'i-text' || obj.type === 'textbox';
  const shapeFlag = !groupFlag && !textFlag && !obj.originalAssetId && isShapeObject(obj);
  const children = groupFlag
    ? [...obj.getObjects()]
        .reverse()
        .map((child) => buildLayerNode(child, depth + 1, obj.layerId))
    : [];

  return {
    id: obj.layerId,
    name: obj.layerName,
    type: groupFlag
      ? 'group'
      : obj.originalAssetId
        ? 'image'
        : textFlag
          ? 'text'
          : shapeFlag
            ? 'shape'
            : obj.type || 'object',
    shapeKind: obj.shapeKind || obj.type || null,
    shapeFill: shapeFlag && typeof obj.fill === 'string' ? obj.fill : null,
    visible: obj.visible !== false,
    locked: Boolean(obj.layerLocked),
    hasCutout: Boolean(obj.hasCutout),
    cornerRadius: obj.cornerRadius || 0,
    depth,
    parentId,
    thumbnail: groupFlag || textFlag || shapeFlag ? null : generateLayerThumbnail(obj),
    children,
  };
}

/**
 * Ambil properti kontekstual dari objek yang sedang dipilih untuk Properties Panel
 */
export function extractSelectedProperties(canvas) {
  if (!canvas) return null;
  const active = canvas.getActiveObject();
  if (!active) return null;

  if (isSelectionGroup(active)) {
    const items = active.getObjects();
    return {
      isMultiSelect: true,
      count: items.length,
      left: Math.round(active.left ?? 0),
      top: Math.round(active.top ?? 0),
      width: Math.round(active.getScaledWidth()),
      height: Math.round(active.getScaledHeight()),
      angle: Math.round(active.angle ?? 0),
      opacity: Math.round((active.opacity ?? 1) * 100),
    };
  }

  const isGrp = isLayerGroup(active);
  const isTxt = active instanceof IText || active.type === 'i-text' || active.type === 'textbox';
  const isShp = !isGrp && !isTxt && !active.originalAssetId && isShapeObject(active);
  const shadowInfo = parseShadowInfo(active);

  const baseProps = {
    isMultiSelect: false,
    isGroup: isGrp,
    id: active.layerId,
    name: active.layerName || 'Layer',
    type: isGrp
      ? 'group'
      : active.originalAssetId
        ? 'image'
        : isTxt
          ? 'text'
          : isShp
            ? 'shape'
            : active.type,
    shapeKind: active.shapeKind || active.type || null,
    left: Math.round(active.left ?? 0),
    top: Math.round(active.top ?? 0),
    width: Math.round(active.getScaledWidth()),
    height: Math.round(active.getScaledHeight()),
    naturalWidth: Math.round(active.width ?? 0),
    naturalHeight: Math.round(active.height ?? 0),
    angle: Math.round(active.angle ?? 0),
    flipX: Boolean(active.flipX),
    flipY: Boolean(active.flipY),
    opacity: Math.round((active.opacity ?? 1) * 100),
    cornerRadius: Math.round(active.cornerRadius ?? active.rx ?? 0),
    pitch3d: Math.round(active.pitch3d ?? 0),
    yaw3d: Math.round(active.yaw3d ?? 0),
    hasCutout: Boolean(active.hasCutout),
    visible: active.visible !== false,
    locked: Boolean(active.layerLocked),
    ...shadowInfo,
  };

  if (isTxt) {
    return {
      ...baseProps,
      text: active.text ?? '',
      fontFamily: active.fontFamily || 'Inter',
      fontSize: Math.round(active.fontSize ?? 64),
      fontWeight: String(active.fontWeight ?? '400'),
      fontStyle: active.fontStyle || 'normal',
      fill: typeof active.fill === 'string' ? active.fill : '#ffffff',
      textAlign: active.textAlign || 'left',
      charSpacing: Math.round(active.charSpacing ?? 0),
      lineHeight: Number((active.lineHeight ?? 1.15).toFixed(2)),
      stroke: typeof active.stroke === 'string' ? active.stroke : '#000000',
      strokeWidth: Number(active.strokeWidth ?? 0),
    };
  }

  if (isShp) {
    return {
      ...baseProps,
      fill: typeof active.fill === 'string' ? active.fill : 'transparent',
      hasFill: Boolean(active.fill && active.fill !== 'transparent'),
      stroke: typeof active.stroke === 'string' ? active.stroke : '#ffffff',
      strokeWidth: Number(active.strokeWidth ?? 0),
      shapeRadius: active instanceof Rect ? Math.round(active.rx ?? 0) : 0,
      isRectShape: active instanceof Rect,
    };
  }

  return baseProps;
}

/**
 * Sinkronisasi penuh antara Fabric Canvas dan Zustand Store (Layers Panel + Selection + Properties)
 */
export function syncLayersFromCanvas() {
  const canvas = getCanvasInstance();
  const store = useEditorStore.getState();
  if (!canvas) {
    store.setLayers([]);
    store.setSelectedIds([]);
    store.setSelectedProperties(null);
    return;
  }

  const objects = canvas.getObjects();
  const tree = [...objects].reverse().map((obj) => buildLayerNode(obj, 0, null));
  store.setLayers(tree);

  const active = canvas.getActiveObject();
  if (!active) {
    store.setSelectedIds([]);
  } else if (isSelectionGroup(active)) {
    store.setSelectedIds(active.getObjects().map((o) => o.layerId).filter(Boolean));
  } else {
    store.setSelectedIds(active.layerId ? [active.layerId] : []);
    if (active.originalAssetId && active.layerId) {
      store.setLastActiveImageLayerId(active.layerId);
    }
  }

  store.setSelectedProperties(extractSelectedProperties(canvas));
}

/**
 * Ringan: hanya update Properties Panel saat drag/scale berlangsung (60fps tanpa regen thumbnail)
 */
export function syncSelectedPropertiesOnly() {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  useEditorStore.getState().setSelectedProperties(extractSelectedProperties(canvas));
}

/**
 * Import file/blob gambar menjadi layer baru di kanvas
 */
export async function addImageFileAsLayer(file, customName = null) {
  const canvas = getCanvasInstance();
  if (!canvas || !file) return null;

  const objectUrl = URL.createObjectURL(file);
  const img = await loadImageFromUrl(objectUrl);
  const originalAssetId = registerOriginalAsset({
    img,
    blob: file,
    objectUrl,
  });

  const store = useEditorStore.getState();
  const isFirstLayer = canvas.getObjects().length === 0 && !store.artboard.hasAutoFittedFirstImage;

  // Jika ini gambar pertama di proyek baru, sesuaikan artboard otomatis ke ukuran gambar (maks 4096)
  if (isFirstLayer) {
    const abW = Math.min(4096, Math.max(64, img.naturalWidth || img.width));
    const abH = Math.min(4096, Math.max(64, img.naturalHeight || img.height));
    store.setArtboard({ width: abW, height: abH, hasAutoFittedFirstImage: true });
  }

  const { width: abW, height: abH } = useEditorStore.getState().artboard;

  const fabricImg = new FabricImage(img, {
    left: 0,
    top: 0,
    originX: 'left',
    originY: 'top',
    objectCaching: false,
    borderColor: '#2680eb',
    cornerColor: '#ffffff',
    cornerStrokeColor: '#2680eb',
    cornerSize: 8,
    cornerStyle: 'rect',
    transparentCorners: false,
    padding: 0,
  });

  const cleanFileName =
    customName ||
    (file.name ? file.name.replace(/\.[^.]+$/, '') : `Image ${layerCounter++}`);

  fabricImg.layerId = createId('img');
  fabricImg.layerName = cleanFileName;
  fabricImg.layerLocked = false;
  fabricImg.originalAssetId = originalAssetId;
  fabricImg.maskAssetId = null;
  fabricImg.cornerRadius = 0;
  fabricImg.hasCutout = false;

  // Skala otomatis agar muat rapi di tengah artboard jika gambar lebih besar dari artboard
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  let scale = 1;
  if (!isFirstLayer && (natW > abW || natH > abH)) {
    scale = Math.min((abW * 0.85) / natW, (abH * 0.85) / natH);
  } else if (isFirstLayer && (natW > abW || natH > abH)) {
    scale = Math.min(abW / natW, abH / natH);
  }

  fabricImg.set({
    scaleX: scale,
    scaleY: scale,
    left: Math.round((abW - natW * scale) / 2),
    top: Math.round((abH - natH * scale) / 2),
  });

  applyCompositeToFabricImage(fabricImg, { showOriginal: store.holdOriginal });

  canvas.add(fabricImg);
  canvas.setActiveObject(fabricImg);
  fabricImg.setCoords();

  if (isFirstLayer) {
    fitArtboardToView();
  } else {
    canvas.requestRenderAll();
  }

  syncLayersFromCanvas();
  pushHistory();
  store.showToast(`Ditambahkan: ${cleanFileName}`, 'success');
  return fabricImg;
}

/**
 * Pilih layer dari Layers Panel (mendukung Ctrl/Meta multi-select untuk root layers)
 */
export function selectLayerById(layerId, { multi = false } = {}) {
  const canvas = getCanvasInstance();
  if (!canvas) return;

  const found = findLayerById(layerId);
  if (!found) return;
  const { obj, parent } = found;

  if (obj.layerLocked) {
    useEditorStore.getState().showToast('Layer terkunci — buka gembok untuk mengedit', 'info');
    return;
  }

  // Jika layer berada di dalam group, pilih parent group-nya (atau tampilkan info)
  const targetObj = parent === canvas ? obj : findTopLevelOwner(canvas, obj);
  if (!targetObj) return;

  if (multi && parent === canvas) {
    const active = canvas.getActiveObject();
    let currentList = [];
    if (isSelectionGroup(active)) {
      currentList = [...active.getObjects()];
    } else if (active && active !== targetObj) {
      currentList = [active];
    }

    const exists = currentList.includes(targetObj);
    if (exists) {
      currentList = currentList.filter((o) => o !== targetObj);
    } else {
      currentList.push(targetObj);
    }

    canvas.discardActiveObject();
    if (currentList.length === 1) {
      canvas.setActiveObject(currentList[0]);
    } else if (currentList.length > 1) {
      const sel = new ActiveSelection(currentList, { canvas });
      canvas.setActiveObject(sel);
    }
  } else {
    canvas.setActiveObject(targetObj);
  }

  canvas.requestRenderAll();
  syncLayersFromCanvas();
}

function findTopLevelOwner(canvas, target) {
  for (const topObj of canvas.getObjects()) {
    if (topObj === target) return topObj;
    if (isLayerGroup(topObj) && isDescendant(topObj, target)) {
      return topObj;
    }
  }
  return null;
}

/**
 * Toggle Visibility (ikon mata)
 */
export function toggleLayerVisibility(layerId) {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const found = findLayerById(layerId);
  if (!found) return;

  const { obj, parent } = found;
  obj.set('visible', !(obj.visible !== false));
  if (!obj.visible && canvas.getActiveObject() === obj) {
    canvas.discardActiveObject();
  }
  if (parent !== canvas && isLayerGroup(parent)) {
    parent.set('dirty', true);
  }
  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
}

/**
 * Toggle Lock Layer (ikon gembok)
 */
export function toggleLayerLock(layerId) {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const found = findLayerById(layerId);
  if (!found) return;

  const { obj } = found;
  const nextLock = !obj.layerLocked;
  obj.layerLocked = nextLock;
  obj.set({
    selectable: !nextLock,
    evented: !nextLock,
    lockMovementX: nextLock,
    lockMovementY: nextLock,
    lockScalingX: nextLock,
    lockScalingY: nextLock,
    lockRotation: nextLock,
    hasControls: !nextLock,
  });

  if (nextLock && canvas.getActiveObject() === obj) {
    canvas.discardActiveObject();
  }

  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
}

/**
 * Rename Layer / Group
 */
export function renameLayer(layerId, newName) {
  const trimmed = (newName || '').trim();
  if (!trimmed) return;
  const found = findLayerById(layerId);
  if (!found) return;

  found.obj.layerName = trimmed;
  syncLayersFromCanvas();
  pushHistory();
}

/**
 * Duplicate Layer atau Group
 */
export async function duplicateLayer(layerId = null) {
  const canvas = getCanvasInstance();
  if (!canvas) return;

  let targetObj = null;
  let parent = canvas;
  if (layerId) {
    const found = findLayerById(layerId);
    if (!found) return;
    targetObj = found.obj;
    parent = found.parent;
  } else {
    targetObj = canvas.getActiveObject();
    if (!targetObj || isSelectionGroup(targetObj)) return;
  }

  const cloned = await targetObj.clone([
    'layerId',
    'layerName',
    'layerLocked',
    'originalAssetId',
    'maskAssetId',
    'cornerRadius',
    'hasCutout',
    'subTargetCheck',
    'interactive',
  ]);

  const assignFreshIds = (obj, isRoot = false) => {
    obj.layerId = createId(isLayerGroup(obj) ? 'grp' : 'layer');
    if (isRoot) {
      obj.layerName = `${obj.layerName || 'Layer'} Copy`;
    }
    obj.layerLocked = false;
    if (obj.maskAssetId) {
      obj.maskAssetId = cloneMaskAsset(obj.maskAssetId);
    }
    if (obj.originalAssetId) {
      applyCompositeToFabricImage(obj, {
        showOriginal: useEditorStore.getState().holdOriginal,
      });
    }
    if (isLayerGroup(obj)) {
      for (const child of obj.getObjects()) {
        assignFreshIds(child, false);
      }
    }
  };

  assignFreshIds(cloned, true);
  cloned.set({
    left: (targetObj.left ?? 0) + 20,
    top: (targetObj.top ?? 0) + 20,
    selectable: true,
    evented: true,
    hasControls: true,
  });

  if (parent === canvas) {
    canvas.add(cloned);
    canvas.setActiveObject(cloned);
  } else if (isLayerGroup(parent)) {
    parent.add(cloned);
    parent.set('dirty', true);
  }

  cloned.setCoords();
  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
  useEditorStore.getState().showToast('Layer diduplikasi', 'info');
}

/**
 * Delete Layer(s)
 */
export function deleteLayer(layerId = null) {
  const canvas = getCanvasInstance();
  if (!canvas) return;

  if (layerId) {
    const found = findLayerById(layerId);
    if (!found) return;
    const { obj, parent } = found;
    if (parent === canvas) {
      canvas.remove(obj);
    } else if (isLayerGroup(parent)) {
      parent.remove(obj);
      if (parent.getObjects().length === 0) {
        canvas.remove(parent);
      } else {
        parent.set('dirty', true);
      }
    }
  } else {
    const active = canvas.getActiveObject();
    if (!active) return;
    if (isSelectionGroup(active)) {
      const items = [...active.getObjects()];
      canvas.discardActiveObject();
      for (const item of items) {
        canvas.remove(item);
      }
    } else {
      canvas.remove(active);
    }
  }

  canvas.discardActiveObject();
  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
}

/**
 * Grouping (Ctrl+G) — Gabung 2+ objek terpilih menjadi Folder/Group
 */
export function groupSelectedLayers() {
  const canvas = getCanvasInstance();
  if (!canvas) return false;
  const active = canvas.getActiveObject();

  if (!active || !isSelectionGroup(active)) {
    useEditorStore
      .getState()
      .showToast('Pilih 2+ layer dulu (Shift/Ctrl+Click) untuk Group', 'info');
    return false;
  }

  const rootObjects = canvas.getObjects();
  const selectedItems = [...active.getObjects()].sort(
    (a, b) => rootObjects.indexOf(a) - rootObjects.indexOf(b)
  );

  if (selectedItems.length < 2) return false;

  const topIndex = Math.max(...selectedItems.map((o) => rootObjects.indexOf(o)));
  const insertIdx = Math.max(0, topIndex - selectedItems.length + 1);

  canvas.discardActiveObject();
  for (const item of selectedItems) {
    canvas.remove(item);
  }

  const group = new Group(selectedItems, {
    subTargetCheck: true,
    interactive: false,
    borderColor: '#38bdf8',
    cornerColor: '#ffffff',
    cornerStrokeColor: '#38bdf8',
    cornerSize: 8,
    transparentCorners: false,
  });

  group.layerId = createId('grp');
  group.layerName = `Group ${groupCounter++}`;
  group.layerLocked = false;

  canvas.insertAt(insertIdx, group);
  canvas.setActiveObject(group);
  group.setCoords();

  useEditorStore.getState().setGroupExpanded(group.layerId, true);
  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
  useEditorStore.getState().showToast(`Dibuat ${group.layerName} (Ctrl+G)`, 'success');
  return true;
}

/**
 * Ungroup (Ctrl+Shift+G) — Pecah Group kembali menjadi layer individual tanpa merubah posisi/skala
 */
export function ungroupSelectedLayers(specificGroupId = null) {
  const canvas = getCanvasInstance();
  if (!canvas) return false;

  let group = null;
  if (specificGroupId) {
    const found = findLayerById(specificGroupId);
    if (found && found.parent === canvas && isLayerGroup(found.obj)) {
      group = found.obj;
    }
  } else {
    const active = canvas.getActiveObject();
    if (isLayerGroup(active)) {
      group = active;
    }
  }

  if (!group) {
    useEditorStore.getState().showToast('Pilih sebuah Group untuk Ungroup', 'info');
    return false;
  }

  const rootObjects = canvas.getObjects();
  const groupIdx = rootObjects.indexOf(group);
  const groupName = group.layerName || 'Group';

  canvas.discardActiveObject();
  // Fabric v6: removeAll() melepaskan seluruh anak sambil mempertahankan transformasi globalnya!
  const children = group.removeAll();
  canvas.remove(group);

  let insertAt = Math.max(0, groupIdx);
  for (const child of children) {
    canvas.insertAt(insertAt++, child);
    child.setCoords();
  }

  if (children.length > 1) {
    const sel = new ActiveSelection(children, { canvas });
    canvas.setActiveObject(sel);
  } else if (children.length === 1) {
    canvas.setActiveObject(children[0]);
  }

  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
  useEditorStore.getState().showToast(`Ungroup ${groupName}`, 'info');
  return true;
}

/**
 * Drag-and-drop reorder layer di Layers Panel.
 * position: 'above' | 'below' | 'inside' (khusus target Group)
 */
export function reorderLayerByDrag(sourceId, targetId, position = 'above') {
  const canvas = getCanvasInstance();
  if (!canvas || !sourceId || !targetId || sourceId === targetId) return;

  const srcFound = findLayerById(sourceId);
  const tgtFound = findLayerById(targetId);
  if (!srcFound || !tgtFound) return;

  const { obj: srcObj, parent: srcParent } = srcFound;
  const { obj: tgtObj, parent: tgtParent } = tgtFound;

  // Cegah memasukkan group ke dalam anaknya sendiri
  if (isDescendant(srcObj, tgtObj)) return;

  canvas.discardActiveObject();

  // Kasus 1: Drop ke dalam sebuah Group ('inside')
  if (position === 'inside' && isLayerGroup(tgtObj)) {
    if (srcParent === tgtObj) return;
    srcParent.remove(srcObj);
    tgtObj.add(srcObj);
    if (srcParent !== canvas && isLayerGroup(srcParent) && srcParent.getObjects().length === 0) {
      canvas.remove(srcParent);
    }
    tgtObj.set('dirty', true);
    useEditorStore.getState().setGroupExpanded(tgtObj.layerId, true);
    canvas.requestRenderAll();
    syncLayersFromCanvas();
    pushHistory();
    return;
  }

  // Kasus 2: Reorder di container yang sama (root atau dalam group yang sama)
  if (srcParent === tgtParent) {
    const list = srcParent.getObjects();
    const fromIdx = list.indexOf(srcObj);
    const toIdx = list.indexOf(tgtObj);
    if (fromIdx === -1 || toIdx === -1) return;

    // Di Layers Panel: 'above' berarti z-index LEBIH TINGGI di Fabric!
    let desiredIdx = position === 'above' ? toIdx + 1 : toIdx;
    if (fromIdx < desiredIdx) desiredIdx -= 1;

    if (srcParent === canvas) {
      canvas.moveObjectTo(srcObj, desiredIdx);
    } else {
      srcParent.moveObjectTo(srcObj, desiredIdx);
      srcParent.set('dirty', true);
    }

    canvas.requestRenderAll();
    syncLayersFromCanvas();
    pushHistory();
    return;
  }

  // Kasus 3: Pindah lintas container (misal keluar dari Group ke root, atau masuk ke Group sibling)
  srcParent.remove(srcObj);
  const tgtList = tgtParent.getObjects();
  const tgtIdx = tgtList.indexOf(tgtObj);
  const insertIdx = position === 'above' ? tgtIdx + 1 : Math.max(0, tgtIdx);

  if (tgtParent === canvas) {
    canvas.insertAt(insertIdx, srcObj);
  } else if (isLayerGroup(tgtParent)) {
    tgtParent.insertAt(insertIdx, srcObj);
    tgtParent.set('dirty', true);
  }

  if (srcParent !== canvas && isLayerGroup(srcParent)) {
    if (srcParent.getObjects().length === 0) {
      canvas.remove(srcParent);
    } else {
      srcParent.set('dirty', true);
    }
  }

  srcObj.setCoords();
  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
}

/**
 * Update properti objek terpilih dari Properties Panel
 * Mendukung Aspect Ratio Link (W/H), Pitch & Yaw 3D Tilt, Drop Shadow (fx), Shape Styling, dll.
 */
export function updateSelectedObjectProperty(prop, value, { commitHistory = true } = {}) {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!active) return;

  const store = useEditorStore.getState();
  const num = Number(value);

  switch (prop) {
    case 'left':
      if (!Number.isNaN(num)) active.set('left', num);
      break;
    case 'top':
      if (!Number.isNaN(num)) active.set('top', num);
      break;
    case 'width':
      if (!Number.isNaN(num) && num > 1 && active.width) {
        const curScaledW = active.getScaledWidth() || active.width;
        const curScaledH = active.getScaledHeight() || active.height;
        const nextScaleX = num / active.width;
        active.set('scaleX', nextScaleX);
        if (store.layerLockAspect && curScaledW > 0 && active.height) {
          const nextH = num * (curScaledH / curScaledW);
          active.set('scaleY', nextH / active.height);
        }
      }
      break;
    case 'height':
      if (!Number.isNaN(num) && num > 1 && active.height) {
        const curScaledW = active.getScaledWidth() || active.width;
        const curScaledH = active.getScaledHeight() || active.height;
        const nextScaleY = num / active.height;
        active.set('scaleY', nextScaleY);
        if (store.layerLockAspect && curScaledH > 0 && active.width) {
          const nextW = num * (curScaledW / curScaledH);
          active.set('scaleX', nextW / active.width);
        }
      }
      break;
    case 'angle':
      if (!Number.isNaN(num)) active.set('angle', num);
      break;
    case 'opacity':
      if (!Number.isNaN(num)) active.set('opacity', Math.max(0, Math.min(1, num / 100)));
      break;
    case 'cornerRadius':
      if (!Number.isNaN(num) && active.originalAssetId) {
        active.cornerRadius = Math.max(0, Math.round(num));
        applyCompositeToFabricImage(active, { showOriginal: store.holdOriginal });
      }
      break;
    case 'pitch3d':
    case 'yaw3d':
      if (!Number.isNaN(num)) {
        const clamped = Math.max(-45, Math.min(45, Math.round(num)));
        active[prop] = clamped;
        if (active.originalAssetId) {
          // Real 3D Homography Trapezoid projection di offscreen canvas
          applyCompositeToFabricImage(active, { showOriginal: store.holdOriginal });
        } else {
          // Untuk Teks / Vector Shape: matrix skew non-destruktif yang akurat
          const p = active.pitch3d || 0;
          const y = active.yaw3d || 0;
          active.set({
            skewX: -p * 0.55,
            skewY: y * 0.55,
          });
        }
      }
      break;
    case 'resetTilt':
      active.pitch3d = 0;
      active.yaw3d = 0;
      if (active.originalAssetId) {
        applyCompositeToFabricImage(active, { showOriginal: store.holdOriginal });
      } else {
        active.set({ skewX: 0, skewY: 0 });
      }
      break;
    case 'shapeFill':
      active.set('fill', value);
      break;
    case 'shapeStroke':
      active.set('stroke', value);
      break;
    case 'shapeStrokeWidth':
      if (!Number.isNaN(num)) {
        active.set('strokeWidth', Math.max(0, Math.min(40, num)));
      }
      break;
    case 'shapeRadius':
      if (!Number.isNaN(num) && active instanceof Rect) {
        const r = Math.max(0, Math.round(num));
        active.set({ rx: r, ry: r });
      }
      break;
    default:
      break;
  }

  active.set('dirty', true);
  active.setCoords();
  canvas.requestRenderAll();
  syncSelectedPropertiesOnly();
  if (commitHistory) {
    if (prop === 'cornerRadius' || prop === 'pitch3d' || prop === 'yaw3d' || prop === 'resetTilt') {
      syncLayersFromCanvas();
    }
    pushHistory();
  }
}

/**
 * Update Drop Shadow (fabric.Shadow) secara non-destruktif & siap export
 */
export function updateSelectedShadow(partial, { commitHistory = true } = {}) {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!active) return;

  const current = parseShadowInfo(active);
  const next = { ...current, ...partial };

  active.shadowColorHex = next.shadowColor;
  active.shadowOpacity = next.shadowOpacity;

  if (!next.shadowEnabled) {
    active.set('shadow', null);
  } else {
    active.set(
      'shadow',
      new Shadow({
        color: hexToRgba(next.shadowColor, (next.shadowOpacity ?? 50) / 100),
        blur: Math.max(0, Number(next.shadowBlur) || 0),
        offsetX: Number(next.shadowOffsetX) || 0,
        offsetY: Number(next.shadowOffsetY) || 0,
      })
    );
  }

  active.set('dirty', true);
  canvas.requestRenderAll();
  syncSelectedPropertiesOnly();
  if (commitHistory) {
    pushHistory();
  }
}

/**
 * Quick Flip Horizontal / Vertical
 */
export function flipSelectedObject(axis = 'x') {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!active) return;

  if (axis === 'x') {
    active.set('flipX', !active.flipX);
  } else {
    active.set('flipY', !active.flipY);
  }
  active.setCoords();
  canvas.requestRenderAll();
  syncSelectedPropertiesOnly();
  pushHistory();
}

/**
 * Quick Align ke Artboard (left, centerH, right, top, centerV, bottom)
 */
export function alignSelectedObject(alignment) {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!active) return;

  const { width: abW, height: abH } = useEditorStore.getState().artboard;
  const rect = active.getBoundingRect();

  let dx = 0;
  let dy = 0;

  switch (alignment) {
    case 'left':
      dx = -rect.left;
      break;
    case 'centerH':
      dx = (abW - rect.width) / 2 - rect.left;
      break;
    case 'right':
      dx = abW - rect.width - rect.left;
      break;
    case 'top':
      dy = -rect.top;
      break;
    case 'centerV':
      dy = (abH - rect.height) / 2 - rect.top;
      break;
    case 'bottom':
      dy = abH - rect.height - rect.top;
      break;
    default:
      return;
  }

  active.set({
    left: (active.left ?? 0) + dx,
    top: (active.top ?? 0) + dy,
  });
  active.setCoords();
  canvas.requestRenderAll();
  syncSelectedPropertiesOnly();
  pushHistory();
}

/**
 * Hapus mask cutout (kembalikan ke gambar original secara instan)
 */
export function clearCutoutMask() {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!active || !active.originalAssetId || !active.maskAssetId) return;

  active.maskAssetId = null;
  active.hasCutout = false;
  applyCompositeToFabricImage(active, {
    showOriginal: useEditorStore.getState().holdOriginal,
  });
  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
  useEditorStore.getState().showToast('Mask cutout di-reset ke gambar asli', 'info');
}

/**
 * Fit artboard to selected layer bounds (shortcut berguna untuk asset prep)
 */
export function fitArtboardToSelectedLayer() {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!active) return;

  const w = Math.max(16, Math.round(active.getScaledWidth()));
  const h = Math.max(16, Math.round(active.getScaledHeight()));
  active.set({ left: 0, top: 0 });
  active.setCoords();
  resizeArtboard(w, h, { shouldFit: true });
  syncSelectedPropertiesOnly();
  pushHistory();
  useEditorStore.getState().showToast(`Artboard disesuaikan ke ${w} × ${h} px`, 'success');
}
