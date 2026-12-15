import { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MousePointer2,
  MousePointerClick,
  Hand,
  Wand2,
  Paintbrush,
  Eraser,
  PenTool,
  Shapes,
  Crop,
  Type,
  Sparkles,
} from 'lucide-react';
import { CURRENT_SUPPORTED_PHASE, TOOL_IDS, TOOLS } from '../../constants/tools';
import { useEditorStore } from '../../store/useEditorStore';
import { runAiAutoCutout } from '../../engine/aiCutout';

const TOOL_ICONS = {
  [TOOL_IDS.SELECT]: MousePointer2,
  [TOOL_IDS.DIRECT_SELECT]: MousePointerClick,
  [TOOL_IDS.HAND]: Hand,
  [TOOL_IDS.MAGIC_WAND]: Wand2,
  [TOOL_IDS.BRUSH]: Paintbrush,
  [TOOL_IDS.ERASER]: Eraser,
  [TOOL_IDS.PEN]: PenTool,
  [TOOL_IDS.SHAPE]: Shapes,
  [TOOL_IDS.CROP]: Crop,
  [TOOL_IDS.TEXT]: Type,
};

export function LeftToolbar() {
  const activeTool = useEditorStore((s) => s.activeTool);
  const setActiveTool = useEditorStore((s) => s.setActiveTool);
  const layersCount = useEditorStore((s) => s.layers.length);
  const aiActive = useEditorStore((s) => s.aiStatus.active);
  const showToast = useEditorStore((s) => s.showToast);

  const [hoveredTip, setHoveredTip] = useState(null);

  const navigateTools = TOOLS.filter((t) => t.section === 'navigate');
  const cutoutTools = TOOLS.filter((t) => t.section === 'cutout');
  const prepTools = TOOLS.filter((t) => t.section === 'prep');

  const showTooltip = (e, tip) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const estimatedHeight = 68;
    const rawTop = rect.top + rect.height / 2 - estimatedHeight / 2;
    const clampedTop = Math.max(8, Math.min(window.innerHeight - estimatedHeight - 8, rawTop));
    setHoveredTip({
      ...tip,
      left: rect.right + 8,
      top: clampedTop,
    });
  };

  const hideTooltip = () => setHoveredTip(null);

  const handleSelectTool = (tool) => {
    setActiveTool(tool.id);
    if (tool.phase > CURRENT_SUPPORTED_PHASE) {
      showToast(`${tool.label} (${tool.shortcut}) disiapkan untuk Fase ${tool.phase}`, 'info');
    }
  };

  const renderToolBtn = (tool) => {
    const Icon = TOOL_ICONS[tool.id];
    const isActive = activeTool === tool.id;
    const isUpcoming = tool.phase > CURRENT_SUPPORTED_PHASE;

    return (
      <div key={tool.id} className="flex justify-center">
        <button
          type="button"
          onClick={() => handleSelectTool(tool)}
          onMouseEnter={(e) =>
            showTooltip(e, {
              title: tool.label,
              badge: tool.shortcut,
              description: tool.description,
              accentTitle: false,
            })
          }
          onMouseLeave={hideTooltip}
          onFocus={(e) =>
            showTooltip(e, {
              title: tool.label,
              badge: tool.shortcut,
              description: tool.description,
              accentTitle: false,
            })
          }
          onBlur={hideTooltip}
          className={`relative flex h-8 w-8 items-center justify-center rounded transition cursor-pointer ${
            isActive
              ? 'bg-[#2680eb] text-white shadow-inner'
              : isUpcoming
                ? 'text-[#7f7f7f] hover:bg-[#363636] hover:text-[#c7c7c7]'
                : 'text-[#d0d0d0] hover:bg-[#383838] hover:text-white'
          }`}
        >
          <Icon className="h-4 w-4" />
          {isUpcoming && !isActive && (
            <span className="absolute right-1 bottom-1 h-1 w-1 rounded-full bg-[#5a5a5a]" />
          )}
        </button>
      </div>
    );
  };

  const canRunAi = Boolean(layersCount > 0 && !aiActive);

  return (
    <aside className="flex w-11 shrink-0 flex-col items-center border-r border-[#383838] bg-[#2b2b2b] py-2 select-none">
      {/* Navigation / Selection */}
      <div className="flex flex-col gap-1">{navigateTools.map(renderToolBtn)}</div>

      <div className="my-2 h-px w-6 bg-[#3d3d3d]" />

      {/* Cutout Suite */}
      <div className="flex flex-col gap-1">
        {/* Quick AI Cutout Action */}
        <div className="flex justify-center">
          <button
            type="button"
            disabled={!canRunAi}
            onClick={() => runAiAutoCutout()}
            onMouseEnter={(e) =>
              showTooltip(e, {
                title: 'AI Auto Cutout',
                badge: 'WebGPU',
                description: 'Hapus background otomatis 100% di browser untuk layer gambar aktif.',
                accentTitle: true,
              })
            }
            onMouseLeave={hideTooltip}
            className="flex h-8 w-8 items-center justify-center rounded border border-[#2680eb]/40 bg-[#2680eb]/15 text-[#38bdf8] transition hover:border-[#38bdf8] hover:bg-[#2680eb]/30 disabled:cursor-not-allowed disabled:border-transparent disabled:bg-transparent disabled:text-[#5c5c5c] cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
          </button>
        </div>

        {cutoutTools.map(renderToolBtn)}
      </div>

      <div className="my-2 h-px w-6 bg-[#3d3d3d]" />

      {/* Asset Prep */}
      <div className="flex flex-col gap-1">{prepTools.map(renderToolBtn)}</div>

      {/* Portal Tooltip dengan position:fixed & z-[9999] agar tidak pernah terpotong TopBar/overflow */}
      {hoveredTip &&
        createPortal(
          <div
            style={{ left: `${hoveredTip.left}px`, top: `${hoveredTip.top}px` }}
            className="pointer-events-none fixed z-[9999] w-56 rounded-md border border-[#4a4a4a] bg-[#202020]/98 px-2.5 py-2 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[11px] font-semibold ${
                  hoveredTip.accentTitle ? 'text-[#38bdf8]' : 'text-[#f0f0f0]'
                }`}
              >
                {hoveredTip.title}
              </span>
              <kbd className="rounded border border-[#444] bg-[#161616] px-1.5 py-0.5 font-mono text-[10px] text-[#38bdf8]">
                {hoveredTip.badge}
              </kbd>
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-[#9e9e9e]">
              {hoveredTip.description}
            </p>
          </div>,
          document.body
        )}
    </aside>
  );
}
