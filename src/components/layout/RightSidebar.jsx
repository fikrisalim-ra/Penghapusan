import { SlidersHorizontal, Layers } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import { LayersPanel } from '../panels/LayersPanel';
import { PropertiesPanel } from '../panels/PropertiesPanel';

function countAllLayers(nodes) {
  let total = 0;
  for (const node of nodes) {
    total += 1;
    if (node.children && node.children.length > 0) {
      total += countAllLayers(node.children);
    }
  }
  return total;
}

export function RightSidebar({ onPickFile }) {
  const activeRightTab = useEditorStore((s) => s.activeRightTab);
  const setActiveRightTab = useEditorStore((s) => s.setActiveRightTab);
  const layers = useEditorStore((s) => s.layers);

  const totalLayerCount = countAllLayers(layers);

  return (
    <aside className="flex w-[280px] shrink-0 flex-col border-l border-[#383838] bg-[#2b2b2b] select-none overflow-hidden">
      {/* Adobe Illustrator Style Tab Bar: Properties | Layers (N) */}
      <div className="flex h-9 shrink-0 items-stretch border-b border-[#383838] bg-[#212121]">
        <button
          type="button"
          onClick={() => setActiveRightTab('properties')}
          className={`relative flex flex-1 items-center justify-center gap-1.5 text-[11px] font-semibold tracking-wide transition cursor-pointer ${
            activeRightTab === 'properties'
              ? 'bg-[#2b2b2b] text-[#f0f0f0]'
              : 'bg-[#212121] text-[#8f8f8f] hover:bg-[#272727] hover:text-[#cccccc]'
          }`}
        >
          {activeRightTab === 'properties' && (
            <span className="absolute inset-x-0 top-0 h-[2px] bg-[#38bdf8]" />
          )}
          <SlidersHorizontal
            className={`h-3.5 w-3.5 ${
              activeRightTab === 'properties' ? 'text-[#38bdf8]' : 'text-[#7f7f7f]'
            }`}
          />
          <span>Properties</span>
        </button>

        <div className="w-px bg-[#343434]" />

        <button
          type="button"
          onClick={() => setActiveRightTab('layers')}
          className={`relative flex flex-1 items-center justify-center gap-1.5 text-[11px] font-semibold tracking-wide transition cursor-pointer ${
            activeRightTab === 'layers'
              ? 'bg-[#2b2b2b] text-[#f0f0f0]'
              : 'bg-[#212121] text-[#8f8f8f] hover:bg-[#272727] hover:text-[#cccccc]'
          }`}
        >
          {activeRightTab === 'layers' && (
            <span className="absolute inset-x-0 top-0 h-[2px] bg-[#38bdf8]" />
          )}
          <Layers
            className={`h-3.5 w-3.5 ${
              activeRightTab === 'layers' ? 'text-[#38bdf8]' : 'text-[#7f7f7f]'
            }`}
          />
          <span>Layers</span>
          <span
            className={`rounded px-1.5 py-0.2 font-mono text-[10px] ${
              activeRightTab === 'layers'
                ? 'bg-[#1e1e1e] text-[#38bdf8]'
                : 'bg-[#191919] text-[#7a7a7a]'
            }`}
          >
            ({totalLayerCount})
          </span>
        </button>
      </div>

      {/* Full-Height Active Panel Body */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {activeRightTab === 'properties' ? (
          <PropertiesPanel />
        ) : (
          <LayersPanel onPickFile={onPickFile} />
        )}
      </div>
    </aside>
  );
}
