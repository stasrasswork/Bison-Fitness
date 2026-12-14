import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Booking, ClientRow, Page, Payment } from '../api/types';
import {
  BOOKING_STATUS,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  PAYMENT_METHOD,
  PAYMENT_PURPOSE,
  PAYMENT_STATUS,
} from '../api/format';
import { DataTable } from '../components/DataTable';
import { Empty, errorText, QueryState } from '../components/States';
import { Badge, ConfirmModal, Field, Modal, PageHeader, Pagination } from '../components/ui';
import { useToast } from '../components/Toast';
import { timeRange } from '../components/WorkoutParts';
import { useI18n } from '../i18n';

function useClientOptions() {
  return useQuery({
    queryKey: ['clients', 'all-for-select'],
    queryFn: () =>
      api.get<Page<ClientRow>>('/clients', {
        isActive: 'true',
        sort: 'fullName',
        order: 'asc',
        pageSize: 100,
      }),
  });
}

export function AdminBookingsPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const clients = useClientOptions();
  const [clientId, setClientId] = useState('');
  const [status, setStatus] = useState('BOOKED');
  const [page, setPage] = useState(1);
  const [cancelFor, setCancelFor] = useState<Booking | null>(null);
  const q = useQuery({
    queryKey: ['bookings', 'admin', clientId, status, page],
    queryFn: () =>
      api.get<Page<Booking>>('/bookings', {
        clientId,
        status,
        sort: 'startTime',
        order: 'desc',
        page,
        pageSize: 15,
      }),
  });
  const cancel = useMutation({
    mutationFn: (b: Booking) => api.post('/bookings/' + b.id + '/cancel'),
    onSuccess: () => {
      toast.success(t('Запись отменена'));
      setCancelFor(null);
      qc.invalidateQueries({ queryKey: ['bookings'] });
      qc.invalidateQueries({ queryKey: ['workouts'] });
    },
    onError: (e) => {
      toast.error(errorText(e));
      setCancelFor(null);
    },
  });
  return (
    <>
      <PageHeader
        title={t('Записи на занятия')}
        subtitle={t(
          'Чтобы записать клиента или отметить посещение, откройте занятие в редакторе расписания (кнопка «Записи»).',
        )}
        actions={
          <Link className="btn btn-primary" to="/admin/schedule">
            {t('Перейти к расписанию')}
          </Link>
        }
      />
      <section className="filters">
        <label>
          <span className="field-label">{t('Клиент')}</span>
          <select
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('Все клиенты')}</option>
            {(clients.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">{t('Статус')}</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="BOOKED">{t('Активные')}</option>
            <option value="CANCELLED">{t('Отменённые')}</option>
            <option value="">{t('Все')}</option>
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title={t('Записей не найдено')} />}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(b) => b.id}
              columns={[
                {
                  header: t('Клиент'),
                  render: (b) => (
                    <Link to={'/admin/clients/' + b.clientId}>
                      {b.clientName ?? t('Клиент №{id}', { id: b.clientId })}
                    </Link>
                  ),
                },
                {
                  header: t('Занятие'),
                  render: (b) => (
                    <Link to={'/admin/workouts/' + b.workoutId}>{b.workout.type.name}</Link>
                  ),
                },
                {
                  header: t('Дата'),
                  render: (b) => fmtDate(b.workout.startTime) + ', ' + timeRange(b.workout),
                },
                {
                  header: t('Статус'),
                  render: (b) => <Badge status={b.status} label={t(BOOKING_STATUS[b.status])} />,
                },
                {
                  header: t('Действия'),
                  render: (b) =>
                    b.status === 'BOOKED' ? (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setCancelFor(b)}
                      >
                        {t('Отменить')}
                      </button>
                    ) : (
                      '-'
                    ),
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
      {cancelFor && (
        <ConfirmModal
          title={t('Отмена записи')}
          text={t('Отменить запись клиента {client} на «{workout}»?', {
            client: cancelFor.clientName ?? '',
            workout: cancelFor.workout.type.name,
          })}
          confirmLabel={t('Отменить запись')}
          danger
          busy={cancel.isPending}
          onConfirm={() => cancel.mutate(cancelFor)}
          onClose={() => setCancelFor(null)}
        />
      )}
    </>
  );
}

function ManualPaymentModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const clients = useClientOptions();
  const [clientId, setClientId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [purpose, setPurpose] = useState('PURCHASE');
  const [status, setStatus] = useState('PAID');
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () =>
      api.post('/payments', {
        clientId: Number(clientId),
        amount: Number(amount),
        method,
        purpose,
        status,
      }),
    onSuccess: () => {
      toast.success(t('Платёж зарегистрирован'));
      onDone();
    },
    onError: (e) => setError(errorText(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!clientId) return setError(t('Выберите клиента'));
    if (!amount.trim() || Number.isNaN(Number(amount)) || Number(amount) < 0)
      return setError(t('Введите сумму не меньше 0'));
    setError(null);
    save.mutate();
  };
  return (
    <Modal title={t('Регистрация платежа')} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <Field label={t('Клиент')}>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">{t('Выберите...')}</option>
            {(clients.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Сумма, BYN')}>
          <input
            type="number"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <div className="form-row">
          <Field label={t('Способ')}>
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="CASH">{t('Наличные')}</option>
              <option value="TRANSFER">{t('Перевод')}</option>
            </select>
          </Field>
          <Field label={t('Назначение')}>
            <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              <option value="PURCHASE">{t('Покупка')}</option>
              <option value="RENEWAL">{t('Продление')}</option>
            </select>
          </Field>
        </div>
        <Field label={t('Статус')}>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="PAID">{t('Оплачен')}</option>
            <option value="PENDING">{t('Ожидает оплаты')}</option>
          </select>
        </Field>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {t('Отмена')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {t('Зарегистрировать')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminPaymentsPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [method, setMethod] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [refundFor, setRefundFor] = useState<Payment | null>(null);
  const q = useQuery({
    queryKey: ['payments', 'admin', status, method, page],
    queryFn: () =>
      api.get<Page<Payment>>('/payments', {
        status,
        method,
        sort: 'createdAt',
        order: 'desc',
        page,
        pageSize: 15,
      }),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['payments'] });
    qc.invalidateQueries({ queryKey: ['client'] });
  };
  const refund = useMutation({
    mutationFn: (p: Payment) => api.post('/payments/' + p.id + '/refund'),
    onSuccess: () => {
      toast.success(t('Возврат выполнен'));
      setRefundFor(null);
      refresh();
    },
    onError: (e) => {
      toast.error(errorText(e));
      setRefundFor(null);
    },
  });
  return (
    <>
      <PageHeader
        title={t('Платежи')}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            {t('Зарегистрировать платёж')}
          </button>
        }
      />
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
            {Object.entries(PAYMENT_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">{t('Способ')}</span>
          <select
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('Все')}</option>
            {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title={t('Платежей не найдено')} />}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(p) => p.id}
              columns={[
                { header: '№', render: (p) => p.id },
                { header: t('Дата'), render: (p) => fmtDateTime(p.createdAt) },
                {
                  header: t('Клиент'),
                  render: (p) => (
                    <Link to={'/admin/clients/' + p.clientId}>
                      {p.clientName ?? t('Клиент №{id}', { id: p.clientId })}
                    </Link>
                  ),
                },
                { header: t('Назначение'), render: (p) => t(PAYMENT_PURPOSE[p.purpose]) },
                { header: t('Способ'), render: (p) => t(PAYMENT_METHOD[p.method]) },
                { header: t('Сумма'), className: 'num', render: (p) => fmtMoney(p.amount) },
                {
                  header: t('Статус'),
                  render: (p) => <Badge status={p.status} label={t(PAYMENT_STATUS[p.status])} />,
                },
                {
                  header: t('Действия'),
                  render: (p) =>
                    p.status === 'PAID' ? (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setRefundFor(p)}
                      >
                        {t('Возврат')}
                      </button>
                    ) : (
                      '-'
                    ),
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
      {creating && (
        <ManualPaymentModal
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            refresh();
          }}
        />
      )}
      {refundFor && (
        <ConfirmModal
          title={t('Возврат платежа')}
          text={t(
            'Вернуть платёж №{id} на {sum} от {date}? Связанный абонемент будет отменён.',
            {
              id: refundFor.id,
              sum: fmtMoney(refundFor.amount),
              date: fmtDate(refundFor.createdAt),
            },
          )}
          confirmLabel={t('Выполнить возврат')}
          danger
          busy={refund.isPending}
          onConfirm={() => refund.mutate(refundFor)}
          onClose={() => setRefundFor(null)}
        />
      )}
    </>
  );
}
