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
      toast.success('Запись отменена');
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
        title="Записи на занятия"
        subtitle="Чтобы записать клиента или отметить посещение, откройте занятие в редакторе расписания (кнопка «Записи»)."
        actions={
          <Link className="btn btn-primary" to="/admin/schedule">
            Перейти к расписанию
          </Link>
        }
      />
      <section className="filters">
        <label>
          <span className="field-label">Клиент</span>
          <select
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Все клиенты</option>
            {(clients.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Статус</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="BOOKED">Активные</option>
            <option value="CANCELLED">Отменённые</option>
            <option value="">Все</option>
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title="Записей не найдено" />}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(b) => b.id}
              columns={[
                {
                  header: 'Клиент',
                  render: (b) => (
                    <Link to={'/admin/clients/' + b.clientId}>
                      {b.clientName ?? 'Клиент №' + b.clientId}
                    </Link>
                  ),
                },
                {
                  header: 'Занятие',
                  render: (b) => (
                    <Link to={'/admin/workouts/' + b.workoutId}>{b.workout.type.name}</Link>
                  ),
                },
                {
                  header: 'Дата',
                  render: (b) => fmtDate(b.workout.startTime) + ', ' + timeRange(b.workout),
                },
                {
                  header: 'Статус',
                  render: (b) => <Badge status={b.status} label={BOOKING_STATUS[b.status]} />,
                },
                {
                  header: 'Действия',
                  render: (b) =>
                    b.status === 'BOOKED' ? (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setCancelFor(b)}
                      >
                        Отменить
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
          title="Отмена записи"
          text={
            'Отменить запись клиента ' +
            (cancelFor.clientName ?? '') +
            ' на «' +
            cancelFor.workout.type.name +
            '»?'
          }
          confirmLabel="Отменить запись"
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
      toast.success('Платёж зарегистрирован');
      onDone();
    },
    onError: (e) => setError(errorText(e)),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!clientId) return setError('Выберите клиента');
    if (!amount.trim() || Number.isNaN(Number(amount)) || Number(amount) < 0)
      return setError('Введите сумму не меньше 0');
    setError(null);
    save.mutate();
  };
  return (
    <Modal title="Регистрация платежа" onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Клиент">
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Выберите...</option>
            {(clients.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Сумма, BYN">
          <input
            type="number"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>
        <div className="form-row">
          <Field label="Способ">
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="CASH">Наличные</option>
              <option value="TRANSFER">Перевод</option>
            </select>
          </Field>
          <Field label="Назначение">
            <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
              <option value="PURCHASE">Покупка</option>
              <option value="RENEWAL">Продление</option>
            </select>
          </Field>
        </div>
        <Field label="Статус">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="PAID">Оплачен</option>
            <option value="PENDING">Ожидает оплаты</option>
          </select>
        </Field>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            Зарегистрировать
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminPaymentsPage() {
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
      toast.success('Возврат выполнен');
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
        title="Платежи"
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setCreating(true)}>
            Зарегистрировать платёж
          </button>
        }
      />
      <section className="filters">
        <label>
          <span className="field-label">Статус</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Все</option>
            {Object.entries(PAYMENT_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Способ</span>
          <select
            value={method}
            onChange={(e) => {
              setMethod(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Все</option>
            {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title="Платежей не найдено" />}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(p) => p.id}
              columns={[
                { header: '№', render: (p) => p.id },
                { header: 'Дата', render: (p) => fmtDateTime(p.createdAt) },
                {
                  header: 'Клиент',
                  render: (p) => (
                    <Link to={'/admin/clients/' + p.clientId}>
                      {p.clientName ?? 'Клиент №' + p.clientId}
                    </Link>
                  ),
                },
                { header: 'Назначение', render: (p) => PAYMENT_PURPOSE[p.purpose] },
                { header: 'Способ', render: (p) => PAYMENT_METHOD[p.method] },
                { header: 'Сумма', className: 'num', render: (p) => fmtMoney(p.amount) },
                {
                  header: 'Статус',
                  render: (p) => <Badge status={p.status} label={PAYMENT_STATUS[p.status]} />,
                },
                {
                  header: 'Действия',
                  render: (p) =>
                    p.status === 'PAID' ? (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setRefundFor(p)}
                      >
                        Возврат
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
          title="Возврат платежа"
          text={
            'Вернуть платёж №' +
            refundFor.id +
            ' на ' +
            fmtMoney(refundFor.amount) +
            ' от ' +
            fmtDate(refundFor.createdAt) +
            '? Связанный абонемент будет отменён.'
          }
          confirmLabel="Выполнить возврат"
          danger
          busy={refund.isPending}
          onConfirm={() => refund.mutate(refundFor)}
          onClose={() => setRefundFor(null)}
        />
      )}
    </>
  );
}
