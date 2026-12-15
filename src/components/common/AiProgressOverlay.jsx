import { Sparkles, Loader2, Cpu, Zap } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';

export function AiProgressOverlay() {
  const aiStatus = useEditorStore((s) => s.aiStatus);
  if (!aiStatus.active) return null;

  const isGpu = aiStatus.engine === 'WebGPU';

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/60 backdrop-blur-[2px]">
      <div className="w-[360px] max-w-[92%] rounded-lg border border-[#444444] bg-[#2b2b2b] p-4 shadow-2xl">
        <div className="mb-2.5 flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#2680eb]/20 text-[#38bdf8]">
            <Sparkles className="h-4 w-4 animate-pulse" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[12px] font-semibold text-[#f0f0f0]">
                {aiStatus.stage || 'Memproses AI Cutout...'}
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#38bdf8]">
                {aiStatus.progress}%
              </span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-[#9e9e9e]">
              {aiStatus.detail || '100% lokal di browser (tanpa upload ke server).'}
            </p>
          </div>
        </div>

        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1e1e1e]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#2680eb] to-[#38bdf8] transition-all duration-200"
            style={{ width: `${Math.max(4, aiStatus.progress)}%` }}
          />
        </div>

        <div className="mt-2.5 flex items-center justify-between gap-2 text-[10px] text-[#808080]">
          <div className="flex items-center gap-1.5">
            <Loader2 className="h-3 w-3 animate-spin text-[#38bdf8]" />
            <span>Client-side AI Cutout</span>
          </div>

          {aiStatus.engine && (
            <span
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                isGpu
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
              }`}
            >
              {isGpu ? <Zap className="h-2.5 w-2.5" /> : <Cpu className="h-2.5 w-2.5" />}
              {aiStatus.engine}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
