import { useCallback, useEffect, useRef } from 'react';
import { TopBar } from './components/layout/TopBar';
import { LeftToolbar } from './components/layout/LeftToolbar';
import { CanvasWorkspace } from './components/layout/CanvasWorkspace';
import { RightSidebar } from './components/layout/RightSidebar';
import { Toast } from './components/common/Toast';
import { useEditorStore } from './store/useEditorStore';
import {
  CURRENT_SUPPORTED_PHASE,
  TOOL_BY_SHORTCUT,
  TOOL_IDS,
  TOOLS,
} from './constants/tools';
import { getCanvasInstance } from './engine/canvasRegistry';
import { refreshAllLayerComposites } from './engine/maskEngine';
import {
  addImageFileAsLayer,
  deleteLayer,
  duplicateLayer,
  groupSelectedLayers,
  ungroupSelectedLayers,
} from './engine/layerSync';
import { fitArtboardToView, zoomToCenter } from './engine/artboardManager';
import { redo, undo } from './engine/historyManager';
import {
  closePenPath,
  redoPenPath,
  removeLastPenPoint,
  undoPenPath,
} from './engine/penToolEngine';
import { applyCrop, cancelCrop } from './engine/cropEngine';
import { isAnyTextEditing } from './engine/textEngine';
import { initSavedLocalFonts } from './engine/fontManager';
import { extractImageFiles } from './utils/imageLoader';

export default function App() {
  const fileInputRef = useRef(null);

  // Otomatis muat seluruh Local Fonts yang tersimpan di IndexedDB saat aplikasi dibuka / di-refresh
  useEffect(() => {
    initSavedLocalFonts();
  }, []);

  const handlePickFile = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFileInputChange = async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      if (file.type.startsWith('image/')) {
        await addImageFileAsLayer(file);
      }
    }
    e.target.value = '';
  };

  // Hold: Original Preview (tahan tombol ` atau \ atau tombol TopBar) — bekerja di semua kondisi!
  const setOriginalPreview = useCallback((active) => {
    const store = useEditorStore.getState();
    if (store.holdOriginal === active) return;
    store.setHoldOriginal(active);
    const canvas = getCanvasInstance();
    if (canvas) {
      refreshAllLayerComposites(canvas, { showOriginal: active });
    }
  }, []);

  // Global Paste (Ctrl+V) untuk langsung tempel gambar dari clipboard
  useEffect(() => {
    const handlePaste = async (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || isAnyTextEditing()) return;

      const files = extractImageFiles(e.clipboardData);
      if (files.length === 0) return;
      e.preventDefault();
      for (const file of files) {
        const name = file.name && file.name !== 'image.png' ? file.name : 'Pasted Image';
        await addImageFileAsLayer(file, name);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, []);

  // Global Keyboard Shortcuts ala Adobe Illustrator, PhotoKit & Penghitaman
  useEffect(() => {
    const isTypingInField = (target) => {
      if (!target) return false;
      const tag = target.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return true;
      if (tag === 'INPUT' && target.type !== 'range' && target.type !== 'checkbox') return true;
      return false;
    };

    const isShowOriginalKey = (e) =>
      e.code === 'Backquote' || e.code === 'Backslash' || e.key === '`' || e.key === '\\';

    const handleKeyDown = (e) => {
      // Jika sedang mengetik di dalam input form atau Fabric IText -> biarkan mengetik normal
      if (isTypingInField(e.target) || isAnyTextEditing()) {
        if (e.key === 'Escape' && isAnyTextEditing()) {
          const canvas = getCanvasInstance();
          const active = canvas?.getActiveObject();
          active?.exitEditing?.();
          canvas?.requestRenderAll();
        }
        return;
      }

      const store = useEditorStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // PRIORITAS UTAMA: Hold ` (Backtick) atau \ (Backslash) -> Show Original di SEMUA kondisi (tanpa membatalkan Pen Path!)
      if (isShowOriginalKey(e) && !mod) {
        e.preventDefault();
        if (!e.repeat) {
          setOriginalPreview(true);
        }
        return;
      }

      // Hold Space -> Temporary Hand Tool (Pan)
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        store.setSpacePanning(true);
        return;
      }

      // Shift+F -> Toggle Fullscreen Mode
      if (e.shiftKey && !mod && key === 'f') {
        e.preventDefault();
        store.toggleFullscreen();
        return;
      }

      // Context-Aware Smart Undo / Redo:
      // Jika ada path Pen Tool yang aktif (belum di-apply), Ctrl+Z undo titik Pen terlebih dulu!
      // Begitu titik Pen habis (0 titik), Ctrl+Z berikutnya kembali ke historyManager kanvas biasa.
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          const isPenMode =
            store.activeTool === TOOL_IDS.PEN || store.activeTool === TOOL_IDS.DIRECT_SELECT;
          if (isPenMode && store.penRedoHistory.length > 0 && redoPenPath()) {
            return;
          }
          redo();
        } else {
          if (store.penPath.points.length > 0 && undoPenPath()) {
            return;
          }
          undo();
        }
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        const isPenMode =
          store.activeTool === TOOL_IDS.PEN || store.activeTool === TOOL_IDS.DIRECT_SELECT;
        if (isPenMode && store.penRedoHistory.length > 0 && redoPenPath()) {
          return;
        }
        redo();
        return;
      }

      // Group (Ctrl+G) & Ungroup (Ctrl+Shift+G)
      if (mod && key === 'g') {
        e.preventDefault();
        if (e.shiftKey) {
          ungroupSelectedLayers();
        } else {
          groupSelectedLayers();
        }
        return;
      }

      // Duplicate (Ctrl+D)
      if (mod && key === 'd') {
        e.preventDefault();
        duplicateLayer();
        return;
      }

      // Open File (Ctrl+O)
      if (mod && key === 'o') {
        e.preventDefault();
        handlePickFile();
        return;
      }

      // Zoom shortcuts: Ctrl+0 (Fit), Ctrl+= (Zoom In), Ctrl+- (Zoom Out)
      if (mod && key === '0') {
        e.preventDefault();
        fitArtboardToView(48);
        return;
      }
      if (mod && (key === '=' || key === '+')) {
        e.preventDefault();
        zoomToCenter(store.zoom * 1.25);
        return;
      }
      if (mod && key === '-') {
        e.preventDefault();
        zoomToCenter(store.zoom / 1.25);
        return;
      }

      // --- FASE 3: Crop Shortcuts (Enter = Apply, Esc = Cancel) ---
      if (store.activeTool === TOOL_IDS.CROP && store.cropState.active) {
        if (e.key === 'Enter' && !mod) {
          e.preventDefault();
          applyCrop();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          cancelCrop();
          return;
        }
      }

      // --- FASE 2: Pen Tool & Direct Select Shortcuts ---
      if (e.key === 'Escape' && store.penPath.points.length > 0) {
        e.preventDefault();
        store.clearPenPath();
        store.showToast('Path Pen Tool dibatalkan', 'info');
        return;
      }

      if (
        e.key === 'Enter' &&
        !mod &&
        (store.activeTool === TOOL_IDS.PEN || store.activeTool === TOOL_IDS.DIRECT_SELECT) &&
        store.penPath.points.length > 0 &&
        !store.penPath.closed
      ) {
        e.preventDefault();
        closePenPath();
        return;
      }

      if (
        e.key === 'Backspace' &&
        !mod &&
        (store.activeTool === TOOL_IDS.PEN || store.activeTool === TOOL_IDS.DIRECT_SELECT) &&
        store.penPath.points.length > 0
      ) {
        e.preventDefault();
        removeLastPenPoint();
        return;
      }

      // --- FASE 2 UPGRADE: Live Mask Overlay Toggle (M) ---
      if (!mod && !e.altKey && !e.shiftKey && key === 'm') {
        e.preventDefault();
        store.toggleMaskOverlay();
        const nextState = useEditorStore.getState();
        const isBrush =
          nextState.activeTool === TOOL_IDS.BRUSH || nextState.activeTool === TOOL_IDS.ERASER;
        const nextVal = isBrush
          ? nextState.brushSettings.showMaskOverlay
          : nextState.brushSettings.pinnedMaskOverlay;
        const canvas = getCanvasInstance();
        if (canvas) refreshAllLayerComposites(canvas);
        store.showToast(
          `Live Mask Overlay: ${nextVal ? 'ON (Merah)' : 'OFF'}`,
          'info'
        );
        return;
      }

      // --- FASE 2: Brush Size [ / ] & Swap Restore/Erase X ---
      if (!mod && (e.key === '[' || e.key === ']')) {
        e.preventDefault();
        const current = store.brushSettings.size;
        const step = current <= 20 ? 2 : current <= 80 ? 6 : 14;
        store.adjustBrushSize(e.key === '[' ? -step : step);
        return;
      }

      if (!mod && !e.altKey && !e.shiftKey && key === 'x') {
        if (store.activeTool === TOOL_IDS.BRUSH) {
          e.preventDefault();
          store.setActiveTool(TOOL_IDS.ERASER);
          store.showToast('Mode Brush: Erase (E)', 'info');
          return;
        }
        if (store.activeTool === TOOL_IDS.ERASER) {
          e.preventDefault();
          store.setActiveTool(TOOL_IDS.BRUSH);
          store.showToast('Mode Brush: Restore (B)', 'info');
          return;
        }
      }

      // Delete selected layer (hanya jika tidak sedang mengedit titik Pen Path)
      if ((e.key === 'Delete' || e.key === 'Backspace') && !mod) {
        const canvas = getCanvasInstance();
        if (canvas?.getActiveObject()) {
          e.preventDefault();
          deleteLayer();
        }
        return;
      }

      // Single-key tool shortcuts (V, A, H, W, B, E, P, T, C)
      if (!mod && !e.altKey && !e.shiftKey && TOOL_BY_SHORTCUT[key]) {
        e.preventDefault();
        const nextToolId = TOOL_BY_SHORTCUT[key];
        store.setActiveTool(nextToolId);
        const meta = TOOLS.find((t) => t.id === nextToolId);
        if (meta && meta.phase > CURRENT_SUPPORTED_PHASE) {
          store.showToast(
            `${meta.label} (${meta.shortcut}) disiapkan untuk Fase ${meta.phase}`,
            'info'
          );
        }
      }
    };

    const handleKeyUp = (e) => {
      if (e.code === 'Space') {
        useEditorStore.getState().setSpacePanning(false);
      }
      if (isShowOriginalKey(e)) {
        setOriginalPreview(false);
      }
    };

    const handleBlur = () => {
      useEditorStore.getState().setSpacePanning(false);
      setOriginalPreview(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [handlePickFile, setOriginalPreview]);

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#1e1e1e] text-[#e5e5e5]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileInputChange}
        className="hidden"
      />

      <TopBar
        onPickFile={handlePickFile}
        onHoldOriginalStart={() => setOriginalPreview(true)}
        onHoldOriginalEnd={() => setOriginalPreview(false)}
      />

      <main className="flex min-h-0 flex-1 overflow-hidden">
        <LeftToolbar />
        <CanvasWorkspace onPickFile={handlePickFile} />
        <RightSidebar onPickFile={handlePickFile} />
      </main>

      <Toast />
    </div>
  );
}
