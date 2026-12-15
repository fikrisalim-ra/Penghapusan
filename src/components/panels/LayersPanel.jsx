import { useState } from 'react';
import {
  Layers,
  FolderPlus,
  FolderOutput,
  ImagePlus,
  Copy,
  Trash2,
} from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import {
  deleteLayer,
  duplicateLayer,
  groupSelectedLayers,
  ungroupSelectedLayers,
} from '../../engine/layerSync';
import { LayerItem } from './LayerItem';

export function LayersPanel({ onPickFile }) {
  const layers = useEditorStore((s) => s.layers);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const selectedProps = useEditorStore((s) => s.selectedProperties);

  const [dragState, setDragState] = useState({
    sourceId: null,
    targetId: null,
    position: null,
  });

  const canGroup = Boolean(selectedProps?.isMultiSelect);
  const canUngroup = Boolean(selectedProps?.isGroup);
  const hasSelection = selectedIds.length > 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Sub-Header Action Toolbar */}
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-[#383838] bg-[#262626] px-2.5">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3 w-3 text-[#8a8a8a]" />
          <span className="text-[10px] font-medium text-[#9e9e9e]">
            Stacking Order
          </span>
        </div>

        {/* Quick Layer Action Bar */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onPickFile}
            title="Tambah layer gambar baru"
            className="flex h-6 w-6 items-center justify-center rounded text-[#bcbcbc] hover:bg-[#383838] hover:text-white cursor-pointer"
          >
            <ImagePlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canGroup}
            onClick={() => groupSelectedLayers()}
            title="Group layer terpilih (Ctrl+G) — pilih 2+ layer dengan Ctrl/Shift+Click"
            className="flex h-6 w-6 items-center justify-center rounded text-[#bcbcbc] hover:bg-[#383838] hover:text-[#38bdf8] disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canUngroup}
            onClick={() => ungroupSelectedLayers()}
            title="Ungroup folder terpilih (Ctrl+Shift+G)"
            className="flex h-6 w-6 items-center justify-center rounded text-[#bcbcbc] hover:bg-[#383838] hover:text-[#38bdf8] disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer"
          >
            <FolderOutput className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!hasSelection || selectedProps?.isMultiSelect}
            onClick={() => duplicateLayer()}
            title="Duplicate layer terpilih (Ctrl+D)"
            className="flex h-6 w-6 items-center justify-center rounded text-[#bcbcbc] hover:bg-[#383838] hover:text-white disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!hasSelection}
            onClick={() => deleteLayer()}
            title="Hapus layer terpilih (Delete)"
            className="flex h-6 w-6 items-center justify-center rounded text-[#bcbcbc] hover:bg-red-500/20 hover:text-red-400 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Layer List Body */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-[#2b2b2b]">
        {layers.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 py-6 text-center">
            <p className="text-[11px] font-medium text-[#8a8a8a]">Belum ada layer</p>
            <p className="mt-1 text-[10px] leading-relaxed text-[#6b6b6b]">
              Open, Drag & Drop, atau <span className="font-mono text-[#999]">Ctrl+V</span> gambar
              untuk mulai.
            </p>
          </div>
        ) : (
          <div className="pb-2">
            {layers.map((node) => (
              <LayerItem
                key={node.id}
                node={node}
                dragState={dragState}
                setDragState={setDragState}
              />
            ))}
          </div>
        )}
      </div>

      {/* Footer Hint */}
      {layers.length > 0 && (
        <div className="flex h-6 shrink-0 items-center justify-between border-t border-[#343434] bg-[#242424] px-2.5 text-[10px] text-[#7c7c7c]">
          <span>Drag untuk urutkan / masuk Group</span>
          <span>Ctrl+Click multi-select</span>
        </div>
      )}
    </div>
  );
}
