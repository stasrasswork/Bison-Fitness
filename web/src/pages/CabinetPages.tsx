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
  VISIT_STATUS,
} from '../api/format';
import { useI18n } from '../i18n';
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
  const { t } = useI18n();
  const [days, setDays] = useState('7');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const n = Number(days);
    if (!Number.isInteger(n) || n < 1) {
      setError(t('Введите целое число дней, не меньше 1'));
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
    <Modal title={t('Заморозка абонемента «{name}»', { name: cm.name })} onClose={onClose}>
      <p className="muted">
        {t(
          'Заморозка начинается сегодня. Дата окончания абонемента сдвигается на количество дней заморозки. Правила клуба: одна заморозка не дольше 30 дней, не более 2 заморозок в год. На время заморозки записи на занятия отменяются.',
        )}
      </p>
      <form className="form" onSubmit={submit} noValidate>
        <Field label={t('Количество дней')} hint={t('От 1 до 30')}>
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
            {t('Отмена')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {t('Заморозить')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function FreezeHistory({ cmId }: { cmId: number }) {
  const { t, plural } = useI18n();
  const q = useQuery({
    queryKey: ['freezes', cmId],
    queryFn: () => api.get<Freeze[]>('/client-memberships/' + cmId + '/freezes'),
  });
  return (
    <QueryState
      q={q}
      isEmpty={(d) => d.length === 0}
      empty={<p className="muted small">{t('Заморозок не было.')}</p>}
    >
      {(list) => (
        <ul className="plain-list small">
          {list.map((f) => (
            <li key={f.id}>
              {fmtDate(f.startDate)} - {fmtDate(f.endDate)} ({f.days}{' '}
              {t(plural(f.days, 'день', 'дня', 'дней'))}): {t(FREEZE_STATUS[f.status])}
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
  const { t } = useI18n();
  const [showFreezes, setShowFreezes] = useState(false);
  const pct = cm.visitsTotal
    ? Math.min(100, Math.round(((cm.visitsUsed + cm.activeBookings) / cm.visitsTotal) * 100))
    : 0;
  return (
    <article className="card cm">
      <div className="cm-head">
        <h2>{cm.name}</h2>
        <Badge status={cm.status} label={t(MEMBERSHIP_STATUS[cm.status])} />
      </div>
      <dl className="facts">
        <div>
          <dt>{t('Период')}</dt>
          <dd>
            {fmtDate(cm.startDate)} - {fmtDate(cm.endDate)}
          </dd>
        </div>
        <div>
          <dt>{t('Посещения')}</dt>
          <dd>
            {cm.visitsTotal === null ? (
              t('Безлимит')
            ) : (
              <>
                {t('Осталось {left} из {total}', {
                  left: cm.visitsLeft ?? '',
                  total: cm.visitsTotal,
                })}
                <span className="progress" aria-hidden="true">
                  <span style={{ width: pct + '%' }} />
                </span>
                <span className="muted small">
                  {t('использовано {used}, зарезервировано записями {booked}', {
                    used: cm.visitsUsed,
                    booked: cm.activeBookings,
                  })}
                </span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>{t('Услуги')}</dt>
          <dd>{cm.services.map((s) => s.name).join(', ') || '-'}</dd>
        </div>
        {cm.activeFreeze && (
          <div>
            <dt>{t('Заморозка')}</dt>
            <dd>
              {fmtDate(cm.activeFreeze.startDate)} - {fmtDate(cm.activeFreeze.endDate)} (
              {cm.activeFreeze.days} {t('дн.')})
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
          {showFreezes ? t('Скрыть историю заморозок') : t('История заморозок')}
        </button>
      </div>
      {showFreezes && <FreezeHistory cmId={cm.id} />}
    </article>
  );
}

export function MyMembershipsPage() {
  const { t } = useI18n();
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
      toast.success(t('Абонемент разморожен, неиспользованные дни возвращены'));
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
        title={t('Мои абонементы')}
        actions={
          <Link className="btn btn-primary" to="/memberships">
            {t('Купить абонемент')}
          </Link>
        }
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.length === 0}
        empty={
          <Empty title={t('У вас пока нет абонементов')}>
            {t('Выберите подходящий в')} <Link to="/memberships">{t('каталоге')}</Link>.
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
                        {t('Заморозить')}
                      </button>
                    )}
                    {cm.status === 'FROZEN' && cm.activeFreeze && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setUnfreezeFor(cm)}
                      >
                        {t('Разморозить')}
                      </button>
                    )}
                    {cm.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setRenewFor(cm)}
                      >
                        {t('Продлить')}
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
            toast.success(t('Абонемент заморожен'));
            setFreezeFor(null);
            invalidateMine(qc);
          }}
        />
      )}
      {unfreezeFor?.activeFreeze && (
        <ConfirmModal
          title={t('Разморозка')}
          text={t(
            'Разморозить абонемент «{name}»? Неиспользованные дни заморозки вернутся в срок действия.',
            { name: unfreezeFor.name },
          )}
          confirmLabel={t('Разморозить')}
          busy={unfreeze.isPending}
          onConfirm={() => unfreeze.mutate(unfreezeFor.activeFreeze!)}
          onClose={() => setUnfreezeFor(null)}
        />
      )}
      {renewFor && (
        <PaymentModal
          title={t('Продление абонемента')}
          description={t(
            '«{name}». Новый период начнётся после окончания текущего. {visits}',
            { name: renewFor.name, visits: visitsLabel(renewFor) },
          )}
          amount={renewFor.price}
          onClose={() => setRenewFor(null)}
          onPay={async (simulate) => {
            await api.post('/my/memberships/' + renewFor.id + '/renew', { payment: { simulate } });
            toast.success(t('Абонемент продлён'));
            setRenewFor(null);
            invalidateMine(qc);
          }}
        />
      )}
    </>
  );
}

export function MyBookingsPage() {
  const { t } = useI18n();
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
      toast.success(t('Запись отменена'));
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
        title={t('Мои записи')}
        subtitle={t('Отмена возможна не позднее чем за 2 часа до начала занятия.')}
        actions={
          <Link className="btn btn-primary" to="/workouts">
            {t('Записаться на занятие')}
          </Link>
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
            <option value="BOOKED">{t('Активные')}</option>
            <option value="CANCELLED">{t('Отменённые')}</option>
            <option value="">{t('Все')}</option>
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Empty title={t('Записей нет')}>
            {t('Выберите занятие в')} <Link to="/workouts">{t('расписании')}</Link>.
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
                  header: t('Занятие'),
                  render: (b) => <Link to={'/workouts/' + b.workoutId}>{b.workout.type.name}</Link>,
                },
                {
                  header: t('Дата и время'),
                  render: (b) => fmtDate(b.workout.startTime) + ', ' + timeRange(b.workout),
                },
                { header: t('Тренер'), render: (b) => b.workout.trainer.fullName },
                { header: t('Зал'), render: (b) => b.workout.room.name },
                {
                  header: t('Статус'),
                  render: (b) => <Badge status={b.status} label={t(BOOKING_STATUS[b.status])} />,
                },
                {
                  header: t('Действие'),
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
                        {t('Отменить')}
                      </button>
                    ) : (
                      <span className="muted small">{t('Отмена уже невозможна')}</span>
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
          title={t('Отмена записи')}
          text={t('Отменить запись на «{name}» {date}?', {
            name: confirm.workout.type.name,
            date: fmtDateTime(confirm.workout.startTime),
          })}
          confirmLabel={t('Отменить запись')}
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
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ['visits', 'my', page],
    queryFn: () => api.get<Page<Visit>>('/visits/my', { page, pageSize: 10 }),
  });
  return (
    <>
      <PageHeader title={t('История посещений')} />
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Empty title={t('Посещений пока нет')}>
            {t('Отметки появятся после занятий.')}
          </Empty>
        }
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(v) => v.id}
              columns={[
                {
                  header: t('Дата'),
                  render: (v) => fmtDateTime(v.workout?.startTime ?? v.visitedAt),
                },
                { header: t('Занятие'), render: (v) => v.workout?.type.name ?? '-' },
                { header: t('Тренер'), render: (v) => v.workout?.trainer.fullName ?? '-' },
                { header: t('Зал'), render: (v) => v.workout?.room.name ?? '-' },
                {
                  header: t('Статус'),
                  render: (v) => <Badge status={v.status} label={t(VISIT_STATUS[v.status])} />,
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
  const { t } = useI18n();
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
    toast.success(t('Платёж оплачен'));
    invalidateMine(qc);
  };

  return (
    <>
      <PageHeader title={t('История платежей')} />
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title={t('Платежей пока нет')} />}
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(p) => p.id}
              columns={[
                { header: t('Дата'), render: (p) => fmtDateTime(p.createdAt) },
                { header: t('Назначение'), render: (p) => t(PAYMENT_PURPOSE[p.purpose]) },
                { header: t('Способ'), render: (p) => t(PAYMENT_METHOD[p.method]) },
                { header: t('Сумма'), className: 'num', render: (p) => fmtMoney(p.amount) },
                {
                  header: t('Статус'),
                  render: (p) => <Badge status={p.status} label={t(PAYMENT_STATUS[p.status])} />,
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
                        {t('Оплатить')}
                      </button>
                    ) : p.status === 'FAILED' ? (
                      <Link className="btn btn-secondary btn-sm" to="/memberships">
                        {t('Оформить заново')}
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
          title={t('Оплата платежа')}
          description={t('{purpose}: ожидает оплаты', {
            purpose: t(PAYMENT_PURPOSE[paying.purpose]),
          })}
          amount={paying.amount}
          onPay={(simulate) => payNow(paying, simulate)}
          onClose={() => setPaying(null)}
        />
      )}
    </>
  );
}
