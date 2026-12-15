import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '../api/client';
import type { Page } from '../api/types';
import { Empty, errorText, QueryState } from './States';
import { Badge, ConfirmModal, Field, Modal, PageHeader, Pagination } from './ui';
import { DataTable, type Column } from './DataTable';
import { useToast } from './Toast';
import { t, useI18n } from '../i18n';

export type FormValue = string | boolean | number[];
export type FormValues = Record<string, FormValue>;

export interface FieldDef {
  name: string;
  label: string;
  type:
    | 'text'
    | 'email'
    | 'password'
    | 'number'
    | 'date'
    | 'textarea'
    | 'checkbox'
    | 'select'
    | 'multi';
  required?: boolean;
  options?: { value: string; label: string }[];
  hint?: string;
  min?: number;
  on?: 'create' | 'edit' | 'both';
  minLength?: number;
}

export interface CrudConfig<T extends { id: number }> {
  title: string;
  subtitle?: string;
  singular: string;
  endpoint: string;
  queryKey: string;
  columns: Column<T>[];
  fields: FieldDef[];
  initial: (row: T | null) => FormValues;
  toBody: (values: FormValues, isEdit: boolean, row: T | null) => Record<string, unknown>;
  canDelete: boolean;
  isActive?: (row: T) => boolean;
  rowName: (row: T) => string;
  paged?: boolean;
  searchable?: boolean;
  /** Label of the search box (Russian source text). */
  searchLabel?: string;
  roleFilter?: { value: string; label: string }[];
  extraKey?: unknown;
  rowExtra?: (row: T) => ReactNode;
}

function isFieldShown(f: FieldDef, isEdit: boolean): boolean {
  return !((f.on === 'create' && isEdit) || (f.on === 'edit' && !isEdit));
}

function validate(fields: FieldDef[], values: FormValues, isEdit: boolean): Record<string, string> {
  const errs: Record<string, string> = {};
  for (const f of fields) {
    if (!isFieldShown(f, isEdit)) continue;
    const v = values[f.name];
    if (f.type === 'multi') {
      if (f.required && (!Array.isArray(v) || v.length === 0))
        errs[f.name] = t('Выберите хотя бы один вариант');
      continue;
    }
    if (f.type === 'checkbox') continue;
    const s = String(v ?? '').trim();
    if (f.required && !s) {
      errs[f.name] = t('Обязательное поле');
      continue;
    }
    if (!s) continue;
    if (f.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
      errs[f.name] = t('Введите корректный e-mail');
    if (f.type === 'number') {
      const n = Number(s);
      if (Number.isNaN(n)) errs[f.name] = t('Введите число');
      else if (f.min !== undefined && n < f.min)
        errs[f.name] = t('Не меньше {min}', { min: f.min });
    }
    if (f.type === 'password' && (s.length < 8 || !/[A-Za-zА-Яа-я]/.test(s) || !/\d/.test(s)))
      errs[f.name] = t('Не менее 8 символов, буква и цифра');
    if (f.minLength && s.length < f.minLength)
      errs[f.name] = t('Не менее {n} символов', { n: f.minLength });
  }
  return errs;
}

function CrudForm<T extends { id: number }>({
  cfg,
  row,
  onClose,
  onSaved,
}: {
  cfg: CrudConfig<T>;
  row: T | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = row !== null;
  const [values, setValues] = useState<FormValues>(() => cfg.initial(row));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const { t: tr } = useI18n();

  const save = useMutation({
    mutationFn: () => {
      const body = cfg.toBody(values, isEdit, row);
      return isEdit ? api.patch(cfg.endpoint + '/' + row.id, body) : api.post(cfg.endpoint, body);
    },
    onSuccess: () => {
      toast.success(isEdit ? tr('Изменения сохранены') : tr('Запись создана'));
      onSaved();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.code === 'VALIDATION_ERROR' && Array.isArray(e.details)) {
        const fe: Record<string, string> = {};
        for (const d of e.details as { path: string; message: string }[])
          fe[d.path] = tr(d.message);
        setErrors(fe);
        setError(tr('Проверьте заполнение полей формы'));
      } else setError(errorText(e));
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs = validate(cfg.fields, values, isEdit);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setError(null);
    save.mutate();
  };

  return (
    <Modal
      title={
        isEdit
          ? tr('Изменение: {name}', { name: tr(cfg.singular) })
          : tr('Создание: {name}', { name: tr(cfg.singular) })
      }
      onClose={onClose}
    >
      <form className="form" onSubmit={submit} noValidate>
        {cfg.fields
          .filter((f) => isFieldShown(f, isEdit))
          .map((f) => {
            const v = values[f.name];
            const set = (nv: FormValue) => setValues({ ...values, [f.name]: nv });
            if (f.type === 'checkbox') {
              return (
                <label key={f.name} className="check">
                  <input
                    type="checkbox"
                    checked={v === true}
                    onChange={(e) => set(e.target.checked)}
                  />
                  <span>{tr(f.label)}</span>
                </label>
              );
            }
            if (f.type === 'multi') {
              const sel = Array.isArray(v) ? v : [];
              return (
                <fieldset key={f.name} className="fieldset">
                  <legend className="field-label">{tr(f.label)}</legend>
                  <div className="check-grid">
                    {(f.options ?? []).map((o) => (
                      <label key={o.value} className="check">
                        <input
                          type="checkbox"
                          checked={sel.includes(Number(o.value))}
                          onChange={(e) =>
                            set(
                              e.target.checked
                                ? [...sel, Number(o.value)]
                                : sel.filter((x) => x !== Number(o.value)),
                            )
                          }
                        />
                        <span>{tr(o.label)}</span>
                      </label>
                    ))}
                  </div>
                  {errors[f.name] && (
                    <span className="field-error" role="alert">
                      {errors[f.name]}
                    </span>
                  )}
                </fieldset>
              );
            }
            return (
              <Field
                key={f.name}
                label={tr(f.label) + (f.required ? ' *' : '')}
                error={errors[f.name]}
                hint={f.hint ? tr(f.hint) : undefined}
              >
                {f.type === 'textarea' ? (
                  <textarea
                    rows={3}
                    value={String(v ?? '')}
                    onChange={(e) => set(e.target.value)}
                  />
                ) : f.type === 'select' ? (
                  <select value={String(v ?? '')} onChange={(e) => set(e.target.value)}>
                    {!f.required && <option value="">{tr('Не выбрано')}</option>}
                    {f.required && !v && <option value="">{tr('Выберите...')}</option>}
                    {(f.options ?? []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {tr(o.label)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={f.type}
                    value={String(v ?? '')}
                    min={f.min}
                    autoComplete={f.type === 'password' ? 'new-password' : 'off'}
                    onChange={(e) => set(e.target.value)}
                  />
                )}
              </Field>
            );
          })}
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {tr('Отмена')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {isEdit ? tr('Сохранить') : tr('Создать')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function CrudPage<T extends { id: number }>({ cfg }: { cfg: CrudConfig<T> }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { t } = useI18n();
  const [editing, setEditing] = useState<T | null | undefined>(undefined);
  const [deleting, setDeleting] = useState<T | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');

  const q = useQuery({
    queryKey: [cfg.queryKey, 'admin', page, search, role, cfg.extraKey],
    queryFn: async (): Promise<{ rows: T[]; meta?: Page<T>['meta'] }> => {
      if (cfg.paged) {
        const d = await api.get<Page<T>>(cfg.endpoint, {
          page,
          pageSize: 15,
          search: search || undefined,
          role: role || undefined,
          sort: 'id',
          order: 'desc',
        });
        return { rows: d.items, meta: d.meta };
      }
      return { rows: await api.get<T[]>(cfg.endpoint, { all: 'true' }) };
    },
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: [cfg.queryKey] });
    for (const k of ['rooms', 'services', 'trainers', 'workout-types', 'memberships'])
      qc.invalidateQueries({ queryKey: [k] });
  };

  const toggle = useMutation({
    mutationFn: (r: T) => api.patch(cfg.endpoint + '/' + r.id, { isActive: !cfg.isActive!(r) }),
    onSuccess: () => {
      toast.success(t('Статус изменён'));
      refresh();
    },
    onError: (e) => toast.error(errorText(e)),
  });
  const remove = useMutation({
    mutationFn: (r: T) => api.del(cfg.endpoint + '/' + r.id),
    onSuccess: () => {
      toast.success(t('Запись удалена'));
      setDeleting(null);
      refresh();
    },
    onError: (e) => {
      toast.error(errorText(e));
      setDeleting(null);
    },
  });

  const columns: Column<T>[] = [
    ...cfg.columns,
    ...(cfg.isActive
      ? [
          {
            header: t('Статус'),
            render: (r: T) => (
              <Badge
                tone={cfg.isActive!(r) ? 'ok' : 'neutral'}
                label={cfg.isActive!(r) ? t('Активен') : t('Отключён')}
              />
            ),
          },
        ]
      : []),
    {
      header: t('Действия'),
      render: (r: T) => (
        <div className="row-actions">
          {cfg.rowExtra?.(r)}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(r)}>
            {t('Изменить')}
          </button>
          {cfg.isActive && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={toggle.isPending}
              onClick={() => toggle.mutate(r)}
            >
              {cfg.isActive(r) ? t('Отключить') : t('Включить')}
            </button>
          )}
          {cfg.canDelete && (
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => setDeleting(r)}
            >
              {t('Удалить')}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={cfg.title}
        subtitle={cfg.subtitle}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
            {t('Добавить')}
          </button>
        }
      />
      {(cfg.searchable || cfg.roleFilter) && (
        <section className="filters">
          {cfg.searchable && (
            <label>
              <span className="field-label">{t(cfg.searchLabel ?? 'Поиск по ФИО или e-mail')}</span>
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder={t('Начните вводить')}
              />
            </label>
          )}
          {cfg.roleFilter && (
            <label>
              <span className="field-label">{t('Роль')}</span>
              <select
                value={role}
                onChange={(e) => {
                  setRole(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">{t('Все роли')}</option>
                {cfg.roleFilter.map((o) => (
                  <option key={o.value} value={o.value}>
                    {t(o.label)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>
      )}
      <QueryState
        q={q}
        isEmpty={(d) => d.rows.length === 0}
        empty={
          <Empty title={t('Записей нет')}>{t('Нажмите «Добавить», чтобы создать первую.')}</Empty>
        }
      >
        {(d) => (
          <>
            <DataTable rows={d.rows} rowKey={(r) => r.id} columns={columns} />
            {d.meta && (
              <Pagination
                page={d.meta.page}
                pageSize={d.meta.pageSize}
                total={d.meta.total}
                onPage={setPage}
              />
            )}
          </>
        )}
      </QueryState>
      {editing !== undefined && (
        <CrudForm
          cfg={cfg}
          row={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            refresh();
          }}
        />
      )}
      {deleting && (
        <ConfirmModal
          title={t('Удаление')}
          text={t(
            'Удалить «{name}»? Если на запись есть ссылки, вместо удаления используйте отключение.',
            {
              name: cfg.rowName(deleting),
            },
          )}
          confirmLabel={t('Удалить')}
          danger
          busy={remove.isPending}
          onConfirm={() => remove.mutate(deleting)}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}
