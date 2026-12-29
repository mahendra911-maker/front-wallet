import { AlertTriangle, CheckCircle2, Copy, Info, X, XCircle } from 'lucide-react';
import type { ToastMessage } from '../lib/types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
  onCopy: (text: string, label?: string) => void;
}

const TOAST_STYLES: Record<ToastMessage['type'], { border: string; icon: typeof CheckCircle2; iconColor: string }> = {
  success: { border: 'border-[#10B981]/40', icon: CheckCircle2, iconColor: 'text-[#10B981]' },
  info: { border: 'border-[#3B82F6]/40', icon: Info, iconColor: 'text-[#3B82F6]' },
  warning: { border: 'border-[#F59E0B]/40', icon: AlertTriangle, iconColor: 'text-[#F59E0B]' },
  error: { border: 'border-[#EF4444]/40', icon: XCircle, iconColor: 'text-[#EF4444]' },
};

export function ToastContainer({ toasts, onDismiss, onCopy }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex w-full max-w-sm flex-col gap-2 pointer-events-none px-4 sm:px-0">
      {toasts.map((toast) => {
        const style = TOAST_STYLES[toast.type];
        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            className={`pointer-events-auto rounded-lg border ${style.border} bg-[#12161F]/95 backdrop-blur-md p-3 shadow-2xl shadow-black/50`}
          >
            <div className="flex items-start gap-2.5">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-100">{toast.title}</p>
                {toast.description && (
                  <p className="mt-0.5 text-[11px] text-slate-400 break-words">{toast.description}</p>
                )}
                {toast.copyText && (
                  <button
                    type="button"
                    onClick={() => onCopy(toast.copyText!, toast.copyLabel)}
                    className="mt-2 inline-flex items-center gap-1 rounded border border-[#2A3347] bg-[#0B0E14] px-2 py-0.5 font-mono text-[10px] text-slate-300 hover:border-blue-500/60 hover:text-white transition-colors"
                  >
                    <Copy className="h-3 w-3" />
                    {toast.copyLabel ?? 'Copy ID'}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className="text-slate-500 hover:text-slate-300 transition-colors"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
