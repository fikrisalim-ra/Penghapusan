import { useRef } from 'react';
import { Check, X, Image as ImageIcon, Frame } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import { TOOL_IDS } from '../../constants/tools';
import { getCanvasInstance } from '../../engine/canvasRegistry';
import { findLayerById } from '../../engine/layerSync';
import {
  clientToStagePoint,
  layerLocalToScreenPoint,
  sceneToScreenPoint,
  screenToLayerLocalPoint,
  screenToScenePoint,
} from '../../engine/coordinateMapper';
import {
  applyCrop,
  cancelCrop,
  getCropRatioValue,
  switchCropTarget,
} from '../../engine/cropEngine';

const MIN_CROP_PX = 16;

const HANDLES = [
  { id: 'nw', cursor: 'cursor-nwse-resize' },
  { id: 'n', cursor: 'cursor-ns-resize' },
  { id: 'ne', cursor: 'cursor-nesw-resize' },
  { id: 'e', cursor: 'cursor-ew-resize' },
  { id: 'se', cursor: 'cursor-nwse-resize' },
  { id: 's', cursor: 'cursor-ns-resize' },
  { id: 'sw', cursor: 'cursor-nesw-resize' },
  { id: 'w', cursor: 'cursor-ew-resize' },
];

export function CropOverlay({ stageRef, viewportTick }) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const isSpacePanning = useEditorStore((s) => s.isSpacePanning);
  const cropState = useEditorStore((s) => s.cropState);
  const setCropState = useEditorStore((s) => s.setCropState);
  const layersCount = useEditorStore((s) => s.layers.length);

  const dragRef = useRef(null);

  if (activeTool !== TOOL_IDS.CROP || !cropState.active) return null;

  const canvas = getCanvasInstance();
  const stage = stageRef.current;
  if (!canvas || !stage) return null;

  const isImageCrop = cropState.target === 'image' && Boolean(cropState.layerId);
  const targetLayer = isImageCrop ? findLayerById(cropState.layerId)?.obj || null : null;
  if (isImageCrop && !targetLayer) return null;

  const stageW = stage.clientWidth || 800;
  const stageH = stage.clientHeight || 600;

  // Proyeksi titik kerja (lokal gambar untuk Image Crop, scene untuk Artboard Crop) -> screen stage
  const toScreen = (wx, wy) =>
    isImageCrop
      ? layerLocalToScreenPoint(canvas, targetLayer, wx, wy)
      : sceneToScreenPoint(canvas, wx, wy);

  const fromScreen = (sx, sy) =>
    isImageCrop
      ? screenToLayerLocalPoint(canvas, targetLayer, sx, sy)
      : screenToScenePoint(canvas, sx, sy);

  const { x: cx, y: cy, width: cw, height: ch } = cropState;
  const pTL = toScreen(cx, cy);
  const pTR = toScreen(cx + cw, cy);
  const pBR = toScreen(cx + cw, cy + ch);
  const pBL = toScreen(cx, cy + ch);

  if (!pTL || !pTR || !pBR || !pBL) return null;

  // Titik rule-of-thirds di koordinat screen (ikut miring presisi bila gambar di-rotate!)
  const v1Top = toScreen(cx + cw / 3, cy);
  const v1Bot = toScreen(cx + cw / 3, cy + ch);
  const v2Top = toScreen(cx + (cw * 2) / 3, cy);
  const v2Bot = toScreen(cx + (cw * 2) / 3, cy + ch);
  const h1Left = toScreen(cx, cy + ch / 3);
  const h1Right = toScreen(cx + cw, cy + ch / 3);
  const h2Left = toScreen(cx, cy + (ch * 2) / 3);
  const h2Right = toScreen(cx + cw, cy + (ch * 2) / 3);

  // Titik label dimensi di atas tengah crop box
  const topCenter = toScreen(cx + cw / 2, cy);

  // Untuk Image Crop, tampilkan juga outline halus batas penuh gambar asli biar user tahu sisa area gambarnya
  const fullImgCorners = isImageCrop
    ? [
        toScreen(0, 0),
        toScreen(cropState.maxWidth, 0),
        toScreen(cropState.maxWidth, cropState.maxHeight),
        toScreen(0, cropState.maxHeight),
      ]
    : null;

  const startDrag = (e, handleId) => {
    if (e.button !== 0 || isSpacePanning) return;
    e.stopPropagation();
    e.preventDefault();

    const stagePt = clientToStagePoint(stage, e.clientX, e.clientY);
    const workPt = fromScreen(stagePt.x, stagePt.y);
    if (!workPt) return;

    dragRef.current = {
      handleId,
      startWork: workPt,
      orig: { ...cropState },
    };

    const handleWindowMove = (moveEv) => {
      const drag = dragRef.current;
      if (!drag) return;
      const moveStage = clientToStagePoint(stage, moveEv.clientX, moveEv.clientY);
      const curWork = fromScreen(moveStage.x, moveStage.y);
      if (!curWork) return;

      const dx = curWork.x - drag.startWork.x;
      const dy = curWork.y - drag.startWork.y;
      const { orig, handleId: hId } = drag;
      const ratio = getCropRatioValue(orig.ratio);
      const clampToImage = orig.target === 'image';
      const maxW = orig.maxWidth;
      const maxH = orig.maxHeight;

      let { x, y, width, height } = orig;

      if (hId === 'move') {
        x = orig.x + dx;
        y = orig.y + dy;
        if (clampToImage) {
          x = Math.max(0, Math.min(maxW - width, x));
          y = Math.max(0, Math.min(maxH - height, y));
        }
        setCropState({ x: Math.round(x), y: Math.round(y) });
        return;
      }

      const right = orig.x + orig.width;
      const bottom = orig.y + orig.height;

      // Resize bebas
      if (hId.includes('e')) {
        width = Math.max(MIN_CROP_PX, orig.width + dx);
      }
      if (hId.includes('w')) {
        const nextW = Math.max(MIN_CROP_PX, orig.width - dx);
        x = right - nextW;
        width = nextW;
      }
      if (hId.includes('s')) {
        height = Math.max(MIN_CROP_PX, orig.height + dy);
      }
      if (hId.includes('n')) {
        const nextH = Math.max(MIN_CROP_PX, orig.height - dy);
        y = bottom - nextH;
        height = nextH;
      }

      // Clamp awal untuk mode Image Crop sebelum lock ratio
      if (clampToImage) {
        if (x < 0) {
          width += x;
          x = 0;
        }
        if (y < 0) {
          height += y;
          y = 0;
        }
        if (x + width > maxW) width = maxW - x;
        if (y + height > maxH) height = maxH - y;
        width = Math.max(MIN_CROP_PX, width);
        height = Math.max(MIN_CROP_PX, height);
      }

      // Jika rasio terkunci (1:1, 16:9, 4:5, 9:16), jaga proporsi
      if (ratio) {
        if (hId === 'n' || hId === 's') {
          let nextW = Math.max(MIN_CROP_PX, height * ratio);
          const centerX = orig.x + orig.width / 2;
          x = centerX - nextW / 2;
          width = nextW;
        } else if (hId === 'e' || hId === 'w') {
          let nextH = Math.max(MIN_CROP_PX, width / ratio);
          const centerY = orig.y + orig.height / 2;
          y = centerY - nextH / 2;
          height = nextH;
        } else {
          let nextH = Math.max(MIN_CROP_PX, width / ratio);
          if (hId.includes('n')) {
            y = bottom - nextH;
          }
          height = nextH;
        }

        // Pastikan kotak rasio terkunci tidak melewati batas gambar asli saat mode Image Crop
        if (clampToImage) {
          if (x < 0) x = 0;
          if (y < 0) y = 0;
          if (x + width > maxW) {
            width = maxW - x;
            height = width / ratio;
            if (hId.includes('n')) y = bottom - height;
          }
          if (y + height > maxH) {
            height = maxH - y;
            width = height * ratio;
            if (hId.includes('w')) x = right - width;
          }
          if (y < 0) {
            height += y;
            y = 0;
            width = height * ratio;
          }
          if (x < 0) {
            width += x;
            x = 0;
            height = width / ratio;
          }
        }
      }

      setCropState({
        x: Math.round(x),
        y: Math.round(y),
        width: Math.max(MIN_CROP_PX, Math.round(width)),
        height: Math.max(MIN_CROP_PX, Math.round(height)),
      });
    };

    const handleWindowUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', handleWindowMove);
      window.removeEventListener('pointerup', handleWindowUp);
    };

    window.addEventListener('pointermove', handleWindowMove);
    window.addEventListener('pointerup', handleWindowUp);
  };

  const getHandleCoords = (id) => {
    switch (id) {
      case 'nw':
        return pTL;
      case 'n':
        return toScreen(cx + cw / 2, cy);
      case 'ne':
        return pTR;
      case 'e':
        return toScreen(cx + cw, cy + ch / 2);
      case 'se':
        return pBR;
      case 's':
        return toScreen(cx + cw / 2, cy + ch);
      case 'sw':
        return pBL;
      case 'w':
        return toScreen(cx, cy + ch / 2);
      default:
        return topCenter;
    }
  };

  void viewportTick;

  const cropPolyPath = `M ${pTL.x} ${pTL.y} L ${pTR.x} ${pTR.y} L ${pBR.x} ${pBR.y} L ${pBL.x} ${pBL.y} Z`;
  const dimmedPath = `M 0 0 H ${stageW} V ${stageH} H 0 Z ${cropPolyPath}`;
  const polyPointsAttr = `${pTL.x},${pTL.y} ${pTR.x},${pTR.y} ${pBR.x},${pBR.y} ${pBL.x},${pBL.y}`;
  const accentStroke = isImageCrop ? '#34d399' : '#38bdf8';

  return (
    <div
      className={`absolute inset-0 z-20 ${
        isSpacePanning ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* SVG Dimmed Backdrop + Interactive Move Polygon + Rule-of-Thirds Grid */}
      <svg className="absolute inset-0 h-full w-full">
        <path
          d={dimmedPath}
          fill="rgba(0, 0, 0, 0.58)"
          fillRule="evenodd"
          className="pointer-events-none"
        />

        {/* Outline batas penuh gambar asli saat Image Crop aktif */}
        {fullImgCorners && fullImgCorners.every(Boolean) && (
          <polygon
            points={fullImgCorners.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke="rgba(255, 255, 255, 0.25)"
            strokeWidth={1}
            strokeDasharray="4 4"
            className="pointer-events-none"
          />
        )}

        {/* Interactive Crop Body (Drag untuk geser kotak crop) */}
        <polygon
          points={polyPointsAttr}
          fill="transparent"
          onPointerDown={(e) => startDrag(e, 'move')}
          className="cursor-move"
        />

        {/* Rule of thirds */}
        <g stroke="rgba(255, 255, 255, 0.24)" strokeWidth={1} className="pointer-events-none">
          <line x1={v1Top.x} y1={v1Top.y} x2={v1Bot.x} y2={v1Bot.y} />
          <line x1={v2Top.x} y1={v2Top.y} x2={v2Bot.x} y2={v2Bot.y} />
          <line x1={h1Left.x} y1={h1Left.y} x2={h1Right.x} y2={h1Right.y} />
          <line x1={h2Left.x} y1={h2Left.y} x2={h2Right.x} y2={h2Right.y} />
        </g>

        {/* Crop Box Border */}
        <polygon
          points={polyPointsAttr}
          fill="none"
          stroke={accentStroke}
          strokeWidth={1.6}
          className="pointer-events-none"
        />
      </svg>

      {/* Live Dimension Pill di atas kotak crop */}
      {topCenter && (
        <div
          style={{
            left: `${topCenter.x}px`,
            top: `${Math.max(10, topCenter.y - 24)}px`,
          }}
          className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded bg-[#1b1b1b]/92 px-2 py-0.5 font-mono text-[10px] font-semibold shadow"
        >
          <span className={isImageCrop ? 'text-emerald-300' : 'text-[#38bdf8]'}>
            {isImageCrop ? 'Image' : 'Artboard'}
          </span>{' '}
          <span className="text-[#e5e5e5]">
            {cropState.width} × {cropState.height} px
          </span>
        </div>
      )}

      {/* 8 Interactive Resize Handles (4 sudut + 4 sisi) */}
      {HANDLES.map((h) => {
        const pt = getHandleCoords(h.id);
        if (!pt) return null;
        const isCorner = h.id.length === 2;
        return (
          <div
            key={h.id}
            onPointerDown={(e) => startDrag(e, h.id)}
            style={{
              left: `${pt.x}px`,
              top: `${pt.y}px`,
              borderColor: isImageCrop ? '#10b981' : '#2680eb',
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 border bg-white shadow transition-transform hover:scale-125 ${
              isCorner ? 'h-3 w-3 rounded-[2px]' : 'h-2.5 w-2.5 rounded-full'
            } ${h.cursor}`}
          />
        );
      })}

      {/* Floating Crop Action Bar (dengan switcher cepat Image vs Artboard) */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 z-30 flex max-w-[96%] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-lg border border-[#444444] bg-[#242424]/95 px-2.5 py-1.5 text-[11px] shadow-2xl backdrop-blur-md">
        {layersCount > 0 && (
          <div className="flex items-center rounded bg-[#1b1b1b] p-0.5">
            <button
              type="button"
              onClick={() => switchCropTarget('image')}
              className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition cursor-pointer ${
                isImageCrop
                  ? 'bg-emerald-600/30 text-emerald-200'
                  : 'text-[#9e9e9e] hover:text-white'
              }`}
            >
              <ImageIcon className="h-3 w-3" />
              <span>Image</span>
            </button>
            <button
              type="button"
              onClick={() => switchCropTarget('artboard')}
              className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition cursor-pointer ${
                !isImageCrop
                  ? 'bg-[#2680eb]/30 text-[#38bdf8]'
                  : 'text-[#9e9e9e] hover:text-white'
              }`}
            >
              <Frame className="h-3 w-3" />
              <span>Artboard</span>
            </button>
          </div>
        )}

        <span className="rounded bg-[#1b1b1b] px-1.5 py-0.5 font-mono text-[10px] text-[#e0e0e0]">
          {cropState.width} × {cropState.height} px
        </span>

        <button
          type="button"
          onClick={() => applyCrop()}
          className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer ${
            isImageCrop ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-[#2680eb] hover:bg-[#1e70d6]'
          }`}
        >
          <Check className="h-3.5 w-3.5" />
          <span>Apply Crop (Enter)</span>
        </button>

        <button
          type="button"
          onClick={() => cancelCrop()}
          className="flex items-center gap-1 rounded border border-[#444] bg-[#303030] px-2 py-1 text-[11px] text-[#cccccc] hover:bg-[#3c3c3c] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
          <span>Cancel (Esc)</span>
        </button>
      </div>
    </div>
  );
}
