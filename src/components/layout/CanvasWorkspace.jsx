import { useEffect, useRef, useState } from 'react';
import { Canvas } from 'fabric';
import {
  ZoomIn,
  ZoomOut,
  Maximize2,
  Minimize2,
  Scan,
  Upload,
  ImagePlus,
  Eye,
} from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import { AUTO_TARGET_MASK_TOOLS, MASK_EDIT_TOOLS, TOOL_IDS } from '../../constants/tools';
import { setCanvasInstance, getCanvasInstance } from '../../engine/canvasRegistry';
import {
  fitArtboardToView,
  renderArtboardBackdrop,
  renderArtboardFrame,
  resetZoom100,
  zoomToCenter,
  zoomToScreenPoint,
} from '../../engine/artboardManager';
import {
  addImageFileAsLayer,
  syncLayersFromCanvas,
  syncSelectedPropertiesOnly,
} from '../../engine/layerSync';
import {
  isHistoryRestoring,
  pushHistory,
  resetHistory,
  setHistoryRestoreListener,
} from '../../engine/historyManager';
import {
  clientToStagePoint,
  ensureAutoTargetImageLayer,
  getActiveImageLayer,
  getLayerScreenScale,
  screenToLayerLocalPoint,
  screenToScenePoint,
} from '../../engine/coordinateMapper';
import {
  continueBrushStroke,
  endBrushStroke,
  isBrushStrokeActive,
  startBrushStroke,
} from '../../engine/brushEngine';
import { applyMagicWandAtPoint } from '../../engine/magicWandEngine';
import { refreshAllLayerComposites } from '../../engine/maskEngine';
import { initCropSession } from '../../engine/cropEngine';
import { addTextAtScenePoint } from '../../engine/textEngine';
import {
  finishShapeDraw,
  isShapeDrawActive,
  startShapeDraw,
  updateShapeDraw,
} from '../../engine/shapeEngine';
import { extractImageFiles } from '../../utils/imageLoader';
import { AiProgressOverlay } from '../common/AiProgressOverlay';
import { PenOverlay } from '../canvas/PenOverlay';
import { CropOverlay } from '../canvas/CropOverlay';

export function CanvasWorkspace({ onPickFile }) {
  const stageRef = useRef(null);
  const canvasElRef = useRef(null);
  const panStateRef = useRef({ active: false, lastX: 0, lastY: 0 });

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isPanningVisual, setIsPanningVisual] = useState(false);
  const [brushCursor, setBrushCursor] = useState({ visible: false, x: 0, y: 0, diameter: 40 });
  const [viewportTick, setViewportTick] = useState(0);

  const activeTool = useEditorStore((s) => s.activeTool);
  const isSpacePanning = useEditorStore((s) => s.isSpacePanning);
  const isFullscreen = useEditorStore((s) => s.isFullscreen);
  const toggleFullscreen = useEditorStore((s) => s.toggleFullscreen);
  const holdOriginal = useEditorStore((s) => s.holdOriginal);
  const artboard = useEditorStore((s) => s.artboard);
  const zoom = useEditorStore((s) => s.zoom);
  const layersCount = useEditorStore((s) => s.layers.length);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const brushSettings = useEditorStore((s) => s.brushSettings);
  const cropTarget = useEditorStore((s) => s.cropState.target);

  const isBrushTool = activeTool === TOOL_IDS.BRUSH || activeTool === TOOL_IDS.ERASER;
  const isMagicWand = activeTool === TOOL_IDS.MAGIC_WAND;
  const isTextTool = activeTool === TOOL_IDS.TEXT;
  const isCropTool = activeTool === TOOL_IDS.CROP;
  const isShapeTool = activeTool === TOOL_IDS.SHAPE;

  // 1. Initialize Fabric.js Canvas
  useEffect(() => {
    const stage = stageRef.current;
    const canvasEl = canvasElRef.current;
    if (!stage || !canvasEl) return;

    const initW = Math.max(200, stage.clientWidth);
    const initH = Math.max(200, stage.clientHeight);

    const canvas = new Canvas(canvasEl, {
      width: initW,
      height: initH,
      backgroundColor: 'transparent',
      preserveObjectStacking: true,
      selection: true,
      selectionColor: 'rgba(38, 128, 235, 0.14)',
      selectionBorderColor: '#2680eb',
      selectionLineWidth: 1,
      stopContextMenu: false,
      fireMiddleClick: true,
      enableRetinaScaling: true,
    });

    setCanvasInstance(canvas);
    setHistoryRestoreListener(() => {
      syncLayersFromCanvas();
      setViewportTick((t) => t + 1);
    });

    canvas.on('before:render', (opt) => {
      renderArtboardBackdrop(canvas, opt.ctx);
    });
    canvas.on('after:render', (opt) => {
      renderArtboardFrame(canvas, opt.ctx);
    });

    const handleSelection = () => {
      if (isHistoryRestoring()) return;
      syncLayersFromCanvas();
      setViewportTick((t) => t + 1);
    };
    const handleLiveTransform = () => {
      if (isHistoryRestoring()) return;
      syncSelectedPropertiesOnly();
      setViewportTick((t) => t + 1);
    };
    const handleModified = () => {
      if (isHistoryRestoring()) return;
      syncLayersFromCanvas();
      pushHistory();
      setViewportTick((t) => t + 1);
    };
    const handleTextEdited = (opt) => {
      if (isHistoryRestoring()) return;
      const target = opt?.target;
      if (target && typeof target.text === 'string') {
        const firstLine = target.text.split('\n')[0].trim();
        if (firstLine) {
          target.layerName = firstLine.slice(0, 24);
        }
      }
      syncLayersFromCanvas();
      pushHistory();
    };

    canvas.on('selection:created', handleSelection);
    canvas.on('selection:updated', handleSelection);
    canvas.on('selection:cleared', handleSelection);
    canvas.on('object:moving', handleLiveTransform);
    canvas.on('object:scaling', handleLiveTransform);
    canvas.on('object:rotating', handleLiveTransform);
    canvas.on('object:modified', handleModified);
    canvas.on('text:editing:exited', handleTextEdited);

    fitArtboardToView(56);
    resetHistory();
    syncLayersFromCanvas();

    let prevW = initW;
    let prevH = initH;
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nextW = Math.max(100, Math.floor(entry.contentRect.width));
        const nextH = Math.max(100, Math.floor(entry.contentRect.height));
        if (nextW === prevW && nextH === prevH) continue;

        const dx = (nextW - prevW) / 2;
        const dy = (nextH - prevH) / 2;
        prevW = nextW;
        prevH = nextH;

        canvas.setDimensions({ width: nextW, height: nextH });
        const vpt = canvas.viewportTransform;
        if (vpt) {
          vpt[4] += dx;
          vpt[5] += dy;
          canvas.setViewportTransform(vpt);
        }
        canvas.requestRenderAll();
        setViewportTick((t) => t + 1);
      }
    });
    resizeObserver.observe(stage);

    return () => {
      resizeObserver.disconnect();
      setCanvasInstance(null);
      canvas.dispose();
    };
  }, []);

  // 2. Auto-Target Layer saat ganti ke tool Cutout khusus gambar (W, B, E) + Auto-Init Crop (C)
  // Catatan: Pen Tool (P) mendukung Dual-Mode (Cutout Mask jika gambar terpilih, atau Vector Shape jika kosong),
  // sehingga tidak memaksa auto-select gambar apabila user sengaja tidak memilih gambar.
  useEffect(() => {
    if (AUTO_TARGET_MASK_TOOLS.has(activeTool)) {
      ensureAutoTargetImageLayer();
    }

    if (activeTool === TOOL_IDS.CROP) {
      initCropSession();
    } else if (useEditorStore.getState().cropState.active) {
      useEditorStore.getState().setCropState({ active: false });
    }
  }, [activeTool]);

  // Jika user memilih layer gambar lain di Layers Panel saat sedang dalam mode Image Crop, langsung pindah target crop
  useEffect(() => {
    if (activeTool !== TOOL_IDS.CROP) return;
    const state = useEditorStore.getState();
    if (
      state.cropState.active &&
      state.cropState.target === 'image' &&
      selectedIds.length === 1 &&
      selectedIds[0] !== state.cropState.layerId
    ) {
      initCropSession('image');
    }
  }, [selectedIds, activeTool]);

  // 3. Sinkronkan Live Mask Overlay (M) & Ghost Original (30%) saat tool / setting berubah
  useEffect(() => {
    const canvas = getCanvasInstance();
    if (!canvas) return;
    refreshAllLayerComposites(canvas);
  }, [
    activeTool,
    brushSettings.showMaskOverlay,
    brushSettings.pinnedMaskOverlay,
    brushSettings.ghostOriginal,
    selectedIds,
    holdOriginal,
  ]);

  // 4. Kunci seleksi/drag objek Fabric saat tool cutout (W, B, E, P, A), Shape (U), Crop (C), Text (T), atau Hand/Space aktif
  useEffect(() => {
    const canvas = getCanvasInstance();
    if (!canvas) return;

    const handMode = activeTool === TOOL_IDS.HAND || isSpacePanning;
    const lockFabricObjects =
      handMode || MASK_EDIT_TOOLS.has(activeTool) || isCropTool || isTextTool || isShapeTool;

    canvas.selection = !lockFabricObjects && activeTool === TOOL_IDS.SELECT;
    canvas.skipTargetFind = lockFabricObjects;

    if (handMode) {
      canvas.defaultCursor = 'grab';
      canvas.hoverCursor = 'grab';
    } else if (isBrushTool) {
      canvas.defaultCursor = 'none';
      canvas.hoverCursor = 'none';
    } else if (isMagicWand || activeTool === TOOL_IDS.PEN || isShapeTool) {
      canvas.defaultCursor = 'crosshair';
      canvas.hoverCursor = 'crosshair';
    } else if (isTextTool) {
      canvas.defaultCursor = 'text';
      canvas.hoverCursor = 'text';
    } else {
      canvas.defaultCursor = 'default';
      canvas.hoverCursor = 'move';
    }

    canvas.requestRenderAll();
  }, [activeTool, isSpacePanning, isBrushTool, isMagicWand, isTextTool, isCropTool, isShapeTool]);

  // Update diameter brush cursor secara real-time saat zoom atau brush size berubah
  useEffect(() => {
    if (!isBrushTool) return;
    const canvas = getCanvasInstance();
    const activeLayer = getActiveImageLayer();
    const scale = activeLayer ? getLayerScreenScale(canvas, activeLayer) : zoom;
    const diameter = Math.max(4, brushSettings.size * scale);
    setBrushCursor((prev) => ({ ...prev, diameter }));
  }, [brushSettings.size, zoom, isBrushTool]);

  useEffect(() => {
    setViewportTick((t) => t + 1);
  }, [zoom]);

  // 5. Scroll Wheel Zoom fokus tepat ke kursor
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const handleWheel = (e) => {
      e.preventDefault();
      const canvas = getCanvasInstance();
      if (!canvas) return;

      const rect = stage.getBoundingClientRect();
      const offsetX = e.clientX - rect.left;
      const offsetY = e.clientY - rect.top;

      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomToScreenPoint(canvas.getZoom() * factor, offsetX, offsetY);
      setViewportTick((t) => t + 1);
    };

    stage.addEventListener('wheel', handleWheel, { passive: false });
    return () => stage.removeEventListener('wheel', handleWheel);
  }, []);

  // 6. Pointer Routing: Panning (M3 / Space / Hand) -> Brush (B/E) -> Magic Wand (W) -> Text (T)
  const handlePointerDownCapture = (e) => {
    const state = useEditorStore.getState();
    const isMiddle = e.button === 1;
    const isHandLeft =
      e.button === 0 && (state.activeTool === TOOL_IDS.HAND || state.isSpacePanning);

    // Prioritas 1: Panning
    if (isMiddle || isHandLeft) {
      e.preventDefault();
      e.stopPropagation();
      panStateRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
      setIsPanningVisual(true);
      try {
        stageRef.current?.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    // Jangan intercept klik pada tombol UI overlay
    if (e.target !== canvasElRef.current && !e.target?.classList?.contains('upper-canvas')) {
      return;
    }

    if (e.button !== 0) return;

    const canvas = getCanvasInstance();
    if (!canvas || !stageRef.current) return;

    // Prioritas 2: Restore Brush (B) & Erase Brush (E)
    if (state.activeTool === TOOL_IDS.BRUSH || state.activeTool === TOOL_IDS.ERASER) {
      const layer = ensureAutoTargetImageLayer();
      if (!layer) {
        state.showToast('Tambahkan layer gambar dulu untuk menggunakan Brush', 'info');
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
      const localPt = screenToLayerLocalPoint(canvas, layer, stagePt.x, stagePt.y);
      const mode = state.activeTool === TOOL_IDS.ERASER ? 'erase' : 'restore';
      startBrushStroke(layer, localPt, mode);
      try {
        stageRef.current.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      return;
    }

    // Prioritas 3: Magic Wand (W)
    if (state.activeTool === TOOL_IDS.MAGIC_WAND) {
      const layer = ensureAutoTargetImageLayer();
      if (!layer) {
        state.showToast('Tambahkan layer gambar dulu untuk menggunakan Magic Wand', 'info');
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
      const localPt = screenToLayerLocalPoint(canvas, layer, stagePt.x, stagePt.y);
      applyMagicWandAtPoint(layer, localPt);
      return;
    }

    // Prioritas 4: Text Tool (T)
    if (state.activeTool === TOOL_IDS.TEXT) {
      e.preventDefault();
      e.stopPropagation();
      const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
      const scenePt = screenToScenePoint(canvas, stagePt.x, stagePt.y);
      if (scenePt) {
        addTextAtScenePoint(scenePt.x, scenePt.y);
      }
      return;
    }

    // Prioritas 5: Shape Tool (U)
    if (state.activeTool === TOOL_IDS.SHAPE) {
      e.preventDefault();
      e.stopPropagation();
      const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
      const scenePt = screenToScenePoint(canvas, stagePt.x, stagePt.y);
      if (scenePt && startShapeDraw(scenePt)) {
        try {
          stageRef.current.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    }
  };

  const handlePointerMove = (e) => {
    const canvas = getCanvasInstance();

    // Update posisi & ukuran custom circular brush cursor
    if (isBrushTool && stageRef.current && !isSpacePanning) {
      const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
      const activeLayer = getActiveImageLayer();
      const scale = activeLayer && canvas ? getLayerScreenScale(canvas, activeLayer) : zoom;
      const diameter = Math.max(4, brushSettings.size * scale);
      setBrushCursor({ visible: true, x: stagePt.x, y: stagePt.y, diameter });
    } else if (brushCursor.visible) {
      setBrushCursor((prev) => ({ ...prev, visible: false }));
    }

    // Panning aktif
    if (panStateRef.current.active) {
      if (!canvas) return;
      const dx = e.clientX - panStateRef.current.lastX;
      const dy = e.clientY - panStateRef.current.lastY;
      panStateRef.current.lastX = e.clientX;
      panStateRef.current.lastY = e.clientY;

      const vpt = canvas.viewportTransform;
      if (vpt) {
        vpt[4] += dx;
        vpt[5] += dy;
        canvas.setViewportTransform(vpt);
        canvas.requestRenderAll();
        setViewportTick((t) => t + 1);
      }
      return;
    }

    // Shape draw aktif
    if (isShapeDrawActive() && canvas && stageRef.current) {
      const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
      const scenePt = screenToScenePoint(canvas, stagePt.x, stagePt.y);
      if (scenePt) {
        updateShapeDraw(scenePt, e.shiftKey);
      }
      return;
    }

    // Brush stroke aktif (gunakan coalescedEvents bila tersedia untuk sapuan super mulus)
    if (isBrushStrokeActive() && canvas && stageRef.current) {
      const layer = getActiveImageLayer();
      if (!layer) return;

      const nativeEvents =
        typeof e.nativeEvent?.getCoalescedEvents === 'function'
          ? e.nativeEvent.getCoalescedEvents()
          : null;

      if (nativeEvents && nativeEvents.length > 0) {
        const localPts = nativeEvents.map((ev) => {
          const sp = clientToStagePoint(stageRef.current, ev.clientX, ev.clientY);
          return screenToLayerLocalPoint(canvas, layer, sp.x, sp.y);
        });
        continueBrushStroke(localPts);
      } else {
        const stagePt = clientToStagePoint(stageRef.current, e.clientX, e.clientY);
        const localPt = screenToLayerLocalPoint(canvas, layer, stagePt.x, stagePt.y);
        continueBrushStroke(localPt);
      }
    }
  };

  const handlePointerUp = (e) => {
    if (panStateRef.current.active) {
      panStateRef.current.active = false;
      setIsPanningVisual(false);
      if (e?.pointerId != null) {
        try {
          stageRef.current?.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    }

    if (isShapeDrawActive()) {
      finishShapeDraw();
      if (e?.pointerId != null) {
        try {
          stageRef.current?.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    }

    if (isBrushStrokeActive()) {
      endBrushStroke();
      if (e?.pointerId != null) {
        try {
          stageRef.current?.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    }
  };

  // 7. Drag & Drop gambar ke kanvas
  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    if (!isDraggingFile) setIsDraggingFile(true);
  };

  const handleDragLeave = (e) => {
    if (!stageRef.current?.contains(e.relatedTarget)) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const files = extractImageFiles(e.dataTransfer);
    for (const file of files) {
      await addImageFileAsLayer(file);
    }
  };

  const cursorClass = isPanningVisual
    ? 'cursor-grabbing'
    : activeTool === TOOL_IDS.HAND || isSpacePanning
      ? 'cursor-grab'
      : isBrushTool
        ? 'cursor-none'
        : isMagicWand || isShapeTool
          ? 'cursor-crosshair'
          : isTextTool
            ? 'cursor-text'
            : 'cursor-default';

  const zoomPercent = Math.round(zoom * 100);
  const isEraseBrush = activeTool === TOOL_IDS.ERASER;

  return (
    <section className="relative flex min-w-0 flex-1 flex-col bg-[#1e1e1e] overflow-hidden">
      {/* Main Interactive Canvas Stage */}
      <div
        ref={stageRef}
        onPointerDownCapture={handlePointerDownCapture}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          setBrushCursor((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        }}
        onAuxClick={(e) => {
          if (e.button === 1) e.preventDefault();
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative flex-1 overflow-hidden bg-[#1e1e1e] ${cursorClass}`}
      >
        <canvas ref={canvasElRef} className="block h-full w-full" />

        {/* Pen Tool & Direct Select Vector Overlay */}
        <PenOverlay stageRef={stageRef} viewportTick={viewportTick} />

        {/* Interactive Crop Overlay (C) */}
        <CropOverlay stageRef={stageRef} viewportTick={viewportTick} />

        {/* Custom Circular Brush Cursor (ikut menyesuaikan zoom & scale layer) */}
        {isBrushTool && brushCursor.visible && !isPanningVisual && !isSpacePanning && (
          <div
            className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              left: `${brushCursor.x}px`,
              top: `${brushCursor.y}px`,
              width: `${brushCursor.diameter}px`,
              height: `${brushCursor.diameter}px`,
              border: isEraseBrush
                ? '1.5px solid rgba(248, 113, 113, 0.95)'
                : '1.5px solid rgba(52, 211, 153, 0.95)',
              boxShadow: '0 0 0 1px rgba(0, 0, 0, 0.65), inset 0 0 0 1px rgba(0, 0, 0, 0.45)',
              backgroundColor: isEraseBrush
                ? 'rgba(248, 113, 113, 0.08)'
                : 'rgba(52, 211, 153, 0.08)',
            }}
          >
            <div
              className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                backgroundColor: isEraseBrush ? '#f87171' : '#34d399',
              }}
            />
          </div>
        )}

        {/* Empty State Dropzone saat belum ada layer */}
        {layersCount === 0 && !isTextTool && !isCropTool && !isShapeTool && activeTool !== TOOL_IDS.PEN && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-6">
            <button
              type="button"
              onClick={onPickFile}
              className="pointer-events-auto group flex max-w-sm flex-col items-center rounded-lg border border-dashed border-[#4d4d4d] bg-[#252525]/92 px-8 py-7 text-center shadow-2xl backdrop-blur-sm transition hover:border-[#2680eb] hover:bg-[#2a2a2a]/95 cursor-pointer"
            >
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-lg border border-[#2680eb]/40 bg-[#2680eb]/15 text-[#38bdf8] transition group-hover:scale-105">
                <ImagePlus className="h-5 w-5" />
              </div>
              <h2 className="text-[13px] font-semibold text-[#f0f0f0]">
                Drop gambar di sini atau klik Open
              </h2>
              <p className="mt-1 text-[11px] leading-relaxed text-[#9e9e9e]">
                Bisa juga langsung{' '}
                <kbd className="rounded border border-[#444] bg-[#1a1a1a] px-1.5 py-0.5 font-mono text-[10px] text-[#d4d4d4]">
                  Ctrl+V
                </kbd>{' '}
                paste screenshot / gambar dari clipboard.
              </p>
              <div className="mt-3.5 flex items-center gap-2 text-[10px] text-[#7a7a7a]">
                <span>PNG • JPG • WEBP</span>
                <span>•</span>
                <span>100% Client-Side</span>
              </div>
            </button>
          </div>
        )}

        {/* Active File Drag-Over Indicator */}
        {isDraggingFile && (
          <div className="pointer-events-none absolute inset-2 z-30 flex items-center justify-center rounded-lg border-2 border-dashed border-[#38bdf8] bg-[#2680eb]/15 backdrop-blur-[1px]">
            <div className="flex items-center gap-2 rounded-md border border-[#38bdf8]/50 bg-[#1e1e1e]/90 px-4 py-2 text-[12px] font-medium text-[#e0f2fe] shadow-xl">
              <Upload className="h-4 w-4 text-[#38bdf8]" />
              <span>Lepas untuk menambahkan sebagai layer baru</span>
            </div>
          </div>
        )}

        {/* Holding Original Indicator Badge (di atas semua overlay!) */}
        {holdOriginal && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-[#38bdf8]/70 bg-[#182938]/95 px-3.5 py-1 text-[11px] font-semibold text-[#e0f2fe] shadow-xl">
            <Eye className="h-3.5 w-3.5 text-[#38bdf8]" />
            <span>Showing Original</span>
          </div>
        )}

        {/* AI Background Removal Progress Overlay */}
        <AiProgressOverlay />
      </div>

      {/* Bottom Status Bar ala Illustrator */}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-[#383838] bg-[#262626] px-3 text-[11px] text-[#a3a3a3] select-none">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[11px] text-[#cccccc]">
            {artboard.width} × {artboard.height} px
          </span>
          <span className="hidden text-[#555555] sm:inline">|</span>
          <span className="hidden text-[10px] text-[#858585] md:inline">
            {isBrushTool
              ? '[ / ] Ukuran • X Tukar Restore/Erase • M Mask Overlay • Hold ` / \\ : Original'
              : activeTool === TOOL_IDS.PEN
                ? 'Klik: Sudut • Klik+Drag: Kurva • Alt+Drag: Patah Handle • Enter: Tutup • Hold ` / \\ : Original'
                : activeTool === TOOL_IDS.DIRECT_SELECT
                  ? 'Drag Anchor/Handle • Alt+Drag: Patah Handle • Double-Click: Smooth/Corner'
                  : isCropTool
                    ? cropTarget === 'image'
                      ? 'Crop Image Layer: Drag 8 handle / geser area • Enter: Apply • Esc: Batal'
                      : 'Crop Artboard: Drag 8 handle / geser area • Enter: Apply • Esc: Batal'
                    : isShapeTool
                      ? 'Drag di kanvas untuk menggambar Shape • Tahan Shift: Proporsi 1:1'
                      : isTextTool
                        ? 'Klik di mana saja pada kanvas untuk menambah layer teks (IText)'
                        : 'Scroll: Zoom • M3 / Space+Drag: Pan • Hold ` / \\ : Original'}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => zoomToCenter(zoom / 1.25)}
            title="Zoom Out (Ctrl+-)"
            className="flex h-5 w-5 items-center justify-center rounded text-[#b5b5b5] hover:bg-[#383838] hover:text-white cursor-pointer"
          >
            <ZoomOut className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => resetZoom100()}
            title="Klik untuk reset ke 100%"
            className="min-w-[44px] rounded px-1.5 py-0.5 text-center font-mono text-[11px] text-[#e0e0e0] hover:bg-[#383838] cursor-pointer"
          >
            {zoomPercent}%
          </button>

          <button
            type="button"
            onClick={() => zoomToCenter(zoom * 1.25)}
            title="Zoom In (Ctrl+=)"
            className="flex h-5 w-5 items-center justify-center rounded text-[#b5b5b5] hover:bg-[#383838] hover:text-white cursor-pointer"
          >
            <ZoomIn className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => {
              fitArtboardToView(48);
              setViewportTick((t) => t + 1);
            }}
            title="Fit Artboard ke layar (Ctrl+0)"
            className="ml-1 flex h-5 items-center gap-1 rounded px-1.5 text-[10px] text-[#b5b5b5] hover:bg-[#383838] hover:text-white cursor-pointer"
          >
            <Scan className="h-3 w-3" />
            <span>Fit</span>
          </button>

          <div className="mx-1 h-3.5 w-px bg-[#3d3d3d]" />

          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle Fullscreen Mode (Shift+F)"
            className={`flex h-5 items-center gap-1 rounded px-1.5 text-[10px] transition cursor-pointer ${
              isFullscreen
                ? 'bg-[#2680eb]/25 text-[#38bdf8]'
                : 'text-[#b5b5b5] hover:bg-[#383838] hover:text-white'
            }`}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="h-3 w-3" />
                <span>Exit FS</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3 w-3" />
                <span className="hidden sm:inline">Shift+F</span>
              </>
            )}
          </button>
        </div>
      </footer>
    </section>
  );
}
