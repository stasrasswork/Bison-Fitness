import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Booking, Page, Workout } from '../api/types';
import { fmtDateTime, fmtTime, WORKOUT_STATUS } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import { Badge, ConfirmModal } from './ui';
import { errorText } from './States';
import { useToast } from './Toast';

export function Seats({ workout }: { workout: Workout }) {
  const { t, plural } = useI18n();
  const pct = workout.capacity > 0 ? Math.round((workout.booked / workout.capacity) * 100) : 0;
  const seatWord = plural(workout.free, t('место'), t('места'), t('мест'));
  return (
    <div
      className="seats"
      title={t('Занято {booked} из {capacity}', {
        booked: workout.booked,
        capacity: workout.capacity,
      })}
    >
      <div className="seats-bar" aria-hidden="true">
        <span style={{ width: pct + '%' }} />
      </div>
      <span className={workout.free === 0 ? 'seats-text seats-none' : 'seats-text'}>
        {workout.free === 0
          ? t('Мест нет')
          : t('Свободно {free} {word} из {capacity}', {
              free: workout.free,
              word: seatWord,
              capacity: workout.capacity,
            })}
      </span>
    </div>
  );
}

export function useMyActiveBookings(enabled: boolean) {
  return useQuery({
    queryKey: ['bookings', 'my', 'booked'],
    enabled,
    // Only today and later: past bookings would push upcoming ones out of the first page.
    queryFn: () => {
      const dayStart = new Date();
      dayStart.setHours(0, 0, 0, 0);
      return api.get<Page<Booking>>('/bookings/my', {
        status: 'BOOKED',
        from: dayStart.toISOString(),
        pageSize: 100,
      });
    },
  });
}

function findOverlapping(workout: Workout, bookings: Booking[]): Booking | undefined {
  const start = new Date(workout.startTime).getTime();
  const end = new Date(workout.endTime).getTime();
  return bookings.find(
    (b) =>
      b.status === 'BOOKED' &&
      b.workoutId !== workout.id &&
      b.workout.status !== 'CANCELLED' &&
      new Date(b.workout.startTime).getTime() < end &&
      new Date(b.workout.endTime).getTime() > start,
  );
}

export function WorkoutAction({ workout, bookings }: { workout: Workout; bookings: Booking[] }) {
  const { user } = useAuth();
  const { t } = useI18n();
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
        t('Вы записаны на занятие «{type}» {date}', {
          type: workout.type.name,
          date: fmtDateTime(workout.startTime),
        }),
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
      toast.success(t('Запись отменена, посещение возвращено в абонемент'));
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
        {t('Войти для записи')}
      </Link>
    );
  }
  if (user.role !== 'CLIENT' || workout.status !== 'SCHEDULED') return null;
  if (mine) {
    return (
      <>
        <Badge label={t('Вы записаны')} tone="ok" />
        {!started && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setConfirm(mine)}
          >
            {t('Отменить запись')}
          </button>
        )}
        {confirm && (
          <ConfirmModal
            title={t('Отмена записи')}
            text={t('Отменить запись на «{type}» {date}? Отмена возможна не позднее чем за 2 часа до начала.', {
              type: workout.type.name,
              date: fmtDateTime(workout.startTime),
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
  if (started) return null;
  const overlapping = findOverlapping(workout, bookings);
  if (overlapping) {
    return (
      <button
        type="button"
        className="btn btn-secondary btn-sm btn-book"
        disabled
        title={t('У вас уже есть запись на «{type}» {date}', {
          type: overlapping.workout.type.name,
          date: fmtDateTime(overlapping.workout.startTime),
        })}
      >
        {t('Время занято')}
      </button>
    );
  }
  return (
    <button
      type="button"
      className="btn btn-primary btn-sm btn-book"
      disabled={workout.free === 0 || book.isPending}
      aria-busy={book.isPending}
      onClick={() => book.mutate()}
    >
      {book.isPending ? t('Записываем...') : workout.free === 0 ? t('Мест нет') : t('Записаться')}
    </button>
  );
}

export function WorkoutStatusBadge({ status }: { status: string }) {
  const { t } = useI18n();
  if (status === 'SCHEDULED') return null;
  return <Badge status={status} label={t(WORKOUT_STATUS[status] ?? '')} />;
}

export function timeRange(w: Workout): string {
  return fmtTime(w.startTime) + ' - ' + fmtTime(w.endTime);
}
