import { useRef, useState } from 'react';
import { Scissors, Paintbrush, Crop, X, Check, MousePointerClick, Shapes } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import { TOOL_IDS } from '../../constants/tools';
import { getCanvasInstance } from '../../engine/canvasRegistry';
import { findLayerById, isLayerGroup, isSelectionGroup } from '../../engine/layerSync';
import {
  clientToStagePoint,
  layerLocalToScreenPoint,
  sceneToScreenPoint,
  screenToLayerLocalPoint,
  screenToScenePoint,
} from '../../engine/coordinateMapper';
import {
  applyPenPathToMask,
  closePenPath,
  convertPenPathToVectorShape,
} from '../../engine/penToolEngine';

const HIT_RADIUS_PX = 10;

function hasHandles(pt) {
  return (
    Math.hypot(pt.inX - pt.x, pt.inY - pt.y) > 0.5 ||
    Math.hypot(pt.outX - pt.x, pt.outY - pt.y) > 0.5
  );
}

/**
 * Vector Pen Tool (P) & Direct Select (A) Overlay Dual-Mode ala Adobe Illustrator:
 * - Mode 'mask'  (ada layer gambar terpilih): titik disimpan di koordinat lokal mask layer.
 * - Mode 'shape' (tidak ada layer gambar terpilih): titik disimpan di koordinat scene/artboard,
 *   saat ditutup langsung menjadi Vector Shape Layer (fabric.Path)!
 */
export function PenOverlay({ stageRef, viewportTick }) {
  const activeTool = useEditorStore((s) => s.activeTool);
  const isSpacePanning = useEditorStore((s) => s.isSpacePanning);
  const penPath = useEditorStore((s) => s.penPath);
  const penSettings = useEditorStore((s) => s.penSettings);
  const setPenPath = useEditorStore((s) => s.setPenPath);
  const pushPenHistorySnapshot = useEditorStore((s) => s.pushPenHistorySnapshot);
  const setPenSettings = useEditorStore((s) => s.setPenSettings);
  const clearPenPath = useEditorStore((s) => s.clearPenPath);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const showToast = useEditorStore((s) => s.showToast);

  const dragRef = useRef(null);
  const [cursorStagePt, setCursorStagePt] = useState(null);
  const [hoverFirstPoint, setHoverFirstPoint] = useState(false);

  const isPen = activeTool === TOOL_IDS.PEN;
  const isDirect = activeTool === TOOL_IDS.DIRECT_SELECT;
  const hasPoints = penPath.points.length > 0;

  if (!isPen && !isDirect && !hasPoints) return null;

  const canvas = getCanvasInstance();

  const getMaskTargetObj = (layerId) => {
    if (!layerId) return null;
    const found = findLayerById(layerId);
    return found?.obj?.originalAssetId ? found.obj : null;
  };

  // Cek apakah saat ini ada 1 layer gambar yang sedang dipilih langsung (untuk penentuan dual-mode saat titik pertama)
  const getCurrentlySelectedImageLayer = () => {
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
  };

  const activeMode = hasPoints ? penPath.mode || 'mask' : getCurrentlySelectedImageLayer() ? 'mask' : 'shape';
  const targetLayer = activeMode === 'mask' ? getMaskTargetObj(penPath.layerId) : null;

  const projectPointToScreen = (pt) => {
    if (!canvas) return null;
    if (activeMode === 'shape') {
      const a = sceneToScreenPoint(canvas, pt.x, pt.y);
      const ih = sceneToScreenPoint(canvas, pt.inX, pt.inY);
      const oh = sceneToScreenPoint(canvas, pt.outX, pt.outY);
      return { x: a.x, y: a.y, inX: ih.x, inY: ih.y, outX: oh.x, outY: oh.y };
    }
    if (!targetLayer) return null;
    const a = layerLocalToScreenPoint(canvas, targetLayer, pt.x, pt.y);
    const ih = layerLocalToScreenPoint(canvas, targetLayer, pt.inX, pt.inY);
    const oh = layerLocalToScreenPoint(canvas, targetLayer, pt.outX, pt.outY);
    return { x: a.x, y: a.y, inX: ih.x, inY: ih.y, outX: oh.x, outY: oh.y };
  };

  const screenPoints =
    canvas && hasPoints ? penPath.points.map(projectPointToScreen).filter(Boolean) : [];

  let svgPathD = '';
  if (screenPoints.length >= 2) {
    svgPathD = `M ${screenPoints[0].x} ${screenPoints[0].y}`;
    for (let i = 1; i < screenPoints.length; i += 1) {
      const prev = screenPoints[i - 1];
      const curr = screenPoints[i];
      svgPathD += ` C ${prev.outX} ${prev.outY}, ${curr.inX} ${curr.inY}, ${curr.x} ${curr.y}`;
    }
    if (penPath.closed && screenPoints.length >= 3) {
      const last = screenPoints[screenPoints.length - 1];
      const first = screenPoints[0];
      svgPathD += ` C ${last.outX} ${last.outY}, ${first.inX} ${first.inY}, ${first.x} ${first.y} Z`;
    }
  }

  let previewPathD = '';
  if (isPen && !penPath.closed && screenPoints.length > 0 && cursorStagePt && !dragRef.current) {
    const last = screenPoints[screenPoints.length - 1];
    const targetPt = hoverFirstPoint && screenPoints.length >= 3 ? screenPoints[0] : cursorStagePt;
    if (hoverFirstPoint && screenPoints.length >= 3) {
      const first = screenPoints[0];
      previewPathD = `M ${last.x} ${last.y} C ${last.outX} ${last.outY}, ${first.inX} ${first.inY}, ${first.x} ${first.y}`;
    } else {
      previewPathD = `M ${last.x} ${last.y} C ${last.outX} ${last.outY}, ${targetPt.x} ${targetPt.y}, ${targetPt.x} ${targetPt.y}`;
    }
  }

  const stageToWorkingCoord = (stagePt, mode, layerObj) => {
    if (!canvas) return null;
    if (mode === 'shape') {
      return screenToScenePoint(canvas, stagePt.x, stagePt.y);
    }
    if (!layerObj) return null;
    return screenToLayerLocalPoint(canvas, layerObj, stagePt.x, stagePt.y);
  };

  const hitTestDirectSelect = (stagePt) => {
    for (let i = 0; i < screenPoints.length; i += 1) {
      const sp = screenPoints[i];
      const lp = penPath.points[i];
      if (!sp || !lp) continue;
      if (Math.hypot(lp.inX - lp.x, lp.inY - lp.y) > 0.5) {
        if (Math.hypot(stagePt.x - sp.inX, stagePt.y - sp.inY) <= HIT_RADIUS_PX) {
          return { type: 'in', index: i };
        }
      }
      if (Math.hypot(lp.outX - lp.x, lp.outY - lp.y) > 0.5) {
        if (Math.hypot(stagePt.x - sp.outX, stagePt.y - sp.outY) <= HIT_RADIUS_PX) {
          return { type: 'out', index: i };
        }
      }
    }
    for (let i = 0; i < screenPoints.length; i += 1) {
      const sp = screenPoints[i];
      if (!sp) continue;
      if (Math.hypot(stagePt.x - sp.x, stagePt.y - sp.y) <= HIT_RADIUS_PX) {
        return { type: 'anchor', index: i };
      }
    }
    return null;
  };

  const handlePointerDown = (e) => {
    if (e.button !== 0 || isSpacePanning || !stageRef.current || !canvas) return;
    if (!isPen && !isDirect) return;

    const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);

    // Tentukan mode (Cutout Mask vs Vector Shape) secara dual-mode ala Illustrator
    let modeToUse = activeMode;
    let layerObj = targetLayer;
    if (!hasPoints) {
      const selectedImg = getCurrentlySelectedImageLayer();
      if (selectedImg) {
        modeToUse = 'mask';
        layerObj = selectedImg;
      } else {
        modeToUse = 'shape';
        layerObj = null;
      }
    }

    const workPt = stageToWorkingCoord(stagePt, modeToUse, layerObj);
    if (!workPt) return;

    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);

    // --- PEN TOOL (P) ---
    if (isPen) {
      if (penPath.closed) {
        const hit = hitTestDirectSelect(stagePt);
        if (hit) {
          setActiveTool(TOOL_IDS.DIRECT_SELECT);
          startDirectDrag(hit, workPt, e.altKey, modeToUse, layerObj);
          return;
        }
        showToast('Path sudah tertutup — apply, edit (A), atau tekan Esc', 'info');
        return;
      }

      // Klik titik pertama -> tutup path!
      if (screenPoints.length >= 3) {
        const first = screenPoints[0];
        if (Math.hypot(stagePt.x - first.x, stagePt.y - first.y) <= HIT_RADIUS_PX + 2) {
          if (modeToUse === 'shape') {
            // Mode Vector Shape: langsung konversi menjadi fabric.Path!
            setPenPath({ closed: true });
            convertPenPathToVectorShape();
            return;
          }
          pushPenHistorySnapshot();
          setPenPath({ closed: true, selectedPointIndex: 0 });
          dragRef.current = {
            mode: 'pen-handle',
            index: 0,
            workMode: modeToUse,
            layerObj,
            alreadyRecordedHistory: true,
          };
          return;
        }
      }

      pushPenHistorySnapshot();

      const newPt = {
        x: workPt.x,
        y: workPt.y,
        inX: workPt.x,
        inY: workPt.y,
        outX: workPt.x,
        outY: workPt.y,
      };
      const nextIndex = penPath.points.length;
      setPenPath({
        mode: modeToUse,
        layerId: layerObj ? layerObj.layerId : null,
        points: [...penPath.points, newPt],
        closed: false,
        selectedPointIndex: nextIndex,
      });

      dragRef.current = {
        mode: 'pen-handle',
        index: nextIndex,
        workMode: modeToUse,
        layerObj,
        alreadyRecordedHistory: true,
      };
      return;
    }

    // --- DIRECT SELECT (A) ---
    if (isDirect && hasPoints) {
      const hit = hitTestDirectSelect(stagePt);
      if (hit) {
        startDirectDrag(hit, workPt, e.altKey, modeToUse, layerObj);
      } else {
        setPenPath({ selectedPointIndex: -1 });
      }
    }
  };

  const startDirectDrag = (hit, workPt, altKey, workMode, layerObj) => {
    const pt = penPath.points[hit.index];
    if (!pt) return;
    setPenPath({ selectedPointIndex: hit.index });

    const beforeDragSnapshot = {
      mode: penPath.mode || 'mask',
      layerId: penPath.layerId,
      points: penPath.points.map((p) => ({ ...p })),
      closed: penPath.closed,
      selectedPointIndex: penPath.selectedPointIndex,
    };

    if (hit.type === 'anchor' && altKey) {
      dragRef.current = {
        mode: 'pen-handle',
        index: hit.index,
        workMode,
        layerObj,
        beforeDragSnapshot,
        hasMoved: false,
      };
      return;
    }

    const inDx = pt.inX - pt.x;
    const inDy = pt.inY - pt.y;
    const outDx = pt.outX - pt.x;
    const outDy = pt.outY - pt.y;
    const inLen = Math.hypot(inDx, inDy);
    const outLen = Math.hypot(outDx, outDy);
    let wasColinear = false;
    if (inLen > 0.5 && outLen > 0.5) {
      const dot = (inDx * outDx + inDy * outDy) / (inLen * outLen);
      wasColinear = dot < -0.95;
    }

    dragRef.current = {
      mode: hit.type,
      index: hit.index,
      startLocal: workPt,
      origPt: { ...pt },
      wasColinear,
      workMode,
      layerObj,
      beforeDragSnapshot,
      hasMoved: false,
    };
  };

  const handlePointerMove = (e) => {
    if (!stageRef.current || !canvas) return;
    const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
    setCursorStagePt(stagePt);

    if (isPen && !penPath.closed && screenPoints.length >= 3) {
      const first = screenPoints[0];
      setHoverFirstPoint(Math.hypot(stagePt.x - first.x, stagePt.y - first.y) <= HIT_RADIUS_PX + 2);
    } else if (hoverFirstPoint) {
      setHoverFirstPoint(false);
    }

    const drag = dragRef.current;
    if (!drag) return;

    const workPt = stageToWorkingCoord(stagePt, drag.workMode, drag.layerObj);
    if (!workPt) return;

    drag.hasMoved = true;

    setPenPath((prev) => {
      const pts = prev.points.map((p, idx) => {
        if (idx !== drag.index) return p;

        if (drag.mode === 'pen-handle') {
          const dx = workPt.x - p.x;
          const dy = workPt.y - p.y;
          return {
            ...p,
            outX: workPt.x,
            outY: workPt.y,
            inX: e.altKey ? p.inX : p.x - dx,
            inY: e.altKey ? p.inY : p.y - dy,
          };
        }

        if (drag.mode === 'anchor') {
          const dx = workPt.x - drag.startLocal.x;
          const dy = workPt.y - drag.startLocal.y;
          return {
            x: drag.origPt.x + dx,
            y: drag.origPt.y + dy,
            inX: drag.origPt.inX + dx,
            inY: drag.origPt.inY + dy,
            outX: drag.origPt.outX + dx,
            outY: drag.origPt.outY + dy,
          };
        }

        if (drag.mode === 'in') {
          const dx = workPt.x - p.x;
          const dy = workPt.y - p.y;
          const len = Math.hypot(dx, dy);
          let outX = p.outX;
          let outY = p.outY;
          if (!e.altKey && drag.wasColinear && len > 0.5) {
            const origOutLen = Math.hypot(p.outX - p.x, p.outY - p.y);
            outX = p.x - (dx / len) * origOutLen;
            outY = p.y - (dy / len) * origOutLen;
          }
          return { ...p, inX: workPt.x, inY: workPt.y, outX, outY };
        }

        if (drag.mode === 'out') {
          const dx = workPt.x - p.x;
          const dy = workPt.y - p.y;
          const len = Math.hypot(dx, dy);
          let inX = p.inX;
          let inY = p.inY;
          if (!e.altKey && drag.wasColinear && len > 0.5) {
            const origInLen = Math.hypot(p.inX - p.x, p.inY - p.y);
            inX = p.x - (dx / len) * origInLen;
            inY = p.y - (dy / len) * origInLen;
          }
          return { ...p, outX: workPt.x, outY: workPt.y, inX, inY };
        }

        return p;
      });
      return { ...prev, points: pts };
    });
  };

  const handlePointerUp = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (!drag.alreadyRecordedHistory && drag.hasMoved && drag.beforeDragSnapshot) {
      pushPenHistorySnapshot(drag.beforeDragSnapshot);
    }
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleDoubleClick = (e) => {
    if (!isDirect || !hasPoints || !stageRef.current) return;
    const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
    const hit = hitTestDirectSelect(stagePt);
    if (!hit || hit.type !== 'anchor') return;

    e.stopPropagation();
    pushPenHistorySnapshot();
    const i = hit.index;
    setPenPath((prev) => {
      const pts = [...prev.points];
      const pt = pts[i];
      if (!pt) return prev;

      if (hasHandles(pt)) {
        pts[i] = { ...pt, inX: pt.x, inY: pt.y, outX: pt.x, outY: pt.y };
      } else {
        const prevPt = pts[(i - 1 + pts.length) % pts.length];
        const nextPt = pts[(i + 1) % pts.length];
        const vx = (nextPt.x - prevPt.x) * 0.22;
        const vy = (nextPt.y - prevPt.y) * 0.22;
        pts[i] = {
          ...pt,
          inX: pt.x - vx,
          inY: pt.y - vy,
          outX: pt.x + vx,
          outY: pt.y + vy,
        };
      }
      return { ...prev, points: pts };
    });
  };

  const overlayInteractive = (isPen || isDirect) && !isSpacePanning;
  const cursorStyle = isPen
    ? 'cursor-crosshair'
    : isDirect
      ? 'cur-direct'
      : 'pointer-events-none';

  const strokeAccent = activeMode === 'shape' ? '#a855f7' : '#38bdf8';

  void viewportTick;

  return (
    <>
      <svg
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setCursorStagePt(null);
          setHoverFirstPoint(false);
        }}
        onDoubleClick={handleDoubleClick}
        className={`absolute inset-0 z-20 h-full w-full ${
          overlayInteractive ? 'pointer-events-auto' : 'pointer-events-none'
        } ${cursorStyle}`}
      >
        {svgPathD && (
          <path
            d={svgPathD}
            fill={
              penPath.closed
                ? activeMode === 'shape'
                  ? 'rgba(168, 85, 247, 0.22)'
                  : 'rgba(56, 189, 248, 0.16)'
                : 'none'
            }
            stroke={strokeAccent}
            strokeWidth={1.6}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {previewPathD && (
          <path
            d={previewPathD}
            fill="none"
            stroke={strokeAccent}
            strokeWidth={1.2}
            strokeDasharray="4 4"
            opacity={0.85}
          />
        )}

        {screenPoints.map((sp, idx) => {
          const lp = penPath.points[idx];
          if (!lp) return null;
          const isSelected = idx === penPath.selectedPointIndex;
          const isFirst = idx === 0;
          const showIn = Math.hypot(lp.inX - lp.x, lp.inY - lp.y) > 0.5;
          const showOut = Math.hypot(lp.outX - lp.x, lp.outY - lp.y) > 0.5;

          return (
            <g key={idx}>
              {showIn && (
                <>
                  <line
                    x1={sp.x}
                    y1={sp.y}
                    x2={sp.inX}
                    y2={sp.inY}
                    stroke="#60a5fa"
                    strokeWidth={1}
                    opacity={0.9}
                  />
                  <circle
                    cx={sp.inX}
                    cy={sp.inY}
                    r={3.5}
                    fill="#1e1e1e"
                    stroke={strokeAccent}
                    strokeWidth={1.5}
                  />
                </>
              )}

              {showOut && (
                <>
                  <line
                    x1={sp.x}
                    y1={sp.y}
                    x2={sp.outX}
                    y2={sp.outY}
                    stroke="#60a5fa"
                    strokeWidth={1}
                    opacity={0.9}
                  />
                  <circle
                    cx={sp.outX}
                    cy={sp.outY}
                    r={3.5}
                    fill="#1e1e1e"
                    stroke={strokeAccent}
                    strokeWidth={1.5}
                  />
                </>
              )}

              {isFirst && hoverFirstPoint && !penPath.closed && (
                <circle
                  cx={sp.x}
                  cy={sp.y}
                  r={8}
                  fill="rgba(56, 189, 248, 0.25)"
                  stroke={strokeAccent}
                  strokeWidth={1.5}
                />
              )}

              <rect
                x={sp.x - 3.5}
                y={sp.y - 3.5}
                width={7}
                height={7}
                fill={isSelected ? '#2680eb' : '#ffffff'}
                stroke={isFirst && !penPath.closed ? strokeAccent : '#2680eb'}
                strokeWidth={1.5}
              />
            </g>
          );
        })}
      </svg>

      {/* Floating Vector Pen Action Bar */}
      {hasPoints && (
        <div className="pointer-events-auto absolute bottom-3 left-1/2 z-30 flex max-w-[96%] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-lg border border-[#444444] bg-[#242424]/95 px-2.5 py-1.5 text-[11px] shadow-2xl backdrop-blur-md">
          <span
            className={`rounded bg-[#1b1b1b] px-1.5 py-0.5 font-mono text-[10px] ${
              activeMode === 'shape' ? 'text-purple-300' : 'text-[#38bdf8]'
            }`}
          >
            {activeMode === 'shape' ? 'Shape' : 'Mask'} • {penPath.points.length} titik
          </span>

          {!penPath.closed ? (
            <button
              type="button"
              disabled={penPath.points.length < 3}
              onClick={() => closePenPath()}
              title={
                activeMode === 'shape'
                  ? 'Tutup & buat Vector Shape (Enter)'
                  : 'Tutup path (Enter)'
              }
              className="flex items-center gap-1 rounded bg-[#2680eb] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#1e70d6] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <Check className="h-3 w-3" />
              <span>{activeMode === 'shape' ? 'Buat Shape (Enter)' : 'Tutup Path (Enter)'}</span>
            </button>
          ) : (
            <>
              {activeMode === 'mask' && (
                <>
                  <div className="flex items-center gap-1.5 rounded bg-[#1b1b1b] px-2 py-0.5">
                    <span className="text-[10px] text-[#9e9e9e]">Feather</span>
                    <input
                      type="range"
                      min={0}
                      max={5}
                      step={0.5}
                      value={penSettings.feather}
                      onChange={(e) => setPenSettings({ feather: Number(e.target.value) })}
                      className="ai-slider !w-14"
                    />
                    <span className="w-7 font-mono text-[10px] text-[#d4d4d4]">
                      {penSettings.feather}px
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => applyPenPathToMask('erase')}
                    title="Hapus area di dalam path pada layer mask"
                    className="flex items-center gap-1 rounded bg-red-600/85 px-2 py-1 text-[11px] font-medium text-white hover:bg-red-500 cursor-pointer"
                  >
                    <Scissors className="h-3 w-3" />
                    <span>Erase</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => applyPenPathToMask('restore')}
                    title="Kembalikan area di dalam path pada layer mask"
                    className="flex items-center gap-1 rounded bg-emerald-600/85 px-2 py-1 text-[11px] font-medium text-white hover:bg-emerald-500 cursor-pointer"
                  >
                    <Paintbrush className="h-3 w-3" />
                    <span>Restore</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => applyPenPathToMask('clip')}
                    title="Pertahankan hanya area di dalam path"
                    className="flex items-center gap-1 rounded bg-[#2680eb] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#1e70d6] cursor-pointer"
                  >
                    <Crop className="h-3 w-3" />
                    <span>Keep</span>
                  </button>
                </>
              )}

              {/* Tombol cepat Convert to Shape (tersedia bahkan saat sedang memilih gambar!) */}
              <button
                type="button"
                onClick={() => convertPenPathToVectorShape()}
                title="Ubah path ini menjadi Vector Shape Layer (fabric.Path) baru"
                className="flex items-center gap-1 rounded bg-purple-600/85 px-2 py-1 text-[11px] font-medium text-white hover:bg-purple-500 cursor-pointer"
              >
                <Shapes className="h-3 w-3" />
                <span>Convert to Shape</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setActiveTool(isDirect ? TOOL_IDS.PEN : TOOL_IDS.DIRECT_SELECT)}
            title={isDirect ? 'Kembali ke Pen Tool (P)' : 'Edit anchor & kurva (A)'}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition cursor-pointer ${
              isDirect
                ? 'border-[#38bdf8] bg-[#2680eb]/25 text-[#e0f2fe]'
                : 'border-[#444] bg-[#303030] text-[#cccccc] hover:bg-[#3c3c3c]'
            }`}
          >
            <MousePointerClick className="h-3 w-3" />
            <span>{isDirect ? 'Editing (A)' : 'Edit (A)'}</span>
          </button>

          <button
            type="button"
            onClick={() => clearPenPath()}
            title="Batalkan path (Esc)"
            className="flex h-6 w-6 items-center justify-center rounded border border-[#444] bg-[#303030] text-[#b5b5b5] hover:bg-red-500/20 hover:text-red-300 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </>
  );
}
