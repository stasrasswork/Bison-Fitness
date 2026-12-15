import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, downloadFile } from '../api/client';
import {
  addDaysIso,
  fmtDate,
  fmtMoney,
  fmtNumber,
  PAYMENT_METHOD,
  todayIso,
  WEEKDAYS_SHORT,
} from '../api/format';
import { DataTable } from '../components/DataTable';
import { Empty, errorText, QueryState } from '../components/States';
import { PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import {
  ChartFrame,
  ColumnChart,
  Heatmap,
  HBarChart,
  LineChart,
  StatTile,
  type HeatCell,
} from '../components/charts';
import { t, useI18n } from '../i18n';

type Range = { from: string; to: string };

function useRange(days = 30): [Range, (r: Range) => void] {
  return useState<Range>({ from: addDaysIso(todayIso(), -days), to: todayIso() });
}

function Toolbar({
  range,
  onRange,
  exportPath,
  exportQuery,
  exportName,
  extra,
  noRange,
}: {
  range?: Range;
  onRange?: (r: Range) => void;
  exportPath?: string;
  exportQuery?: Record<string, string | number | undefined>;
  exportName?: string;
  extra?: ReactNode;
  noRange?: boolean;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const doExport = async () => {
    if (!exportPath) return;
    setBusy(true);
    try {
      await downloadFile(exportPath, exportQuery, exportName ?? 'export.csv');
      toast.success(t('Файл CSV сохранён'));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="filters" aria-label={t('Параметры отчёта')}>
      {!noRange && range && onRange && (
        <>
          <label>
            <span className="field-label">{t('С даты')}</span>
            <input
              type="date"
              value={range.from}
              max={range.to}
              onChange={(e) => e.target.value && onRange({ ...range, from: e.target.value })}
            />
          </label>
          <label>
            <span className="field-label">{t('По дату')}</span>
            <input
              type="date"
              value={range.to}
              min={range.from}
              onChange={(e) => e.target.value && onRange({ ...range, to: e.target.value })}
            />
          </label>
        </>
      )}
      {extra}
      {exportPath && (
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={doExport}>
          {busy ? t('Формируем файл...') : t('Скачать CSV')}
        </button>
      )}
    </section>
  );
}

function fmtPeriod(p: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return p.slice(8, 10) + '.' + p.slice(5, 7);
  if (/^\d{4}-\d{2}$/.test(p)) return p.slice(5, 7) + '.' + p.slice(2, 4);
  return p;
}

const GROUPS = [
  { v: 'day', l: 'По дням' },
  { v: 'week', l: 'По неделям' },
  { v: 'month', l: 'По месяцам' },
];

function GroupSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { t } = useI18n();
  return (
    <label>
      <span className="field-label">{t('Группировка')}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {GROUPS.map((g) => (
          <option key={g.v} value={g.v}>
            {t(g.l)}
          </option>
        ))}
      </select>
    </label>
  );
}

interface Summary {
  from: string;
  to: string;
  kpi: {
    activeClients: number;
    newClients: number;
    salesCount: number;
    revenue: string | number;
    bookingsCount: number;
    attendedCount: number;
    missedCount: number;
    attendanceRatePct: number;
    avgHallLoadPct: number;
    churnedCount: number;
    churnRatePct: number;
    upcomingWorkouts: number;
  };
}

export function SummaryPage() {
  const { t } = useI18n();
  const [range, setRange] = useRange();
  const q = useQuery({
    queryKey: ['analytics', 'summary', range],
    queryFn: () => api.get<Summary>('/analytics/summary', { ...range }),
  });
  return (
    <>
      <PageHeader
        title={t('Сводка')}
        subtitle={t('Ключевые показатели клуба за выбранный период.')}
      />
      <Toolbar range={range} onRange={setRange} />
      <QueryState q={q}>
        {({ kpi }) => (
          <div className="stat-grid">
            <StatTile
              label={t('Активные клиенты')}
              value={fmtNumber(kpi.activeClients)}
              hint={t('новых за период: {n}', { n: kpi.newClients })}
            />
            <StatTile
              label={t('Выручка')}
              value={fmtMoney(kpi.revenue)}
              hint={t('продаж: {n}', { n: kpi.salesCount })}
            />
            <StatTile
              label={t('Записей на занятия')}
              value={fmtNumber(kpi.bookingsCount)}
              hint={t('предстоящих занятий: {n}', { n: kpi.upcomingWorkouts })}
            />
            <StatTile
              label={t('Посещаемость')}
              value={fmtNumber(kpi.attendanceRatePct, 1) + '%'}
              hint={t('пришли {a}, не пришли {m}', {
                a: kpi.attendedCount,
                m: kpi.missedCount,
              })}
            />
            <StatTile
              label={t('Средняя загрузка залов')}
              value={fmtNumber(kpi.avgHallLoadPct, 1) + '%'}
            />
            <StatTile
              label={t('Клиенты в оттоке')}
              value={fmtNumber(kpi.churnedCount)}
              hint={t('доля оттока {p}%', { p: fmtNumber(kpi.churnRatePct, 1) })}
            />
          </div>
        )}
      </QueryState>
    </>
  );
}

interface HallLoad {
  heatmap: HeatCell[];
  rooms: {
    roomId: number;
    roomName: string;
    workoutsCount: number;
    bookedSeats: number;
    totalCapacity: number;
    loadPct: number;
  }[];
}

export function HallLoadPage() {
  const { t } = useI18n();
  const [range, setRange] = useRange();
  const q = useQuery({
    queryKey: ['analytics', 'hall', range],
    queryFn: () => api.get<HallLoad>('/analytics/hall-load', { ...range }),
  });
  return (
    <>
      <PageHeader
        title={t('Загрузка залов')}
        subtitle={t('Доля занятых мест от вместимости занятий по дням недели и часам.')}
      />
      <Toolbar
        range={range}
        onRange={setRange}
        exportPath="/analytics/hall-load/export.csv"
        exportQuery={range}
        exportName="hall-load.csv"
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.heatmap.length === 0}
        empty={<Empty title={t('Нет занятий в выбранном периоде')} />}
      >
        {(d) => (
          <>
            <ChartFrame
              title={t('Тепловая карта: день недели и час')}
              description={t(
                'Чем темнее ячейка, тем выше загрузка. Наведите курсор для подробностей.',
              )}
              table={
                <DataTable
                  rows={d.heatmap}
                  rowKey={(c) => c.weekday + ':' + c.hour}
                  columns={[
                    { header: t('День'), render: (c) => t(WEEKDAYS_SHORT[c.weekday - 1]) },
                    { header: t('Час'), className: 'num', render: (c) => c.hour + ':00' },
                    { header: t('Занято мест'), className: 'num', render: (c) => c.bookedSeats },
                    { header: t('Вместимость'), className: 'num', render: (c) => c.totalCapacity },
                    {
                      header: t('Загрузка'),
                      className: 'num',
                      render: (c) => fmtNumber(c.loadPct, 1) + '%',
                    },
                  ]}
                />
              }
            >
              <Heatmap cells={d.heatmap} />
            </ChartFrame>
            <ChartFrame
              title={t('Загрузка по залам')}
              table={
                <DataTable
                  rows={d.rooms}
                  rowKey={(r) => r.roomId}
                  columns={[
                    { header: t('Зал'), render: (r) => r.roomName },
                    { header: t('Занятий'), className: 'num', render: (r) => r.workoutsCount },
                    { header: t('Занято мест'), className: 'num', render: (r) => r.bookedSeats },
                    { header: t('Вместимость'), className: 'num', render: (r) => r.totalCapacity },
                    {
                      header: t('Загрузка'),
                      className: 'num',
                      render: (r) => fmtNumber(r.loadPct, 1) + '%',
                    },
                  ]}
                />
              }
            >
              <HBarChart
                max={100}
                items={d.rooms.map((r) => ({
                  label: r.roomName,
                  value: r.loadPct,
                  display: fmtNumber(r.loadPct, 1) + '%',
                }))}
              />
            </ChartFrame>
          </>
        )}
      </QueryState>
    </>
  );
}

interface TrainerLoad {
  items: {
    trainerId: number;
    fullName: string;
    workoutsCount: number;
    hours: number;
    avgFillPct: number;
    uniqueClients: number;
  }[];
}
const TRAINER_METRICS = {
  workoutsCount: { label: 'Число занятий', fmt: (n: number) => fmtNumber(n) },
  hours: { label: 'Часы занятий', fmt: (n: number) => t('{n} ч', { n: fmtNumber(n, 1) }) },
  avgFillPct: {
    label: 'Средняя заполняемость',
    fmt: (n: number) => fmtNumber(n, 1) + '%',
  },
  uniqueClients: { label: 'Уникальные клиенты', fmt: (n: number) => fmtNumber(n) },
} as const;

export function TrainerLoadPage() {
  const { t } = useI18n();
  const [range, setRange] = useRange();
  const [metric, setMetric] = useState<keyof typeof TRAINER_METRICS>('workoutsCount');
  const q = useQuery({
    queryKey: ['analytics', 'trainers', range, metric],
    queryFn: () =>
      api.get<TrainerLoad>('/analytics/trainer-load', { ...range, sort: metric, order: 'desc' }),
  });
  const m = TRAINER_METRICS[metric];
  return (
    <>
      <PageHeader
        title={t('Загрузка тренеров')}
        subtitle={t('Сравнение тренеров по числу занятий, часам, заполняемости и числу клиентов.')}
      />
      <Toolbar
        range={range}
        onRange={setRange}
        exportPath="/analytics/trainer-load/export.csv"
        exportQuery={{ ...range, sort: metric, order: 'desc' }}
        exportName="trainer-load.csv"
        extra={
          <label>
            <span className="field-label">{t('Показатель')}</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as keyof typeof TRAINER_METRICS)}
            >
              {Object.entries(TRAINER_METRICS).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(v.label)}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title={t('Нет занятий в выбранном периоде')} />}
      >
        {(d) => (
          <ChartFrame
            title={t('{metric} по тренерам', { metric: t(m.label) })}
            table={
              <DataTable
                rows={d.items}
                rowKey={(r) => r.trainerId}
                columns={[
                  { header: t('Тренер'), render: (r) => r.fullName },
                  { header: t('Занятий'), className: 'num', render: (r) => r.workoutsCount },
                  { header: t('Часов'), className: 'num', render: (r) => fmtNumber(r.hours, 1) },
                  {
                    header: t('Заполняемость'),
                    className: 'num',
                    render: (r) => fmtNumber(r.avgFillPct, 1) + '%',
                  },
                  { header: t('Клиентов'), className: 'num', render: (r) => r.uniqueClients },
                ]}
              />
            }
          >
            <HBarChart
              max={metric === 'avgFillPct' ? 100 : undefined}
              items={d.items.map((r) => ({
                label: r.fullName.split(' ').slice(0, 2).join(' '),
                value: r[metric],
                display: m.fmt(r[metric]),
                tip: (
                  <>
                    <strong>{r.fullName}</strong>
                    <br />
                    {t('Занятий: {n}', { n: r.workoutsCount })}
                    <br />
                    {t('Часов: {n}', { n: fmtNumber(r.hours, 1) })}
                    <br />
                    {t('Заполняемость: {p}%', { p: fmtNumber(r.avgFillPct, 1) })}
                    <br />
                    {t('Клиентов: {n}', { n: r.uniqueClients })}
                  </>
                ),
              }))}
            />
          </ChartFrame>
        )}
      </QueryState>
    </>
  );
}

const REASON: Record<string, string> = {
  NO_VISITS: 'Нет посещений',
  MEMBERSHIP_EXPIRED: 'Абонемент истёк, не продлён',
  BOTH: 'Нет посещений и абонемент истёк',
};

interface Churn {
  asOf: string;
  thresholds: { noVisitDays: number; afterExpiryDays: number };
  totalClients: number;
  churnedCount: number;
  churnRatePct: number;
  items: {
    clientId: number;
    fullName: string;
    email: string;
    phone: string | null;
    lastVisitAt: string | null;
    daysSinceVisit: number | null;
    lastMembershipEnd: string | null;
    lastMembershipName: string | null;
    totalPaid: string | number;
    reason: string;
  }[];
  byMonth: { month: string; churned: number; total: number; ratePct: number }[];
}

export function ChurnPage() {
  const { t } = useI18n();
  const [asOf, setAsOf] = useState(todayIso());
  const [months, setMonths] = useState('6');
  const q = useQuery({
    queryKey: ['analytics', 'churn', asOf, months],
    queryFn: () =>
      api.get<Churn>('/analytics/churn', { asOf, months, sort: 'daysSinceVisit', order: 'desc' }),
  });
  return (
    <>
      <PageHeader
        title={t('Отток клиентов')}
        subtitle={t('Клиенты, которые перестали ходить в клуб или не продлили абонемент.')}
      />
      <Toolbar
        noRange
        exportPath="/analytics/churn/export.csv"
        exportQuery={{ asOf, months, sort: 'daysSinceVisit', order: 'desc' }}
        exportName="churn.csv"
        extra={
          <>
            <label>
              <span className="field-label">{t('На дату')}</span>
              <input
                type="date"
                value={asOf}
                onChange={(e) => e.target.value && setAsOf(e.target.value)}
              />
            </label>
            <label>
              <span className="field-label">{t('Месяцев в динамике')}</span>
              <select value={months} onChange={(e) => setMonths(e.target.value)}>
                {[3, 6, 12].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
      />
      <QueryState q={q}>
        {(d) => (
          <>
            <div className="stat-grid">
              <StatTile
                label={t('Доля оттока')}
                value={fmtNumber(d.churnRatePct, 1) + '%'}
                hint={t('{a} из {b} клиентов', { a: d.churnedCount, b: d.totalClients })}
              />
              <StatTile label={t('Клиентов в оттоке')} value={fmtNumber(d.churnedCount)} />
              <StatTile
                label={t('Порог: нет посещений')}
                value={t('{n} дн.', { n: d.thresholds.noVisitDays })}
              />
              <StatTile
                label={t('Порог: после окончания абонемента')}
                value={t('{n} дн.', { n: d.thresholds.afterExpiryDays })}
              />
            </div>
            <ChartFrame
              title={t('Динамика доли оттока по месяцам')}
              description={t('Доля клиентов в оттоке на последний день месяца.')}
              table={
                <DataTable
                  rows={d.byMonth}
                  rowKey={(r) => r.month}
                  columns={[
                    { header: t('Месяц'), render: (r) => r.month },
                    { header: t('В оттоке'), className: 'num', render: (r) => r.churned },
                    { header: t('Всего клиентов'), className: 'num', render: (r) => r.total },
                    {
                      header: t('Доля оттока'),
                      className: 'num',
                      render: (r) => fmtNumber(r.ratePct, 1) + '%',
                    },
                  ]}
                />
              }
            >
              <LineChart
                name={t('Доля оттока')}
                categories={d.byMonth.map((r) => fmtPeriod(r.month))}
                values={d.byMonth.map((r) => r.ratePct)}
              />
            </ChartFrame>
            <h2>{t('Клиенты в оттоке')}</h2>
            {d.items.length === 0 ? (
              <Empty title={t('Клиентов в оттоке нет')} />
            ) : (
              <DataTable
                rows={d.items}
                rowKey={(r) => r.clientId}
                columns={[
                  { header: t('Клиент'), render: (r) => r.fullName },
                  {
                    header: t('Контакты'),
                    render: (r) => r.email + (r.phone ? ', ' + r.phone : ''),
                  },
                  {
                    header: t('Последнее посещение'),
                    render: (r) => (r.lastVisitAt ? fmtDate(r.lastVisitAt) : t('не было')),
                  },
                  {
                    header: t('Дней без посещений'),
                    className: 'num',
                    render: (r) => r.daysSinceVisit ?? '-',
                  },
                  {
                    header: t('Последний абонемент'),
                    render: (r) =>
                      r.lastMembershipEnd
                        ? t('{name} до {date}', {
                            name: r.lastMembershipName ?? '-',
                            date: fmtDate(r.lastMembershipEnd),
                          })
                        : (r.lastMembershipName ?? '-'),
                  },
                  { header: t('Оплачено'), className: 'num', render: (r) => fmtMoney(r.totalPaid) },
                  {
                    header: t('Причина'),
                    className: 'wrap',
                    render: (r) => t(REASON[r.reason] ?? r.reason),
                  },
                ]}
              />
            )}
          </>
        )}
      </QueryState>
    </>
  );
}

interface Sales {
  totals: {
    revenue: string | number;
    paymentsCount: number;
    refunded: number;
    refundedAmount: string | number;
  };
  series: { period: string; revenue: string | number; count: number }[];
  byMembership: { membershipId: number; name: string; count: number; revenue: string | number }[];
  byMethod: { method: string; count: number; revenue: string | number }[];
}

export function SalesPage() {
  const { t } = useI18n();
  const [range, setRange] = useRange();
  const [groupBy, setGroupBy] = useState('day');
  const q = useQuery({
    queryKey: ['analytics', 'sales', range, groupBy],
    queryFn: () => api.get<Sales>('/analytics/sales', { ...range, groupBy }),
  });
  return (
    <>
      <PageHeader title={t('Продажи')} subtitle={t('Выручка по оплаченным платежам.')} />
      <Toolbar
        range={range}
        onRange={setRange}
        exportPath="/analytics/sales/export.csv"
        exportQuery={{ ...range, groupBy }}
        exportName="sales.csv"
        extra={<GroupSelect value={groupBy} onChange={setGroupBy} />}
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.series.length === 0}
        empty={<Empty title={t('Продаж в выбранном периоде нет')} />}
      >
        {(d) => (
          <>
            <div className="stat-grid">
              <StatTile label={t('Выручка')} value={fmtMoney(d.totals.revenue)} />
              <StatTile label={t('Платежей')} value={fmtNumber(d.totals.paymentsCount)} />
              <StatTile
                label={t('Возвратов')}
                value={fmtNumber(d.totals.refunded)}
                hint={t('на сумму {sum}', { sum: fmtMoney(d.totals.refundedAmount) })}
              />
            </div>
            <ChartFrame
              title={t('Выручка по периодам, BYN')}
              table={
                <DataTable
                  rows={d.series}
                  rowKey={(r) => r.period}
                  columns={[
                    { header: t('Период'), render: (r) => r.period },
                    { header: t('Платежей'), className: 'num', render: (r) => r.count },
                    { header: t('Выручка'), className: 'num', render: (r) => fmtMoney(r.revenue) },
                  ]}
                />
              }
            >
              <ColumnChart
                categories={d.series.map((r) => fmtPeriod(r.period))}
                series={[
                  {
                    name: t('Выручка'),
                    color: 'var(--viz-1)',
                    values: d.series.map((r) => Number(r.revenue)),
                  },
                ]}
                unit=" BYN"
              />
            </ChartFrame>
            <div className="grid grid-2">
              <ChartFrame
                title={t('Выручка по абонементам, BYN')}
                table={
                  <DataTable
                    rows={d.byMembership}
                    rowKey={(r) => r.membershipId}
                    columns={[
                      { header: t('Абонемент'), render: (r) => r.name },
                      { header: t('Продаж'), className: 'num', render: (r) => r.count },
                      {
                        header: t('Выручка'),
                        className: 'num',
                        render: (r) => fmtMoney(r.revenue),
                      },
                    ]}
                  />
                }
              >
                <HBarChart
                  items={d.byMembership.map((r) => ({
                    label: r.name,
                    value: Number(r.revenue),
                    display: fmtNumber(Number(r.revenue)),
                  }))}
                />
              </ChartFrame>
              <section className="card">
                <h2>{t('По способам оплаты')}</h2>
                <DataTable
                  rows={d.byMethod}
                  rowKey={(r) => r.method}
                  columns={[
                    {
                      header: t('Способ'),
                      render: (r) => t(PAYMENT_METHOD[r.method] ?? r.method),
                    },
                    { header: t('Платежей'), className: 'num', render: (r) => r.count },
                    { header: t('Выручка'), className: 'num', render: (r) => fmtMoney(r.revenue) },
                  ]}
                />
              </section>
            </div>
          </>
        )}
      </QueryState>
    </>
  );
}

interface Attendance {
  totals: {
    bookings: number;
    attended: number;
    missed: number;
    unmarked: number;
    attendanceRatePct: number;
  };
  series: { period: string; bookings: number; attended: number; missed: number }[];
  byType: { typeId: number; name: string; bookings: number; attended: number; missed: number }[];
}

export function AttendancePage() {
  const { t } = useI18n();
  const [range, setRange] = useRange();
  const [groupBy, setGroupBy] = useState('day');
  const q = useQuery({
    queryKey: ['analytics', 'attendance', range, groupBy],
    queryFn: () => api.get<Attendance>('/analytics/attendance', { ...range, groupBy }),
  });
  return (
    <>
      <PageHeader
        title={t('Посещаемость')}
        subtitle={t('Записи и отметки тренеров: пришёл или не пришёл.')}
      />
      <Toolbar
        range={range}
        onRange={setRange}
        exportPath="/analytics/attendance/export.csv"
        exportQuery={{ ...range, groupBy }}
        exportName="attendance.csv"
        extra={<GroupSelect value={groupBy} onChange={setGroupBy} />}
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.series.length === 0}
        empty={<Empty title={t('Записей в выбранном периоде нет')} />}
      >
        {(d) => (
          <>
            <div className="stat-grid">
              <StatTile label={t('Записей')} value={fmtNumber(d.totals.bookings)} />
              <StatTile label={t('Пришли')} value={fmtNumber(d.totals.attended)} />
              <StatTile label={t('Не пришли')} value={fmtNumber(d.totals.missed)} />
              <StatTile label={t('Без отметки')} value={fmtNumber(d.totals.unmarked)} />
              <StatTile
                label={t('Посещаемость')}
                value={fmtNumber(d.totals.attendanceRatePct, 1) + '%'}
              />
            </div>
            <ChartFrame
              title={t('Посещения по периодам')}
              legend={[
                { label: t('Пришли'), color: 'var(--viz-1)' },
                { label: t('Не пришли'), color: 'var(--viz-2)' },
              ]}
              table={
                <DataTable
                  rows={d.series}
                  rowKey={(r) => r.period}
                  columns={[
                    { header: t('Период'), render: (r) => r.period },
                    { header: t('Записей'), className: 'num', render: (r) => r.bookings },
                    { header: t('Пришли'), className: 'num', render: (r) => r.attended },
                    { header: t('Не пришли'), className: 'num', render: (r) => r.missed },
                  ]}
                />
              }
            >
              <ColumnChart
                stacked
                categories={d.series.map((r) => fmtPeriod(r.period))}
                series={[
                  {
                    name: t('Пришли'),
                    color: 'var(--viz-1)',
                    values: d.series.map((r) => r.attended),
                  },
                  {
                    name: t('Не пришли'),
                    color: 'var(--viz-2)',
                    values: d.series.map((r) => r.missed),
                  },
                ]}
              />
            </ChartFrame>
            <h2>{t('По типам тренировок')}</h2>
            <DataTable
              rows={d.byType}
              rowKey={(r) => r.typeId}
              columns={[
                { header: t('Тип'), render: (r) => r.name },
                { header: t('Записей'), className: 'num', render: (r) => r.bookings },
                { header: t('Пришли'), className: 'num', render: (r) => r.attended },
                { header: t('Не пришли'), className: 'num', render: (r) => r.missed },
              ]}
            />
          </>
        )}
      </QueryState>
    </>
  );
}

interface OrdersAnalytics {
  totals: {
    paidOrders: number;
    failedOrders: number;
    refundedOrders: number;
    conversionPct: number;
    revenue: number;
    subtotal: number;
    loyaltyDiscount: number;
    promoDiscount: number;
    discountSharePct: number;
    avgCheck: number;
    itemsSold: number;
    buyers: number;
  };
  series: { period: string; paid: number; failed: number; revenue: number; discounts: number }[];
  byCurrency: { currency: string; orders: number; revenue: number; amount: number }[];
  promoCodes: { code: string; uses: number; discount: number; revenue: number }[];
  topItems: { name: string; quantity: number; revenue: number }[];
  carts: {
    openCarts: number;
    units: number;
    value: number;
    top: { name: string; units: number }[];
  };
}

export function OrdersAnalyticsPage() {
  const { t } = useI18n();
  const [range, setRange] = useRange();
  const [groupBy, setGroupBy] = useState('day');
  const q = useQuery({
    queryKey: ['analytics', 'orders', range, groupBy],
    queryFn: () => api.get<OrdersAnalytics>('/analytics/orders', { ...range, groupBy }),
  });
  return (
    <>
      <PageHeader
        title={t('Заказы и скидки')}
        subtitle={t(
          'Конверсия оплаты, средний чек, эффективность промокодов, валюты оплаты и брошенные корзины.',
        )}
      />
      <Toolbar
        range={range}
        onRange={setRange}
        exportPath="/analytics/orders/export.csv"
        exportQuery={{ ...range, groupBy }}
        exportName="orders.csv"
        extra={<GroupSelect value={groupBy} onChange={setGroupBy} />}
      />
      <QueryState q={q}>
        {(d) => (
          <>
            <div className="stat-grid stat-grid-3">
              <StatTile
                label={t('Оплаченные заказы')}
                value={fmtNumber(d.totals.paidOrders)}
                hint={t('покупателей: {n}', { n: d.totals.buyers })}
              />
              <StatTile
                label={t('Конверсия оплаты')}
                value={fmtNumber(d.totals.conversionPct, 1) + '%'}
                hint={t('отклонено: {n}', { n: d.totals.failedOrders })}
              />
              <StatTile label={t('Средний чек')} value={fmtMoney(d.totals.avgCheck)} />
              <StatTile
                label={t('Выручка')}
                value={fmtMoney(d.totals.revenue)}
                hint={t('продано абонементов: {n}', { n: d.totals.itemsSold })}
              />
              <StatTile
                label={t('Скидки')}
                value={fmtMoney(d.totals.loyaltyDiscount + d.totals.promoDiscount)}
                hint={t('{pct}% от суммы до скидок', {
                  pct: fmtNumber(d.totals.discountSharePct, 1),
                })}
              />
              <StatTile
                label={t('Открытые корзины')}
                value={fmtNumber(d.carts.openCarts)}
                hint={t('на сумму {sum}', { sum: fmtMoney(d.carts.value) })}
              />
            </div>
            {d.series.length === 0 ? (
              <Empty title={t('Заказов в выбранном периоде нет')} />
            ) : (
              <ChartFrame
                title={t('Заказы по периодам')}
                legend={[
                  { label: t('Оплачено'), color: 'var(--viz-1)' },
                  { label: t('Отклонено'), color: 'var(--viz-2)' },
                ]}
                table={
                  <DataTable
                    rows={d.series}
                    rowKey={(r) => r.period}
                    columns={[
                      { header: t('Период'), render: (r) => r.period },
                      { header: t('Оплачено'), className: 'num', render: (r) => r.paid },
                      { header: t('Отклонено'), className: 'num', render: (r) => r.failed },
                      {
                        header: t('Выручка'),
                        className: 'num',
                        render: (r) => fmtMoney(r.revenue),
                      },
                      {
                        header: t('Скидки'),
                        className: 'num',
                        render: (r) => fmtMoney(r.discounts),
                      },
                    ]}
                  />
                }
              >
                <ColumnChart
                  categories={d.series.map((r) => fmtPeriod(r.period))}
                  series={[
                    {
                      name: t('Оплачено'),
                      color: 'var(--viz-1)',
                      values: d.series.map((r) => r.paid),
                    },
                    {
                      name: t('Отклонено'),
                      color: 'var(--viz-2)',
                      values: d.series.map((r) => r.failed),
                    },
                  ]}
                />
              </ChartFrame>
            )}
            <div className="grid grid-2">
              <ChartFrame
                title={t('Выручка по валютам оплаты, BYN')}
                table={
                  <DataTable
                    rows={d.byCurrency}
                    rowKey={(r) => r.currency}
                    columns={[
                      { header: t('Валюта'), render: (r) => r.currency },
                      { header: t('Заказы'), className: 'num', render: (r) => r.orders },
                      {
                        header: t('Выручка'),
                        className: 'num',
                        render: (r) => fmtMoney(r.revenue),
                      },
                      {
                        header: t('Сумма в валюте'),
                        className: 'num',
                        render: (r) => `${fmtNumber(r.amount, 2)} ${r.currency}`,
                      },
                    ]}
                  />
                }
              >
                <HBarChart
                  items={d.byCurrency.map((r) => ({
                    label: r.currency,
                    value: r.revenue,
                    display: fmtNumber(r.revenue),
                  }))}
                />
              </ChartFrame>
              <ChartFrame
                title={t('Самые продаваемые абонементы (шт.)')}
                table={
                  <DataTable
                    rows={d.topItems}
                    rowKey={(r) => r.name}
                    columns={[
                      { header: t('Абонемент'), render: (r) => r.name },
                      { header: t('Продано'), className: 'num', render: (r) => r.quantity },
                      {
                        header: t('Выручка'),
                        className: 'num',
                        render: (r) => fmtMoney(r.revenue),
                      },
                    ]}
                  />
                }
              >
                <HBarChart
                  items={d.topItems.map((r) => ({
                    label: r.name,
                    value: r.quantity,
                    display: String(r.quantity),
                  }))}
                />
              </ChartFrame>
            </div>
            <div className="grid grid-2">
              <section className="card">
                <h2>{t('Эффективность промокодов')}</h2>
                {d.promoCodes.length === 0 ? (
                  <Empty title={t('Промокоды в периоде не применялись')} />
                ) : (
                  <DataTable
                    rows={d.promoCodes}
                    rowKey={(r) => r.code}
                    columns={[
                      { header: t('Код'), render: (r) => <code>{r.code}</code> },
                      { header: t('Применений'), className: 'num', render: (r) => r.uses },
                      {
                        header: t('Скидка'),
                        className: 'num',
                        render: (r) => fmtMoney(r.discount),
                      },
                      {
                        header: t('Выручка'),
                        className: 'num',
                        render: (r) => fmtMoney(r.revenue),
                      },
                    ]}
                  />
                )}
              </section>
              <section className="card">
                <h2>{t('Брошенные корзины')}</h2>
                <p className="muted small">
                  {t('Клиентов с неоформленной корзиной: {n}, единиц: {u}.', {
                    n: d.carts.openCarts,
                    u: d.carts.units,
                  })}
                </p>
                {d.carts.top.length === 0 ? (
                  <Empty title={t('Открытых корзин нет')} />
                ) : (
                  <DataTable
                    rows={d.carts.top}
                    rowKey={(r) => r.name}
                    columns={[
                      { header: t('Абонемент'), render: (r) => r.name },
                      { header: t('В корзинах, шт.'), className: 'num', render: (r) => r.units },
                    ]}
                  />
                )}
              </section>
            </div>
          </>
        )}
      </QueryState>
    </>
  );
}
