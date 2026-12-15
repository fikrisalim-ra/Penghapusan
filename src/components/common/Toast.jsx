import { CheckCircle2, Info, AlertCircle } from 'lucide-react';
import { useEditorStore } from '../../store/useEditorStore';

export function Toast() {
  const toast = useEditorStore((s) => s.toast);
  const isFullscreen = useEditorStore((s) => s.isFullscreen);
  if (!toast) return null;

  const styles = {
    success: 'border-[#2680eb]/60 bg-[#1f2936]/95 text-[#e5f1ff]',
    error: 'border-red-500/60 bg-[#332020]/95 text-red-100',
    info: 'border-[#4a4a4a] bg-[#262626]/95 text-[#e5e5e5]',
  };

  const Icon =
    toast.type === 'success' ? CheckCircle2 : toast.type === 'error' ? AlertCircle : Info;

  return (
    <div
      className={`pointer-events-none fixed right-[294px] z-50 transition-all ${
        isFullscreen ? 'top-3' : 'top-12'
      }`}
    >
      <div
        className={`flex max-w-xs items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] shadow-lg backdrop-blur-sm ${
          styles[toast.type] || styles.info
        }`}
      >
        <Icon className="h-3 w-3 shrink-0 text-[#38bdf8]" />
        <span className="truncate">{toast.message}</span>
      </div>
    </div>
  );
}
