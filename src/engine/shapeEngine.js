import { Ellipse, Path, Rect } from 'fabric';
import { getCanvasInstance } from './canvasRegistry';
import { syncLayersFromCanvas } from './layerSync';
import { pushHistory } from './historyManager';
import { TOOL_IDS } from '../constants/tools';
import { useEditorStore } from '../store/useEditorStore';
import { createId } from '../utils/id';

let shapeCounter = 1;
let activeDraw = null;

const BASE_SHAPE_CONTROLS = {
  originX: 'left',
  originY: 'top',
  borderColor: '#2680eb',
  cornerColor: '#ffffff',
  cornerStrokeColor: '#2680eb',
  cornerSize: 8,
  transparentCorners: false,
  paintFirst: 'stroke',
};

/**
 * Mulai menggambar shape (Rectangle / Rounded Rect / Ellipse) pada koordinat scene
 */
export function startShapeDraw(scenePt) {
  const canvas = getCanvasInstance();
  if (!canvas || !scenePt) return false;

  const { kind, fill, stroke, strokeWidth, cornerRadius } = useEditorStore.getState().shapeSettings;

  let obj;
  let label;
  if (kind === 'ellipse') {
    obj = new Ellipse({
      ...BASE_SHAPE_CONTROLS,
      left: scenePt.x,
      top: scenePt.y,
      rx: 1,
      ry: 1,
      fill,
      stroke,
      strokeWidth,
    });
    label = `Ellipse ${shapeCounter++}`;
  } else {
    const r = kind === 'rounded-rect' ? cornerRadius : 0;
    obj = new Rect({
      ...BASE_SHAPE_CONTROLS,
      left: scenePt.x,
      top: scenePt.y,
      width: 2,
      height: 2,
      rx: r,
      ry: r,
      fill,
      stroke,
      strokeWidth,
    });
    label = kind === 'rounded-rect' ? `Rounded Rect ${shapeCounter++}` : `Rectangle ${shapeCounter++}`;
  }

  obj.layerId = createId('shp');
  obj.layerName = label;
  obj.layerLocked = false;
  obj.shapeKind = kind;
  obj.pitch3d = 0;
  obj.yaw3d = 0;

  canvas.add(obj);
  canvas.requestRenderAll();

  activeDraw = {
    obj,
    kind,
    startX: scenePt.x,
    startY: scenePt.y,
    dragged: false,
  };
  return true;
}

/**
 * Update ukuran shape saat drag (tahan Shift untuk proporsi 1:1!)
 */
export function updateShapeDraw(scenePt, shiftKey = false) {
  if (!activeDraw || !scenePt) return;
  const canvas = getCanvasInstance();
  if (!canvas) return;

  const { obj, kind, startX, startY } = activeDraw;
  let dx = scenePt.x - startX;
  let dy = scenePt.y - startY;

  if (Math.hypot(dx, dy) > 4) {
    activeDraw.dragged = true;
  }

  if (shiftKey) {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    dx = dx < 0 ? -size : size;
    dy = dy < 0 ? -size : size;
  }

  const left = dx < 0 ? startX + dx : startX;
  const top = dy < 0 ? startY + dy : startY;
  const width = Math.max(2, Math.abs(dx));
  const height = Math.max(2, Math.abs(dy));

  if (kind === 'ellipse') {
    obj.set({
      left,
      top,
      rx: width / 2,
      ry: height / 2,
    });
  } else {
    obj.set({
      left,
      top,
      width,
      height,
    });
  }

  obj.setCoords();
  canvas.requestRenderAll();
}

/**
 * Selesaikan gambar shape -> jika klik singkat tanpa drag, buat ukuran default 220x220
 */
export function finishShapeDraw() {
  if (!activeDraw) return;
  const canvas = getCanvasInstance();
  const { obj, kind, startX, startY, dragged } = activeDraw;
  activeDraw = null;

  if (!canvas) return;

  if (!dragged) {
    const defSize = 220;
    if (kind === 'ellipse') {
      obj.set({
        left: Math.round(startX - defSize / 2),
        top: Math.round(startY - defSize / 2),
        rx: defSize / 2,
        ry: defSize / 2,
      });
    } else {
      obj.set({
        left: Math.round(startX - defSize / 2),
        top: Math.round(startY - defSize / 2),
        width: defSize,
        height: defSize,
      });
    }
  }

  obj.setCoords();
  canvas.setActiveObject(obj);
  canvas.requestRenderAll();

  const store = useEditorStore.getState();
  store.setActiveTool(TOOL_IDS.SELECT);
  syncLayersFromCanvas();
  pushHistory();
  store.showToast(`Ditambahkan: ${obj.layerName}`, 'success');
}

export function isShapeDrawActive() {
  return Boolean(activeDraw);
}

/**
 * Konversi array titik Bézier (dalam koordinat scene/artboard) menjadi Vector Shape Layer (fabric.Path)
 */
export function createVectorShapeFromScenePoints(scenePoints, closed = true) {
  const canvas = getCanvasInstance();
  const store = useEditorStore.getState();
  if (!canvas || !scenePoints || scenePoints.length < 2) return null;

  let pathStr = `M ${scenePoints[0].x.toFixed(2)} ${scenePoints[0].y.toFixed(2)}`;
  for (let i = 1; i < scenePoints.length; i += 1) {
    const prev = scenePoints[i - 1];
    const curr = scenePoints[i];
    pathStr += ` C ${prev.outX.toFixed(2)} ${prev.outY.toFixed(2)}, ${curr.inX.toFixed(
      2
    )} ${curr.inY.toFixed(2)}, ${curr.x.toFixed(2)} ${curr.y.toFixed(2)}`;
  }

  if (closed && scenePoints.length >= 3) {
    const last = scenePoints[scenePoints.length - 1];
    const first = scenePoints[0];
    pathStr += ` C ${last.outX.toFixed(2)} ${last.outY.toFixed(2)}, ${first.inX.toFixed(
      2
    )} ${first.inY.toFixed(2)}, ${first.x.toFixed(2)} ${first.y.toFixed(2)} Z`;
  }

  const { fill, stroke, strokeWidth } = store.shapeSettings;
  const pathObj = new Path(pathStr, {
    ...BASE_SHAPE_CONTROLS,
    fill: closed ? fill : 'transparent',
    stroke: closed ? stroke : '#38bdf8',
    strokeWidth: closed ? strokeWidth : Math.max(3, strokeWidth),
  });

  pathObj.layerId = createId('path');
  pathObj.layerName = `Vector Shape ${shapeCounter++}`;
  pathObj.layerLocked = false;
  pathObj.shapeKind = 'path';
  pathObj.pitch3d = 0;
  pathObj.yaw3d = 0;

  canvas.add(pathObj);
  canvas.setActiveObject(pathObj);
  pathObj.setCoords();
  canvas.requestRenderAll();

  store.setActiveTool(TOOL_IDS.SELECT);
  syncLayersFromCanvas();
  pushHistory();
  store.showToast(`Vector Shape dibuat: ${pathObj.layerName}`, 'success');
  return pathObj;
}
