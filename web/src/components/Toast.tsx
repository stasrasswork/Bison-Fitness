import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { useI18n } from '../i18n';

type Kind = 'success' | 'error' | 'info';
interface ToastItem {
  id: number;
  kind: Kind;
  text: string;
}
interface ToastApi {
  success: (t: string) => void;
  error: (t: string) => void;
  info: (t: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((kind: Kind, text: string) => {
    const id = ++counter;
    setItems((prev) => [...prev, { id, kind, text }]);
    window.setTimeout(
      () => setItems((prev) => prev.filter((i) => i.id !== id)),
      kind === 'error' ? 8000 : 4500,
    );
  }, []);
  const api = useMemo<ToastApi>(
    () => ({
      success: (t) => push('success', t),
      error: (t) => push('error', t),
      info: (t) => push('info', t),
    }),
    [push],
  );
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((i) => (
          <div
            key={i.id}
            className={'toast toast-' + i.kind}
            role={i.kind === 'error' ? 'alert' : 'status'}
          >
            <span>{i.text}</span>
            <button
              type="button"
              className="toast-close"
              aria-label={t('Закрыть')}
              onClick={() => setItems((p) => p.filter((x) => x.id !== i.id))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
