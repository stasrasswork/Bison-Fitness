import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Room, Trainer, Workout, WorkoutType } from '../api/types';
import { addDaysIso, fmtDate, fmtDayLong, isoDay, mondayOf, todayIso } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import { Empty, QueryState } from '../components/States';
import { FilterSelect, PageHeader } from '../components/ui';
import {
  Seats,
  timeRange,
  useMyActiveBookings,
  WorkoutAction,
  WorkoutStatusBadge,
} from '../components/WorkoutParts';

export function useCatalogLists() {
  const types = useQuery({
    queryKey: ['workout-types'],
    queryFn: () => api.get<WorkoutType[]>('/workout-types'),
    staleTime: 300_000,
  });
  const trainers = useQuery({
    queryKey: ['trainers'],
    queryFn: () => api.get<Trainer[]>('/trainers'),
    staleTime: 300_000,
  });
  const rooms = useQuery({
    queryKey: ['rooms'],
    queryFn: () => api.get<Room[]>('/rooms'),
    staleTime: 300_000,
  });
  return { types: types.data ?? [], trainers: trainers.data ?? [], rooms: rooms.data ?? [] };
}

export default function WorkoutsPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { types, trainers, rooms } = useCatalogLists();
  const [date, setDate] = useState(todayIso());
  const [mode, setMode] = useState<'week' | 'day'>('week');
  const [typeId, setTypeId] = useState('');
  const [trainerId, setTrainerId] = useState('');
  const [roomId, setRoomId] = useState('');
  const [onlyFree, setOnlyFree] = useState(false);

  const params = {
    [mode === 'week' ? 'week' : 'date']: date,
    typeId,
    trainerId,
    roomId,
    onlyFree: onlyFree ? 'true' : '',
  };
  const q = useQuery({
    queryKey: ['workouts', mode, date, typeId, trainerId, roomId, onlyFree],
    queryFn: () =>
      api.get<{ items: Workout[]; meta: { from: string; to: string } }>('/workouts', params),
    // Keep the current list on screen while the next period/filter loads.
    placeholderData: keepPreviousData,
  });
  const my = useMyActiveBookings(user?.role === 'CLIENT');
  const bookings = my.data?.items ?? [];

  const step = mode === 'week' ? 7 : 1;
  const weekStart = mondayOf(date);
  const periodLabel =
    mode === 'week'
      ? fmtDate(weekStart) + ' - ' + fmtDate(addDaysIso(weekStart, 6))
      : fmtDate(date);

  const groups = useMemo(() => {
    const map = new Map<string, Workout[]>();
    for (const w of q.data?.items ?? []) {
      const k = isoDay(w.startTime);
      map.set(k, [...(map.get(k) ?? []), w]);
    }
    return [...map.entries()];
  }, [q.data]);

  return (
    <>
      <PageHeader
        title={t('Расписание тренировок')}
        subtitle={t(
          'Выберите занятие и запишитесь онлайн. Свободные места обновляются в реальном времени.',
        )}
      />
      <section className="filters" aria-label={t('Фильтры расписания')}>
        <div className="filter-group">
          <label>
            <span className="field-label">{t('Период')}</span>
            <select value={mode} onChange={(e) => setMode(e.target.value as 'week' | 'day')}>
              <option value="week">{t('Неделя')}</option>
              <option value="day">{t('День')}</option>
            </select>
          </label>
          <label>
            <span className="field-label">{t('Дата')}</span>
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
          </label>
        </div>
        <FilterSelect
          label={t('Тип тренировки')}
          allLabel={t('Все типы')}
          value={typeId}
          onChange={setTypeId}
          options={types}
        />
        <FilterSelect
          label={t('Тренер')}
          allLabel={t('Все тренеры')}
          value={trainerId}
          onChange={setTrainerId}
          options={trainers.map((x) => ({ id: x.id, name: x.fullName }))}
        />
        <FilterSelect
          label={t('Зал')}
          allLabel={t('Все залы')}
          value={roomId}
          onChange={setRoomId}
          options={rooms}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={onlyFree}
            onChange={(e) => setOnlyFree(e.target.checked)}
          />
          <span>{t('Только со свободными местами')}</span>
        </label>
      </section>

      <div className="period-nav">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(addDaysIso(date, -step))}
        >
          {t('Назад')}
        </button>
        <strong>{periodLabel}</strong>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(todayIso())}
        >
          {t('Сегодня')}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(addDaysIso(date, step))}
        >
          {t('Вперёд')}
        </button>
      </div>

      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Empty title={t('Занятий не найдено')}>
            {t('Измените фильтры или выберите другую неделю.')}
          </Empty>
        }
      >
        {() => (
          <div className="day-groups" aria-busy={q.isPlaceholderData}>
            {groups.map(([day, list]) => (
              <section key={day} className="day-group">
                <h2 className="day-title">{fmtDayLong(list[0].startTime)}</h2>
                <ul className="workout-list">
                  {list.map((w) => (
                    <li
                      key={w.id}
                      className={'workout-card' + (w.status === 'CANCELLED' ? ' is-cancelled' : '')}
                    >
                      <div className="workout-time">{timeRange(w)}</div>
                      <div className="workout-main">
                        <Link className="workout-title" to={'/workouts/' + w.id}>
                          {w.type.name}
                        </Link>
                        <div className="muted small">
                          {w.trainer.fullName} · {w.room.name}
                        </div>
                      </div>
                      <div className="workout-seats">
                        {w.status === 'SCHEDULED' ? (
                          <Seats workout={w} />
                        ) : (
                          <WorkoutStatusBadge status={w.status} />
                        )}
                      </div>
                      <div className="workout-actions">
                        <WorkoutAction workout={w} bookings={bookings} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </QueryState>
    </>
  );
}
