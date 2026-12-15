import { useRef } from 'react';
import { Check, X } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import { TOOL_IDS } from '../../constants/tools';
import { getCanvasInstance } from '../../engine/canvasRegistry';
import {
  clientToStagePoint,
  sceneToScreenPoint,
  screenToScenePoint,
} from '../../engine/coordinateMapper';
import { applyCrop, cancelCrop, getCropRatioValue } from '../../engine/cropEngine';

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

  const dragRef = useRef(null);

  if (activeTool !== TOOL_IDS.CROP || !cropState.active) return null;

  const canvas = getCanvasInstance();
  const stage = stageRef.current;
  if (!canvas || !stage) return null;

  const stageW = stage.clientWidth || 800;
  const stageH = stage.clientHeight || 600;

  const tl = sceneToScreenPoint(canvas, cropState.x, cropState.y);
  const br = sceneToScreenPoint(
    canvas,
    cropState.x + cropState.width,
    cropState.y + cropState.height
  );

  if (!tl || !br) return null;

  const boxLeft = tl.x;
  const boxTop = tl.y;
  const boxW = Math.max(1, br.x - tl.x);
  const boxH = Math.max(1, br.y - tl.y);

  const startDrag = (e, handleId) => {
    if (e.button !== 0 || isSpacePanning) return;
    e.stopPropagation();
    e.preventDefault();

    const stagePt = clientToStagePoint(stage, e.clientX, e.clientY);
    const scenePt = screenToScenePoint(canvas, stagePt.x, stagePt.y);
    if (!scenePt) return;

    dragRef.current = {
      handleId,
      startScene: scenePt,
      orig: { ...cropState },
    };

    const handleWindowMove = (moveEv) => {
      const drag = dragRef.current;
      if (!drag) return;
      const moveStage = clientToStagePoint(stage, moveEv.clientX, moveEv.clientY);
      const curScene = screenToScenePoint(canvas, moveStage.x, moveStage.y);
      if (!curScene) return;

      const dx = curScene.x - drag.startScene.x;
      const dy = curScene.y - drag.startScene.y;
      const { orig, handleId: hId } = drag;
      const ratio = getCropRatioValue(orig.ratio);

      let { x, y, width, height } = orig;

      if (hId === 'move') {
        x = Math.round(orig.x + dx);
        y = Math.round(orig.y + dy);
        setCropState({ x, y });
        return;
      }

      const right = orig.x + orig.width;
      const bottom = orig.y + orig.height;

      // Hitung resize bebas dulu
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

      // Jika rasio terkunci (1:1, 16:9, 4:5, 9:16), jaga proporsi
      if (ratio) {
        if (hId === 'n' || hId === 's') {
          const nextW = Math.max(MIN_CROP_PX, height * ratio);
          const centerX = orig.x + orig.width / 2;
          x = centerX - nextW / 2;
          width = nextW;
        } else if (hId === 'e' || hId === 'w') {
          const nextH = Math.max(MIN_CROP_PX, width / ratio);
          const centerY = orig.y + orig.height / 2;
          y = centerY - nextH / 2;
          height = nextH;
        } else {
          // 4 sudut (nw, ne, se, sw)
          const nextH = Math.max(MIN_CROP_PX, width / ratio);
          if (hId.includes('n')) {
            y = bottom - nextH;
          }
          height = nextH;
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
    const cx = boxLeft + boxW / 2;
    const cy = boxTop + boxH / 2;
    switch (id) {
      case 'nw':
        return { x: boxLeft, y: boxTop };
      case 'n':
        return { x: cx, y: boxTop };
      case 'ne':
        return { x: boxLeft + boxW, y: boxTop };
      case 'e':
        return { x: boxLeft + boxW, y: cy };
      case 'se':
        return { x: boxLeft + boxW, y: boxTop + boxH };
      case 's':
        return { x: cx, y: boxTop + boxH };
      case 'sw':
        return { x: boxLeft, y: boxTop + boxH };
      case 'w':
        return { x: boxLeft, y: cy };
      default:
        return { x: cx, y: cy };
    }
  };

  void viewportTick;

  // Path evenodd untuk area luar yang digelapkan (dimmed overlay)
  const dimmedPath = `M 0 0 H ${stageW} V ${stageH} H 0 Z M ${boxLeft} ${boxTop} H ${
    boxLeft + boxW
  } V ${boxTop + boxH} H ${boxLeft} Z`;

  return (
    <div
      className={`absolute inset-0 z-20 ${
        isSpacePanning ? 'pointer-events-none' : 'pointer-events-auto'
      }`}
    >
      {/* SVG Dimmed Backdrop + Rule-of-Thirds Grid */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full">
        <path d={dimmedPath} fill="rgba(0, 0, 0, 0.58)" fillRule="evenodd" />

        {/* Rule of thirds */}
        <g stroke="rgba(255, 255, 255, 0.22)" strokeWidth={1}>
          <line x1={boxLeft + boxW / 3} y1={boxTop} x2={boxLeft + boxW / 3} y2={boxTop + boxH} />
          <line
            x1={boxLeft + (boxW * 2) / 3}
            y1={boxTop}
            x2={boxLeft + (boxW * 2) / 3}
            y2={boxTop + boxH}
          />
          <line x1={boxLeft} y1={boxTop + boxH / 3} x2={boxLeft + boxW} y2={boxTop + boxH / 3} />
          <line
            x1={boxLeft}
            y1={boxTop + (boxH * 2) / 3}
            x2={boxLeft + boxW}
            y2={boxTop + (boxH * 2) / 3}
          />
        </g>

        {/* Crop Box Border */}
        <rect
          x={boxLeft}
          y={boxTop}
          width={boxW}
          height={boxH}
          fill="none"
          stroke="#38bdf8"
          strokeWidth={1.5}
        />
      </svg>

      {/* Interactive Crop Body (Drag untuk geser kotak crop) */}
      <div
        onPointerDown={(e) => startDrag(e, 'move')}
        style={{
          left: `${boxLeft}px`,
          top: `${boxTop}px`,
          width: `${boxW}px`,
          height: `${boxH}px`,
        }}
        className="absolute cursor-move"
      >
        {/* Live Dimension Pill */}
        <div className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[#1b1b1b]/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#e0f2fe] shadow">
          {cropState.width} × {cropState.height} px
        </div>
      </div>

      {/* 8 Interactive Resize Handles (4 sudut + 4 sisi) */}
      {HANDLES.map((h) => {
        const pt = getHandleCoords(h.id);
        const isCorner = h.id.length === 2;
        return (
          <div
            key={h.id}
            onPointerDown={(e) => startDrag(e, h.id)}
            style={{
              left: `${pt.x}px`,
              top: `${pt.y}px`,
            }}
            className={`absolute -translate-x-1/2 -translate-y-1/2 border border-[#2680eb] bg-white shadow transition-transform hover:scale-125 ${
              isCorner ? 'h-3 w-3 rounded-[2px]' : 'h-2.5 w-2.5 rounded-full'
            } ${h.cursor}`}
          />
        );
      })}

      {/* Floating Crop Action Bar */}
      <div className="pointer-events-auto absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-lg border border-[#444444] bg-[#242424]/95 px-2.5 py-1.5 text-[11px] shadow-2xl backdrop-blur-md">
        <span className="rounded bg-[#1b1b1b] px-1.5 py-0.5 font-mono text-[10px] text-[#38bdf8]">
          {cropState.width} × {cropState.height} px
        </span>
        <button
          type="button"
          onClick={() => applyCrop()}
          className="flex items-center gap-1 rounded bg-[#2680eb] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1e70d6] cursor-pointer"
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
