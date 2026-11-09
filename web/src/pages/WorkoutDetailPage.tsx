import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Workout, WorkoutType } from '../api/types';
import { fmtDayLong } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { QueryState } from '../components/States';
import { Badge } from '../components/ui';
import { Seats, timeRange, useMyActiveBookings, WorkoutAction } from '../components/WorkoutParts';

export default function WorkoutDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ['workout', Number(id)],
    queryFn: () => api.get<Workout>('/workouts/' + id),
    enabled: /^\d+$/.test(id ?? ''),
  });
  const typeQ = useQuery({
    queryKey: ['workout-type', q.data?.type.id],
    enabled: !!q.data,
    queryFn: () => api.get<WorkoutType>('/workout-types/' + q.data!.type.id),
  });
  const my = useMyActiveBookings(user?.role === 'CLIENT');

  if (!/^\d+$/.test(id ?? ''))
    return (
      <QueryState
        q={{
          isLoading: false,
          isError: true,
          error: new Error('bad id'),
          data: undefined,
          refetch: () => undefined,
        }}
      >
        {() => null}
      </QueryState>
    );

  return (
    <>
      <p>
        <Link to="/workouts">← Ко всему расписанию</Link>
      </p>
      <QueryState q={q}>
        {(w) => (
          <article className="detail card">
            <div className="detail-head">
              <div>
                <h1>{w.type.name}</h1>
                <p className="muted">
                  {fmtDayLong(w.startTime)}, {timeRange(w)}
                </p>
              </div>
              {w.status !== 'SCHEDULED' && (
                <Badge
                  status={w.status}
                  label={w.status === 'CANCELLED' ? 'Занятие отменено' : 'Занятие проведено'}
                />
              )}
            </div>
            {typeQ.data?.description && <p>{typeQ.data.description}</p>}
            <dl className="facts">
              <div>
                <dt>Тренер</dt>
                <dd>
                  {w.trainer.fullName}
                  <br />
                  <span className="muted small">{w.trainer.specialization}</span>
                </dd>
              </div>
              <div>
                <dt>Зал</dt>
                <dd>{w.room.name}</dd>
              </div>
              <div>
                <dt>Вместимость</dt>
                <dd>{w.capacity}</dd>
              </div>
              <div>
                <dt>Формат</dt>
                <dd>{w.type.isPersonal ? 'Персональная' : 'Групповая'}</dd>
              </div>
              {typeQ.data && (
                <div>
                  <dt>Услуга</dt>
                  <dd>{typeQ.data.serviceName}</dd>
                </div>
              )}
            </dl>
            {w.status === 'SCHEDULED' && (
              <div className="detail-seats">
                <h2>Свободные места</h2>
                <Seats workout={w} />
              </div>
            )}
            <div className="detail-actions">
              <WorkoutAction workout={w} bookings={my.data?.items ?? []} />
            </div>
          </article>
        )}
      </QueryState>
    </>
  );
}
