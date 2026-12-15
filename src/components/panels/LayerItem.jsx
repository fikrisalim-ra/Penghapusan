import { useState, useRef, useEffect } from 'react';
import {
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Folder,
  FolderOpen,
  ChevronRight,
  ChevronDown,
  Image as ImageIcon,
  Type as TypeIcon,
  Square,
  Circle,
  Spline,
  Copy,
  Trash2,
  Sparkles,
} from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';
import {
  deleteLayer,
  duplicateLayer,
  renameLayer,
  reorderLayerByDrag,
  selectLayerById,
  toggleLayerLock,
  toggleLayerVisibility,
} from '../../engine/layerSync';

export function LayerItem({ node, dragState, setDragState }) {
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const expandedGroupIds = useEditorStore((s) => s.expandedGroupIds);
  const toggleGroupExpanded = useEditorStore((s) => s.toggleGroupExpanded);

  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(node.name);
  const inputRef = useRef(null);

  const isSelected = selectedIds.includes(node.id);
  const isGroup = node.type === 'group';
  const isText = node.type === 'text';
  const isShape = node.type === 'shape';
  const isExpanded = expandedGroupIds[node.id] ?? true;

  useEffect(() => {
    setDraftName(node.name);
  }, [node.name]);

  useEffect(() => {
    if (isEditing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [isEditing]);

  const commitRename = () => {
    setIsEditing(false);
    if (draftName.trim() && draftName.trim() !== node.name) {
      renameLayer(node.id, draftName.trim());
    } else {
      setDraftName(node.name);
    }
  };

  const handleDragStart = (e) => {
    e.stopPropagation();
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', node.id);
    setDragState({ sourceId: node.id, targetId: null, position: null });
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragState.sourceId || dragState.sourceId === node.id) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const relY = (e.clientY - rect.top) / rect.height;

    let position = 'above';
    if (isGroup && relY > 0.25 && relY < 0.75) {
      position = 'inside';
    } else if (relY >= 0.5) {
      position = 'below';
    }

    if (dragState.targetId !== node.id || dragState.position !== position) {
      setDragState({ ...dragState, targetId: node.id, position });
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const sourceId = dragState.sourceId || e.dataTransfer.getData('text/plain');
    if (sourceId && sourceId !== node.id) {
      reorderLayerByDrag(sourceId, node.id, dragState.position || 'above');
    }
    setDragState({ sourceId: null, targetId: null, position: null });
  };

  const handleDragEnd = () => {
    setDragState({ sourceId: null, targetId: null, position: null });
  };

  const isDropTarget = dragState.targetId === node.id;
  const dropAbove = isDropTarget && dragState.position === 'above';
  const dropBelow = isDropTarget && dragState.position === 'below';
  const dropInside = isDropTarget && dragState.position === 'inside';

  return (
    <div>
      <div
        draggable={!isEditing}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onDragEnd={handleDragEnd}
        onClick={(e) => {
          e.stopPropagation();
          selectLayerById(node.id, { multi: e.ctrlKey || e.metaKey || e.shiftKey });
        }}
        style={{ paddingLeft: `${8 + node.depth * 14}px` }}
        className={`group relative flex h-9 items-center gap-1.5 border-b border-[#323232] pr-1.5 transition cursor-pointer ${
          dropInside
            ? 'bg-[#2680eb]/30 ring-1 ring-inset ring-[#38bdf8]'
            : isSelected
              ? 'bg-[#2680eb]/25 text-white'
              : 'bg-transparent text-[#d4d4d4] hover:bg-[#333333]'
        } ${!node.visible ? 'opacity-50' : ''}`}
      >
        {/* Drop Indicator Lines */}
        {dropAbove && (
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[#38bdf8]" />
        )}
        {dropBelow && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-[#38bdf8]" />
        )}

        {/* Active left bar */}
        {isSelected && (
          <div className="pointer-events-none absolute inset-y-0 left-0 w-[2px] bg-[#38bdf8]" />
        )}

        {/* Visibility Eye Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleLayerVisibility(node.id);
          }}
          title={node.visible ? 'Sembunyikan layer' : 'Tampilkan layer'}
          className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[#9e9e9e] hover:bg-[#404040] hover:text-white cursor-pointer"
        >
          {node.visible ? (
            <Eye className="h-3.5 w-3.5" />
          ) : (
            <EyeOff className="h-3.5 w-3.5 text-[#6b6b6b]" />
          )}
        </button>

        {/* Lock Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleLayerLock(node.id);
          }}
          title={node.locked ? 'Buka kunci layer' : 'Kunci layer'}
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded hover:bg-[#404040] cursor-pointer ${
            node.locked ? 'text-[#f59e0b]' : 'text-[#5c5c5c] hover:text-[#b5b5b5]'
          }`}
        >
          {node.locked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
        </button>

        {/* Group Expand/Collapse Chevron */}
        {isGroup ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleGroupExpanded(node.id);
            }}
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-[#9e9e9e] hover:text-white cursor-pointer"
          >
            {isExpanded ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
          </button>
        ) : null}

        {/* Thumbnail or Folder / Text / Shape Icon */}
        {isGroup ? (
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#444444] bg-[#222222] text-[#38bdf8]">
            {isExpanded ? <FolderOpen className="h-3.5 w-3.5" /> : <Folder className="h-3.5 w-3.5" />}
          </div>
        ) : isText ? (
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#454545] bg-[#202020] text-[#e5e5e5]">
            <TypeIcon className="h-3.5 w-3.5 text-[#38bdf8]" />
          </div>
        ) : isShape ? (
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#454545] bg-[#202020]">
            {node.shapeKind === 'ellipse' ? (
              <Circle
                className="h-3.5 w-3.5"
                style={{ color: node.shapeFill && node.shapeFill !== 'transparent' ? node.shapeFill : '#a855f7' }}
              />
            ) : node.shapeKind === 'path' ? (
              <Spline
                className="h-3.5 w-3.5"
                style={{ color: node.shapeFill && node.shapeFill !== 'transparent' ? node.shapeFill : '#a855f7' }}
              />
            ) : (
              <Square
                className="h-3.5 w-3.5"
                style={{ color: node.shapeFill && node.shapeFill !== 'transparent' ? node.shapeFill : '#38bdf8' }}
              />
            )}
          </div>
        ) : (
          <div className="bg-checkerboard flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded border border-[#454545]">
            {node.thumbnail ? (
              <img
                src={node.thumbnail}
                alt={node.name}
                className="h-full w-full object-contain"
                draggable={false}
              />
            ) : (
              <ImageIcon className="h-3 w-3 text-[#777777]" />
            )}
          </div>
        )}

        {/* Layer Name (Double-click to rename inline) */}
        <div
          className="min-w-0 flex-1"
          onDoubleClick={(e) => {
            e.stopPropagation();
            setIsEditing(true);
          }}
        >
          {isEditing ? (
            <input
              ref={inputRef}
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRename();
                if (e.key === 'Escape') {
                  setDraftName(node.name);
                  setIsEditing(false);
                }
              }}
              onClick={(e) => e.stopPropagation()}
              className="ai-input h-5 w-full px-1 text-[11px]"
            />
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[11px] font-medium" title={`${node.name} (Double-click untuk rename)`}>
                {node.name}
              </span>
              {node.hasCutout && (
                <span
                  title="Layer memiliki non-destructive cutout mask"
                  className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#2680eb]/25 px-1 py-0.2 text-[9px] font-medium text-[#38bdf8]"
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  Mask
                </span>
              )}
              {isGroup && (
                <span className="shrink-0 text-[9px] text-[#7f7f7f]">
                  ({node.children.length})
                </span>
              )}
            </div>
          )}
        </div>

        {/* Hover Quick Actions: Duplicate & Delete */}
        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              duplicateLayer(node.id);
            }}
            title="Duplicate layer (Ctrl+D)"
            className="flex h-5 w-5 items-center justify-center rounded text-[#9e9e9e] hover:bg-[#444444] hover:text-white cursor-pointer"
          >
            <Copy className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              deleteLayer(node.id);
            }}
            title="Hapus layer (Del)"
            className="flex h-5 w-5 items-center justify-center rounded text-[#9e9e9e] hover:bg-red-500/20 hover:text-red-400 cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Nested Group Children */}
      {isGroup && isExpanded && node.children.length > 0 && (
        <div>
          {node.children.map((child) => (
            <LayerItem
              key={child.id}
              node={child}
              dragState={dragState}
              setDragState={setDragState}
            />
          ))}
        </div>
      )}
    </div>
  );
}
