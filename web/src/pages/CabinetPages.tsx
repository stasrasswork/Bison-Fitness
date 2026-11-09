import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Booking, ClientMembership, Freeze, Page, Payment, Visit } from '../api/types';
import {
  BOOKING_STATUS,
  FREEZE_STATUS,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  MEMBERSHIP_STATUS,
  PAYMENT_METHOD,
  PAYMENT_PURPOSE,
  PAYMENT_STATUS,
  plural,
  VISIT_STATUS,
} from '../api/format';
import { Empty, errorText, QueryState } from '../components/States';
import { Badge, ConfirmModal, Field, Modal, PageHeader, Pagination } from '../components/ui';
import { DataTable } from '../components/DataTable';
import { PaymentModal } from '../components/PaymentModal';
import { useToast } from '../components/Toast';
import { timeRange } from '../components/WorkoutParts';
import { visitsLabel } from './MembershipsCatalogPage';

function invalidateMine(qc: ReturnType<typeof useQueryClient>) {
  for (const k of ['my-memberships', 'bookings', 'payments', 'workouts', 'freezes'])
    qc.invalidateQueries({ queryKey: [k] });
}

export function FreezeForm({
  cm,
  onDone,
  onClose,
  create,
}: {
  cm: ClientMembership;
  onDone: () => void;
  onClose: () => void;
  create: (days: number) => Promise<unknown>;
}) {
  const [days, setDays] = useState('7');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1) {
      setError('Введите целое число дней, не меньше 1');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await create(n);
      onDone();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={'Заморозка абонемента «' + cm.name + '»'} onClose={onClose}>
      <p className="muted">
        Заморозка начинается сегодня. Дата окончания абонемента сдвигается на количество дней
        заморозки. Правила клуба: одна заморозка не дольше 30 дней, не более 2 заморозок в год. На
        время заморозки записи на занятия отменяются.
      </p>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Количество дней" hint="От 1 до 30">
          <input
            type="number"
            min={1}
            max={30}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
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
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Заморозить
          </button>
        </div>
      </form>
    </Modal>
  );
}

function FreezeHistory({ cmId }: { cmId: number }) {
  const q = useQuery({
    queryKey: ['freezes', cmId],
    queryFn: () => api.get<Freeze[]>('/client-memberships/' + cmId + '/freezes'),
  });
  return (
    <QueryState
      q={q}
      isEmpty={(d) => d.length === 0}
      empty={<p className="muted small">Заморозок не было.</p>}
    >
      {(list) => (
        <ul className="plain-list small">
          {list.map((f) => (
            <li key={f.id}>
              {fmtDate(f.startDate)} - {fmtDate(f.endDate)} ({f.days}{' '}
              {plural(f.days, 'день', 'дня', 'дней')}): {FREEZE_STATUS[f.status]}
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  );
}

export function MembershipCard({
  cm,
  actions,
}: {
  cm: ClientMembership;
  actions?: React.ReactNode;
}) {
  const [showFreezes, setShowFreezes] = useState(false);
  const pct = cm.visitsTotal
    ? Math.min(100, Math.round(((cm.visitsUsed + cm.activeBookings) / cm.visitsTotal) * 100))
    : 0;
  return (
    <article className="card cm">
      <div className="cm-head">
        <h2>{cm.name}</h2>
        <Badge status={cm.status} label={MEMBERSHIP_STATUS[cm.status]} />
      </div>
      <dl className="facts">
        <div>
          <dt>Период</dt>
          <dd>
            {fmtDate(cm.startDate)} - {fmtDate(cm.endDate)}
          </dd>
        </div>
        <div>
          <dt>Посещения</dt>
          <dd>
            {cm.visitsTotal === null ? (
              'Безлимит'
            ) : (
              <>
                Осталось {cm.visitsLeft} из {cm.visitsTotal}
                <span className="progress" aria-hidden="true">
                  <span style={{ width: pct + '%' }} />
                </span>
                <span className="muted small">
                  использовано {cm.visitsUsed}, зарезервировано записями {cm.activeBookings}
                </span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>Услуги</dt>
          <dd>{cm.services.map((s) => s.name).join(', ') || '-'}</dd>
        </div>
        {cm.activeFreeze && (
          <div>
            <dt>Заморозка</dt>
            <dd>
              {fmtDate(cm.activeFreeze.startDate)} - {fmtDate(cm.activeFreeze.endDate)} (
              {cm.activeFreeze.days} дн.)
            </dd>
          </div>
        )}
      </dl>
      <div className="card-actions">
        {actions}
        <button
          type="button"
          className="btn btn-link btn-sm"
          aria-expanded={showFreezes}
          onClick={() => setShowFreezes((v) => !v)}
        >
          {showFreezes ? 'Скрыть историю заморозок' : 'История заморозок'}
        </button>
      </div>
      {showFreezes && <FreezeHistory cmId={cm.id} />}
    </article>
  );
}

export function MyMembershipsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: ['my-memberships'],
    queryFn: () => api.get<ClientMembership[]>('/my/memberships'),
  });
  const [freezeFor, setFreezeFor] = useState<ClientMembership | null>(null);
  const [renewFor, setRenewFor] = useState<ClientMembership | null>(null);
  const [unfreezeFor, setUnfreezeFor] = useState<ClientMembership | null>(null);

  const unfreeze = useMutation({
    mutationFn: (f: Freeze) => api.post('/freezes/' + f.id + '/cancel'),
    onSuccess: () => {
      toast.success('Абонемент разморожен, неиспользованные дни возвращены');
      setUnfreezeFor(null);
      invalidateMine(qc);
    },
    onError: (e) => {
      toast.error(errorText(e));
      setUnfreezeFor(null);
    },
  });

  return (
    <>
      <PageHeader
        title="Мои абонементы"
        actions={
          <Link className="btn btn-primary" to="/memberships">
            Купить абонемент
          </Link>
        }
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.length === 0}
        empty={
          <Empty title="У вас пока нет абонементов">
            Выберите подходящий в <Link to="/memberships">каталоге</Link>.
          </Empty>
        }
      >
        {(list) => (
          <div className="grid grid-2">
            {list.map((cm) => (
              <MembershipCard
                key={cm.id}
                cm={cm}
                actions={
                  <>
                    {cm.status === 'ACTIVE' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setFreezeFor(cm)}
                      >
                        Заморозить
                      </button>
                    )}
                    {cm.status === 'FROZEN' && cm.activeFreeze && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setUnfreezeFor(cm)}
                      >
                        Разморозить
                      </button>
                    )}
                    {cm.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setRenewFor(cm)}
                      >
                        Продлить
                      </button>
                    )}
                  </>
                }
              />
            ))}
          </div>
        )}
      </QueryState>

      {freezeFor && (
        <FreezeForm
          cm={freezeFor}
          onClose={() => setFreezeFor(null)}
          create={(days) => api.post('/client-memberships/' + freezeFor.id + '/freezes', { days })}
          onDone={() => {
            toast.success('Абонемент заморожен');
            setFreezeFor(null);
            invalidateMine(qc);
          }}
        />
      )}
      {unfreezeFor?.activeFreeze && (
        <ConfirmModal
          title="Разморозка"
          text={
            'Разморозить абонемент «' +
            unfreezeFor.name +
            '»? Неиспользованные дни заморозки вернутся в срок действия.'
          }
          confirmLabel="Разморозить"
          busy={unfreeze.isPending}
          onConfirm={() => unfreeze.mutate(unfreezeFor.activeFreeze!)}
          onClose={() => setUnfreezeFor(null)}
        />
      )}
      {renewFor && (
        <PaymentModal
          title="Продление абонемента"
          description={
            '«' +
            renewFor.name +
            '». Новый период начнётся после окончания текущего. ' +
            visitsLabel(renewFor)
          }
          amount={renewFor.price}
          onClose={() => setRenewFor(null)}
          onPay={async (simulate) => {
            await api.post('/my/memberships/' + renewFor.id + '/renew', { payment: { simulate } });
            toast.success('Абонемент продлён');
            setRenewFor(null);
            invalidateMine(qc);
          }}
        />
      )}
    </>
  );
}

export function MyBookingsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [status, setStatus] = useState('BOOKED');
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<Booking | null>(null);
  const q = useQuery({
    queryKey: ['bookings', 'my', status, page],
    queryFn: () =>
      api.get<Page<Booking>>('/bookings/my', { status: status || undefined, page, pageSize: 10 }),
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api.post('/bookings/' + id + '/cancel'),
    onSuccess: () => {
      toast.success('Запись отменена');
      setConfirm(null);
      invalidateMine(qc);
    },
    onError: (e) => {
      toast.error(errorText(e));
      setConfirm(null);
    },
  });
  return (
    <>
      <PageHeader
        title="Мои записи"
        subtitle="Отмена возможна не позднее чем за 2 часа до начала занятия."
        actions={
          <Link className="btn btn-primary" to="/workouts">
            Записаться на занятие
          </Link>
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
            <option value="BOOKED">Активные</option>
            <option value="CANCELLED">Отменённые</option>
            <option value="">Все</option>
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Empty title="Записей нет">
            Выберите занятие в <Link to="/workouts">расписании</Link>.
          </Empty>
        }
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(b) => b.id}
              columns={[
                {
                  header: 'Занятие',
                  render: (b) => <Link to={'/workouts/' + b.workoutId}>{b.workout.type.name}</Link>,
                },
                {
                  header: 'Дата и время',
                  render: (b) => fmtDate(b.workout.startTime) + ', ' + timeRange(b.workout),
                },
                { header: 'Тренер', render: (b) => b.workout.trainer.fullName },
                { header: 'Зал', render: (b) => b.workout.room.name },
                {
                  header: 'Статус',
                  render: (b) => <Badge status={b.status} label={BOOKING_STATUS[b.status]} />,
                },
                {
                  header: 'Действие',
                  render: (b) =>
                    b.status !== 'BOOKED' ? (
                      '-'
                    ) : b.cancellableUntil &&
                      new Date(b.cancellableUntil).getTime() > Date.now() ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setConfirm(b)}
                      >
                        Отменить
                      </button>
                    ) : (
                      <span className="muted small">Отмена уже невозможна</span>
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
      {confirm && (
        <ConfirmModal
          title="Отмена записи"
          text={
            'Отменить запись на «' +
            confirm.workout.type.name +
            '» ' +
            fmtDateTime(confirm.workout.startTime) +
            '?'
          }
          confirmLabel="Отменить запись"
          danger
          busy={cancel.isPending}
          onConfirm={() => cancel.mutate(confirm.id)}
          onClose={() => setConfirm(null)}
        />
      )}
    </>
  );
}

export function MyVisitsPage() {
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['visits', 'my', page],
    queryFn: () => api.get<Page<Visit>>('/visits/my', { page, pageSize: 10 }),
  });
  return (
    <>
      <PageHeader title="История посещений" />
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title="Посещений пока нет">Отметки появятся после занятий.</Empty>}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(v) => v.id}
              columns={[
                { header: 'Дата', render: (v) => fmtDateTime(v.workout?.startTime ?? v.visitedAt) },
                { header: 'Занятие', render: (v) => v.workout?.type.name ?? '-' },
                { header: 'Тренер', render: (v) => v.workout?.trainer.fullName ?? '-' },
                { header: 'Зал', render: (v) => v.workout?.room.name ?? '-' },
                {
                  header: 'Статус',
                  render: (v) => <Badge status={v.status} label={VISIT_STATUS[v.status]} />,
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

export function MyPaymentsPage() {
  const [page, setPage] = useState(1);
  const [paying, setPaying] = useState<Payment | null>(null);
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: ['payments', 'my', page],
    queryFn: () => api.get<Page<Payment>>('/payments/my', { page, pageSize: 10 }),
  });

  const payNow = async (p: Payment, simulate: 'success' | 'fail') => {
    await api.post('/my/payments/' + p.id + '/pay', { payment: { simulate } });
    setPaying(null);
    toast.success('Платёж оплачен');
    invalidateMine(qc);
  };

  return (
    <>
      <PageHeader title="История платежей" />
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title="Платежей пока нет" />}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(p) => p.id}
              columns={[
                { header: 'Дата', render: (p) => fmtDateTime(p.createdAt) },
                { header: 'Назначение', render: (p) => PAYMENT_PURPOSE[p.purpose] },
                { header: 'Способ', render: (p) => PAYMENT_METHOD[p.method] },
                { header: 'Сумма', className: 'num', render: (p) => fmtMoney(p.amount) },
                {
                  header: 'Статус',
                  render: (p) => <Badge status={p.status} label={PAYMENT_STATUS[p.status]} />,
                },
                {
                  header: '',
                  render: (p) =>
                    p.status === 'PENDING' ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setPaying(p)}
                      >
                        Оплатить
                      </button>
                    ) : p.status === 'FAILED' ? (
                      <Link className="btn btn-secondary btn-sm" to="/memberships">
                        Оформить заново
                      </Link>
                    ) : null,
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
      {paying && (
        <PaymentModal
          title="Оплата платежа"
          description={PAYMENT_PURPOSE[paying.purpose] + ': ожидает оплаты'}
          amount={paying.amount}
          onPay={(simulate) => payNow(paying, simulate)}
          onClose={() => setPaying(null)}
        />
      )}
    </>
  );
}
