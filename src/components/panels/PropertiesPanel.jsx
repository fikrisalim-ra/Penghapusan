import { useRef } from 'react';
import {
  SlidersHorizontal,
  Sparkles,
  RotateCcw,
  Link2,
  Unlink2,
  FolderPlus,
  FolderOutput,
  Maximize,
  Paintbrush,
  Eraser,
  Wand2,
  PenTool,
  MousePointerClick,
  Scissors,
  Crop,
  Zap,
  Cpu,
  AlertCircle,
  Eye,
  Type,
  Bold,
  Italic,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Upload,
  Check,
  X,
  FlipHorizontal2,
  FlipVertical2,
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignCenterHorizontal,
  AlignEndHorizontal,
  Square,
  Circle,
  RectangleHorizontal,
  Shapes,
  Ban,
  Image as ImageIcon,
  Frame,
} from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import { AUTO_TARGET_MASK_TOOLS, TOOL_IDS, TOOLS } from '../../constants/tools';
import {
  alignSelectedObject,
  clearCutoutMask,
  fitArtboardToSelectedLayer,
  flipSelectedObject,
  groupSelectedLayers,
  ungroupSelectedLayers,
  updateSelectedObjectProperty,
  updateSelectedShadow,
} from '../../engine/layerSync';
import { resizeArtboard } from '../../engine/artboardManager';
import { runAiAutoCutout } from '../../engine/aiCutout';
import {
  applyPenPathToMask,
  closePenPath,
  convertPenPathToVectorShape,
} from '../../engine/penToolEngine';
import {
  applyCrop,
  cancelCrop,
  CROP_RATIOS,
  initCropSession,
  setCropRatioPreset,
  switchCropTarget,
  updateCropBoxSize,
} from '../../engine/cropEngine';
import {
  deleteSavedLocalFont,
  GOOGLE_FONTS,
  loadLocalFontFile,
} from '../../engine/fontManager';
import { updateSelectedTextProperty } from '../../engine/textEngine';
import { ScrubInput } from '../common/ScrubInput';

const ARTBOARD_PRESETS = [
  { label: '1080×1080', w: 1080, h: 1080 },
  { label: '1920×1080', w: 1920, h: 1080 },
  { label: '1280×720', w: 1280, h: 720 },
  { label: '512×512', w: 512, h: 512 },
];

export function PropertiesPanel() {
  const fontFileInputRef = useRef(null);

  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const selectedProps = useEditorStore((s) => s.selectedProperties);
  const artboard = useEditorStore((s) => s.artboard);
  const setArtboard = useEditorStore((s) => s.setArtboard);
  const layerLockAspect = useEditorStore((s) => s.layerLockAspect);
  const setLayerLockAspect = useEditorStore((s) => s.setLayerLockAspect);

  const aiModel = useEditorStore((s) => s.aiModel);
  const setAiModel = useEditorStore((s) => s.setAiModel);
  const aiStatus = useEditorStore((s) => s.aiStatus);

  const brushSettings = useEditorStore((s) => s.brushSettings);
  const setBrushSettings = useEditorStore((s) => s.setBrushSettings);

  const magicWandSettings = useEditorStore((s) => s.magicWandSettings);
  const setMagicWandSettings = useEditorStore((s) => s.setMagicWandSettings);

  const penSettings = useEditorStore((s) => s.penSettings);
  const setPenSettings = useEditorStore((s) => s.setPenSettings);
  const penPath = useEditorStore((s) => s.penPath);
  const clearPenPath = useEditorStore((s) => s.clearPenPath);

  const shapeSettings = useEditorStore((s) => s.shapeSettings);
  const setShapeSettings = useEditorStore((s) => s.setShapeSettings);

  const cropState = useEditorStore((s) => s.cropState);
  const customFonts = useEditorStore((s) => s.customFonts);
  const layersCount = useEditorStore((s) => s.layers.length);

  const currentToolMeta = TOOLS.find((t) => t.id === activeTool);
  const isBrushTool = activeTool === TOOL_IDS.BRUSH || activeTool === TOOL_IDS.ERASER;
  const isMagicWand = activeTool === TOOL_IDS.MAGIC_WAND;
  const isPenOrDirect = activeTool === TOOL_IDS.PEN || activeTool === TOOL_IDS.DIRECT_SELECT;
  const isShapeTool = activeTool === TOOL_IDS.SHAPE;
  const isCropTool = activeTool === TOOL_IDS.CROP;
  const isTextTool = activeTool === TOOL_IDS.TEXT;
  const isImageMaskTool = AUTO_TARGET_MASK_TOOLS.has(activeTool);

  const hasActiveImageLayer = Boolean(
    selectedProps && !selectedProps.isMultiSelect && selectedProps.type === 'image'
  );
  const isTextSelected = Boolean(
    selectedProps && !selectedProps.isMultiSelect && selectedProps.type === 'text'
  );
  const isShapeSelected = Boolean(
    selectedProps && !selectedProps.isMultiSelect && selectedProps.type === 'shape'
  );

  const handleArtboardWChange = (nextW, commit) => {
    let nextH = artboard.height;
    if (artboard.lockAspect && artboard.width > 0) {
      nextH = Math.max(16, Math.round(nextW * (artboard.height / artboard.width)));
    }
    resizeArtboard(nextW, nextH, { shouldFit: commit });
  };

  const handleArtboardHChange = (nextH, commit) => {
    let nextW = artboard.width;
    if (artboard.lockAspect && artboard.height > 0) {
      nextW = Math.max(16, Math.round(nextH * (artboard.width / artboard.height)));
    }
    resizeArtboard(nextW, nextH, { shouldFit: commit });
  };

  const handleLocalFontUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const loadedFamily = await loadLocalFontFile(file);
    if (loadedFamily && isTextSelected) {
      await updateSelectedTextProperty('fontFamily', loadedFamily);
    }
  };

  const penModeLabel =
    penPath.points.length > 0
      ? penPath.mode === 'shape'
        ? 'Vector Shape'
        : 'Cutout Mask'
      : hasActiveImageLayer
        ? 'Cutout Mask'
        : 'Vector Shape';

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[#2b2b2b]">
      <input
        ref={fontFileInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2"
        onChange={handleLocalFontUpload}
        className="hidden"
      />

      {/* Sub-Header Contextual Tool & Active Target */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#383838] bg-[#262626] px-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <SlidersHorizontal className="h-3 w-3 shrink-0 text-[#8a8a8a]" />
          <span className="truncate text-[10px] font-medium text-[#a8a8a8]">
            {selectedProps && !selectedProps.isMultiSelect
              ? selectedProps.name
              : selectedProps?.isMultiSelect
                ? `${selectedProps.count} Layer Terpilih`
                : 'Artboard Document'}
          </span>
        </div>
        {currentToolMeta && (
          <span className="shrink-0 rounded bg-[#1e1e1e] px-1.5 py-0.5 text-[10px] text-[#38bdf8]">
            {currentToolMeta.label} ({currentToolMeta.shortcut})
          </span>
        )}
      </div>

      {/* Scrollable Contextual Body */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {/* Warning ramah khusus tool W / B / E bila belum ada layer gambar */}
        {isImageMaskTool && !hasActiveImageLayer && (
          <div className="flex items-start gap-2 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="leading-snug">
              {layersCount === 0
                ? 'Masukkan gambar dulu (Open / Drop / Ctrl+V) untuk mulai masking.'
                : 'Pilih 1 layer gambar yang tidak terkunci untuk mulai masking.'}
            </span>
          </div>
        )}

        {/* === CONTEXTUAL PANEL: SHAPE TOOL (U) === */}
        {isShapeTool && (
          <div className="space-y-2.5 rounded border border-[#3c3c3c] bg-[#232323] p-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                <Shapes className="h-3 w-3 text-[#38bdf8]" />
                Shape Tool (U)
              </span>
              <span className="text-[9px] text-[#7c7c7c]">Drag • Shift 1:1</span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {[
                { id: 'rect', label: 'Rect', Icon: Square },
                { id: 'rounded-rect', label: 'Rounded', Icon: RectangleHorizontal },
                { id: 'ellipse', label: 'Ellipse', Icon: Circle },
              ].map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setShapeSettings({ kind: id })}
                  className={`flex flex-col items-center gap-1 rounded border py-1.5 text-[10px] font-medium transition cursor-pointer ${
                    shapeSettings.kind === id
                      ? 'border-[#38bdf8] bg-[#2680eb]/25 text-[#e0f2fe]'
                      : 'border-[#3d3d3d] bg-[#2a2a2a] text-[#b0b0b0] hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="mb-0.5 block text-[10px] text-[#8f8f8f]">Default Fill</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={shapeSettings.fill}
                    onChange={(e) => setShapeSettings({ fill: e.target.value })}
                    className="h-6 w-7 shrink-0 cursor-pointer rounded border border-[#444] bg-transparent p-0"
                  />
                  <span className="font-mono text-[10px] text-[#cccccc] uppercase">
                    {shapeSettings.fill}
                  </span>
                </div>
              </div>
              <div>
                <span className="mb-0.5 block text-[10px] text-[#8f8f8f]">Default Stroke</span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="color"
                    value={shapeSettings.stroke}
                    onChange={(e) => setShapeSettings({ stroke: e.target.value })}
                    className="h-6 w-7 shrink-0 cursor-pointer rounded border border-[#444] bg-transparent p-0"
                  />
                  <ScrubInput
                    label="W"
                    value={shapeSettings.strokeWidth}
                    min={0}
                    max={40}
                    onChange={(v) => setShapeSettings({ strokeWidth: v })}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* === CONTEXTUAL PANEL: INTERACTIVE CROP (C) — IMAGE LAYER & ARTBOARD === */}
        {isCropTool && (
          <div className="space-y-2.5 rounded border border-[#3c3c3c] bg-[#232323] p-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                <Crop
                  className={`h-3 w-3 ${
                    cropState.target === 'image' ? 'text-emerald-400' : 'text-[#38bdf8]'
                  }`}
                />
                {cropState.target === 'image' ? 'Crop Image Layer' : 'Crop Artboard'}
              </span>
              <span className="font-mono text-[10px] text-[#38bdf8]">
                {cropState.width}×{cropState.height}
              </span>
            </div>

            {/* Dual-Target Switcher: Image Layer vs Artboard */}
            <div className="grid grid-cols-2 gap-1 rounded bg-[#1b1b1b] p-0.5">
              <button
                type="button"
                onClick={() => switchCropTarget('image')}
                className={`flex items-center justify-center gap-1.5 rounded py-1 text-[10px] font-medium transition cursor-pointer ${
                  cropState.target === 'image'
                    ? 'bg-emerald-600/30 text-emerald-200 shadow-sm'
                    : 'text-[#8c8c8c] hover:text-[#d4d4d4]'
                }`}
              >
                <ImageIcon className="h-3 w-3" />
                <span>Selected Image</span>
              </button>
              <button
                type="button"
                onClick={() => switchCropTarget('artboard')}
                className={`flex items-center justify-center gap-1.5 rounded py-1 text-[10px] font-medium transition cursor-pointer ${
                  cropState.target === 'artboard'
                    ? 'bg-[#2680eb]/30 text-[#38bdf8] shadow-sm'
                    : 'text-[#8c8c8c] hover:text-[#d4d4d4]'
                }`}
              >
                <Frame className="h-3 w-3" />
                <span>Artboard</span>
              </button>
            </div>

            <div>
              <span className="mb-1 block text-[10px] text-[#8f8f8f]">Aspect Ratio</span>
              <div className="grid grid-cols-5 gap-1">
                {CROP_RATIOS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setCropRatioPreset(r.id)}
                    className={`rounded border py-1 font-mono text-[10px] transition cursor-pointer ${
                      cropState.ratio === r.id
                        ? 'border-[#38bdf8] bg-[#2680eb]/25 text-[#e0f2fe]'
                        : 'border-[#3d3d3d] bg-[#2a2a2a] text-[#b0b0b0] hover:text-white'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <ScrubInput
                label="W"
                value={cropState.width}
                min={16}
                max={cropState.target === 'image' ? cropState.maxWidth : 8192}
                unit="px"
                onChange={(v) => updateCropBoxSize(v, cropState.height)}
              />
              <ScrubInput
                label="H"
                value={cropState.height}
                min={16}
                max={cropState.target === 'image' ? cropState.maxHeight : 8192}
                unit="px"
                onChange={(v) => updateCropBoxSize(cropState.width, v)}
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => applyCrop()}
                className={`flex items-center justify-center gap-1 rounded py-1.5 text-[11px] font-medium text-white cursor-pointer ${
                  cropState.target === 'image'
                    ? 'bg-emerald-600 hover:bg-emerald-500'
                    : 'bg-[#2680eb] hover:bg-[#1e70d6]'
                }`}
              >
                <Check className="h-3.5 w-3.5" />
                <span>Apply (Enter)</span>
              </button>
              <button
                type="button"
                onClick={() => cancelCrop()}
                className="flex items-center justify-center gap-1 rounded border border-[#444] bg-[#2f2f2f] py-1.5 text-[11px] text-[#cccccc] hover:bg-[#3a3a3a] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>Cancel (Esc)</span>
              </button>
            </div>
          </div>
        )}

        {/* === CONTEXTUAL PANEL: TEXT TOOL HINT === */}
        {isTextTool && !isTextSelected && (
          <div className="space-y-2 rounded border border-[#2680eb]/40 bg-[#2680eb]/10 p-2.5 text-[11px] text-[#cfe5ff]">
            <div className="flex items-center gap-1.5 font-semibold text-[#38bdf8]">
              <Type className="h-3.5 w-3.5" />
              <span>Type Tool Aktif</span>
            </div>
            <p className="text-[10px] leading-relaxed text-[#a8c5e5]">
              Klik di mana saja pada kanvas untuk membuat layer teks baru. Font lokal yang kamu
              upload otomatis tersimpan di IndexedDB.
            </p>
            <button
              type="button"
              onClick={() => fontFileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded border border-[#38bdf8]/40 bg-[#1e293b] py-1.5 text-[10px] font-medium text-[#e0f2fe] hover:bg-[#26354d] cursor-pointer"
            >
              <Upload className="h-3 w-3" />
              <span>+ Load Local Font (.ttf / .otf / .woff2)</span>
            </button>
          </div>
        )}

        {/* === CONTEXTUAL PANEL: RESTORE / ERASE BRUSH (B / E) === */}
        {isBrushTool && (
          <div className="space-y-2.5 rounded border border-[#3c3c3c] bg-[#232323] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                Mask Brush
              </span>
              <span className="font-mono text-[9px] text-[#7c7c7c]">Swap: X • Size: [ ]</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTool(TOOL_IDS.BRUSH)}
                className={`flex items-center justify-center gap-1.5 rounded border py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  activeTool === TOOL_IDS.BRUSH
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-[#3d3d3d] bg-[#2a2a2a] text-[#b0b0b0] hover:text-white'
                }`}
              >
                <Paintbrush className="h-3.5 w-3.5" />
                <span>Restore (B)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTool(TOOL_IDS.ERASER)}
                className={`flex items-center justify-center gap-1.5 rounded border py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  activeTool === TOOL_IDS.ERASER
                    ? 'border-red-500/60 bg-red-500/20 text-red-200'
                    : 'border-[#3d3d3d] bg-[#2a2a2a] text-[#b0b0b0] hover:text-white'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                <span>Erase (E)</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <ScrubInput
                label="Size"
                value={brushSettings.size}
                min={2}
                max={300}
                unit="px"
                onChange={(v) => setBrushSettings({ size: v })}
              />
              <ScrubInput
                label="Hard"
                value={brushSettings.hardness}
                min={0}
                max={100}
                unit="%"
                onChange={(v) => setBrushSettings({ hardness: v })}
              />
            </div>

            <input
              type="range"
              min={2}
              max={300}
              value={brushSettings.size}
              onChange={(e) => setBrushSettings({ size: Number(e.target.value) })}
              className="ai-slider"
            />

            <div className="space-y-1.5 border-t border-[#343434] pt-2">
              <label className="flex items-center justify-between rounded bg-[#1b1b1b] px-2.5 py-1.5 cursor-pointer">
                <div className="pr-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#e0e0e0]">
                    <span className="inline-block h-2 w-2 rounded-full bg-red-500/80" />
                    <span>Live Mask Overlay</span>
                    <kbd className="rounded bg-[#2b2b2b] px-1 font-mono text-[9px] text-[#9e9e9e]">
                      M
                    </kbd>
                  </div>
                  <div className="text-[9px] text-[#7c7c7c]">
                    Area terhapus diberi tint merah tipis
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={brushSettings.showMaskOverlay}
                  onChange={(e) => setBrushSettings({ showMaskOverlay: e.target.checked })}
                  className="h-3.5 w-3.5 accent-red-500 cursor-pointer"
                />
              </label>

              {activeTool === TOOL_IDS.BRUSH && (
                <label className="flex items-center justify-between rounded bg-[#1b1b1b] px-2.5 py-1.5 cursor-pointer">
                  <div className="pr-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#e0e0e0]">
                      <Eye className="h-3 w-3 text-emerald-400" />
                      <span>Show Original Faintly (30%)</span>
                    </div>
                    <div className="text-[9px] text-[#7c7c7c]">
                      Intip bagian terhapus agar mudah di-restore
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={brushSettings.ghostOriginal}
                    onChange={(e) => setBrushSettings({ ghostOriginal: e.target.checked })}
                    className="h-3.5 w-3.5 accent-emerald-500 cursor-pointer"
                  />
                </label>
              )}
            </div>
          </div>
        )}

        {/* === CONTEXTUAL PANEL: MAGIC WAND (W) === */}
        {isMagicWand && (
          <div className="space-y-2.5 rounded border border-[#3c3c3c] bg-[#232323] p-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                <Wand2 className="h-3 w-3 text-[#38bdf8]" />
                Magic Wand
              </span>
              <span className="text-[9px] text-[#7c7c7c]">Klik area warna</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setMagicWandSettings({ mode: 'erase' })}
                className={`rounded border py-1 text-[11px] font-medium transition cursor-pointer ${
                  magicWandSettings.mode === 'erase'
                    ? 'border-red-500/60 bg-red-500/20 text-red-200'
                    : 'border-[#3d3d3d] bg-[#2a2a2a] text-[#b0b0b0] hover:text-white'
                }`}
              >
                Erase Area
              </button>
              <button
                type="button"
                onClick={() => setMagicWandSettings({ mode: 'restore' })}
                className={`rounded border py-1 text-[11px] font-medium transition cursor-pointer ${
                  magicWandSettings.mode === 'restore'
                    ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                    : 'border-[#3d3d3d] bg-[#2a2a2a] text-[#b0b0b0] hover:text-white'
                }`}
              >
                Restore Area
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <ScrubInput
                label="Tol"
                value={magicWandSettings.tolerance}
                min={0}
                max={100}
                onChange={(v) => setMagicWandSettings({ tolerance: v })}
              />
              <ScrubInput
                label="Fthr"
                value={magicWandSettings.feather}
                min={0}
                max={3}
                step={0.5}
                unit="px"
                onChange={(v) => setMagicWandSettings({ feather: v })}
              />
            </div>

            <label className="flex items-center justify-between rounded bg-[#1b1b1b] px-2.5 py-1.5 cursor-pointer">
              <div>
                <div className="text-[11px] font-medium text-[#d4d4d4]">Contiguous</div>
                <div className="text-[9px] text-[#7c7c7c]">
                  {magicWandSettings.contiguous
                    ? 'Hanya area warna yang menyambung'
                    : 'Semua area warna mirip di gambar'}
                </div>
              </div>
              <input
                type="checkbox"
                checked={magicWandSettings.contiguous}
                onChange={(e) => setMagicWandSettings({ contiguous: e.target.checked })}
                className="h-3.5 w-3.5 accent-[#2680eb] cursor-pointer"
              />
            </label>
          </div>
        )}

        {/* === CONTEXTUAL PANEL: PEN TOOL DUAL-MODE (P) & DIRECT SELECT (A) === */}
        {isPenOrDirect && (
          <div className="space-y-2.5 rounded border border-[#3c3c3c] bg-[#232323] p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                Pen Tool ({penModeLabel})
              </span>
              <span className="font-mono text-[10px] text-[#38bdf8]">
                {penPath.points.length} titik
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTool(TOOL_IDS.PEN)}
                className={`flex items-center justify-center gap-1.5 rounded border py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  activeTool === TOOL_IDS.PEN
                    ? 'border-[#38bdf8] bg-[#2680eb]/25 text-[#e0f2fe]'
                    : 'border-[#3d3d3d] bg-[#2a2a2a] text-[#b0b0b0] hover:text-white'
                }`}
              >
                <PenTool className="h-3.5 w-3.5" />
                <span>Draw (P)</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTool(TOOL_IDS.DIRECT_SELECT)}
                className={`flex items-center justify-center gap-1.5 rounded border py-1.5 text-[11px] font-medium transition cursor-pointer ${
                  activeTool === TOOL_IDS.DIRECT_SELECT
                    ? 'border-[#38bdf8] bg-[#2680eb]/25 text-[#e0f2fe]'
                    : 'border-[#3d3d3d] bg-[#2a2a2a] text-[#b0b0b0] hover:text-white'
                }`}
              >
                <MousePointerClick className="h-3.5 w-3.5" />
                <span>Edit (A)</span>
              </button>
            </div>

            {penModeLabel === 'Cutout Mask' && (
              <ScrubInput
                label="Feather"
                value={penSettings.feather}
                min={0}
                max={5}
                step={0.5}
                unit="px"
                onChange={(v) => setPenSettings({ feather: v })}
              />
            )}

            {!penPath.closed ? (
              <button
                type="button"
                disabled={penPath.points.length < 3}
                onClick={() => closePenPath()}
                className="w-full rounded bg-[#2680eb] py-1.5 text-[11px] font-medium text-white hover:bg-[#1e70d6] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                {penModeLabel === 'Vector Shape'
                  ? 'Tutup & Buat Vector Shape (Enter)'
                  : 'Tutup Path (Enter)'}
              </button>
            ) : (
              <div className="space-y-1.5">
                {penPath.mode === 'mask' && (
                  <>
                    <button
                      type="button"
                      onClick={() => applyPenPathToMask('erase')}
                      className="flex w-full items-center justify-center gap-1.5 rounded bg-red-600/85 py-1.5 text-[11px] font-medium text-white hover:bg-red-500 cursor-pointer"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      <span>Erase Inside (Subtract)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPenPathToMask('restore')}
                      className="flex w-full items-center justify-center gap-1.5 rounded bg-emerald-600/85 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-500 cursor-pointer"
                    >
                      <Paintbrush className="h-3.5 w-3.5" />
                      <span>Restore Inside</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPenPathToMask('clip')}
                      className="flex w-full items-center justify-center gap-1.5 rounded bg-[#2680eb] py-1.5 text-[11px] font-medium text-white hover:bg-[#1e70d6] cursor-pointer"
                    >
                      <Crop className="h-3.5 w-3.5" />
                      <span>Keep Only Inside (Clip)</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => convertPenPathToVectorShape()}
                  className="flex w-full items-center justify-center gap-1.5 rounded bg-purple-600/85 py-1.5 text-[11px] font-medium text-white hover:bg-purple-500 cursor-pointer"
                >
                  <Shapes className="h-3.5 w-3.5" />
                  <span>Convert to Vector Shape</span>
                </button>
              </div>
            )}

            {penPath.points.length > 0 && (
              <button
                type="button"
                onClick={() => clearPenPath()}
                className="w-full rounded border border-[#424242] bg-[#2c2c2c] py-1 text-[10px] text-[#bdbdbd] hover:bg-[#383838] hover:text-white cursor-pointer"
              >
                Hapus Path (Esc)
              </button>
            )}

            <div className="rounded bg-[#1b1b1b] p-2 text-[10px] leading-relaxed text-[#858585]">
              <div>
                • <strong className="text-[#b8b8b8]">Pilih gambar</strong> → Cutout Mask
              </div>
              <div>
                • <strong className="text-[#b8b8b8]">Kanvas kosong</strong> → Vector Shape baru
              </div>
              <div>
                • <strong className="text-[#b8b8b8]">Ctrl+Z</strong> = undo titik terakhir
              </div>
            </div>
          </div>
        )}

        {/* === CONTEXTUAL PANEL: TYPOGRAPHY + SAVED LOCAL FONTS (IndexedDB) === */}
        {isTextSelected && (
          <div className="space-y-2.5 rounded border border-[#3c3c3c] bg-[#232323] p-2.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                <Type className="h-3 w-3 text-[#38bdf8]" />
                Typography
              </span>
              <span className="text-[9px] text-[#7c7c7c]">Double-click teks utk edit</span>
            </div>

            <div>
              <span className="mb-1 block text-[10px] text-[#8f8f8f]">Font Family</span>
              <select
                value={selectedProps.fontFamily}
                onChange={(e) => updateSelectedTextProperty('fontFamily', e.target.value)}
                className="w-full rounded border border-[#3c3c3c] bg-[#1b1b1b] px-2 py-1.5 text-[11px] text-[#e5e5e5] outline-none focus:border-[#2680eb]"
              >
                {customFonts.length > 0 && (
                  <optgroup label="Saved Local Fonts">
                    {customFonts.map((f) => (
                      <option key={f.family} value={f.family}>
                        ★ {f.family}
                      </option>
                    ))}
                  </optgroup>
                )}
                <optgroup label="Google Fonts (CDN On-Demand)">
                  {GOOGLE_FONTS.map((f) => (
                    <option key={f.family} value={f.family}>
                      {f.family} ({f.category})
                    </option>
                  ))}
                </optgroup>
              </select>

              {/* Saved Local Fonts chips dengan tombol hapus kecil (×) */}
              {customFonts.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {customFonts.map((f) => {
                    const active = selectedProps.fontFamily === f.family;
                    return (
                      <div
                        key={f.family}
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] ${
                          active
                            ? 'border-[#38bdf8]/60 bg-[#2680eb]/20 text-[#e0f2fe]'
                            : 'border-[#3d3d3d] bg-[#1c1c1c] text-[#bdbdbd]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => updateSelectedTextProperty('fontFamily', f.family)}
                          className="max-w-[140px] truncate hover:text-white cursor-pointer"
                          title={`Pakai font ${f.family}`}
                        >
                          {f.family}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteSavedLocalFont(f.family)}
                          title={`Hapus font ${f.family} dari penyimpanan lokal`}
                          className="flex h-3.5 w-3.5 items-center justify-center rounded text-[#888] hover:bg-red-500/25 hover:text-red-300 cursor-pointer"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => fontFileInputRef.current?.click()}
                className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded border border-dashed border-[#4a4a4a] bg-[#1e1e1e] py-1 text-[10px] font-medium text-[#bdbdbd] hover:border-[#38bdf8] hover:text-[#38bdf8] cursor-pointer"
              >
                <Upload className="h-3 w-3" />
                <span>+ Load Local Font (.ttf / .otf / .woff2)</span>
              </button>
            </div>

            {/* Font Size (ScrubInput) + Bold/Italic */}
            <div className="grid grid-cols-2 gap-2">
              <ScrubInput
                label="Size"
                value={selectedProps.fontSize}
                min={6}
                max={800}
                unit="px"
                onChange={(v, commit) =>
                  updateSelectedTextProperty('fontSize', v, { commitHistory: commit })
                }
              />

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const isBold =
                      selectedProps.fontWeight === 'bold' ||
                      Number(selectedProps.fontWeight) >= 600;
                    updateSelectedTextProperty('fontWeight', isBold ? '400' : '700');
                  }}
                  title="Bold"
                  className={`flex items-center justify-center rounded border cursor-pointer ${
                    selectedProps.fontWeight === 'bold' || Number(selectedProps.fontWeight) >= 600
                      ? 'border-[#38bdf8] bg-[#2680eb]/25 text-white'
                      : 'border-[#3d3d3d] bg-[#1f1f1f] text-[#a3a3a3] hover:text-white'
                  }`}
                >
                  <Bold className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const isItalic = selectedProps.fontStyle === 'italic';
                    updateSelectedTextProperty('fontStyle', isItalic ? 'normal' : 'italic');
                  }}
                  title="Italic"
                  className={`flex items-center justify-center rounded border cursor-pointer ${
                    selectedProps.fontStyle === 'italic'
                      ? 'border-[#38bdf8] bg-[#2680eb]/25 text-white'
                      : 'border-[#3d3d3d] bg-[#1f1f1f] text-[#a3a3a3] hover:text-white'
                  }`}
                >
                  <Italic className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Fill Color & Text Align */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={selectedProps.fill}
                  onChange={(e) =>
                    updateSelectedTextProperty('fill', e.target.value, { commitHistory: false })
                  }
                  onBlur={(e) =>
                    updateSelectedTextProperty('fill', e.target.value, { commitHistory: true })
                  }
                  className="h-6 w-7 shrink-0 cursor-pointer rounded border border-[#444] bg-transparent p-0"
                />
                <input
                  type="text"
                  value={selectedProps.fill}
                  onKeyDown={(e) => e.stopPropagation()}
                  onChange={(e) => updateSelectedTextProperty('fill', e.target.value)}
                  className="ai-input w-full font-mono uppercase"
                />
              </div>

              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'left', Icon: AlignLeft },
                  { id: 'center', Icon: AlignCenter },
                  { id: 'right', Icon: AlignRight },
                ].map(({ id, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updateSelectedTextProperty('textAlign', id)}
                    className={`flex h-6 items-center justify-center rounded border cursor-pointer ${
                      selectedProps.textAlign === id
                        ? 'border-[#38bdf8] bg-[#2680eb]/25 text-white'
                        : 'border-[#3d3d3d] bg-[#1f1f1f] text-[#a3a3a3] hover:text-white'
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                  </button>
                ))}
              </div>
            </div>

            {/* Letter Spacing & Line Height */}
            <div className="grid grid-cols-2 gap-2">
              <ScrubInput
                label="Track"
                value={selectedProps.charSpacing}
                min={-100}
                max={400}
                step={10}
                onChange={(v, commit) =>
                  updateSelectedTextProperty('charSpacing', v, { commitHistory: commit })
                }
              />
              <ScrubInput
                label="Line"
                value={selectedProps.lineHeight}
                min={0.7}
                max={2.4}
                step={0.05}
                onChange={(v, commit) =>
                  updateSelectedTextProperty('lineHeight', v, { commitHistory: commit })
                }
              />
            </div>

            {/* Outline / Stroke */}
            <div className="flex items-center gap-2 border-t border-[#343434] pt-2">
              <input
                type="color"
                value={selectedProps.stroke}
                onChange={(e) =>
                  updateSelectedTextProperty('stroke', e.target.value, { commitHistory: false })
                }
                onBlur={(e) =>
                  updateSelectedTextProperty('stroke', e.target.value, { commitHistory: true })
                }
                className="h-6 w-7 shrink-0 cursor-pointer rounded border border-[#444] bg-transparent p-0"
                title="Warna Outline Teks"
              />
              <div className="flex-1">
                <ScrubInput
                  label="Stroke"
                  value={selectedProps.strokeWidth}
                  min={0}
                  max={20}
                  step={0.5}
                  unit="px"
                  onChange={(v, commit) =>
                    updateSelectedTextProperty('strokeWidth', v, { commitHistory: commit })
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* === CONTEXTUAL PANEL: VECTOR SHAPE STYLE === */}
        {isShapeSelected && (
          <div className="space-y-2.5 rounded border border-[#3c3c3c] bg-[#232323] p-2.5">
            <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
              <Shapes className="h-3 w-3 text-[#38bdf8]" />
              Vector Shape Style
            </span>

            {/* Fill Color + Toggle No Fill */}
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={selectedProps.hasFill ? selectedProps.fill : '#2680eb'}
                onChange={(e) =>
                  updateSelectedObjectProperty('shapeFill', e.target.value, {
                    commitHistory: false,
                  })
                }
                onBlur={(e) =>
                  updateSelectedObjectProperty('shapeFill', e.target.value, { commitHistory: true })
                }
                className="h-6 w-7 shrink-0 cursor-pointer rounded border border-[#444] bg-transparent p-0"
              />
              <span className="flex-1 font-mono text-[10px] text-[#cccccc]">
                {selectedProps.hasFill ? selectedProps.fill.toUpperCase() : 'No Fill'}
              </span>
              <button
                type="button"
                onClick={() =>
                  updateSelectedObjectProperty(
                    'shapeFill',
                    selectedProps.hasFill ? 'transparent' : '#2680eb'
                  )
                }
                title={selectedProps.hasFill ? 'Hapus Fill (Transparan)' : 'Aktifkan Fill'}
                className={`flex h-6 items-center gap-1 rounded border px-2 text-[10px] cursor-pointer ${
                  !selectedProps.hasFill
                    ? 'border-red-500/50 bg-red-500/15 text-red-200'
                    : 'border-[#3d3d3d] bg-[#1f1f1f] text-[#a3a3a3] hover:text-white'
                }`}
              >
                <Ban className="h-3 w-3" />
                <span>None</span>
              </button>
            </div>

            {/* Stroke Color & Width */}
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={selectedProps.stroke}
                onChange={(e) =>
                  updateSelectedObjectProperty('shapeStroke', e.target.value, {
                    commitHistory: false,
                  })
                }
                onBlur={(e) =>
                  updateSelectedObjectProperty('shapeStroke', e.target.value, {
                    commitHistory: true,
                  })
                }
                className="h-6 w-7 shrink-0 cursor-pointer rounded border border-[#444] bg-transparent p-0"
              />
              <div className="flex-1">
                <ScrubInput
                  label="Stroke"
                  value={selectedProps.strokeWidth}
                  min={0}
                  max={40}
                  step={0.5}
                  unit="px"
                  onChange={(v, commit) =>
                    updateSelectedObjectProperty('shapeStrokeWidth', v, { commitHistory: commit })
                  }
                />
              </div>
            </div>

            {selectedProps.isRectShape && (
              <ScrubInput
                label="Radius"
                value={selectedProps.shapeRadius}
                min={0}
                max={300}
                unit="px"
                onChange={(v, commit) =>
                  updateSelectedObjectProperty('shapeRadius', v, { commitHistory: commit })
                }
              />
            )}
          </div>
        )}

        {/* CASE 1: Multi-select aktif */}
        {selectedProps?.isMultiSelect && (
          <div className="rounded border border-[#3c3c3c] bg-[#232323] p-2.5">
            <div className="text-[11px] font-semibold text-[#e5e5e5]">
              {selectedProps.count} Layer Terpilih
            </div>
            <p className="mt-0.5 text-[10px] text-[#8f8f8f]">
              Gabungkan menjadi folder agar mudah digeser dan dirapikan bareng.
            </p>
            <button
              type="button"
              onClick={() => groupSelectedLayers()}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded bg-[#2680eb] px-3 py-1.5 text-[11px] font-medium text-white transition hover:bg-[#1e70d6] cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              <span>Group Layers (Ctrl+G)</span>
            </button>
          </div>
        )}

        {/* CASE 2: 1 Layer atau 1 Group terpilih */}
        {selectedProps && !selectedProps.isMultiSelect && !isCropTool && (
          <>
            {/* AI Auto Cutout Section (khusus Image Layer) */}
            {selectedProps.type === 'image' && (
              <div className="rounded border border-[#3a3a3a] bg-[#232323] p-2.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                    AI Cutout
                  </span>
                  <div className="flex items-center gap-1">
                    {aiStatus.active && aiStatus.engine && (
                      <span
                        className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                          aiStatus.engine === 'WebGPU'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {aiStatus.engine === 'WebGPU' ? (
                          <Zap className="h-2.5 w-2.5" />
                        ) : (
                          <Cpu className="h-2.5 w-2.5" />
                        )}
                        {aiStatus.engine}
                      </span>
                    )}
                    {selectedProps.hasCutout && (
                      <span className="rounded bg-[#2680eb]/20 px-1.5 py-0.5 text-[9px] font-semibold text-[#38bdf8]">
                        Mask Aktif
                      </span>
                    )}
                  </div>
                </div>

                <div className="mb-2 grid grid-cols-2 gap-1 rounded bg-[#1b1b1b] p-0.5">
                  <button
                    type="button"
                    disabled={aiStatus.active}
                    onClick={() => setAiModel('isnet_quint8')}
                    className={`rounded py-1 text-[10px] font-medium transition cursor-pointer ${
                      aiModel === 'isnet_quint8'
                        ? 'bg-[#2f2f2f] text-[#38bdf8] shadow-sm'
                        : 'text-[#8c8c8c] hover:text-[#d4d4d4]'
                    }`}
                  >
                    Fast (quint8)
                  </button>
                  <button
                    type="button"
                    disabled={aiStatus.active}
                    onClick={() => setAiModel('isnet_fp16')}
                    className={`rounded py-1 text-[10px] font-medium transition cursor-pointer ${
                      aiModel === 'isnet_fp16'
                        ? 'bg-[#2f2f2f] text-[#38bdf8] shadow-sm'
                        : 'text-[#8c8c8c] hover:text-[#d4d4d4]'
                    }`}
                  >
                    High Quality
                  </button>
                </div>

                <button
                  type="button"
                  disabled={aiStatus.active}
                  onClick={() => runAiAutoCutout()}
                  className="flex w-full items-center justify-center gap-1.5 rounded bg-gradient-to-r from-[#2680eb] to-[#0ea5e9] px-3 py-2 text-[11px] font-semibold text-white shadow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {selectedProps.hasCutout ? 'Jalankan Ulang AI Cutout' : 'AI Auto Cutout'}
                  </span>
                </button>

                {selectedProps.hasCutout && (
                  <button
                    type="button"
                    onClick={() => clearCutoutMask()}
                    className="mt-1.5 flex w-full items-center justify-center gap-1.5 rounded border border-[#404040] bg-[#2c2c2c] px-2.5 py-1 text-[10px] font-medium text-[#cccccc] hover:bg-[#383838] hover:text-white cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Reset Mask ke Gambar Asli</span>
                  </button>
                )}
              </div>
            )}

            {/* Group Actions */}
            {selectedProps.isGroup && (
              <div className="rounded border border-[#3a3a3a] bg-[#232323] p-2.5">
                <div className="mb-1.5 text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                  Group Folder
                </div>
                <button
                  type="button"
                  onClick={() => ungroupSelectedLayers()}
                  className="flex w-full items-center justify-center gap-1.5 rounded border border-[#454545] bg-[#323232] px-3 py-1.5 text-[11px] font-medium text-[#e5e5e5] hover:bg-[#3d3d3d] cursor-pointer"
                >
                  <FolderOutput className="h-3.5 w-3.5 text-[#38bdf8]" />
                  <span>Ungroup (Ctrl+Shift+G)</span>
                </button>
              </div>
            )}

            {/* Quick Align & Flip */}
            <div className="space-y-1.5 border-t border-[#363636] pt-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                  Align & Flip
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => flipSelectedObject('x')}
                    title="Flip Horizontal"
                    className={`flex h-6 w-6 items-center justify-center rounded border cursor-pointer ${
                      selectedProps.flipX
                        ? 'border-[#38bdf8] bg-[#2680eb]/25 text-[#38bdf8]'
                        : 'border-[#3d3d3d] bg-[#222222] text-[#bdbdbd] hover:text-white'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => flipSelectedObject('y')}
                    title="Flip Vertical"
                    className={`flex h-6 w-6 items-center justify-center rounded border cursor-pointer ${
                      selectedProps.flipY
                        ? 'border-[#38bdf8] bg-[#2680eb]/25 text-[#38bdf8]'
                        : 'border-[#3d3d3d] bg-[#222222] text-[#bdbdbd] hover:text-white'
                    }`}
                  >
                    <FlipVertical2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-6 gap-1">
                {[
                  { id: 'left', title: 'Align Left', Icon: AlignStartVertical },
                  { id: 'centerH', title: 'Align Center Horizontal', Icon: AlignCenterVertical },
                  { id: 'right', title: 'Align Right', Icon: AlignEndVertical },
                  { id: 'top', title: 'Align Top', Icon: AlignStartHorizontal },
                  { id: 'centerV', title: 'Align Center Vertical', Icon: AlignCenterHorizontal },
                  { id: 'bottom', title: 'Align Bottom', Icon: AlignEndHorizontal },
                ].map(({ id, title, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    title={title}
                    onClick={() => alignSelectedObject(id)}
                    className="flex h-6 items-center justify-center rounded border border-[#3a3a3a] bg-[#222222] text-[#b5b5b5] hover:border-[#525252] hover:bg-[#323232] hover:text-white cursor-pointer"
                  >
                    <Icon className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            </div>

            {/* Transform (ScrubInput + Aspect Ratio Link) */}
            <div className="space-y-2 border-t border-[#363636] pt-2.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                  Transform
                </span>
                <div className="flex items-center gap-1">
                  {selectedProps.type === 'image' && (
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTool(TOOL_IDS.CROP);
                        initCropSession('image');
                      }}
                      title="Crop layer gambar yang dipilih ini (C)"
                      className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                    >
                      <Crop className="h-2.5 w-2.5" />
                      <span>Crop</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => fitArtboardToSelectedLayer()}
                    title="Ubah ukuran artboard agar pas dengan dimensi layer ini"
                    className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[#38bdf8] hover:bg-[#2680eb]/15 cursor-pointer"
                  >
                    <Maximize className="h-2.5 w-2.5" />
                    <span>Fit Artboard</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="X"
                  value={selectedProps.left}
                  onChange={(v, commit) =>
                    updateSelectedObjectProperty('left', v, { commitHistory: commit })
                  }
                />
                <ScrubInput
                  label="Y"
                  value={selectedProps.top}
                  onChange={(v, commit) =>
                    updateSelectedObjectProperty('top', v, { commitHistory: commit })
                  }
                />
              </div>

              {/* W + Aspect Ratio Link (🔗) + H */}
              <div className="flex items-center gap-1">
                <div className="min-w-0 flex-1">
                  <ScrubInput
                    label="W"
                    value={selectedProps.width}
                    min={2}
                    max={12000}
                    onChange={(v, commit) =>
                      updateSelectedObjectProperty('width', v, { commitHistory: commit })
                    }
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setLayerLockAspect(!layerLockAspect)}
                  title={
                    layerLockAspect
                      ? 'Aspect Ratio Terkunci (proporsional)'
                      : 'Aspect Ratio Bebas (tidak proporsional)'
                  }
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                    layerLockAspect
                      ? 'border-[#2680eb]/60 bg-[#2680eb]/20 text-[#38bdf8]'
                      : 'border-[#3d3d3d] bg-[#222222] text-[#7f7f7f]'
                  }`}
                >
                  {layerLockAspect ? (
                    <Link2 className="h-3.5 w-3.5" />
                  ) : (
                    <Unlink2 className="h-3.5 w-3.5" />
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <ScrubInput
                    label="H"
                    value={selectedProps.height}
                    min={2}
                    max={12000}
                    onChange={(v, commit) =>
                      updateSelectedObjectProperty('height', v, { commitHistory: commit })
                    }
                  />
                </div>
              </div>

              <ScrubInput
                label="Rotate"
                value={selectedProps.angle}
                min={-360}
                max={360}
                unit="°"
                onChange={(v, commit) =>
                  updateSelectedObjectProperty('angle', v, { commitHistory: commit })
                }
              />
            </div>

            {/* 3D Tilt: Pitch & Yaw (-45° s/d 45°) */}
            <div className="space-y-2 border-t border-[#363636] pt-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                  3D Tilt (Pitch & Yaw)
                </span>
                {(selectedProps.pitch3d !== 0 || selectedProps.yaw3d !== 0) && (
                  <button
                    type="button"
                    onClick={() => updateSelectedObjectProperty('resetTilt', 0)}
                    className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-[#38bdf8] hover:bg-[#2680eb]/15 cursor-pointer"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    <span>Reset 0°</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <ScrubInput
                  label="Pitch"
                  value={selectedProps.pitch3d}
                  min={-45}
                  max={45}
                  unit="°"
                  onChange={(v, commit) =>
                    updateSelectedObjectProperty('pitch3d', v, { commitHistory: commit })
                  }
                />
                <ScrubInput
                  label="Yaw"
                  value={selectedProps.yaw3d}
                  min={-45}
                  max={45}
                  unit="°"
                  onChange={(v, commit) =>
                    updateSelectedObjectProperty('yaw3d', v, { commitHistory: commit })
                  }
                />
              </div>
            </div>

            {/* Appearance: Opacity & Non-Destructive Rounded Corners */}
            <div className="space-y-2.5 border-t border-[#363636] pt-2.5">
              <span className="block text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                Appearance
              </span>

              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="text-[#b8b8b8]">Opacity</span>
                  <span className="font-mono text-[10px] text-[#d4d4d4]">
                    {selectedProps.opacity}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={selectedProps.opacity}
                  onChange={(e) =>
                    updateSelectedObjectProperty('opacity', e.target.value, {
                      commitHistory: false,
                    })
                  }
                  onMouseUp={(e) =>
                    updateSelectedObjectProperty('opacity', e.target.value, {
                      commitHistory: true,
                    })
                  }
                  className="ai-slider"
                />
              </div>

              {selectedProps.type === 'image' && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="text-[#b8b8b8]">Rounded Corners</span>
                    <span className="font-mono text-[10px] text-[#d4d4d4]">
                      {selectedProps.cornerRadius} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(
                      120,
                      Math.round(
                        Math.min(
                          selectedProps.naturalWidth || 500,
                          selectedProps.naturalHeight || 500
                        ) / 2
                      )
                    )}
                    value={selectedProps.cornerRadius}
                    onChange={(e) =>
                      updateSelectedObjectProperty('cornerRadius', e.target.value, {
                        commitHistory: false,
                      })
                    }
                    onMouseUp={(e) =>
                      updateSelectedObjectProperty('cornerRadius', e.target.value, {
                        commitHistory: true,
                      })
                    }
                    className="ai-slider"
                  />
                </div>
              )}
            </div>

            {/* Drop Shadow (fx) — native fabric.Shadow */}
            <div className="space-y-2 border-t border-[#363636] pt-2.5">
              <label className="flex items-center justify-between cursor-pointer">
                <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
                  <span className="rounded bg-[#2680eb]/20 px-1 font-mono text-[9px] italic text-[#38bdf8]">
                    fx
                  </span>
                  Drop Shadow
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(selectedProps.shadowEnabled)}
                  onChange={(e) => updateSelectedShadow({ shadowEnabled: e.target.checked })}
                  className="h-3.5 w-3.5 accent-[#2680eb] cursor-pointer"
                />
              </label>

              {selectedProps.shadowEnabled && (
                <div className="space-y-2 rounded border border-[#3a3a3a] bg-[#232323] p-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={selectedProps.shadowColor}
                      onChange={(e) =>
                        updateSelectedShadow(
                          { shadowColor: e.target.value },
                          { commitHistory: false }
                        )
                      }
                      onBlur={(e) =>
                        updateSelectedShadow(
                          { shadowColor: e.target.value },
                          { commitHistory: true }
                        )
                      }
                      className="h-6 w-7 shrink-0 cursor-pointer rounded border border-[#444] bg-transparent p-0"
                    />
                    <div className="flex-1">
                      <ScrubInput
                        label="Opac"
                        value={selectedProps.shadowOpacity}
                        min={0}
                        max={100}
                        unit="%"
                        onChange={(v, commit) =>
                          updateSelectedShadow({ shadowOpacity: v }, { commitHistory: commit })
                        }
                      />
                    </div>
                  </div>

                  <ScrubInput
                    label="Blur"
                    value={selectedProps.shadowBlur}
                    min={0}
                    max={120}
                    unit="px"
                    onChange={(v, commit) =>
                      updateSelectedShadow({ shadowBlur: v }, { commitHistory: commit })
                    }
                  />

                  <div className="grid grid-cols-2 gap-1.5">
                    <ScrubInput
                      label="X"
                      value={selectedProps.shadowOffsetX}
                      min={-200}
                      max={200}
                      onChange={(v, commit) =>
                        updateSelectedShadow({ shadowOffsetX: v }, { commitHistory: commit })
                      }
                    />
                    <ScrubInput
                      label="Y"
                      value={selectedProps.shadowOffsetY}
                      min={-200}
                      max={200}
                      onChange={(v, commit) =>
                        updateSelectedShadow({ shadowOffsetY: v }, { commitHistory: commit })
                      }
                    />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* CASE 3: Tidak ada layer terpilih -> Document / Artboard Properties */}
        {!selectedProps && !isCropTool && (
          <div className="space-y-3">
            <div className="text-[10px] font-semibold tracking-wider text-[#9e9e9e] uppercase">
              Artboard / Canvas Size
            </div>

            <div className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <ScrubInput
                  label="W"
                  value={artboard.width}
                  min={16}
                  max={8192}
                  onChange={handleArtboardWChange}
                />
              </div>

              <button
                type="button"
                onClick={() => setArtboard({ lockAspect: !artboard.lockAspect })}
                title={artboard.lockAspect ? 'Aspect Ratio Terkunci' : 'Aspect Ratio Bebas'}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                  artboard.lockAspect
                    ? 'border-[#2680eb]/60 bg-[#2680eb]/20 text-[#38bdf8]'
                    : 'border-[#3d3d3d] bg-[#222222] text-[#7f7f7f]'
                }`}
              >
                {artboard.lockAspect ? (
                  <Link2 className="h-3.5 w-3.5" />
                ) : (
                  <Unlink2 className="h-3.5 w-3.5" />
                )}
              </button>

              <div className="min-w-0 flex-1">
                <ScrubInput
                  label="H"
                  value={artboard.height}
                  min={16}
                  max={8192}
                  onChange={handleArtboardHChange}
                />
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[10px] text-[#858585]">Preset Cepat</span>
              <div className="grid grid-cols-2 gap-1.5">
                {ARTBOARD_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => resizeArtboard(p.w, p.h, { shouldFit: true })}
                    className="rounded border border-[#3a3a3a] bg-[#242424] px-2 py-1 font-mono text-[10px] text-[#bdbdbd] hover:border-[#525252] hover:text-white cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
