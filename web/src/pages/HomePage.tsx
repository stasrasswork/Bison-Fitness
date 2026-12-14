import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Membership, Room, Trainer, Workout, WorkoutType } from '../api/types';
import { fmtDayLong, fmtMoney } from '../api/format';
import { useAuth, homePathFor } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import { Empty, QueryState } from '../components/States';
import { Seats, timeRange } from '../components/WorkoutParts';
import { visitsLabel } from './MembershipsCatalogPage';

export default function HomePage() {
  const { t, plural } = useI18n();
  const { user } = useAuth();
  const from = new Date();
  const to = new Date(from.getTime() + 3 * 24 * 3600 * 1000);
  const workouts = useQuery({
    queryKey: ['workouts', 'home'],
    queryFn: () =>
      api.get<{ items: Workout[] }>('/workouts', {
        from: from.toISOString(),
        to: to.toISOString(),
        onlyFree: 'true',
      }),
  });
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: () => api.get<Room[]>('/rooms') });
  const trainers = useQuery({
    queryKey: ['trainers'],
    queryFn: () => api.get<Trainer[]>('/trainers'),
  });
  const types = useQuery({
    queryKey: ['workout-types'],
    queryFn: () => api.get<WorkoutType[]>('/workout-types'),
  });
  const plans = useQuery({
    queryKey: ['memberships'],
    queryFn: () => api.get<Membership[]>('/memberships'),
  });

  return (
    <>
      <section className="hero">
        <div>
          <h1>{t('Сила стада. Фитнес без компромиссов.')}</h1>
          <p className="lead">
            {t(
              'Bison Fitness - клуб с тренажёрным залом, групповыми программами, йогой и боксом. Смотрите расписание, записывайтесь на занятия и управляйте абонементом онлайн.',
            )}
          </p>
          <div className="hero-actions">
            <Link className="btn btn-primary" to="/workouts">
              {t('Расписание занятий')}
            </Link>
            {user ? (
              <Link className="btn btn-secondary" to={homePathFor(user.role)}>
                {t('Мой раздел')}
              </Link>
            ) : (
              <Link className="btn btn-secondary" to="/register">
                {t('Стать клиентом')}
              </Link>
            )}
          </div>
        </div>
        <ul className="hero-stats" aria-label={t('О клубе')}>
          <li>
            <strong>{rooms.data?.length ?? '-'}</strong>
            <span>{t(plural(rooms.data?.length ?? 0, 'зал', 'зала', 'залов'))}</span>
          </li>
          <li>
            <strong>{trainers.data?.length ?? '-'}</strong>
            <span>{t(plural(trainers.data?.length ?? 0, 'тренер', 'тренера', 'тренеров'))}</span>
          </li>
          <li>
            <strong>{types.data?.length ?? '-'}</strong>
            <span>
              {t(plural(types.data?.length ?? 0, 'направление', 'направления', 'направлений'))}
            </span>
          </li>
        </ul>
      </section>

      <section className="section">
        <h2>{t('О клубе')}</h2>
        <div className="grid grid-3">
          <article className="card">
            <h3>{t('Опытные тренеры')}</h3>
            <p className="muted">
              {t('Персональные и групповые занятия под руководством сертифицированных специалистов.')}
            </p>
          </article>
          <article className="card">
            <h3>{t('Гибкие абонементы')}</h3>
            <p className="muted">
              {t(
                'Разовое посещение, месячные и безлимитные абонементы. Можно заморозить на время отпуска.',
              )}
            </p>
          </article>
          <article className="card">
            <h3>{t('Запись онлайн')}</h3>
            <p className="muted">
              {t(
                'Выбирайте занятие, смотрите свободные места и отменяйте запись за два часа до начала.',
              )}
            </p>
          </article>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>{t('Ближайшие занятия со свободными местами')}</h2>
          <Link to="/workouts">{t('Всё расписание')}</Link>
        </div>
        <QueryState
          q={workouts}
          isEmpty={(d) => d.items.length === 0}
          empty={
            <Empty title={t('Ближайших свободных занятий нет')}>
              {t('Загляните в расписание на следующую неделю.')}
            </Empty>
          }
        >
          {(d) => (
            <ul className="workout-list">
              {d.items.slice(0, 6).map((w) => (
                <li key={w.id} className="workout-card">
                  <div className="workout-time">
                    {fmtDayLong(w.startTime).split(',')[0]}
                    <br />
                    {timeRange(w)}
                  </div>
                  <div className="workout-main">
                    <Link className="workout-title" to={'/workouts/' + w.id}>
                      {w.type.name}
                    </Link>
                    <div className="muted small">
                      {w.trainer.fullName} · {w.room.name}
                    </div>
                  </div>
                  <div className="workout-seats">
                    <Seats workout={w} />
                  </div>
                  <div className="workout-actions">
                    <Link className="btn btn-secondary btn-sm" to={'/workouts/' + w.id}>
                      {t('Подробнее')}
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </QueryState>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>{t('Абонементы')}</h2>
          <Link to="/memberships">{t('Весь каталог')}</Link>
        </div>
        <QueryState q={plans} isEmpty={(d) => d.length === 0}>
          {(list) => (
            <div className="grid grid-3">
              {list.slice(0, 3).map((m) => (
                <article key={m.id} className="card plan">
                  <h3>{m.name}</h3>
                  <p className="plan-price">{fmtMoney(m.price)}</p>
                  <p className="muted small">
                    {m.durationDays} {t(plural(m.durationDays, 'день', 'дня', 'дней'))} ·{' '}
                    {visitsLabel(m)}
                  </p>
                </article>
              ))}
            </div>
          )}
        </QueryState>
      </section>
    </>
  );
}
