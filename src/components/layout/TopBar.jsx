import { useState } from 'react';
import {
  FolderOpen,
  Undo2,
  Redo2,
  Eye,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  ChevronDown,
  Scissors,
  ExternalLink,
} from 'lucide-react';
import pelabIcon from '../../assets/MornyeHairPin-PE-Lab.avif';
import { useEditorStore } from '../../store/useEditorStore';
import { TOOL_IDS } from '../../constants/tools';
import { undo, redo } from '../../engine/historyManager';
import { redoPenPath, undoPenPath } from '../../engine/penToolEngine';
import { copyArtboardPngToClipboard, exportArtboard } from '../../engine/exportEngine';

export function TopBar({ onPickFile, onHoldOriginalStart, onHoldOriginalEnd }) {
  const canUndo = useEditorStore((s) => s.canUndo || s.penPath.points.length > 0);
  const canRedo = useEditorStore(
    (s) =>
      s.canRedo ||
      ((s.activeTool === TOOL_IDS.PEN || s.activeTool === TOOL_IDS.DIRECT_SELECT) &&
        s.penRedoHistory.length > 0)
  );
  const holdOriginal = useEditorStore((s) => s.holdOriginal);
  const isFullscreen = useEditorStore((s) => s.isFullscreen);
  const toggleFullscreen = useEditorStore((s) => s.toggleFullscreen);
  const layersCount = useEditorStore((s) => s.layers.length);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  if (isFullscreen) return null;

  return (
    <header className="flex h-10 shrink-0 items-center justify-between border-b border-[#383838] bg-[#2b2b2b] px-3 select-none">
      {/* Left: Brand & File Actions */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center gap-2 pr-0.5">
          <div className="flex h-6 w-6 items-center justify-center rounded border border-[#2680eb]/60 bg-[#1e1e1e] text-[#38bdf8]">
            <Scissors className="h-3.5 w-3.5" />
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[13px] font-semibold tracking-tight text-[#f0f0f0]">
              Penghapusan
            </span>
            <span className="hidden rounded bg-[#1e1e1e] px-1.5 py-0.5 text-[10px] font-medium text-[#8b949e] lg:inline">
              Asset Prep
            </span>
          </div>
        </div>

        <div className="hidden h-4 w-px bg-[#3e3e3e] sm:block" />

        {/* PE-Lab Ecosystem Badge */}
        <a
          href="https://fikrisalim-ra.github.io/PE-LAB/"
          target="_blank"
          rel="noopener noreferrer"
          title="Bagian dari ekosistem PE-Lab (buka di tab baru)"
          className="group inline-flex h-7 items-center gap-1.5 rounded-full border border-[#424242] bg-[#222222] pl-1.5 pr-2.5 text-[11px] font-semibold tracking-wide text-[#e5e5e5] no-underline transition hover:-translate-y-px hover:border-[#2680eb] hover:bg-[#2680eb]/15 hover:shadow-[0_2px_10px_rgba(38,128,235,0.22)] active:translate-y-0"
        >
          <img
            src={pelabIcon}
            alt="PE-Lab"
            className="h-[18px] w-[18px] shrink-0 object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]"
          />
          <span className="hidden sm:inline">PE-Lab</span>
          <ExternalLink className="h-2.5 w-2.5 shrink-0 text-[#8f8f8f] transition group-hover:translate-x-px group-hover:-translate-y-px group-hover:text-[#38bdf8]" />
        </a>

        <div className="h-4 w-px bg-[#3e3e3e]" />

        <button
          type="button"
          onClick={onPickFile}
          title="Buka / tambah gambar sebagai layer (Ctrl+O)"
          className="flex h-7 items-center gap-1.5 rounded border border-[#424242] bg-[#343434] px-2.5 text-[11px] font-medium text-[#e5e5e5] transition hover:border-[#555555] hover:bg-[#3d3d3d] cursor-pointer"
        >
          <FolderOpen className="h-3.5 w-3.5 text-[#38bdf8]" />
          <span>Open</span>
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              const s = useEditorStore.getState();
              if (s.penPath.points.length > 0 && undoPenPath()) return;
              undo();
            }}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="flex h-7 w-7 items-center justify-center rounded text-[#cccccc] transition hover:bg-[#3a3a3a] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              const s = useEditorStore.getState();
              const isPenMode =
                s.activeTool === TOOL_IDS.PEN || s.activeTool === TOOL_IDS.DIRECT_SELECT;
              if (isPenMode && s.penRedoHistory.length > 0 && redoPenPath()) return;
              redo();
            }}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            className="flex h-7 w-7 items-center justify-center rounded text-[#cccccc] transition hover:bg-[#3a3a3a] hover:text-white disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="h-4 w-px bg-[#3e3e3e]" />

        {/* Hold: Original Preview */}
        <button
          type="button"
          disabled={layersCount === 0}
          onMouseDown={onHoldOriginalStart}
          onMouseUp={onHoldOriginalEnd}
          onMouseLeave={onHoldOriginalEnd}
          onTouchStart={onHoldOriginalStart}
          onTouchEnd={onHoldOriginalEnd}
          title="Tahan tombol ini atau tahan ` / \ untuk intip gambar asli (Show Original)"
          className={`flex h-7 items-center gap-1.5 rounded border px-2.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer ${
            holdOriginal
              ? 'border-[#38bdf8] bg-[#2680eb]/25 text-[#e0f2fe]'
              : 'border-[#3d3d3d] bg-[#242424] text-[#c8c8c8] hover:border-[#4f4f4f] hover:text-white'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Hold: Original</span>
          <kbd className="rounded bg-[#1b1b1b] px-1 font-mono text-[10px] text-[#8f8f8f]">` / \</kbd>
        </button>
      </div>

      {/* Right: Export & Fullscreen */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={layersCount === 0}
          onClick={() => copyArtboardPngToClipboard()}
          title="Salin hasil PNG transparan langsung ke Clipboard"
          className="flex h-7 items-center gap-1.5 rounded border border-[#424242] bg-[#343434] px-2.5 text-[11px] font-medium text-[#e5e5e5] transition hover:border-[#555555] hover:bg-[#3d3d3d] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5 text-[#38bdf8]" />
          <span className="hidden sm:inline">Copy PNG</span>
        </button>

        <div className="relative">
          <div className="flex items-center">
            <button
              type="button"
              disabled={layersCount === 0}
              onClick={() => exportArtboard('png')}
              title="Export Artboard sebagai PNG transparan"
              className="flex h-7 items-center gap-1.5 rounded-l border border-r-0 border-[#2680eb] bg-[#2680eb] px-2.5 text-[11px] font-medium text-white transition hover:bg-[#1e70d6] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export PNG</span>
            </button>
            <button
              type="button"
              disabled={layersCount === 0}
              onClick={() => setExportMenuOpen((v) => !v)}
              title="Opsi format export lainnya (WEBP)"
              className="flex h-7 items-center justify-center rounded-r border border-[#2680eb] bg-[#1f6fd1] px-1.5 text-white transition hover:bg-[#195fb8] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>

          {exportMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setExportMenuOpen(false)}
              />
              <div className="absolute right-0 top-8 z-40 w-44 rounded-md border border-[#444444] bg-[#2b2b2b] py-1 shadow-xl">
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportArtboard('png');
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[11px] text-[#e5e5e5] hover:bg-[#383838] cursor-pointer"
                >
                  <span>Export PNG</span>
                  <span className="text-[10px] text-[#8f8f8f]">Transparan</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    exportArtboard('webp');
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[11px] text-[#e5e5e5] hover:bg-[#383838] cursor-pointer"
                >
                  <span>Export WEBP</span>
                  <span className="text-[10px] text-[#8f8f8f]">Ukuran kecil</span>
                </button>
                <div className="my-1 border-t border-[#383838]" />
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    copyArtboardPngToClipboard();
                  }}
                  className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[11px] text-[#e5e5e5] hover:bg-[#383838] cursor-pointer"
                >
                  <span>Copy PNG to Clipboard</span>
                </button>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={toggleFullscreen}
          title="Fullscreen Studio Mode (Shift+F)"
          className="flex h-7 w-7 items-center justify-center rounded border border-[#3d3d3d] bg-[#242424] text-[#cccccc] transition hover:border-[#525252] hover:text-white cursor-pointer"
        >
          {isFullscreen ? (
            <Minimize2 className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>
    </header>
  );
}
