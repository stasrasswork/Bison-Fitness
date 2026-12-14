import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Booking, ClientRow, Page, Roster, Workout } from '../api/types';
import {
  addDaysIso,
  BOOKING_STATUS,
  fmtDate,
  fmtDayLong,
  isoDay,
  todayIso,
  VISIT_STATUS,
  WORKOUT_STATUS,
} from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import { Empty, errorText, QueryState } from '../components/States';
import { Badge, ConfirmModal, Field, PageHeader, Pagination } from '../components/ui';
import { DataTable } from '../components/DataTable';
import { useToast } from '../components/Toast';
import { timeRange } from '../components/WorkoutParts';

export function TrainerSchedulePage() {
  const { t } = useI18n();
  const [from, setFrom] = useState(todayIso());
  const [days, setDays] = useState('14');
  const [page, setPage] = useState(1);
  const to = addDaysIso(from, Number(days));
  const q = useQuery({
    queryKey: ['trainer-workouts', from, days, page],
    queryFn: () =>
      api.get<Page<Workout>>('/trainer/workouts', {
        from: new Date(from + 'T00:00:00+03:00').toISOString(),
        to: new Date(to + 'T00:00:00+03:00').toISOString(),
        page,
        pageSize: 30,
      }),
  });
  return (
    <>
      <PageHeader
        title={t('Моё расписание')}
        subtitle={t('Откройте занятие, чтобы увидеть список записавшихся и отметить посещаемость.')}
      />
      <section className="filters">
        <label>
          <span className="field-label">{t('С даты')}</span>
          <input
            type="date"
            value={from}
            onChange={(e) => {
              if (e.target.value) {
                setFrom(e.target.value);
                setPage(1);
              }
            }}
          />
        </label>
        <label>
          <span className="field-label">{t('Период')}</span>
          <select
            value={days}
            onChange={(e) => {
              setDays(e.target.value);
              setPage(1);
            }}
          >
            <option value="7">{t('7 дней')}</option>
            <option value="14">{t('14 дней')}</option>
            <option value="30">{t('30 дней')}</option>
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title={t('Занятий в выбранный период нет')} />}
      >
        {(d) => {
          const groups = new Map<string, Workout[]>();
          for (const w of d.items)
            groups.set(isoDay(w.startTime), [...(groups.get(isoDay(w.startTime)) ?? []), w]);
          return (
            <>
              <div className="day-groups">
                {[...groups.values()].map((list) => (
                  <section key={list[0].id} className="day-group">
                    <h2 className="day-title">{fmtDayLong(list[0].startTime)}</h2>
                    <ul className="workout-list">
                      {list.map((w) => (
                        <li
                          key={w.id}
                          className={
                            'workout-card' + (w.status === 'CANCELLED' ? ' is-cancelled' : '')
                          }
                        >
                          <div className="workout-time">{timeRange(w)}</div>
                          <div className="workout-main">
                            <span className="workout-title">{w.type.name}</span>
                            <div className="muted small">{w.room.name}</div>
                          </div>
                          <div className="workout-seats">
                            <span>
                              {t('Записано: {booked} из {capacity}', {
                                booked: w.booked,
                                capacity: w.capacity,
                              })}
                            </span>{' '}
                            {w.status !== 'SCHEDULED' && (
                              <Badge status={w.status} label={t(WORKOUT_STATUS[w.status])} />
                            )}
                          </div>
                          <div className="workout-actions">
                            <Link
                              className="btn btn-primary btn-sm"
                              to={'/trainer/workouts/' + w.id}
                            >
                              {t('Список и посещаемость')}
                            </Link>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
              <Pagination
                page={d.meta.page}
                pageSize={d.meta.pageSize}
                total={d.meta.total}
                onPage={setPage}
              />
            </>
          );
        }}
      </QueryState>
    </>
  );
}

function AddBooking({ workoutId, onDone }: { workoutId: number; onDone: () => void }) {
  const { t } = useI18n();
  const toast = useToast();
  const [clientId, setClientId] = useState('');
  const clients = useQuery({
    queryKey: ['clients', 'all-for-select'],
    queryFn: () =>
      api.get<Page<ClientRow>>('/clients', {
        isActive: 'true',
        sort: 'fullName',
        order: 'asc',
        pageSize: 100,
      }),
  });
  const book = useMutation({
    mutationFn: () => api.post<Booking>('/bookings', { workoutId, clientId: Number(clientId) }),
    onSuccess: () => {
      toast.success(t('Клиент записан на занятие'));
      setClientId('');
      onDone();
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <section className="card">
      <h2>{t('Записать клиента на занятие')}</h2>
      <div className="inline-form">
        <Field label={t('Клиент')}>
          <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">{t('Выберите клиента')}</option>
            {(clients.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.fullName}
              </option>
            ))}
          </select>
        </Field>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!clientId || book.isPending}
          onClick={() => book.mutate()}
        >
          {t('Записать')}
        </button>
      </div>
    </section>
  );
}

export function RosterPage() {
  const { t } = useI18n();
  const { id } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const isAdmin = user?.role === 'ADMIN';
  const [cancelFor, setCancelFor] = useState<{ bookingId: number; name: string } | null>(null);
  const q = useQuery({
    queryKey: ['roster', id],
    queryFn: () => api.get<Roster>('/workouts/' + id + '/roster'),
    enabled: /^\d+$/.test(id ?? ''),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['roster', id] });
    qc.invalidateQueries({ queryKey: ['trainer-workouts'] });
    qc.invalidateQueries({ queryKey: ['workouts'] });
  };
  const mark = useMutation({
    mutationFn: (v: { clientId: number; status: 'ATTENDED' | 'MISSED' | null }) =>
      v.status
        ? api.put('/workouts/' + id + '/visits/' + v.clientId, { status: v.status })
        : api.del('/workouts/' + id + '/visits/' + v.clientId),
    onSuccess: refresh,
    onError: (e) => toast.error(errorText(e)),
  });
  const cancel = useMutation({
    mutationFn: (bookingId: number) => api.post('/bookings/' + bookingId + '/cancel'),
    onSuccess: () => {
      toast.success(t('Запись отменена'));
      setCancelFor(null);
      refresh();
    },
    onError: (e) => {
      toast.error(errorText(e));
      setCancelFor(null);
    },
  });

  const back = isAdmin ? '/admin/schedule' : '/trainer';
  return (
    <>
      <p>
        <Link to={back}>{t('← К расписанию')}</Link>
      </p>
      <QueryState q={q}>
        {(r) => {
          const started = new Date(r.workout.startTime).getTime() <= Date.now();
          const active = r.items.filter((i) => i.status === 'BOOKED');
          return (
            <>
              <PageHeader
                title={r.workout.type.name}
                subtitle={
                  fmtDate(r.workout.startTime) +
                  ', ' +
                  timeRange(r.workout) +
                  ' · ' +
                  r.workout.room.name +
                  ' · ' +
                  r.workout.trainer.fullName
                }
                actions={
                  <Badge status={r.workout.status} label={t(WORKOUT_STATUS[r.workout.status])} />
                }
              />
              {!started && (
                <div className="notice">
                  {t('Занятие ещё не началось: посещаемость можно отмечать после начала.')}
                </div>
              )}
              <section className="card">
                <h2>
                  {t('Записавшиеся ({active} из {capacity})', {
                    active: active.length,
                    capacity: r.workout.capacity,
                  })}
                </h2>
                {r.items.length === 0 ? (
                  <Empty title={t('На занятие никто не записан')} />
                ) : (
                  <DataTable
                    rows={r.items}
                    rowKey={(i) => i.bookingId}
                    columns={[
                      {
                        header: t('Клиент'),
                        render: (i) =>
                          isAdmin ? (
                            <Link to={'/admin/clients/' + i.clientId}>{i.clientName}</Link>
                          ) : (
                            i.clientName
                          ),
                      },
                      {
                        header: t('Запись'),
                        render: (i) => <Badge status={i.status} label={t(BOOKING_STATUS[i.status])} />,
                      },
                      {
                        header: t('Посещение'),
                        render: (i) =>
                          i.visit ? (
                            <Badge
                              status={i.visit.status}
                              label={t(VISIT_STATUS[i.visit.status])}
                            />
                          ) : (
                            <span className="muted">{t('Не отмечено')}</span>
                          ),
                      },
                      {
                        header: t('Действия'),
                        render: (i) =>
                          i.status !== 'BOOKED' ? (
                            '-'
                          ) : (
                            <div className="row-actions">
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={
                                  !started || mark.isPending || i.visit?.status === 'ATTENDED'
                                }
                                onClick={() =>
                                  mark.mutate({ clientId: i.clientId, status: 'ATTENDED' })
                                }
                              >
                                {t('Пришёл')}
                              </button>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                disabled={
                                  !started || mark.isPending || i.visit?.status === 'MISSED'
                                }
                                onClick={() =>
                                  mark.mutate({ clientId: i.clientId, status: 'MISSED' })
                                }
                              >
                                {t('Не пришёл')}
                              </button>
                              {i.visit && (
                                <button
                                  type="button"
                                  className="btn btn-link btn-sm"
                                  disabled={mark.isPending}
                                  onClick={() =>
                                    mark.mutate({ clientId: i.clientId, status: null })
                                  }
                                >
                                  {t('Снять отметку')}
                                </button>
                              )}
                              {isAdmin && !i.visit && (
                                <button
                                  type="button"
                                  className="btn btn-link btn-sm"
                                  onClick={() =>
                                    setCancelFor({ bookingId: i.bookingId, name: i.clientName })
                                  }
                                >
                                  {t('Отменить запись')}
                                </button>
                              )}
                            </div>
                          ),
                      },
                    ]}
                  />
                )}
              </section>
              {isAdmin && r.workout.status === 'SCHEDULED' && !started && (
                <AddBooking workoutId={r.workout.id} onDone={refresh} />
              )}
            </>
          );
        }}
      </QueryState>
      {cancelFor && (
        <ConfirmModal
          title={t('Отмена записи')}
          text={t(
            'Отменить запись клиента {name}? Посещение вернётся в абонемент.',
            { name: cancelFor.name },
          )}
          confirmLabel={t('Отменить запись')}
          danger
          busy={cancel.isPending}
          onConfirm={() => cancel.mutate(cancelFor.bookingId)}
          onClose={() => setCancelFor(null)}
        />
      )}
    </>
  );
}
