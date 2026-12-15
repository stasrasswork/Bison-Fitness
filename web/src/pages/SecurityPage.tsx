import { useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { AuditEntry, EmailLogRow, Page, Rate } from '../api/types';
import { fmtDateTime, fmtNumber, ROLE_LABEL } from '../api/format';
import { useI18n } from '../i18n';
import { Empty, errorText, QueryState } from '../components/States';
import { Badge, PageHeader, Pagination } from '../components/ui';
import { DataTable } from '../components/DataTable';
import { useToast } from '../components/Toast';

export const AUDIT_LABEL: Record<string, string> = {
  REGISTER: 'Регистрация',
  LOGIN_SUCCESS: 'Успешный вход',
  LOGIN_FAILED: 'Неудачный вход',
  LOGIN_LOCKED: 'Блокировка входа',
  LOGIN_WRONG_PORTAL: 'Вход не через свой портал',
  PASSWORD_CHANGED: 'Смена пароля',
  PASSWORD_RESET_REQUESTED: 'Запрос сброса пароля',
  PASSWORD_RESET: 'Сброс пароля по ссылке',
  USER_UPDATED: 'Изменение пользователя',
  ORDER_PAID: 'Заказ оплачен',
  ORDER_FAILED: 'Оплата заказа отклонена',
  ORDER_REFUNDED: 'Возврат заказа',
  DISCOUNT_CREATED: 'Промокод создан',
  DISCOUNT_UPDATED: 'Промокод изменён',
  DISCOUNT_DELETED: 'Промокод удалён',
  CURRENCY_UPDATED: 'Обновление курсов валют',
  REPORT_EXPORTED: 'Выгрузка PDF-отчёта',
};
const AUDIT_TONE: Record<string, 'ok' | 'warn' | 'bad' | 'info' | 'neutral'> = {
  LOGIN_SUCCESS: 'ok',
  ORDER_PAID: 'ok',
  LOGIN_FAILED: 'warn',
  LOGIN_WRONG_PORTAL: 'warn',
  ORDER_FAILED: 'warn',
  LOGIN_LOCKED: 'bad',
  ORDER_REFUNDED: 'bad',
  PASSWORD_CHANGED: 'info',
  PASSWORD_RESET: 'info',
};
const EMAIL_STATUS: Record<string, string> = {
  SENT: 'Отправлено',
  FAILED: 'Ошибка',
  SKIPPED: 'Не отправлено',
};
const EMAIL_TEMPLATE: Record<string, string> = {
  welcome: 'Регистрация',
  password_changed: 'Смена пароля',
  password_reset: 'Сброс пароля',
  order_paid: 'Заказ оплачен',
  order_refunded: 'Возврат заказа',
  test: 'Тестовое письмо',
};

function details(d: Record<string, unknown> | null): string {
  if (!d) return '';
  return Object.entries(d)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : String(v)}`)
    .join('; ');
}

function AuditTab() {
  const { t } = useI18n();
  const [action, setAction] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['security', 'audit', action, search, page],
    queryFn: () =>
      api.get<Page<AuditEntry>>('/security/audit', {
        action,
        search: search.trim(),
        page,
        pageSize: 20,
      }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <section className="filters">
        <label>
          <span className="field-label">{t('Событие')}</span>
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('Все')}</option>
            {Object.entries(AUDIT_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
        <label className="filter-search">
          <span className="field-label">{t('Поиск')}</span>
          <input
            type="search"
            value={search}
            placeholder={t('E-mail, имя или IP')}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title={t('Событий не найдено')} />}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(r) => r.id}
              columns={[
                { header: t('Время'), render: (r) => fmtDateTime(r.createdAt) },
                {
                  header: t('Событие'),
                  render: (r) => (
                    <Badge
                      tone={AUDIT_TONE[r.action] ?? 'neutral'}
                      label={t(AUDIT_LABEL[r.action] ?? r.action)}
                    />
                  ),
                },
                {
                  header: t('Пользователь'),
                  render: (r) =>
                    r.userEmail ? (
                      <>
                        {r.userName}
                        <div className="muted small">
                          {r.userEmail}
                          {r.userRole ? ' · ' + t(ROLE_LABEL[r.userRole]) : ''}
                        </div>
                      </>
                    ) : (
                      '—'
                    ),
                },
                { header: 'IP', render: (r) => r.ip ?? '—' },
                {
                  header: t('Объект'),
                  render: (r) =>
                    r.entity ? `${r.entity}${r.entityId ? ' #' + r.entityId : ''}` : '—',
                },
                {
                  header: t('Подробности'),
                  className: 'wrap small',
                  render: (r) => details(r.details) || '—',
                },
              ]}
            />
            <Pagination
              page={d.meta.page}
              pageSize={d.meta.pageSize}
              total={d.meta.total}
              onPage={setPage}
            />
          </>
        )}
      </QueryState>
    </>
  );
}

function EmailTab() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['security', 'emails', status, page],
    queryFn: () =>
      api.get<Page<EmailLogRow> & { smtpConfigured: boolean }>('/security/emails', {
        status,
        page,
        pageSize: 20,
      }),
    placeholderData: keepPreviousData,
  });
  const test = useMutation({
    mutationFn: () =>
      api.post<{ status: string; to: string; error?: string }>('/security/test-email'),
    onSuccess: (r) => {
      if (r.status === 'SENT')
        toast.success(t('Тестовое письмо отправлено на {email}', { email: r.to }));
      else
        toast.error(
          r.error
            ? t('Письмо не отправлено: {error}', { error: r.error })
            : t('Письмо не отправлено: проверьте настройки SMTP (статус {status})', {
                status: r.status,
              }),
        );
      qc.invalidateQueries({ queryKey: ['security', 'emails'] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <>
      {q.data && !q.data.smtpConfigured && (
        <div className="notice">
          {t(
            'SMTP-сервер не настроен: письма не отправляются, а только записываются в журнал. Задайте переменные SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS и MAIL_FROM (см. README).',
          )}
        </div>
      )}
      <section className="filters">
        <label>
          <span className="field-label">{t('Статус')}</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('Все')}</option>
            {Object.entries(EMAIL_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={test.isPending}
          onClick={() => test.mutate()}
        >
          {test.isPending ? t('Отправляем...') : t('Отправить тестовое письмо себе')}
        </button>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title={t('Писем пока не было')} />}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(r) => r.id}
              columns={[
                { header: t('Время'), render: (r) => fmtDateTime(r.createdAt) },
                { header: t('Кому'), render: (r) => r.toEmail },
                { header: t('Тип'), render: (r) => t(EMAIL_TEMPLATE[r.template] ?? r.template) },
                { header: t('Тема'), className: 'wrap', render: (r) => r.subject },
                {
                  header: t('Статус'),
                  render: (r) => (
                    <Badge
                      tone={r.status === 'SENT' ? 'ok' : r.status === 'FAILED' ? 'bad' : 'neutral'}
                      label={t(EMAIL_STATUS[r.status])}
                    />
                  ),
                },
                {
                  header: t('Ошибка отправки'),
                  className: 'wrap small',
                  render: (r) => (r.error ? t(r.error) : '—'),
                },
              ]}
            />
            <Pagination
              page={d.meta.page}
              pageSize={d.meta.pageSize}
              total={d.meta.total}
              onPage={setPage}
            />
          </>
        )}
      </QueryState>
    </>
  );
}

export default function SecurityPage() {
  const { t } = useI18n();
  const [tab, setTab] = useState<'audit' | 'emails'>('audit');
  return (
    <>
      <PageHeader
        title={t('Безопасность')}
        subtitle={t(
          'Журнал входов и действий с персональными данными и деньгами, журнал отправленных писем.',
        )}
      />
      <div className="seg tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'audit'}
          className={tab === 'audit' ? 'on' : ''}
          onClick={() => setTab('audit')}
        >
          {t('Журнал аудита')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'emails'}
          className={tab === 'emails' ? 'on' : ''}
          onClick={() => setTab('emails')}
        >
          {t('Письма')}
        </button>
      </div>
      {tab === 'audit' ? <AuditTab /> : <EmailTab />}
      <section className="card">
        <h2>{t('Как защищены данные')}</h2>
        <ul className="plain-list">
          <li>
            {t(
              'Пароли хранятся только в виде bcrypt-хэшей; ссылки для сброса пароля одноразовые и хранятся как SHA-256.',
            )}
          </li>
          <li>
            {t(
              'После серии неудачных попыток вход блокируется на время, заданное в настройках; ограничена частота запросов входа и восстановления.',
            )}
          </li>
          <li>
            {t(
              'Смена пароля завершает все прежние сеансы (refresh-токены) и сопровождается письмом владельцу.',
            )}
          </li>
          <li>
            {t(
              'Отдельные входы для клиентов и сотрудников; права проверяются на сервере для каждого запроса.',
            )}
          </li>
          <li>
            {t(
              'Ответы с персональными данными не кэшируются (Cache-Control: no-store), заголовки безопасности Helmet, параметризованные SQL-запросы.',
            )}
          </li>
          <li>
            {t(
              'Ограничения целостности в БД (CHECK, FK, UNIQUE) не позволяют записать некорректные суммы, скидки и количества.',
            )}
          </li>
        </ul>
      </section>
    </>
  );
}

const SOURCE: Record<string, string> = {
  nbrb: 'НБРБ',
  manual: 'Вручную',
  seed: 'Начальное значение',
  base: 'Базовая валюта',
};

function RateRow({ r, readOnly }: { r: Rate; readOnly: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState(String(r.rate));
  const save = useMutation({
    mutationFn: () => api.put('/currency/rates/' + r.code, { rate: Number(value) }),
    onSuccess: () => {
      toast.success(t('Курс сохранён'));
      qc.invalidateQueries({ queryKey: ['currency-rates'] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <tr>
      <td>
        <strong>{r.code}</strong>
      </td>
      <td className="num">
        {readOnly || r.code === 'BYN' ? (
          fmtNumber(r.rate, 4)
        ) : (
          <div className="inline-form">
            <input
              aria-label={t('Курс {code}', { code: r.code })}
              type="number"
              step="0.0001"
              min={0}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={save.isPending || Number(value) === r.rate || !(Number(value) > 0)}
              onClick={() => save.mutate()}
            >
              {t('Сохранить')}
            </button>
          </div>
        )}
      </td>
      <td>{t(SOURCE[r.source] ?? r.source)}</td>
      <td>{fmtDateTime(r.updatedAt)}</td>
    </tr>
  );
}

/** Exchange rates: BYN for one unit; the administrator can refresh them from the National Bank. */
export function CurrencyRatesCard({ readOnly }: { readOnly: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: ['currency-rates'],
    queryFn: () => api.get<{ base: 'BYN'; rates: Rate[] }>('/currency/rates'),
  });
  const refresh = useMutation({
    mutationFn: () => api.post<{ updated: string[]; failed: string[] }>('/currency/rates/refresh'),
    onSuccess: (r) => {
      if (r.failed.length === 0) toast.success(t('Курсы обновлены по данным НБРБ'));
      else toast.error(t('Не удалось получить курсы: {list}', { list: r.failed.join(', ') }));
      qc.invalidateQueries({ queryKey: ['currency-rates'] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <section className="card">
      <div className="card-head">
        <h2>{t('Курсы валют')}</h2>
        {!readOnly && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={refresh.isPending}
            onClick={() => refresh.mutate()}
          >
            {refresh.isPending ? t('Обновляем...') : t('Обновить из НБРБ')}
          </button>
        )}
      </div>
      <p className="muted small">
        {t(
          'Цены хранятся в BYN. При оплате в другой валюте сумма пересчитывается по курсу и фиксируется в заказе.',
        )}
      </p>
      <QueryState q={q}>
        {(d) => (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('Валюта')}</th>
                  <th className="num">{t('BYN за 1 единицу')}</th>
                  <th>{t('Источник')}</th>
                  <th>{t('Обновлён')}</th>
                </tr>
              </thead>
              <tbody>
                {d.rates.map((r) => (
                  <RateRow key={r.code + r.rate} r={r} readOnly={readOnly} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </QueryState>
    </section>
  );
}
