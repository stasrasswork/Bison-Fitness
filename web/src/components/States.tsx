import type { ReactNode } from 'react';
import { ApiError } from '../api/client';
import { t, useI18n } from '../i18n';

export function Loading({ label }: { label?: string }) {
  const { t: tr } = useI18n();
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{tr(label ?? 'Загрузка')}...</span>
    </div>
  );
}

export function errorText(error: unknown): string {
  if (error instanceof ApiError) return t(error.message);
  return t('Произошла непредвиденная ошибка');
}

function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t: tr } = useI18n();
  return (
    <div className="state state-error" role="alert">
      <strong>{tr('Не удалось загрузить данные')}</strong>
      <span>{errorText(error)}</span>
      {onRetry && (
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          {tr('Повторить')}
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  const { t: tr } = useI18n();
  return (
    <div className="state state-empty">
      <strong>{tr(title)}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}

interface QueryLike<T> {
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  data: T | undefined;
  refetch: () => unknown;
}

export function QueryState<T>({
  q,
  children,
  isEmpty,
  empty,
}: {
  q: QueryLike<T>;
  children: (data: T) => ReactNode;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
}) {
  const { t: tr } = useI18n();
  if (q.isLoading) return <Loading />;
  if (q.isError) return <ErrorBox error={q.error} onRetry={() => q.refetch()} />;
  if (q.data === undefined) return null;
  if (isEmpty && isEmpty(q.data)) return <>{empty ?? <Empty title={tr('Нет данных')} />}</>;
  return <>{children(q.data)}</>;
}
