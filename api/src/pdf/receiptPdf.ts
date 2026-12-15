import type { OrderDto } from '../services/orderService.js';
import { fmtDate, fmtDateTime, fmtNum, tr, type Lang } from '../i18n/server.js';
import {
  addFooters,
  banner,
  C,
  createDoc,
  h2,
  kpiGrid,
  paragraph,
  table,
  toBuffer,
} from './pdfKit.js';

const STATUS: Record<string, string> = {
  PAID: 'Оплачен',
  FAILED: 'Ошибка оплаты',
  REFUNDED: 'Возвращён',
};

export async function renderReceiptPdf(order: OrderDto, lang: Lang): Promise<Buffer> {
  const title = `${tr(lang, 'Квитанция')} · ${tr(lang, 'Заказ №{id}', { id: order.id })}`;
  const doc = createDoc(title, lang);
  const money = (v: string | number, cur = 'BYN') => `${fmtNum(lang, Number(v))} ${cur}`;

  banner(doc, title, [
    `${tr(lang, 'Дата заказа')}: ${fmtDateTime(lang, new Date(order.createdAt))}`,
    `${tr(lang, 'Статус')}: ${tr(lang, STATUS[order.status] ?? order.status)}`,
  ]);

  paragraph(doc, `${tr(lang, 'Клиент')}: ${order.clientName} · ${order.clientEmail}`);
  doc.moveDown(0.6);
  kpiGrid(
    doc,
    [
      { label: tr(lang, 'Итого, BYN'), value: money(order.total) },
      {
        label: tr(lang, 'Валюта'),
        value: money(order.totalInCurrency, order.currency),
        hint:
          order.currency === 'BYN'
            ? undefined
            : `1 ${order.currency} = ${fmtNum(lang, order.exchangeRate, 4)} BYN`,
      },
      {
        label: tr(lang, 'Дата оплаты'),
        value: order.paidAt ? fmtDate(lang, new Date(order.paidAt)) : '—',
      },
    ],
    3,
  );

  h2(doc, tr(lang, 'Заказ №{id}', { id: order.id }));
  const rows = order.items.map((i) => [
    i.name,
    money(i.unitPrice),
    String(i.quantity),
    money(i.lineTotal),
  ]);
  const extra: string[][] = [[tr(lang, 'Подытог'), '', '', money(order.subtotal)]];
  if (Number(order.loyaltyDiscount) > 0)
    extra.push([
      tr(lang, 'Скидка постоянного клиента'),
      '',
      '',
      `−${money(order.loyaltyDiscount)}`,
    ]);
  if (Number(order.promoDiscount) > 0)
    extra.push([
      tr(lang, 'Промокод {code}', { code: order.promoCode ?? '' }),
      '',
      '',
      `−${money(order.promoDiscount)}`,
    ]);
  table(
    doc,
    [
      { header: tr(lang, 'Позиция'), width: 0.5 },
      { header: tr(lang, 'Цена'), width: 0.18, align: 'right' },
      { header: tr(lang, 'Кол-во'), width: 0.12, align: 'center' },
      { header: tr(lang, 'Сумма'), width: 0.2, align: 'right' },
    ],
    [...rows, ...extra],
    { total: [tr(lang, 'Итого, BYN'), '', '', money(order.total)] },
  );
  if (order.currency !== 'BYN') {
    paragraph(
      doc,
      `${tr(lang, 'К оплате в {currency} (курс {rate})', {
        currency: order.currency,
        rate: fmtNum(lang, order.exchangeRate, 4),
      })}: ${money(order.totalInCurrency, order.currency)}`,
    );
  }

  if (order.memberships.length > 0) {
    h2(doc, tr(lang, 'Оформленные абонементы'));
    table(
      doc,
      [
        { header: tr(lang, 'Абонемент'), width: 0.4 },
        { header: tr(lang, 'Действует с'), width: 0.2, align: 'center' },
        { header: tr(lang, 'Действует по'), width: 0.2, align: 'center' },
        { header: tr(lang, 'Сумма'), width: 0.2, align: 'right' },
      ],
      order.memberships.map((m) => [
        m.name,
        fmtDate(lang, m.startDate),
        fmtDate(lang, m.endDate),
        money(m.amount),
      ]),
    );
  }

  doc.moveDown(0.5);
  paragraph(doc, tr(lang, 'Способ оплаты: банковская карта (демо-режим).'), {
    muted: true,
    size: 8.5,
  });
  paragraph(doc, tr(lang, 'Фитнес-клуб Bison Fitness, Минск, пр-т Независимости, 1'), {
    muted: true,
    size: 8.5,
  });
  doc.fillColor(C.ink);

  addFooters(doc, lang);
  return toBuffer(doc);
}
