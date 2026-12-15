import type {
  AttendanceAnalytics,
  ChurnAnalytics,
  HallLoadAnalytics,
  OrdersAnalytics,
  SalesAnalytics,
  SummaryAnalytics,
  TrainerLoadAnalytics,
} from '../services/analyticsService.js';
import { fmtDate, fmtNum, tr, type Lang } from '../i18n/server.js';
import {
  addFooters,
  banner,
  barChart,
  bullets,
  createDoc,
  donut,
  h2,
  h3,
  hBarChart,
  heatmap,
  kpiGrid,
  lineChart,
  paragraph,
  table,
  toBuffer,
} from './pdfKit.js';

export const REPORT_SECTIONS = [
  'summary',
  'sales',
  'orders',
  'attendance',
  'hall-load',
  'trainer-load',
  'churn',
] as const;
export type ReportSection = (typeof REPORT_SECTIONS)[number];

export interface ReportData {
  from: string;
  to: string;
  groupBy: 'day' | 'week' | 'month';
  author: string;
  sections: ReportSection[];
  summary?: SummaryAnalytics;
  sales?: SalesAnalytics;
  orders?: OrdersAnalytics;
  attendance?: AttendanceAnalytics;
  hallLoad?: HallLoadAnalytics;
  trainerLoad?: TrainerLoadAnalytics;
  churn?: ChurnAnalytics;
}

const METHOD: Record<string, string> = {
  CARD_DEMO: 'Карта (демо)',
  CASH: 'Наличные',
  TRANSFER: 'Перевод',
};
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

function periodLabel(period: string, unit: ReportData['groupBy'], lang: Lang): string {
  const [y, m, d] = period.split('-');
  const sep = lang === 'en' ? '/' : '.';
  return unit === 'month' ? `${m}${sep}${y}` : `${d}${sep}${m}`;
}

export async function renderAnalyticsReportPdf(data: ReportData, lang: Lang): Promise<Buffer> {
  const title = tr(lang, 'Аналитический отчёт');
  const doc = createDoc(title, lang);
  const n = (v: number, digits = 0) => fmtNum(lang, v, digits);
  const money = (v: number) => fmtNum(lang, v, 2);
  const pct = (v: number) => `${fmtNum(lang, v, 1)}%`;
  const share = (part: number, total: number) => (total > 0 ? pct((100 * part) / total) : '—');
  const conclusions: string[] = [];

  banner(doc, title, [
    tr(lang, 'Период: {from} — {to}', {
      from: fmtDate(lang, data.from),
      to: fmtDate(lang, data.to),
    }),
    tr(lang, 'Сформировал: {name}', { name: data.author }),
  ]);

  const has = (s: ReportSection) => data.sections.includes(s);

  if (has('summary') && data.summary) {
    const k = data.summary.kpi;
    h2(doc, tr(lang, 'Ключевые показатели'));
    const kpis = [
      { label: tr(lang, 'Активные клиенты'), value: n(k.activeClients) },
      { label: tr(lang, 'Новые клиенты'), value: n(k.newClients) },
      { label: tr(lang, 'Продажи'), value: n(k.salesCount) },
      { label: tr(lang, 'Выручка, BYN'), value: money(k.revenue) },
      { label: tr(lang, 'Записи'), value: n(k.bookingsCount) },
      {
        label: tr(lang, 'Посещаемость'),
        value: pct(k.attendanceRatePct),
        hint: `${n(k.attendedCount)} / ${n(k.missedCount)}`,
      },
      { label: tr(lang, 'Загрузка залов'), value: pct(k.avgHallLoadPct) },
      { label: tr(lang, 'Отток'), value: pct(k.churnRatePct), hint: n(k.churnedCount) },
    ];
    if (data.orders) {
      kpis.push(
        { label: tr(lang, 'Заказы'), value: n(data.orders.totals.paidOrders) },
        { label: tr(lang, 'Средний чек, BYN'), value: money(data.orders.totals.avgCheck) },
        {
          label: tr(lang, 'Скидки, BYN'),
          value: money(data.orders.totals.loyaltyDiscount + data.orders.totals.promoDiscount),
        },
        { label: tr(lang, 'Предстоящие занятия'), value: n(k.upcomingWorkouts) },
      );
    }
    kpiGrid(doc, kpis, 4);
    conclusions.push(
      tr(lang, 'Явка на записанные занятия {pct}%.', { pct: n(k.attendanceRatePct, 1) }),
    );
    const verdict =
      k.avgHallLoadPct < 40
        ? tr(lang, 'есть резерв для новых занятий')
        : k.avgHallLoadPct <= 85
          ? tr(lang, 'залы загружены оптимально')
          : tr(lang, 'залы перегружены, стоит расширить расписание');
    conclusions.push(
      tr(lang, 'Средняя загрузка залов {pct}%: {verdict}.', {
        pct: n(k.avgHallLoadPct, 1),
        verdict,
      }),
    );
  }

  if (has('sales') && data.sales) {
    const s = data.sales;
    h2(doc, tr(lang, 'Продажи'));
    kpiGrid(doc, [
      { label: tr(lang, 'Выручка, BYN'), value: money(s.totals.revenue) },
      { label: tr(lang, 'Кол-во продаж'), value: n(s.totals.paymentsCount) },
      {
        label: tr(lang, 'Средний чек, BYN'),
        value: money(s.totals.paymentsCount ? s.totals.revenue / s.totals.paymentsCount : 0),
      },
      {
        label: tr(lang, 'Возвраты'),
        value: n(s.totals.refunded),
        hint: `${money(s.totals.refundedAmount)} BYN`,
      },
    ]);
    if (s.series.length > 0)
      barChart(
        doc,
        s.series.map((x) => periodLabel(x.period, data.groupBy, lang)),
        [{ name: tr(lang, 'Выручка, BYN'), values: s.series.map((x) => x.revenue) }],
        { title: tr(lang, 'Выручка по периодам, BYN') },
      );
    const totalRev = s.byMembership.reduce((a, b) => a + b.revenue, 0);
    h3(doc, tr(lang, 'Продажи по абонементам'));
    table(
      doc,
      [
        { header: tr(lang, 'Абонемент'), width: 0.46 },
        { header: tr(lang, 'Кол-во продаж'), width: 0.16, align: 'right' },
        { header: tr(lang, 'Выручка, BYN'), width: 0.22, align: 'right' },
        { header: tr(lang, 'Доля'), width: 0.16, align: 'right' },
      ],
      s.byMembership.map((m) => [m.name, n(m.count), money(m.revenue), share(m.revenue, totalRev)]),
      {
        total: [
          tr(lang, 'Итого, BYN'),
          n(s.byMembership.reduce((a, b) => a + b.count, 0)),
          money(totalRev),
          '100%',
        ],
        emptyText: tr(lang, 'Нет данных за период'),
      },
    );
    donut(
      doc,
      s.byMethod.map((m) => ({
        label: tr(lang, METHOD[m.method] ?? m.method),
        value: m.revenue,
        text: `${money(m.revenue)} BYN`,
      })),
      { title: tr(lang, 'Способы оплаты'), pct },
    );
    const best = s.byMembership[0];
    if (best)
      conclusions.push(
        tr(lang, 'Самый популярный абонемент: «{name}» ({count} продаж).', {
          name: best.name,
          count: best.count,
        }),
      );
  }

  if (has('orders') && data.orders) {
    const o = data.orders;
    h2(doc, tr(lang, 'Заказы, скидки и валюты'));
    kpiGrid(doc, [
      { label: tr(lang, 'Оплаченные заказы'), value: n(o.totals.paidOrders) },
      { label: tr(lang, 'Неуспешные оплаты'), value: n(o.totals.failedOrders) },
      { label: tr(lang, 'Конверсия оплаты'), value: pct(o.totals.conversionPct) },
      { label: tr(lang, 'Средний чек, BYN'), value: money(o.totals.avgCheck) },
      { label: tr(lang, 'Выручка, BYN'), value: money(o.totals.revenue) },
      { label: tr(lang, 'Скидка постоянного клиента'), value: money(o.totals.loyaltyDiscount) },
      { label: tr(lang, 'Промокоды'), value: money(o.totals.promoDiscount) },
      { label: tr(lang, 'Доля скидок'), value: pct(o.totals.discountSharePct) },
    ]);
    if (o.series.length > 0)
      barChart(
        doc,
        o.series.map((x) => periodLabel(x.period, data.groupBy, lang)),
        [
          { name: tr(lang, 'Оплаченные заказы'), values: o.series.map((x) => x.paid) },
          { name: tr(lang, 'Неуспешные оплаты'), values: o.series.map((x) => x.failed) },
        ],
        { title: tr(lang, 'Заказы'), height: 120 },
      );
    donut(
      doc,
      o.byCurrency.map((c) => ({
        label: c.currency,
        value: c.revenue,
        text: `${money(c.revenue)} BYN`,
      })),
      { title: tr(lang, 'Заказы по валютам оплаты'), pct },
    );
    table(
      doc,
      [
        { header: tr(lang, 'Валюта'), width: 0.2 },
        { header: tr(lang, 'Заказы'), width: 0.2, align: 'right' },
        { header: tr(lang, 'Выручка, BYN'), width: 0.3, align: 'right' },
        { header: tr(lang, 'Сумма в валюте'), width: 0.3, align: 'right' },
      ],
      o.byCurrency.map((c) => [
        c.currency,
        n(c.orders),
        money(c.revenue),
        `${money(c.amount)} ${c.currency}`,
      ]),
      { emptyText: tr(lang, 'Нет данных за период') },
    );
    h3(doc, tr(lang, 'Промокоды'));
    table(
      doc,
      [
        { header: tr(lang, 'Код'), width: 0.3 },
        { header: tr(lang, 'Применений'), width: 0.2, align: 'right' },
        { header: tr(lang, 'Сумма скидки, BYN'), width: 0.25, align: 'right' },
        { header: tr(lang, 'Выручка, BYN'), width: 0.25, align: 'right' },
      ],
      o.promoCodes.map((p) => [p.code, n(p.uses), money(p.discount), money(p.revenue)]),
      { emptyText: tr(lang, 'Нет данных за период') },
    );
    if (o.totals.subtotal > 0)
      conclusions.push(
        tr(lang, 'Скидки по заказам составили {amount} BYN ({pct}% от суммы до скидок).', {
          amount: money(o.totals.loyaltyDiscount + o.totals.promoDiscount),
          pct: n(o.totals.discountSharePct, 1),
        }),
      );
  }

  if (has('attendance') && data.attendance) {
    const a = data.attendance;
    h2(doc, tr(lang, 'Посещаемость'));
    kpiGrid(doc, [
      { label: tr(lang, 'Записано'), value: n(a.totals.bookings) },
      { label: tr(lang, 'Пришли'), value: n(a.totals.attended) },
      { label: tr(lang, 'Не пришли'), value: n(a.totals.missed) },
      { label: tr(lang, 'Явка'), value: pct(a.totals.attendanceRatePct) },
    ]);
    if (a.series.length > 0)
      lineChart(
        doc,
        a.series.map((x) => periodLabel(x.period, data.groupBy, lang)),
        [
          { name: tr(lang, 'Записано'), values: a.series.map((x) => x.bookings) },
          { name: tr(lang, 'Пришли'), values: a.series.map((x) => x.attended) },
          { name: tr(lang, 'Не пришли'), values: a.series.map((x) => x.missed) },
        ],
        { title: tr(lang, 'Записи и посещения по периодам') },
      );
    table(
      doc,
      [
        { header: tr(lang, 'Тип тренировки'), width: 0.4 },
        { header: tr(lang, 'Записано'), width: 0.15, align: 'right' },
        { header: tr(lang, 'Пришли'), width: 0.15, align: 'right' },
        { header: tr(lang, 'Не пришли'), width: 0.15, align: 'right' },
        { header: tr(lang, 'Явка'), width: 0.15, align: 'right' },
      ],
      a.byType.map((t) => [
        t.name,
        n(t.bookings),
        n(t.attended),
        n(t.missed),
        share(t.attended, t.attended + t.missed),
      ]),
      { emptyText: tr(lang, 'Нет данных за период') },
    );
  }

  if (has('hall-load') && data.hallLoad) {
    const h = data.hallLoad;
    h2(doc, tr(lang, 'Загрузка залов'));
    hBarChart(
      doc,
      h.rooms.map((r) => ({ label: r.roomName, value: r.loadPct, text: pct(r.loadPct) })),
      { max: 100, title: tr(lang, 'Загрузка по залам, %') },
    );
    table(
      doc,
      [
        { header: tr(lang, 'Зал'), width: 0.4 },
        { header: tr(lang, 'Занятий'), width: 0.15, align: 'right' },
        { header: tr(lang, 'Занято мест'), width: 0.15, align: 'right' },
        { header: tr(lang, 'Мест всего'), width: 0.15, align: 'right' },
        { header: tr(lang, 'Загрузка'), width: 0.15, align: 'right' },
      ],
      h.rooms.map((r) => [
        r.roomName,
        n(r.workoutsCount),
        n(r.bookedSeats),
        n(r.totalCapacity),
        pct(r.loadPct),
      ]),
    );
    const hours = [...new Set(h.heatmap.map((c) => c.hour))].sort((a, b) => a - b);
    if (hours.length > 0) {
      const cell = new Map(h.heatmap.map((c) => [`${c.weekday}:${c.hour}`, c.loadPct]));
      heatmap(
        doc,
        WEEKDAYS.map((d) => tr(lang, d)),
        hours.map((x) => `${x}:00`),
        (row, col) => cell.get(`${row + 1}:${hours[col]}`) ?? null,
        { title: tr(lang, 'Тепловая карта загрузки (день недели × час), %') },
      );
    }
    const busiest = [...h.rooms].sort((a, b) => b.loadPct - a.loadPct)[0];
    if (busiest)
      conclusions.push(
        tr(lang, 'Самый загруженный зал: «{name}» ({pct}%).', {
          name: busiest.roomName,
          pct: n(busiest.loadPct, 1),
        }),
      );
  }

  if (has('trainer-load') && data.trainerLoad) {
    const t = data.trainerLoad;
    h2(doc, tr(lang, 'Загрузка тренеров'));
    hBarChart(
      doc,
      t.items
        .slice(0, 12)
        .map((x) => ({
          label: x.fullName,
          value: x.hours,
          text: `${n(x.hours, 1)} ${tr(lang, 'ч')}`,
        })),
      { title: tr(lang, 'Часы') },
    );
    table(
      doc,
      [
        { header: tr(lang, 'Тренер'), width: 0.36 },
        { header: tr(lang, 'Занятий'), width: 0.14, align: 'right' },
        { header: tr(lang, 'Часы'), width: 0.14, align: 'right' },
        { header: tr(lang, 'Заполняемость'), width: 0.18, align: 'right' },
        { header: tr(lang, 'Уник. клиентов'), width: 0.18, align: 'right' },
      ],
      t.items.map((x) => [
        x.fullName,
        n(x.workoutsCount),
        n(x.hours, 1),
        pct(x.avgFillPct),
        n(x.uniqueClients),
      ]),
    );
  }

  if (has('churn') && data.churn) {
    const c = data.churn;
    h2(doc, tr(lang, 'Отток клиентов'));
    paragraph(
      doc,
      tr(lang, 'В оттоке: {n} из {total} ({pct}%)', {
        n: c.churnedCount,
        total: c.totalClients,
        pct: n(c.churnRatePct, 1),
      }),
    );
    doc.moveDown(0.4);
    if (c.byMonth.length > 0)
      lineChart(
        doc,
        c.byMonth.map((m) => periodLabel(`${m.month}-01`, 'month', lang)),
        [{ name: tr(lang, 'Отток'), values: c.byMonth.map((m) => m.ratePct) }],
        { title: tr(lang, 'Динамика оттока по месяцам, %'), height: 110 },
      );
    h3(doc, tr(lang, 'Клиенты в зоне риска (топ-15)'));
    table(
      doc,
      [
        { header: tr(lang, 'Клиент'), width: 0.32 },
        { header: tr(lang, 'Последний визит'), width: 0.18, align: 'center' },
        { header: tr(lang, 'Дней без визитов'), width: 0.16, align: 'right' },
        { header: tr(lang, 'Абонемент'), width: 0.18 },
        { header: tr(lang, 'Оплачено, BYN'), width: 0.16, align: 'right' },
      ],
      c.items
        .slice(0, 15)
        .map((x) => [
          x.fullName,
          x.lastVisitAt ? fmtDate(lang, new Date(x.lastVisitAt)) : '—',
          x.daysSinceVisit === null ? '—' : n(x.daysSinceVisit),
          x.lastMembershipName ?? '—',
          money(x.totalPaid),
        ]),
      { emptyText: tr(lang, 'Нет данных за период') },
    );
    if (c.churnedCount > 0)
      conclusions.push(
        tr(
          lang,
          'Отток {pct}%: {n} клиентов требуют внимания (звонок, персональное предложение).',
          {
            pct: n(c.churnRatePct, 1),
            n: c.churnedCount,
          },
        ),
      );
  }

  if (conclusions.length > 0) {
    h2(doc, tr(lang, 'Выводы'));
    bullets(doc, conclusions);
  }

  addFooters(doc, lang);
  return toBuffer(doc);
}
