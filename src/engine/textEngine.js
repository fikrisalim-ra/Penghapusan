import { IText } from 'fabric';
import { getCanvasInstance } from './canvasRegistry';
import { ensureFontLoaded } from './fontManager';
import { syncLayersFromCanvas, syncSelectedPropertiesOnly } from './layerSync';
import { pushHistory } from './historyManager';
import { TOOL_IDS } from '../constants/tools';
import { useEditorStore } from '../store/useEditorStore';
import { createId } from '../utils/id';

export function isTextObject(obj) {
  return Boolean(obj && (obj instanceof IText || obj.type === 'i-text' || obj.type === 'textbox'));
}

export function isAnyTextEditing(canvas = null) {
  const c = canvas || getCanvasInstance();
  const active = c?.getActiveObject();
  return Boolean(active && isTextObject(active) && active.isEditing);
}

/**
 * Tambahkan layer teks Fabric IText pada koordinat scene yang diklik user dengan Text Tool (T)
 */
export async function addTextAtScenePoint(sceneX, sceneY) {
  const canvas = getCanvasInstance();
  const store = useEditorStore.getState();
  if (!canvas) return null;

  const { fontFamily, fontSize, fill } = store.textDefaults;
  await ensureFontLoaded(fontFamily);

  const textObj = new IText('Teks Baru', {
    left: Math.round(sceneX),
    top: Math.round(sceneY - fontSize / 2),
    originX: 'left',
    originY: 'top',
    fontFamily,
    fontSize,
    fontWeight: '700',
    fontStyle: 'normal',
    fill,
    textAlign: 'left',
    charSpacing: 0,
    lineHeight: 1.15,
    stroke: '#000000',
    strokeWidth: 0,
    paintFirst: 'stroke', // Outline digambar di belakang isi huruf supaya tajam & rapi
    borderColor: '#2680eb',
    cornerColor: '#ffffff',
    cornerStrokeColor: '#2680eb',
    cornerSize: 8,
    transparentCorners: false,
    editingBorderColor: '#38bdf8',
  });

  textObj.layerId = createId('txt');
  textObj.layerName = 'Teks Baru';
  textObj.layerLocked = false;

  canvas.add(textObj);
  canvas.setActiveObject(textObj);
  textObj.setCoords();

  // Langsung masuk mode ketik & pilih semua teks agar user tinggal ketik
  textObj.enterEditing();
  textObj.selectAll();

  // Pindah ke Selection Tool (V) supaya klik selanjutnya bisa geser/edit tanpa bikin layer teks terus-terusan
  store.setActiveTool(TOOL_IDS.SELECT);

  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();
  return textObj;
}

/**
 * Update properti teks dari Properties Panel (termasuk async load Google Font)
 */
export async function updateSelectedTextProperty(prop, value, { commitHistory = true } = {}) {
  const canvas = getCanvasInstance();
  if (!canvas) return;
  const active = canvas.getActiveObject();
  if (!active || !isTextObject(active)) return;

  if (prop === 'fontFamily') {
    await ensureFontLoaded(value);
    active.set('fontFamily', value);
    useEditorStore.getState().setTextDefaults({ fontFamily: value });
    active.initDimensions?.();
  } else if (prop === 'fontSize') {
    const size = Math.max(6, Math.min(800, Number(value) || 32));
    active.set('fontSize', size);
    useEditorStore.getState().setTextDefaults({ fontSize: size });
  } else if (prop === 'fontWeight') {
    active.set('fontWeight', value);
  } else if (prop === 'fontStyle') {
    active.set('fontStyle', value);
  } else if (prop === 'fill') {
    active.set('fill', value);
    useEditorStore.getState().setTextDefaults({ fill: value });
  } else if (prop === 'textAlign') {
    active.set('textAlign', value);
  } else if (prop === 'charSpacing') {
    active.set('charSpacing', Number(value) || 0);
  } else if (prop === 'lineHeight') {
    active.set('lineHeight', Math.max(0.6, Math.min(3, Number(value) || 1.15)));
  } else if (prop === 'stroke') {
    active.set('stroke', value);
  } else if (prop === 'strokeWidth') {
    active.set('strokeWidth', Math.max(0, Math.min(20, Number(value) || 0)));
    active.set('paintFirst', 'stroke');
  }

  active.set('dirty', true);
  active.setCoords();
  canvas.requestRenderAll();
  syncSelectedPropertiesOnly();

  if (commitHistory) {
    syncLayersFromCanvas();
    pushHistory();
  }
}
