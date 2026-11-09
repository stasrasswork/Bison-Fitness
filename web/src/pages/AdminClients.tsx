import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Booking, ClientMembership, ClientRow, Freeze, Membership, Page } from '../api/types';
import { BOOKING_STATUS, fmtDate, fmtDateTime, fmtMoney, todayIso } from '../api/format';
import { CrudPage, type CrudConfig } from '../components/CrudPage';
import { DataTable } from '../components/DataTable';
import { Empty, errorText, QueryState } from '../components/States';
import { Badge, ConfirmModal, Field, Modal, PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { timeRange } from '../components/WorkoutParts';
import { FreezeForm, MembershipCard } from './CabinetPages';

const orNull = (v: unknown) => (String(v ?? '').trim() === '' ? null : String(v).trim());

export function ClientsPage() {
  const cfg: CrudConfig<ClientRow> = {
    title: 'Клиенты',
    subtitle: 'Карточки клиентов, оформление абонементов и записи от имени клиента.',
    singular: 'клиент',
    endpoint: '/clients',
    queryKey: 'clients',
    canDelete: false,
    paged: true,
    searchable: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.fullName,
    rowExtra: (r) => (
      <Link className="btn btn-primary btn-sm" to={'/admin/clients/' + r.id}>
        Карточка
      </Link>
    ),
    columns: [
      { header: 'ФИО', render: (r) => r.fullName },
      { header: 'E-mail', render: (r) => r.email },
      { header: 'Телефон', render: (r) => r.phone ?? '-' },
      {
        header: 'Абонемент',
        render: (r) =>
          r.activeMembership ? (
            r.activeMembership.name + ' до ' + fmtDate(r.activeMembership.endDate)
          ) : (
            <span className="muted">Нет действующего</span>
          ),
      },
      { header: 'Регистрация', render: (r) => fmtDate(r.registeredAt) },
    ],
    fields: [
      { name: 'fullName', label: 'ФИО', type: 'text', required: true, minLength: 3 },
      { name: 'email', label: 'E-mail', type: 'email', required: true, on: 'create' },
      {
        name: 'password',
        label: 'Пароль',
        type: 'password',
        required: true,
        on: 'create',
        hint: 'Не менее 8 символов, буква и цифра',
      },
      { name: 'phone', label: 'Телефон', type: 'text' },
      { name: 'birthDate', label: 'Дата рождения', type: 'text', hint: 'Формат ГГГГ-ММ-ДД' },
      { name: 'notes', label: 'Заметки', type: 'textarea' },
    ],
    initial: (r) => ({
      fullName: r?.fullName ?? '',
      email: '',
      password: '',
      phone: r?.phone ?? '',
      birthDate: r?.birthDate ? r.birthDate.slice(0, 10) : '',
      notes: r?.notes ?? '',
    }),
    toBody: (v, isEdit) => {
      const base: Record<string, unknown> = {
        fullName: String(v.fullName).trim(),
        phone: orNull(v.phone),
        notes: orNull(v.notes),
      };
      if (orNull(v.birthDate)) base.birthDate = orNull(v.birthDate);
      return isEdit
        ? base
        : {
            ...base,
            email: String(v.email).trim(),
            password: String(v.password),
            phone: orNull(v.phone) ?? undefined,
          };
    },
  };
  return <CrudPage cfg={cfg} />;
}

function IssueModal({
  clientId,
  renewOf,
  onClose,
  onDone,
}: {
  clientId: number;
  renewOf: ClientMembership | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const plans = useQuery({
    queryKey: ['memberships'],
    queryFn: () => api.get<Membership[]>('/memberships'),
  });
  const [membershipId, setMembershipId] = useState(renewOf ? String(renewOf.membershipId) : '');
  const [startDate, setStartDate] = useState(todayIso());
  const [method, setMethod] = useState('CASH');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = { method };
      if (membershipId) body.membershipId = Number(membershipId);
      if (amount.trim()) body.amount = Number(amount);
      if (!renewOf) body.startDate = startDate;
      return api.post(
        renewOf
          ? '/clients/' + clientId + '/memberships/' + renewOf.id + '/renew'
          : '/clients/' + clientId + '/memberships',
        body,
      );
    },
    onSuccess: () => {
      toast.success(
        renewOf
          ? 'Абонемент продлён, платёж зарегистрирован'
          : 'Абонемент оформлен, платёж зарегистрирован',
      );
      onDone();
    },
    onError: (e) => setError(errorText(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!membershipId) {
      setError('Выберите вид абонемента');
      return;
    }
    if (amount.trim() && (Number.isNaN(Number(amount)) || Number(amount) < 0)) {
      setError('Сумма должна быть неотрицательным числом');
      return;
    }
    setError(null);
    save.mutate();
  };

  return (
    <Modal title={renewOf ? 'Продление абонемента' : 'Оформление абонемента'} onClose={onClose}>
      <form className="form" onSubmit={submit} noValidate>
        <Field label="Вид абонемента">
          <select value={membershipId} onChange={(e) => setMembershipId(e.target.value)}>
            {!renewOf && <option value="">Выберите...</option>}
            {(plans.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} - {fmtMoney(m.price)}
              </option>
            ))}
          </select>
        </Field>
        {!renewOf && (
          <Field label="Дата начала">
            <input
              type="date"
              min={todayIso()}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </Field>
        )}
        <Field label="Способ оплаты">
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="CASH">Наличные</option>
            <option value="TRANSFER">Перевод</option>
            <option value="CARD_DEMO">Карта (демо)</option>
          </select>
        </Field>
        <Field label="Сумма, BYN" hint="Если не указана, используется цена абонемента">
          <input
            type="number"
            min={0}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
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
            {renewOf ? 'Продлить' : 'Оформить'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ClientDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const [issue, setIssue] = useState<{ renewOf: ClientMembership | null } | null>(null);
  const [freezeFor, setFreezeFor] = useState<ClientMembership | null>(null);
  const [cancelFor, setCancelFor] = useState<ClientMembership | null>(null);
  const valid = /^\d+$/.test(id ?? '');
  const q = useQuery({
    queryKey: ['client', id],
    enabled: valid,
    queryFn: () =>
      api.get<ClientRow & { notes?: string | null; memberships: ClientMembership[] }>(
        '/clients/' + id,
      ),
  });
  const bookings = useQuery({
    queryKey: ['bookings', 'client', id],
    enabled: valid,
    queryFn: () =>
      api.get<Page<Booking>>('/bookings', {
        clientId: id,
        sort: 'startTime',
        order: 'desc',
        pageSize: 10,
      }),
  });

  const refresh = () => {
    for (const k of ['client', 'bookings', 'payments', 'workouts', 'freezes', 'clients'])
      qc.invalidateQueries({ queryKey: [k] });
  };
  const cancelMembership = useMutation({
    mutationFn: (cm: ClientMembership) => api.post('/client-memberships/' + cm.id + '/cancel'),
    onSuccess: () => {
      toast.success('Абонемент отменён');
      setCancelFor(null);
      refresh();
    },
    onError: (e) => {
      toast.error(errorText(e));
      setCancelFor(null);
    },
  });
  const unfreeze = useMutation({
    mutationFn: (f: Freeze) => api.post('/freezes/' + f.id + '/cancel'),
    onSuccess: () => {
      toast.success('Абонемент разморожен');
      refresh();
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <>
      <p>
        <Link to="/admin/clients">← К списку клиентов</Link>
      </p>
      {!valid ? (
        <Empty title="Некорректный номер клиента" />
      ) : (
        <QueryState q={q}>
          {(c) => (
            <>
              <PageHeader
                title={c.fullName}
                subtitle={
                  c.email +
                  (c.phone ? ' · ' + c.phone : '') +
                  ' · клиент с ' +
                  fmtDate(c.registeredAt)
                }
                actions={
                  <>
                    <Badge
                      tone={c.isActive ? 'ok' : 'neutral'}
                      label={c.isActive ? 'Активен' : 'Отключён'}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setIssue({ renewOf: null })}
                    >
                      Оформить абонемент
                    </button>
                  </>
                }
              />
              <h2>Абонементы</h2>
              {c.memberships.length === 0 ? (
                <Empty title="У клиента нет абонементов">
                  Оформите первый абонемент кнопкой выше.
                </Empty>
              ) : (
                <div className="grid grid-2">
                  {c.memberships.map((cm) => (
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
                              Заморозить
                            </button>
                          )}
                          {cm.status === 'FROZEN' && cm.activeFreeze && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={unfreeze.isPending}
                              onClick={() => unfreeze.mutate(cm.activeFreeze!)}
                            >
                              Разморозить
                            </button>
                          )}
                          {cm.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => setIssue({ renewOf: cm })}
                            >
                              Продлить
                            </button>
                          )}
                          {(cm.status === 'ACTIVE' || cm.status === 'FROZEN') && (
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => setCancelFor(cm)}
                            >
                              Отменить
                            </button>
                          )}
                        </>
                      }
                    />
                  ))}
                </div>
              )}
              <h2>Последние записи</h2>
              <QueryState
                q={bookings}
                isEmpty={(d) => d.items.length === 0}
                empty={<Empty title="Записей нет" />}
              >
                {(d) => (
                  <DataTable
                    rows={d.items}
                    rowKey={(b) => b.id}
                    columns={[
                      {
                        header: 'Занятие',
                        render: (b) => (
                          <Link to={'/admin/workouts/' + b.workoutId}>{b.workout.type.name}</Link>
                        ),
                      },
                      {
                        header: 'Дата',
                        render: (b) => fmtDate(b.workout.startTime) + ', ' + timeRange(b.workout),
                      },
                      {
                        header: 'Статус',
                        render: (b) => <Badge status={b.status} label={BOOKING_STATUS[b.status]} />,
                      },
                      { header: 'Создана', render: (b) => fmtDateTime(b.createdAt) },
                    ]}
                  />
                )}
              </QueryState>
            </>
          )}
        </QueryState>
      )}
      {issue && (
        <IssueModal
          clientId={Number(id)}
          renewOf={issue.renewOf}
          onClose={() => setIssue(null)}
          onDone={() => {
            setIssue(null);
            refresh();
          }}
        />
      )}
      {freezeFor && (
        <FreezeForm
          cm={freezeFor}
          onClose={() => setFreezeFor(null)}
          create={(days) => api.post('/client-memberships/' + freezeFor.id + '/freezes', { days })}
          onDone={() => {
            toast.success('Абонемент заморожен');
            setFreezeFor(null);
            refresh();
          }}
        />
      )}
      {cancelFor && (
        <ConfirmModal
          title="Отмена абонемента"
          text={
            'Отменить абонемент «' +
            cancelFor.name +
            '»? Активные записи клиента будут отменены. Статус нельзя вернуть.'
          }
          confirmLabel="Отменить абонемент"
          danger
          busy={cancelMembership.isPending}
          onConfirm={() => cancelMembership.mutate(cancelFor)}
          onClose={() => setCancelFor(null)}
        />
      )}
    </>
  );
}
