import { useState, useEffect, useRef } from 'react';

function roundToStep(val, step) {
  if (!step || step >= 1) return Math.round(val);
  const decimals = Math.max(0, Math.ceil(-Math.log10(step)));
  return Number(val.toFixed(decimals));
}

function clampVal(val, min, max) {
  let out = val;
  if (typeof min === 'number') out = Math.max(min, out);
  if (typeof max === 'number') out = Math.min(max, out);
  return out;
}

/**
 * Reusable Numeric Input ala DaVinci Resolve & Adobe Illustrator:
 * - Ketik manual nyaman (local draft string state -> boleh Ctrl+A lalu Delete/kosong sementara).
 * - Commit saat Enter / Blur; Esc untuk batal & kembalikan nilai lama.
 * - Drag kiri/kanan pada label (cursor ew-resize) untuk scrub angka secara real-time:
 *   Shift = 10x lebih cepat, Alt = 0.2x presisi halus.
 * - Mencegah global shortcut terpanggil saat sedang mengetik.
 */
export function ScrubInput({
  label,
  value,
  onChange,
  min = -99999,
  max = 99999,
  step = 1,
  unit = '',
  disabled = false,
  labelWidth = 'w-auto',
  title = '',
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(String(value ?? 0));
  const [isScrubbing, setIsScrubbing] = useState(false);
  const inputRef = useRef(null);

  useEffect(() => {
    if (!isFocused) {
      setDraft(String(value ?? 0));
    }
  }, [value, isFocused]);

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (trimmed === '' || trimmed === '-' || trimmed === '.') {
      setDraft(String(value ?? 0));
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isNaN(parsed)) {
      setDraft(String(value ?? 0));
      return;
    }
    const clamped = roundToStep(clampVal(parsed, min, max), step);
    setDraft(String(clamped));
    if (clamped !== value) {
      onChange?.(clamped, true);
    }
  };

  const handleLabelPointerDown = (e) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startVal = Number(value) || 0;
    let lastVal = startVal;
    let changed = false;

    setIsScrubbing(true);
    document.body.style.cursor = 'ew-resize';

    const onMove = (moveEv) => {
      const dx = moveEv.clientX - startX;
      const mult = moveEv.shiftKey ? 10 : moveEv.altKey ? 0.2 : 1;
      // Sensitivitas scrub halus (tiap 2px = 1 step)
      const rawNext = startVal + (dx / 2) * step * mult;
      const next = roundToStep(clampVal(rawNext, min, max), step);
      if (next !== lastVal) {
        lastVal = next;
        changed = true;
        setDraft(String(next));
        onChange?.(next, false);
      }
    };

    const onUp = () => {
      setIsScrubbing(false);
      document.body.style.cursor = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (changed) {
        onChange?.(lastVal, true);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      className={`flex items-center rounded border bg-[#1d1d1d] transition ${
        isFocused || isScrubbing
          ? 'border-[#2680eb] ring-1 ring-[#2680eb]/30'
          : 'border-[#3a3a3a] hover:border-[#4b4b4b]'
      } ${disabled ? 'opacity-45 pointer-events-none' : ''}`}
    >
      {label && (
        <span
          onPointerDown={handleLabelPointerDown}
          title={
            title || `Drag kiri/kanan untuk ubah ${label} (Shift: 10x cepat, Alt: presisi halus)`
          }
          className={`flex shrink-0 cursor-ew-resize items-center justify-center border-r border-[#303030] bg-[#242424] px-1.5 py-1 text-[10px] font-medium text-[#9e9e9e] select-none hover:text-[#38bdf8] ${labelWidth}`}
        >
          {label}
        </span>
      )}

      <input
        ref={inputRef}
        type="text"
        inputMode="decimal"
        disabled={disabled}
        value={isFocused ? draft : String(value ?? 0)}
        onFocus={(e) => {
          setIsFocused(true);
          setDraft(String(value ?? 0));
          e.target.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setIsFocused(false);
          commitDraft();
        }}
        onKeyDown={(e) => {
          // Pastikan shortcut global (Backspace hapus layer, V/T/Space, dll.) tidak pernah terpanggil!
          e.stopPropagation();
          if (e.key === 'Enter') {
            e.preventDefault();
            commitDraft();
            inputRef.current?.blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(String(value ?? 0));
            setIsFocused(false);
            inputRef.current?.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const mult = e.shiftKey ? 10 : e.altKey ? 0.2 : 1;
            const dir = e.key === 'ArrowUp' ? 1 : -1;
            const base = Number(draft);
            const curr = Number.isNaN(base) ? Number(value) || 0 : base;
            const next = roundToStep(clampVal(curr + dir * step * mult, min, max), step);
            setDraft(String(next));
            onChange?.(next, true);
          }
        }}
        className="w-full min-w-0 bg-transparent px-1.5 py-1 text-right font-mono text-[11px] text-[#e5e5e5] outline-none select-text"
      />

      {unit && (
        <span className="shrink-0 pr-1.5 text-[9px] text-[#7a7a7a] select-none">{unit}</span>
      )}
    </div>
  );
}
