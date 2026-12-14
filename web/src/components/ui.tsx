import { useEffect, useId, useRef, type ReactNode } from 'react';
import { useI18n } from '../i18n';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="page-header">
      <div>
        <h1>{t(title)}</h1>
        {subtitle && <p className="muted">{typeof subtitle === 'string' ? t(subtitle) : subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

const BADGE_TONE: Record<string, string> = {
  ACTIVE: 'ok',
  ATTENDED: 'ok',
  PAID: 'ok',
  SCHEDULED: 'info',
  BOOKED: 'info',
  COMPLETED: 'neutral',
  FROZEN: 'info',
  EXPIRED: 'neutral',
  CANCELLED: 'warn',
  MISSED: 'warn',
  FAILED: 'bad',
  REFUNDED: 'warn',
  PENDING: 'neutral',
};

export function Badge({
  status,
  label,
  tone,
}: {
  status?: string;
  label: string;
  tone?: 'ok' | 'warn' | 'bad' | 'info' | 'neutral';
}) {
  const { t } = useI18n();
  return (
    <span
      className={'badge badge-' + (tone ?? (status ? BADGE_TONE[status] : undefined) ?? 'neutral')}
    >
      {t(label)}
    </span>
  );
}

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus();
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        ref={ref}
      >
        <div className="modal-head">
          <h2 id={titleId}>{t(title)}</h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('Закрыть окно')}
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <label className="field">
      <span className="field-label">{t(label)}</span>
      {children}
      {hint && !error && <span className="field-hint">{t(hint)}</span>}
      {error && (
        <span className="field-error" role="alert">
          {t(error)}
        </span>
      )}
    </label>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
}) {
  const { t } = useI18n();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return <p className="muted small">{t('Всего: {total}', { total })}</p>;
  return (
    <div className="pagination">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        {t('Назад')}
      </button>
      <span>{t('Страница {page} из {pages} (всего {total})', { page, pages, total })}</span>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
      >
        {t('Вперёд')}
      </button>
    </div>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div
      className="table-wrap"
      tabIndex={0}
      role="region"
      aria-label={t('Таблица с прокруткой')}
    >
      {children}
    </div>
  );
}

export function ConfirmModal({
  title,
  text,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
  busy,
}: {
  title: string;
  text: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal title={title} onClose={onClose}>
      <p>{typeof text === 'string' ? t(text) : text}</p>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          {t('Отмена')}
        </button>
        <button
          type="button"
          className={'btn ' + (danger ? 'btn-danger' : 'btn-primary')}
          onClick={onConfirm}
          disabled={busy}
        >
          {t(confirmLabel)}
        </button>
      </div>
    </Modal>
  );
}

/** Выпадающий фильтр «все / конкретный элемент» для панелей фильтров. */
export function FilterSelect({
  label,
  allLabel,
  value,
  onChange,
  options,
}: {
  label: string;
  allLabel: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: number | string; name: string }[];
}) {
  const { t } = useI18n();
  return (
    <label>
      <span className="field-label">{t(label)}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{t(allLabel)}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
