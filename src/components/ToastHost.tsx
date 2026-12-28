import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export const ToastHost: React.FC = () => {
  const { toasts, removeToast } = useAppStore();
  if (!toasts.length) return null;

  return (
    <div className="fixed top-16 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="m-card px-3.5 py-2.5 flex items-center gap-2.5 text-xs shadow-lg pointer-events-auto"
          style={{ boxShadow: 'var(--shadow-lg)' }}
        >
          {t.type === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--ok)' }} />}
          {t.type === 'error' && <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--err)' }} />}
          {t.type === 'info' && <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--muted)' }} />}
          <span className="flex-1 leading-snug">{t.text}</span>
          <button
            type="button"
            onClick={() => removeToast(t.id)}
            className="opacity-60 hover:opacity-100 cursor-pointer"
            aria-label="关闭通知"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
};
