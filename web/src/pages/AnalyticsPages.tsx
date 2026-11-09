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
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const doExport = async () => {
    if (!exportPath) return;
    setBusy(true);
    try {
      await downloadFile(exportPath, exportQuery, exportName ?? 'export.csv');
      toast.success('Файл CSV сохранён');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="filters" aria-label="Параметры отчёта">
      {!noRange && range && onRange && (
        <>
          <label>
            <span className="field-label">С даты</span>
            <input
              type="date"
              value={range.from}
              max={range.to}
              onChange={(e) => e.target.value && onRange({ ...range, from: e.target.value })}
            />
          </label>
          <label>
            <span className="field-label">По дату</span>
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
          {busy ? 'Формируем файл...' : 'Скачать CSV'}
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
  return (
    <label>
      <span className="field-label">Группировка</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {GROUPS.map((g) => (
          <option key={g.v} value={g.v}>
            {g.l}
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
  const [range, setRange] = useRange();
  const q = useQuery({
    queryKey: ['analytics', 'summary', range],
    queryFn: () => api.get<Summary>('/analytics/summary', { ...range }),
  });
  return (
    <>
      <PageHeader title="Сводка" subtitle="Ключевые показатели клуба за выбранный период." />
      <Toolbar range={range} onRange={setRange} />
      <QueryState q={q}>
        {({ kpi }) => (
          <div className="stat-grid">
            <StatTile
              label="Активные клиенты"
              value={fmtNumber(kpi.activeClients)}
              hint={'новых за период: ' + kpi.newClients}
            />
            <StatTile
              label="Выручка"
              value={fmtMoney(kpi.revenue)}
              hint={'продаж: ' + kpi.salesCount}
            />
            <StatTile
              label="Записей на занятия"
              value={fmtNumber(kpi.bookingsCount)}
              hint={'предстоящих занятий: ' + kpi.upcomingWorkouts}
            />
            <StatTile
              label="Посещаемость"
              value={fmtNumber(kpi.attendanceRatePct, 1) + '%'}
              hint={'пришли ' + kpi.attendedCount + ', не пришли ' + kpi.missedCount}
            />
            <StatTile
              label="Средняя загрузка залов"
              value={fmtNumber(kpi.avgHallLoadPct, 1) + '%'}
            />
            <StatTile
              label="Клиенты в оттоке"
              value={fmtNumber(kpi.churnedCount)}
              hint={'доля оттока ' + fmtNumber(kpi.churnRatePct, 1) + '%'}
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
  const [range, setRange] = useRange();
  const q = useQuery({
    queryKey: ['analytics', 'hall', range],
    queryFn: () => api.get<HallLoad>('/analytics/hall-load', { ...range }),
  });
  return (
    <>
      <PageHeader
        title="Загрузка залов"
        subtitle="Доля занятых мест от вместимости занятий по дням недели и часам."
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
        empty={<Empty title="Нет занятий в выбранном периоде" />}
      >
        {(d) => (
          <>
            <ChartFrame
              title="Тепловая карта: день недели и час"
              description="Чем темнее ячейка, тем выше загрузка. Наведите курсор для подробностей."
              table={
                <DataTable
                  rows={d.heatmap}
                  rowKey={(c) => c.weekday + ':' + c.hour}
                  columns={[
                    { header: 'День', render: (c) => WEEKDAYS_SHORT[c.weekday - 1] },
                    { header: 'Час', className: 'num', render: (c) => c.hour + ':00' },
                    { header: 'Занято мест', className: 'num', render: (c) => c.bookedSeats },
                    { header: 'Вместимость', className: 'num', render: (c) => c.totalCapacity },
                    {
                      header: 'Загрузка',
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
              title="Загрузка по залам"
              table={
                <DataTable
                  rows={d.rooms}
                  rowKey={(r) => r.roomId}
                  columns={[
                    { header: 'Зал', render: (r) => r.roomName },
                    { header: 'Занятий', className: 'num', render: (r) => r.workoutsCount },
                    { header: 'Занято мест', className: 'num', render: (r) => r.bookedSeats },
                    { header: 'Вместимость', className: 'num', render: (r) => r.totalCapacity },
                    {
                      header: 'Загрузка',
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
  hours: { label: 'Часы занятий', fmt: (n: number) => fmtNumber(n, 1) + ' ч' },
  avgFillPct: { label: 'Средняя заполняемость', fmt: (n: number) => fmtNumber(n, 1) + '%' },
  uniqueClients: { label: 'Уникальные клиенты', fmt: (n: number) => fmtNumber(n) },
} as const;

export function TrainerLoadPage() {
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
        title="Загрузка тренеров"
        subtitle="Сравнение тренеров по числу занятий, часам, заполняемости и числу клиентов."
      />
      <Toolbar
        range={range}
        onRange={setRange}
        exportPath="/analytics/trainer-load/export.csv"
        exportQuery={{ ...range, sort: metric, order: 'desc' }}
        exportName="trainer-load.csv"
        extra={
          <label>
            <span className="field-label">Показатель</span>
            <select
              value={metric}
              onChange={(e) => setMetric(e.target.value as keyof typeof TRAINER_METRICS)}
            >
              {Object.entries(TRAINER_METRICS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title="Нет занятий в выбранном периоде" />}
      >
        {(d) => (
          <ChartFrame
            title={m.label + ' по тренерам'}
            table={
              <DataTable
                rows={d.items}
                rowKey={(r) => r.trainerId}
                columns={[
                  { header: 'Тренер', render: (r) => r.fullName },
                  { header: 'Занятий', className: 'num', render: (r) => r.workoutsCount },
                  { header: 'Часов', className: 'num', render: (r) => fmtNumber(r.hours, 1) },
                  {
                    header: 'Заполняемость',
                    className: 'num',
                    render: (r) => fmtNumber(r.avgFillPct, 1) + '%',
                  },
                  { header: 'Клиентов', className: 'num', render: (r) => r.uniqueClients },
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
                    Занятий: {r.workoutsCount}
                    <br />
                    Часов: {fmtNumber(r.hours, 1)}
                    <br />
                    Заполняемость: {fmtNumber(r.avgFillPct, 1)}%<br />
                    Клиентов: {r.uniqueClients}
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
        title="Отток клиентов"
        subtitle="Клиенты, которые перестали ходить в клуб или не продлили абонемент."
      />
      <Toolbar
        noRange
        exportPath="/analytics/churn/export.csv"
        exportQuery={{ asOf, months, sort: 'daysSinceVisit', order: 'desc' }}
        exportName="churn.csv"
        extra={
          <>
            <label>
              <span className="field-label">На дату</span>
              <input
                type="date"
                value={asOf}
                onChange={(e) => e.target.value && setAsOf(e.target.value)}
              />
            </label>
            <label>
              <span className="field-label">Месяцев в динамике</span>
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
                label="Доля оттока"
                value={fmtNumber(d.churnRatePct, 1) + '%'}
                hint={d.churnedCount + ' из ' + d.totalClients + ' клиентов'}
              />
              <StatTile label="Клиентов в оттоке" value={fmtNumber(d.churnedCount)} />
              <StatTile label="Порог: нет посещений" value={d.thresholds.noVisitDays + ' дн.'} />
              <StatTile
                label="Порог: после окончания абонемента"
                value={d.thresholds.afterExpiryDays + ' дн.'}
              />
            </div>
            <ChartFrame
              title="Динамика доли оттока по месяцам"
              description="Доля клиентов в оттоке на последний день месяца."
              table={
                <DataTable
                  rows={d.byMonth}
                  rowKey={(r) => r.month}
                  columns={[
                    { header: 'Месяц', render: (r) => r.month },
                    { header: 'В оттоке', className: 'num', render: (r) => r.churned },
                    { header: 'Всего клиентов', className: 'num', render: (r) => r.total },
                    {
                      header: 'Доля оттока',
                      className: 'num',
                      render: (r) => fmtNumber(r.ratePct, 1) + '%',
                    },
                  ]}
                />
              }
            >
              <LineChart
                name="Доля оттока"
                categories={d.byMonth.map((r) => fmtPeriod(r.month))}
                values={d.byMonth.map((r) => r.ratePct)}
              />
            </ChartFrame>
            <h2>Клиенты в оттоке</h2>
            {d.items.length === 0 ? (
              <Empty title="Клиентов в оттоке нет" />
            ) : (
              <DataTable
                rows={d.items}
                rowKey={(r) => r.clientId}
                columns={[
                  { header: 'Клиент', render: (r) => r.fullName },
                  { header: 'Контакты', render: (r) => r.email + (r.phone ? ', ' + r.phone : '') },
                  {
                    header: 'Последнее посещение',
                    render: (r) => (r.lastVisitAt ? fmtDate(r.lastVisitAt) : 'не было'),
                  },
                  {
                    header: 'Дней без посещений',
                    className: 'num',
                    render: (r) => r.daysSinceVisit ?? '-',
                  },
                  {
                    header: 'Последний абонемент',
                    render: (r) =>
                      (r.lastMembershipName ?? '-') +
                      (r.lastMembershipEnd ? ' до ' + fmtDate(r.lastMembershipEnd) : ''),
                  },
                  { header: 'Оплачено', className: 'num', render: (r) => fmtMoney(r.totalPaid) },
                  {
                    header: 'Причина',
                    className: 'wrap',
                    render: (r) => REASON[r.reason] ?? r.reason,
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
  const [range, setRange] = useRange();
  const [groupBy, setGroupBy] = useState('day');
  const q = useQuery({
    queryKey: ['analytics', 'sales', range, groupBy],
    queryFn: () => api.get<Sales>('/analytics/sales', { ...range, groupBy }),
  });
  return (
    <>
      <PageHeader title="Продажи" subtitle="Выручка по оплаченным платежам." />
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
        empty={<Empty title="Продаж в выбранном периоде нет" />}
      >
        {(d) => (
          <>
            <div className="stat-grid">
              <StatTile label="Выручка" value={fmtMoney(d.totals.revenue)} />
              <StatTile label="Платежей" value={fmtNumber(d.totals.paymentsCount)} />
              <StatTile
                label="Возвратов"
                value={fmtNumber(d.totals.refunded)}
                hint={'на сумму ' + fmtMoney(d.totals.refundedAmount)}
              />
            </div>
            <ChartFrame
              title="Выручка по периодам, BYN"
              table={
                <DataTable
                  rows={d.series}
                  rowKey={(r) => r.period}
                  columns={[
                    { header: 'Период', render: (r) => r.period },
                    { header: 'Платежей', className: 'num', render: (r) => r.count },
                    { header: 'Выручка', className: 'num', render: (r) => fmtMoney(r.revenue) },
                  ]}
                />
              }
            >
              <ColumnChart
                categories={d.series.map((r) => fmtPeriod(r.period))}
                series={[
                  {
                    name: 'Выручка',
                    color: 'var(--viz-1)',
                    values: d.series.map((r) => Number(r.revenue)),
                  },
                ]}
                unit=" BYN"
              />
            </ChartFrame>
            <div className="grid grid-2">
              <ChartFrame
                title="Выручка по абонементам, BYN"
                table={
                  <DataTable
                    rows={d.byMembership}
                    rowKey={(r) => r.membershipId}
                    columns={[
                      { header: 'Абонемент', render: (r) => r.name },
                      { header: 'Продаж', className: 'num', render: (r) => r.count },
                      { header: 'Выручка', className: 'num', render: (r) => fmtMoney(r.revenue) },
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
                <h2>По способам оплаты</h2>
                <DataTable
                  rows={d.byMethod}
                  rowKey={(r) => r.method}
                  columns={[
                    { header: 'Способ', render: (r) => PAYMENT_METHOD[r.method] ?? r.method },
                    { header: 'Платежей', className: 'num', render: (r) => r.count },
                    { header: 'Выручка', className: 'num', render: (r) => fmtMoney(r.revenue) },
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
  const [range, setRange] = useRange();
  const [groupBy, setGroupBy] = useState('day');
  const q = useQuery({
    queryKey: ['analytics', 'attendance', range, groupBy],
    queryFn: () => api.get<Attendance>('/analytics/attendance', { ...range, groupBy }),
  });
  return (
    <>
      <PageHeader
        title="Посещаемость"
        subtitle="Записи и отметки тренеров: пришёл или не пришёл."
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
        empty={<Empty title="Записей в выбранном периоде нет" />}
      >
        {(d) => (
          <>
            <div className="stat-grid">
              <StatTile label="Записей" value={fmtNumber(d.totals.bookings)} />
              <StatTile label="Пришли" value={fmtNumber(d.totals.attended)} />
              <StatTile label="Не пришли" value={fmtNumber(d.totals.missed)} />
              <StatTile label="Без отметки" value={fmtNumber(d.totals.unmarked)} />
              <StatTile
                label="Посещаемость"
                value={fmtNumber(d.totals.attendanceRatePct, 1) + '%'}
              />
            </div>
            <ChartFrame
              title="Посещения по периодам"
              legend={[
                { label: 'Пришли', color: 'var(--viz-1)' },
                { label: 'Не пришли', color: 'var(--viz-2)' },
              ]}
              table={
                <DataTable
                  rows={d.series}
                  rowKey={(r) => r.period}
                  columns={[
                    { header: 'Период', render: (r) => r.period },
                    { header: 'Записей', className: 'num', render: (r) => r.bookings },
                    { header: 'Пришли', className: 'num', render: (r) => r.attended },
                    { header: 'Не пришли', className: 'num', render: (r) => r.missed },
                  ]}
                />
              }
            >
              <ColumnChart
                stacked
                categories={d.series.map((r) => fmtPeriod(r.period))}
                series={[
                  {
                    name: 'Пришли',
                    color: 'var(--viz-1)',
                    values: d.series.map((r) => r.attended),
                  },
                  {
                    name: 'Не пришли',
                    color: 'var(--viz-2)',
                    values: d.series.map((r) => r.missed),
                  },
                ]}
              />
            </ChartFrame>
            <h2>По типам тренировок</h2>
            <DataTable
              rows={d.byType}
              rowKey={(r) => r.typeId}
              columns={[
                { header: 'Тип', render: (r) => r.name },
                { header: 'Записей', className: 'num', render: (r) => r.bookings },
                { header: 'Пришли', className: 'num', render: (r) => r.attended },
                { header: 'Не пришли', className: 'num', render: (r) => r.missed },
              ]}
            />
          </>
        )}
      </QueryState>
    </>
  );
}
