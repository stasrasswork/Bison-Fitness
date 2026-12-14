import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Workout } from '../api/types';
import {
  addDaysIso,
  fmtDate,
  fmtTime,
  isoDay,
  mondayOf,
  todayIso,
  WORKOUT_STATUS,
} from '../api/format';
import { DataTable } from '../components/DataTable';
import { Empty, errorText, QueryState } from '../components/States';
import { Badge, ConfirmModal, Field, FilterSelect, Modal, PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { timeRange } from '../components/WorkoutParts';
import { useCatalogLists } from './WorkoutsPage';
import { useI18n } from '../i18n';

function toIso(day: string, time: string): string {
  return new Date(day + 'T' + time + ':00+03:00').toISOString();
}

function WorkoutForm({
  workout,
  onClose,
  onSaved,
}: {
  workout: Workout | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const { types, trainers, rooms } = useCatalogLists();
  const [typeId, setTypeId] = useState(workout ? String(workout.type.id) : '');
  const [roomId, setRoomId] = useState(workout ? String(workout.room.id) : '');
  const [trainerId, setTrainerId] = useState(workout ? String(workout.trainer.id) : '');
  const [day, setDay] = useState(workout ? isoDay(workout.startTime) : todayIso());
  const [start, setStart] = useState(workout ? fmtTime(workout.startTime) : '18:00');
  const [end, setEnd] = useState(workout ? fmtTime(workout.endTime) : '19:00');
  const [capacity, setCapacity] = useState(workout ? String(workout.capacity) : '');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        typeId: Number(typeId),
        roomId: Number(roomId),
        trainerId: Number(trainerId),
        startTime: toIso(day, start),
        endTime: toIso(day, end),
      };
      if (capacity.trim()) body.capacity = Number(capacity);
      return workout ? api.patch('/workouts/' + workout.id, body) : api.post('/workouts', body);
    },
    onSuccess: () => {
      toast.success(workout ? t('Занятие обновлено') : t('Занятие создано'));
      onSaved();
    },
    onError: (e) => setError(errorText(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!typeId || !roomId || !trainerId) return setError(t('Выберите тип, зал и тренера'));
    if (!day || !start || !end) return setError(t('Укажите дату и время'));
    if (end <= start) return setError(t('Время окончания должно быть позже времени начала'));
    if (capacity.trim() && (!Number.isInteger(Number(capacity)) || Number(capacity) < 1))
      return setError(t('Вместимость - целое число не меньше 1'));
    setError(null);
    save.mutate();
  };

  return (
    <Modal title={workout ? t('Изменение занятия') : t('Новое занятие')} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <Field label={t('Тип тренировки')}>
          <select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">{t('Выберите...')}</option>
            {types.map((wt) => (
              <option key={wt.id} value={wt.id}>
                {wt.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-row">
          <Field label={t('Зал')}>
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">{t('Выберите...')}</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.capacity})
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Тренер')}>
            <select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
              <option value="">{t('Выберите...')}</option>
              {trainers.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.fullName}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label={t('Дата')}>
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <div className="form-row">
          <Field label={t('Начало')}>
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label={t('Окончание')}>
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <Field label={t('Вместимость')} hint={t('Если не указана, берётся вместимость зала')}>
          <input
            type="number"
            min={1}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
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
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {workout ? t('Сохранить') : t('Создать')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminSchedulePage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const { trainers, rooms } = useCatalogLists();
  const [date, setDate] = useState(todayIso());
  const [roomId, setRoomId] = useState('');
  const [trainerId, setTrainerId] = useState('');
  const [editing, setEditing] = useState<Workout | null | undefined>(undefined);
  const [cancelFor, setCancelFor] = useState<Workout | null>(null);

  const weekStart = mondayOf(date);
  const q = useQuery({
    queryKey: ['workouts', 'admin', date, roomId, trainerId],
    queryFn: () => api.get<{ items: Workout[] }>('/workouts', { week: date, roomId, trainerId }),
  });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['workouts'] });
    qc.invalidateQueries({ queryKey: ['workout'] });
  };
  const cancel = useMutation({
    mutationFn: (w: Workout) => api.post('/workouts/' + w.id + '/cancel'),
    onSuccess: () => {
      toast.success(t('Занятие отменено, записи клиентов отменены автоматически'));
      setCancelFor(null);
      refresh();
    },
    onError: (e) => {
      toast.error(errorText(e));
      setCancelFor(null);
    },
  });

  return (
    <>
      <PageHeader
        title={t('Редактор расписания')}
        subtitle={t(
          'Создание, изменение и отмена занятий. Сервер не допустит пересечения занятий в одном зале и у одного тренера.',
        )}
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
            {t('Создать занятие')}
          </button>
        }
      />
      <section className="filters">
        <label>
          <span className="field-label">{t('Дата недели')}</span>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
        </label>
        <FilterSelect
          label={t('Зал')}
          allLabel={t('Все залы')}
          value={roomId}
          onChange={setRoomId}
          options={rooms}
        />
        <FilterSelect
          label={t('Тренер')}
          allLabel={t('Все тренеры')}
          value={trainerId}
          onChange={setTrainerId}
          options={trainers.map((x) => ({ id: x.id, name: x.fullName }))}
        />
      </section>
      <div className="period-nav">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(addDaysIso(date, -7))}
        >
          {t('Предыдущая неделя')}
        </button>
        <strong>
          {fmtDate(weekStart)} - {fmtDate(addDaysIso(weekStart, 6))}
        </strong>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(todayIso())}
        >
          {t('Текущая')}
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(addDaysIso(date, 7))}
        >
          {t('Следующая неделя')}
        </button>
      </div>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Empty title={t('На этой неделе занятий нет')}>
            {t('Создайте занятие кнопкой выше.')}
          </Empty>
        }
      >
        {(d) => (
          <DataTable
            rows={d.items}
            rowKey={(w) => w.id}
            columns={[
              { header: t('Дата'), render: (w) => fmtDate(w.startTime) },
              { header: t('Время'), render: (w) => timeRange(w) },
              { header: t('Занятие'), render: (w) => w.type.name },
              { header: t('Зал'), render: (w) => w.room.name },
              { header: t('Тренер'), render: (w) => w.trainer.fullName },
              {
                header: t('Записано'),
                className: 'num',
                render: (w) => w.booked + ' / ' + w.capacity,
              },
              {
                header: t('Статус'),
                render: (w) => <Badge status={w.status} label={t(WORKOUT_STATUS[w.status])} />,
              },
              {
                header: t('Действия'),
                render: (w) => (
                  <div className="row-actions">
                    <Link className="btn btn-secondary btn-sm" to={'/admin/workouts/' + w.id}>
                      {t('Записи')}
                    </Link>
                    {w.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setEditing(w)}
                      >
                        {t('Изменить')}
                      </button>
                    )}
                    {w.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setCancelFor(w)}
                      >
                        {t('Отменить')}
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        )}
      </QueryState>
      {editing !== undefined && (
        <WorkoutForm
          workout={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            refresh();
          }}
        />
      )}
      {cancelFor && (
        <ConfirmModal
          title={t('Отмена занятия')}
          text={t(
            'Отменить занятие «{type}» {date} {time}? Записи клиентов будут отменены.',
            {
              type: cancelFor.type.name,
              date: fmtDate(cancelFor.startTime),
              time: timeRange(cancelFor),
            },
          )}
          confirmLabel={t('Отменить занятие')}
          danger
          busy={cancel.isPending}
          onConfirm={() => cancel.mutate(cancelFor)}
          onClose={() => setCancelFor(null)}
        />
      )}
    </>
  );
}
