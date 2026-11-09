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
import { Badge, ConfirmModal, Field, Modal, PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { timeRange } from '../components/WorkoutParts';
import { useCatalogLists } from './WorkoutsPage';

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
      toast.success(workout ? 'Занятие обновлено' : 'Занятие создано');
      onSaved();
    },
    onError: (e) => setError(errorText(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!typeId || !roomId || !trainerId) return setError('Выберите тип, зал и тренера');
    if (!day || !start || !end) return setError('Укажите дату и время');
    if (end <= start) return setError('Время окончания должно быть позже времени начала');
    if (capacity.trim() && (!Number.isInteger(Number(capacity)) || Number(capacity) < 1))
      return setError('Вместимость - целое число не меньше 1');
    setError(null);
    save.mutate();
  };

  return (
    <Modal title={workout ? 'Изменение занятия' : 'Новое занятие'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Тип тренировки">
          <select value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">Выберите...</option>
            {types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>
        <div className="form-row">
          <Field label="Зал">
            <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">Выберите...</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.capacity})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Тренер">
            <select value={trainerId} onChange={(e) => setTrainerId(e.target.value)}>
              <option value="">Выберите...</option>
              {trainers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.fullName}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Дата">
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <div className="form-row">
          <Field label="Начало">
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          <Field label="Окончание">
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </Field>
        </div>
        <Field label="Вместимость" hint="Если не указана, берётся вместимость зала">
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
            Отмена
          </button>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {workout ? 'Сохранить' : 'Создать'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function AdminSchedulePage() {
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
      toast.success('Занятие отменено, записи клиентов отменены автоматически');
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
        title="Редактор расписания"
        subtitle="Создание, изменение и отмена занятий. Сервер не допустит пересечения занятий в одном зале и у одного тренера."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setEditing(null)}>
            Создать занятие
          </button>
        }
      />
      <section className="filters">
        <label>
          <span className="field-label">Дата недели</span>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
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
      </section>
      <div className="period-nav">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(addDaysIso(date, -7))}
        >
          Предыдущая неделя
        </button>
        <strong>
          {fmtDate(weekStart)} - {fmtDate(addDaysIso(weekStart, 6))}
        </strong>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(todayIso())}
        >
          Текущая
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setDate(addDaysIso(date, 7))}
        >
          Следующая неделя
        </button>
      </div>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title="На этой неделе занятий нет">Создайте занятие кнопкой выше.</Empty>}
      >
        {(d) => (
          <DataTable
            rows={d.items}
            rowKey={(w) => w.id}
            columns={[
              { header: 'Дата', render: (w) => fmtDate(w.startTime) },
              { header: 'Время', render: (w) => timeRange(w) },
              { header: 'Занятие', render: (w) => w.type.name },
              { header: 'Зал', render: (w) => w.room.name },
              { header: 'Тренер', render: (w) => w.trainer.fullName },
              {
                header: 'Записано',
                className: 'num',
                render: (w) => w.booked + ' / ' + w.capacity,
              },
              {
                header: 'Статус',
                render: (w) => <Badge status={w.status} label={WORKOUT_STATUS[w.status]} />,
              },
              {
                header: 'Действия',
                render: (w) => (
                  <div className="row-actions">
                    <Link className="btn btn-secondary btn-sm" to={'/admin/workouts/' + w.id}>
                      Записи
                    </Link>
                    {w.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setEditing(w)}
                      >
                        Изменить
                      </button>
                    )}
                    {w.status === 'SCHEDULED' && (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setCancelFor(w)}
                      >
                        Отменить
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
          title="Отмена занятия"
          text={
            'Отменить занятие «' +
            cancelFor.type.name +
            '» ' +
            fmtDate(cancelFor.startTime) +
            ' ' +
            timeRange(cancelFor) +
            '? Записи клиентов будут отменены.'
          }
          confirmLabel="Отменить занятие"
          danger
          busy={cancel.isPending}
          onConfirm={() => cancel.mutate(cancelFor)}
          onClose={() => setCancelFor(null)}
        />
      )}
    </>
  );
}
