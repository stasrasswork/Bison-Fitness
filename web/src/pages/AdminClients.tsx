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
import { useI18n } from '../i18n';

const orNull = (v: unknown) => (String(v ?? '').trim() === '' ? null : String(v).trim());

export function ClientsPage() {
  const { t } = useI18n();
  const cfg: CrudConfig<ClientRow> = {
    title: t('Клиенты'),
    subtitle: t('Карточки клиентов, оформление абонементов и записи от имени клиента.'),
    singular: t('клиент'),
    endpoint: '/clients',
    queryKey: 'clients',
    canDelete: false,
    paged: true,
    searchable: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.fullName,
    rowExtra: (r) => (
      <Link className="btn btn-primary btn-sm" to={'/admin/clients/' + r.id}>
        {t('Карточка')}
      </Link>
    ),
    columns: [
      { header: t('ФИО'), render: (r) => r.fullName },
      { header: t('E-mail'), render: (r) => r.email },
      { header: t('Телефон'), render: (r) => r.phone ?? '-' },
      {
        header: t('Абонемент'),
        render: (r) =>
          r.activeMembership ? (
            t('{name} до {date}', {
              name: r.activeMembership.name,
              date: fmtDate(r.activeMembership.endDate),
            })
          ) : (
            <span className="muted">{t('Нет действующего')}</span>
          ),
      },
      { header: t('Регистрация'), render: (r) => fmtDate(r.registeredAt) },
    ],
    fields: [
      { name: 'fullName', label: t('ФИО'), type: 'text', required: true, minLength: 3 },
      { name: 'email', label: t('E-mail'), type: 'email', required: true, on: 'create' },
      {
        name: 'password',
        label: t('Пароль'),
        type: 'password',
        required: true,
        on: 'create',
        hint: t('Не менее 8 символов, буква и цифра'),
      },
      { name: 'phone', label: t('Телефон'), type: 'text' },
      {
        name: 'birthDate',
        label: t('Дата рождения'),
        type: 'text',
        hint: t('Формат ГГГГ-ММ-ДД'),
      },
      { name: 'notes', label: t('Заметки'), type: 'textarea' },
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
  const { t } = useI18n();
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
          ? t('Абонемент продлён, платёж зарегистрирован')
          : t('Абонемент оформлен, платёж зарегистрирован'),
      );
      onDone();
    },
    onError: (e) => setError(errorText(e)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!membershipId) {
      setError(t('Выберите вид абонемента'));
      return;
    }
    if (amount.trim() && (Number.isNaN(Number(amount)) || Number(amount) < 0)) {
      setError(t('Сумма должна быть неотрицательным числом'));
      return;
    }
    setError(null);
    save.mutate();
  };

  return (
    <Modal
      title={renewOf ? t('Продление абонемента') : t('Оформление абонемента')}
      onClose={onClose}
    >
      <form className="form" onSubmit={submit} noValidate>
        <Field label={t('Вид абонемента')}>
          <select value={membershipId} onChange={(e) => setMembershipId(e.target.value)}>
            {!renewOf && <option value="">{t('Выберите...')}</option>}
            {(plans.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} - {fmtMoney(m.price)}
              </option>
            ))}
          </select>
        </Field>
        {!renewOf && (
          <Field label={t('Дата начала')}>
            <input
              type="date"
              min={todayIso()}
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </Field>
        )}
        <Field label={t('Способ оплаты')}>
          <select value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="CASH">{t('Наличные')}</option>
            <option value="TRANSFER">{t('Перевод')}</option>
            <option value="CARD_DEMO">{t('Карта (демо)')}</option>
          </select>
        </Field>
        <Field label={t('Сумма, BYN')} hint={t('Если не указана, используется цена абонемента')}>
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
            {t('Отмена')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {renewOf ? t('Продлить') : t('Оформить')}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ClientDetailPage() {
  const { t } = useI18n();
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
      toast.success(t('Абонемент отменён'));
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
      toast.success(t('Абонемент разморожен'));
      refresh();
    },
    onError: (e) => toast.error(errorText(e)),
  });

  return (
    <>
      <p>
        <Link to="/admin/clients">{t('← К списку клиентов')}</Link>
      </p>
      {!valid ? (
        <Empty title={t('Некорректный номер клиента')} />
      ) : (
        <QueryState q={q}>
          {(c) => (
            <>
              <PageHeader
                title={c.fullName}
                subtitle={
                  c.email +
                  (c.phone ? ' · ' + c.phone : '') +
                  ' · ' +
                  t('клиент с {date}', { date: fmtDate(c.registeredAt) })
                }
                actions={
                  <>
                    <Badge
                      tone={c.isActive ? 'ok' : 'neutral'}
                      label={c.isActive ? t('Активен') : t('Отключён')}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => setIssue({ renewOf: null })}
                    >
                      {t('Оформить абонемент')}
                    </button>
                  </>
                }
              />
              <h2>{t('Абонементы')}</h2>
              {c.memberships.length === 0 ? (
                <Empty title={t('У клиента нет абонементов')}>
                  {t('Оформите первый абонемент кнопкой выше.')}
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
                              {t('Заморозить')}
                            </button>
                          )}
                          {cm.status === 'FROZEN' && cm.activeFreeze && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={unfreeze.isPending}
                              onClick={() => unfreeze.mutate(cm.activeFreeze!)}
                            >
                              {t('Разморозить')}
                            </button>
                          )}
                          {cm.status !== 'CANCELLED' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => setIssue({ renewOf: cm })}
                            >
                              {t('Продлить')}
                            </button>
                          )}
                          {(cm.status === 'ACTIVE' || cm.status === 'FROZEN') && (
                            <button
                              type="button"
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => setCancelFor(cm)}
                            >
                              {t('Отменить')}
                            </button>
                          )}
                        </>
                      }
                    />
                  ))}
                </div>
              )}
              <h2>{t('Последние записи')}</h2>
              <QueryState
                q={bookings}
                isEmpty={(d) => d.items.length === 0}
                empty={<Empty title={t('Записей нет')} />}
              >
                {(d) => (
                  <DataTable
                    rows={d.items}
                    rowKey={(b) => b.id}
                    columns={[
                      {
                        header: t('Занятие'),
                        render: (b) => (
                          <Link to={'/admin/workouts/' + b.workoutId}>{b.workout.type.name}</Link>
                        ),
                      },
                      {
                        header: t('Дата'),
                        render: (b) => fmtDate(b.workout.startTime) + ', ' + timeRange(b.workout),
                      },
                      {
                        header: t('Статус'),
                        render: (b) => (
                          <Badge status={b.status} label={t(BOOKING_STATUS[b.status])} />
                        ),
                      },
                      { header: t('Создана'), render: (b) => fmtDateTime(b.createdAt) },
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
            toast.success(t('Абонемент заморожен'));
            setFreezeFor(null);
            refresh();
          }}
        />
      )}
      {cancelFor && (
        <ConfirmModal
          title={t('Отмена абонемента')}
          text={t(
            'Отменить абонемент «{name}»? Активные записи клиента будут отменены. Статус нельзя вернуть.',
            { name: cancelFor.name },
          )}
          confirmLabel={t('Отменить абонемент')}
          danger
          busy={cancelMembership.isPending}
          onConfirm={() => cancelMembership.mutate(cancelFor)}
          onClose={() => setCancelFor(null)}
        />
      )}
    </>
  );
}
