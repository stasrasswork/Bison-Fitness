import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Room, Trainer, Workout, WorkoutType } from '../api/types';
import { addDaysIso, fmtDate, fmtDayLong, isoDay, mondayOf, todayIso } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { Empty, QueryState } from '../components/States';
import { PageHeader } from '../components/ui';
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
        title="Расписание тренировок"
        subtitle="Выберите занятие и запишитесь онлайн. Свободные места обновляются в реальном времени."
      />
      <section className="filters" aria-label="Фильтры расписания">
        <div className="filter-group">
          <label>
            <span className="field-label">Период</span>
            <select value={mode} onChange={(e) => setMode(e.target.value as 'week' | 'day')}>
              <option value="week">Неделя</option>
              <option value="day">День</option>
            </select>
          </label>
          <label>
            <span className="field-label">Дата</span>
            <input
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
          </label>
        </div>
        <label>
          <span className="field-label">Тип тренировки</span>
          <select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">Все типы</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Тренер</span>
          <select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
            <option value="">Все тренеры</option>
            {trainers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.fullName}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">Зал</span>
          <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">Все залы</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={onlyFree}
            onChange={(e) => setOnlyFree(e.target.checked)}
          />
          <span>Только со свободными местами</span>
        </label>
      </section>

      <div className="period-nav">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(addDaysIso(date, -step))}
        >
          Назад
        </button>
        <strong>{periodLabel}</strong>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(todayIso())}
        >
          Сегодня
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(addDaysIso(date, step))}
        >
          Вперёд
        </button>
      </div>

      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Empty title="Занятий не найдено">Измените фильтры или выберите другую неделю.</Empty>
        }
      >
        {() => (
          <div className="day-groups">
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
