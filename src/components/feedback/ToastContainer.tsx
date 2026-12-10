import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  type: 'success' | 'info' | 'error';
  title: string;
  description?: string;
}

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({
  toasts,
  onDismiss,
}) => {
  const activeToast = toasts.length > 0 ? toasts[toasts.length - 1] : null;

  useEffect(() => {
    if (!activeToast) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onDismiss(activeToast.id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeToast, onDismiss]);

  if (!activeToast) return null;

  const Icon =
    activeToast.type === 'success'
      ? CheckCircle2
      : activeToast.type === 'error'
      ? AlertCircle
      : Info;

  const badgeToneClass =
    activeToast.type === 'success'
      ? 'bg-ui-green-soft text-status-green border-status-green/25'
      : activeToast.type === 'error'
      ? 'bg-ui-red-soft text-status-red border-status-red/25'
      : 'bg-ui-blue-soft text-status-blue border-status-blue/25';

  const buttonToneClass =
    activeToast.type === 'error'
      ? 'bg-status-red text-brand-surface'
      : 'bg-brand-primary text-brand-surface';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-live="polite"
      aria-labelledby="system-message-modal-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-brand-primary/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onDismiss(activeToast.id);
        }
      }}
    >
      <div
        key={activeToast.id}
        className="motion-modal relative w-full max-w-[368px] rounded-[20px] border border-ui-border bg-brand-surface p-5 text-center shadow-2xl"
      >
        <button
          type="button"
          onClick={() => onDismiss(activeToast.id)}
          aria-label="بستن پیام"
          className="absolute top-3 end-3 flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle hover:text-brand-primary transition-colors duration-200"
        >
          <X className="h-4 w-4" />
        </button>

        <div
          className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full border ${badgeToneClass}`}
          aria-hidden="true"
        >
          <Icon className="h-6 w-6" />
        </div>

        <h3
          id="system-message-modal-title"
          className="mt-3 text-sm font-bold text-brand-primary leading-relaxed"
        >
          {activeToast.title}
        </h3>

        {activeToast.description && (
          <p className="mt-1.5 text-xs font-normal text-status-gray leading-relaxed">
            {activeToast.description}
          </p>
        )}

        <button
          type="button"
          onClick={() => onDismiss(activeToast.id)}
          className={`mt-4 flex min-h-[44px] w-full items-center justify-center rounded-[12px] px-4 text-xs font-bold transition-opacity duration-200 hover:opacity-95 ${buttonToneClass}`}
        >
          متوجه شدم
        </button>
      </div>
    </div>
  );
};
