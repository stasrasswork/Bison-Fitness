import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Booking, Page, Workout } from '../api/types';
import { fmtDateTime, fmtTime, plural, WORKOUT_STATUS } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { Badge, ConfirmModal } from './ui';
import { errorText } from './States';
import { useToast } from './Toast';

export function Seats({ workout }: { workout: Workout }) {
  const pct = workout.capacity > 0 ? Math.round((workout.booked / workout.capacity) * 100) : 0;
  return (
    <div className="seats" title={'Занято ' + workout.booked + ' из ' + workout.capacity}>
      <div className="seats-bar" aria-hidden="true">
        <span style={{ width: pct + '%' }} />
      </div>
      <span className={workout.free === 0 ? 'seats-text seats-none' : 'seats-text'}>
        {workout.free === 0
          ? 'Мест нет'
          : 'Свободно ' +
            workout.free +
            ' ' +
            plural(workout.free, 'место', 'места', 'мест') +
            ' из ' +
            workout.capacity}
      </span>
    </div>
  );
}

export function useMyActiveBookings(enabled: boolean) {
  return useQuery({
    queryKey: ['bookings', 'my', 'booked'],
    enabled,
    queryFn: () => api.get<Page<Booking>>('/bookings/my', { status: 'BOOKED', pageSize: 100 }),
  });
}

export function WorkoutAction({ workout, bookings }: { workout: Workout; bookings: Booking[] }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [confirm, setConfirm] = useState<Booking | null>(null);
  const mine = bookings.find((b) => b.workoutId === workout.id && b.status === 'BOOKED');
  const started = new Date(workout.startTime).getTime() <= Date.now();

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['workouts'] });
    qc.invalidateQueries({ queryKey: ['workout', workout.id] });
    qc.invalidateQueries({ queryKey: ['bookings'] });
    qc.invalidateQueries({ queryKey: ['my-memberships'] });
  };

  const book = useMutation({
    mutationFn: () => api.post<Booking>('/bookings', { workoutId: workout.id }),
    onSuccess: () => {
      toast.success(
        'Вы записаны на занятие «' + workout.type.name + '» ' + fmtDateTime(workout.startTime),
      );
      refresh();
    },
    onError: (e) => {
      toast.error(errorText(e));
      refresh();
    },
  });
  const cancel = useMutation({
    mutationFn: (id: number) => api.post<Booking>('/bookings/' + id + '/cancel'),
    onSuccess: () => {
      toast.success('Запись отменена, посещение возвращено в абонемент');
      setConfirm(null);
      refresh();
    },
    onError: (e) => {
      toast.error(errorText(e));
      setConfirm(null);
    },
  });

  if (!user) {
    return (
      <Link
        className="btn btn-secondary btn-sm"
        to="/login"
        state={{ from: '/workouts/' + workout.id }}
      >
        Войти для записи
      </Link>
    );
  }
  if (user.role !== 'CLIENT') return null;
  if (workout.status !== 'SCHEDULED') return null;
  if (mine) {
    return (
      <>
        <Badge label="Вы записаны" tone="ok" />
        {!started && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setConfirm(mine)}
          >
            Отменить запись
          </button>
        )}
        {confirm && (
          <ConfirmModal
            title="Отмена записи"
            text={
              'Отменить запись на «' +
              workout.type.name +
              '» ' +
              fmtDateTime(workout.startTime) +
              '? Отмена возможна не позднее чем за 2 часа до начала.'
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
  if (started) return null;
  return (
    <button
      type="button"
      className="btn btn-primary btn-sm"
      disabled={workout.free === 0 || book.isPending}
      onClick={() => book.mutate()}
    >
      {book.isPending ? 'Записываем...' : workout.free === 0 ? 'Мест нет' : 'Записаться'}
    </button>
  );
}

export function WorkoutStatusBadge({ status }: { status: string }) {
  if (status === 'SCHEDULED') return null;
  return <Badge status={status} label={WORKOUT_STATUS[status]} />;
}

export function timeRange(w: Workout): string {
  return fmtTime(w.startTime) + ' - ' + fmtTime(w.endTime);
}
