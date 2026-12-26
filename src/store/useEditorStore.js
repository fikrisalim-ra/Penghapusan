import { create } from 'zustand';
import { TOOL_IDS } from '../constants/tools';

export const useEditorStore = create((set) => ({
  // Active tool & interaction states
  activeTool: TOOL_IDS.SELECT,
  activeRightTab: 'properties', // 'properties' | 'layers'
  isSpacePanning: false,
  isFullscreen: false,
  holdOriginal: false,

  // Artboard / Document info
  artboard: {
    width: 1080,
    height: 1080,
    lockAspect: true,
    hasAutoFittedFirstImage: false,
  },
  zoom: 1, // 1 = 100%

  // Layer tree (ordered top-to-bottom like Adobe Illustrator)
  layers: [],
  selectedIds: [],
  lastActiveImageLayerId: null,
  expandedGroupIds: {},
  selectedProperties: null,
  layerLockAspect: true, // Link (🔗) W & H di Properties Panel (default ON)

  // History status
  canUndo: false,
  canRedo: false,

  // AI Cutout settings & progress state
  aiModel: 'isnet_quint8', // 'isnet_quint8' (Fast) | 'isnet_fp16' (High Quality)
  aiStatus: {
    active: false,
    layerId: null,
    stage: '',
    progress: 0,
    detail: '',
    engine: '', // 'WebGPU' | 'CPU'
  },

  // Fase 2 Tool Settings (plus PhotoKit upgrades)
  brushSettings: {
    size: 40, // px in mask local coordinates
    hardness: 80, // 0..100%
    showMaskOverlay: true, // Live red semi-transparent overlay saat mode Brush (toggle: M)
    pinnedMaskOverlay: false, // Toggle M di luar mode Brush agar tetap bisa cek overlay merah
    ghostOriginal: true, // Show Original Faintly (30%) saat Restore Brush aktif
  },
  magicWandSettings: {
    tolerance: 32, // 0..100
    contiguous: true,
    mode: 'erase', // 'erase' | 'restore'
    feather: 1, // 0..3 px
  },
  penSettings: {
    feather: 0, // 0..5 px
  },
  penPath: {
    mode: 'mask', // 'mask' (koordinat lokal gambar) | 'shape' (koordinat scene/artboard)
    layerId: null,
    points: [], // [{ x, y, inX, inY, outX, outY }]
    closed: false,
    selectedPointIndex: -1,
  },
  penHistory: [],
  penRedoHistory: [],

  // Fase 4B: Shape Tool (U) defaults
  shapeSettings: {
    kind: 'rect', // 'rect' | 'rounded-rect' | 'ellipse'
    fill: '#2680eb',
    stroke: '#ffffff',
    strokeWidth: 0,
    cornerRadius: 24,
  },

  // Fase 3+: Interactive Crop state (Dual-Target: Image Layer lokal px ATAU Artboard scene px)
  cropState: {
    active: false,
    target: 'artboard', // 'image' | 'artboard'
    layerId: null,
    maxWidth: 1080,
    maxHeight: 1080,
    x: 0,
    y: 0,
    width: 1080,
    height: 1080,
    ratio: 'free', // 'free' | '1:1' | '16:9' | '4:5' | '9:16'
  },

  // Fase 3: Text & Fonts state
  customFonts: [], // [{ family, sourceName }]
  textDefaults: {
    fontFamily: 'Inter',
    fontSize: 64,
    fill: '#ffffff',
  },

  // Toast feedback
  toast: null,

  // Actions
  setActiveTool: (activeTool) => set({ activeTool }),
  setActiveRightTab: (activeRightTab) => set({ activeRightTab }),
  setSpacePanning: (isSpacePanning) => set({ isSpacePanning }),
  setFullscreen: (isFullscreen) => set({ isFullscreen }),
  toggleFullscreen: () => set((s) => ({ isFullscreen: !s.isFullscreen })),
  setHoldOriginal: (holdOriginal) => set({ holdOriginal }),

  setArtboard: (partial) =>
    set((s) => ({
      artboard: { ...s.artboard, ...partial },
    })),
  setZoom: (zoom) => set({ zoom }),

  setLayers: (layers) => set({ layers }),
  setSelectedIds: (selectedIds) => set({ selectedIds }),
  setLastActiveImageLayerId: (lastActiveImageLayerId) => set({ lastActiveImageLayerId }),
  setSelectedProperties: (selectedProperties) => set({ selectedProperties }),
  setLayerLockAspect: (layerLockAspect) => set({ layerLockAspect }),
  setShapeSettings: (partial) =>
    set((s) => ({
      shapeSettings: { ...s.shapeSettings, ...partial },
    })),

  toggleGroupExpanded: (groupId) =>
    set((s) => ({
      expandedGroupIds: {
        ...s.expandedGroupIds,
        [groupId]: !(s.expandedGroupIds[groupId] ?? true),
      },
    })),

  setGroupExpanded: (groupId, expanded) =>
    set((s) => ({
      expandedGroupIds: {
        ...s.expandedGroupIds,
        [groupId]: expanded,
      },
    })),

  setHistoryState: (canUndo, canRedo) => set({ canUndo, canRedo }),

  // AI settings & status
  setAiModel: (aiModel) => set({ aiModel }),
  setAiStatus: (partial) =>
    set((s) => ({
      aiStatus: { ...s.aiStatus, ...partial },
    })),
  resetAiStatus: () =>
    set({
      aiStatus: {
        active: false,
        layerId: null,
        stage: '',
        progress: 0,
        detail: '',
        engine: '',
      },
    }),

  // Brush, Magic Wand, Pen settings
  setBrushSettings: (partial) =>
    set((s) => ({
      brushSettings: { ...s.brushSettings, ...partial },
    })),
  toggleMaskOverlay: () =>
    set((s) => {
      const isBrush = s.activeTool === TOOL_IDS.BRUSH || s.activeTool === TOOL_IDS.ERASER;
      if (isBrush) {
        return {
          brushSettings: {
            ...s.brushSettings,
            showMaskOverlay: !s.brushSettings.showMaskOverlay,
          },
        };
      }
      return {
        brushSettings: {
          ...s.brushSettings,
          pinnedMaskOverlay: !s.brushSettings.pinnedMaskOverlay,
        },
      };
    }),
  adjustBrushSize: (delta) =>
    set((s) => {
      const next = Math.max(2, Math.min(300, Math.round(s.brushSettings.size + delta)));
      return { brushSettings: { ...s.brushSettings, size: next } };
    }),
  setMagicWandSettings: (partial) =>
    set((s) => ({
      magicWandSettings: { ...s.magicWandSettings, ...partial },
    })),
  setPenSettings: (partial) =>
    set((s) => ({
      penSettings: { ...s.penSettings, ...partial },
    })),
  setPenPath: (updater) =>
    set((s) => ({
      penPath: typeof updater === 'function' ? updater(s.penPath) : { ...s.penPath, ...updater },
    })),
  pushPenHistorySnapshot: (snapshot = null) =>
    set((s) => {
      const snap = snapshot || {
        mode: s.penPath.mode || 'mask',
        layerId: s.penPath.layerId,
        points: s.penPath.points.map((p) => ({ ...p })),
        closed: s.penPath.closed,
        selectedPointIndex: s.penPath.selectedPointIndex,
      };
      const nextHist = [...s.penHistory, snap];
      if (nextHist.length > 60) nextHist.shift();
      return { penHistory: nextHist, penRedoHistory: [] };
    }),
  clearPenPath: () =>
    set({
      penPath: {
        mode: 'mask',
        layerId: null,
        points: [],
        closed: false,
        selectedPointIndex: -1,
      },
      penHistory: [],
      penRedoHistory: [],
    }),

  // Crop actions
  setCropState: (updater) =>
    set((s) => ({
      cropState:
        typeof updater === 'function' ? updater(s.cropState) : { ...s.cropState, ...updater },
    })),

  // Custom fonts & text defaults
  addCustomFont: (fontEntry) =>
    set((s) => {
      if (s.customFonts.some((f) => f.family === fontEntry.family)) return s;
      return { customFonts: [fontEntry, ...s.customFonts] };
    }),
  removeCustomFont: (family) =>
    set((s) => ({
      customFonts: s.customFonts.filter((f) => f.family !== family),
    })),
  setTextDefaults: (partial) =>
    set((s) => ({
      textDefaults: { ...s.textDefaults, ...partial },
    })),

  showToast: (message, type = 'info') => {
    const id = Date.now() + Math.random();
    set({ toast: { id, message, type } });
    window.clearTimeout(window.__penghapusanToastTimer);
    window.__penghapusanToastTimer = window.setTimeout(() => {
      set((s) => (s.toast?.id === id ? { toast: null } : s));
    }, 2500);
  },
}));
