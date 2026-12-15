import { env } from '../../config/env.js';
import { fmtDateTime, fmtNum, tr, type Lang } from '../../i18n/server.js';

export interface RenderedMail {
  template: string;
  subject: string;
  html: string;
  text: string;
}

const esc = (s: string): string =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

const appLink = (path: string): string => env.APP_URL.replace(/\/+$/, '') + path;

interface Block {
  p?: string;
  button?: { label: string; href: string };
  table?: { rows: Array<[string, string]>; total?: [string, string] };
  muted?: string;
}

function layout(
  lang: Lang,
  template: string,
  subject: string,
  name: string,
  blocks: Block[],
): RenderedMail {
  const greet = tr(lang, 'Здравствуйте, {name}!', { name });
  const footer1 = tr(lang, 'Это письмо отправлено автоматически, отвечать на него не нужно.');
  const footer2 = tr(lang, 'Фитнес-клуб Bison Fitness, Минск, пр-т Независимости, 1');

  const htmlBlocks = blocks
    .map((b) => {
      if (b.p) return `<p style="margin:0 0 14px;line-height:1.55">${esc(b.p)}</p>`;
      if (b.muted)
        return `<p style="margin:0 0 14px;line-height:1.5;color:#6b7280;font-size:13px">${esc(b.muted)}</p>`;
      if (b.button)
        return `<p style="margin:22px 0"><a href="${esc(b.button.href)}" style="background:#e4572e;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;display:inline-block">${esc(b.button.label)}</a></p>`;
      if (b.table) {
        const rows = b.table.rows
          .map(
            ([l, r]) =>
              `<tr><td style="padding:6px 0;border-bottom:1px solid #eee">${esc(l)}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right;white-space:nowrap">${esc(r)}</td></tr>`,
          )
          .join('');
        const total = b.table.total
          ? `<tr><td style="padding:10px 0;font-weight:700">${esc(b.table.total[0])}</td><td style="padding:10px 0;font-weight:700;text-align:right">${esc(b.table.total[1])}</td></tr>`
          : '';
        return `<table role="presentation" style="width:100%;border-collapse:collapse;margin:8px 0 18px;font-size:14px">${rows}${total}</table>`;
      }
      return '';
    })
    .join('\n');

  const html = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
<table role="presentation" style="width:100%;border-collapse:collapse"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" style="width:100%;max-width:560px;background:#fff;border-radius:12px;border-collapse:collapse">
<tr><td style="background:#1f2937;color:#fff;padding:18px 24px;border-radius:12px 12px 0 0;font-size:20px;font-weight:700">Bison Fitness</td></tr>
<tr><td style="padding:24px">
<h1 style="font-size:20px;margin:0 0 16px">${esc(subject)}</h1>
<p style="margin:0 0 14px">${esc(greet)}</p>
${htmlBlocks}
</td></tr>
<tr><td style="padding:16px 24px;border-top:1px solid #eee;color:#6b7280;font-size:12px;line-height:1.5">${esc(footer1)}<br>${esc(footer2)}</td></tr>
</table></td></tr></table></body></html>`;

  const textBlocks = blocks
    .map((b) => {
      if (b.p) return b.p;
      if (b.muted) return b.muted;
      if (b.button) return `${b.button.label}: ${b.button.href}`;
      if (b.table)
        return [
          ...b.table.rows.map(([l, r]) => `${l}: ${r}`),
          ...(b.table.total ? [`${b.table.total[0]}: ${b.table.total[1]}`] : []),
        ].join('\n');
      return '';
    })
    .join('\n\n');
  const text = `${greet}\n\n${textBlocks}\n\n--\n${footer1}\n${footer2}\n`;
  return { template, subject, html, text };
}

export const mailTemplates = {
  test(lang: Lang, name: string): RenderedMail {
    return layout(lang, 'test', tr(lang, 'Проверка отправки писем'), name, [
      { p: tr(lang, 'Если вы читаете это письмо, SMTP-сервер настроен правильно.') },
    ]);
  },

  welcome(lang: Lang, name: string, email: string): RenderedMail {
    return layout(lang, 'welcome', tr(lang, 'Добро пожаловать в Bison Fitness'), name, [
      { p: tr(lang, 'Регистрация прошла успешно. Ваш логин: {email}.', { email }) },
      {
        p: tr(
          lang,
          'В личном кабинете можно купить абонемент, записаться на занятия и посмотреть историю заказов.',
        ),
      },
      {
        button: {
          label: tr(lang, 'Открыть личный кабинет'),
          href: appLink('/cabinet/memberships'),
        },
      },
    ]);
  },

  passwordChanged(lang: Lang, name: string, byAdmin: boolean): RenderedMail {
    return layout(lang, 'password_changed', tr(lang, 'Пароль изменён'), name, [
      {
        p: tr(lang, 'Пароль от вашей учётной записи был изменён {when}.', {
          when: fmtDateTime(lang, new Date()),
        }),
      },
      ...(byAdmin ? [{ p: tr(lang, 'Пароль изменён администратором клуба.') }] : []),
      { p: tr(lang, 'Все ранее выданные сеансы входа завершены.') },
      {
        muted: tr(
          lang,
          'Если это были не вы, немедленно восстановите доступ по ссылке «Забыли пароль?» и сообщите администратору клуба.',
        ),
      },
    ]);
  },

  passwordReset(lang: Lang, name: string, token: string, minutes: number): RenderedMail {
    return layout(lang, 'password_reset', tr(lang, 'Восстановление пароля'), name, [
      {
        p: tr(
          lang,
          'Мы получили запрос на восстановление пароля. Нажмите кнопку, чтобы задать новый пароль.',
        ),
      },
      {
        button: {
          label: tr(lang, 'Задать новый пароль'),
          href: appLink(`/reset-password?token=${encodeURIComponent(token)}`),
        },
      },
      {
        muted: tr(lang, 'Ссылка действует {minutes} мин. и может быть использована один раз.', {
          minutes,
        }),
      },
      {
        muted: tr(
          lang,
          'Если вы не запрашивали восстановление, просто проигнорируйте это письмо: пароль не изменится.',
        ),
      },
    ]);
  },

  orderPaid(
    lang: Lang,
    name: string,
    order: {
      id: number;
      items: Array<{ name: string; quantity: number; lineTotal: string }>;
      loyaltyDiscount: string;
      promoDiscount: string;
      promoCode: string | null;
      total: string;
      currency: string;
      totalInCurrency: string;
    },
  ): RenderedMail {
    const money = (v: string, cur = 'BYN') => `${fmtNum(lang, Number(v))} ${cur}`;
    const rows: Array<[string, string]> = order.items.map((i) => [
      `${i.name} × ${i.quantity}`,
      money(i.lineTotal),
    ]);
    if (Number(order.loyaltyDiscount) > 0)
      rows.push([tr(lang, 'Скидка постоянного клиента'), `−${money(order.loyaltyDiscount)}`]);
    if (Number(order.promoDiscount) > 0)
      rows.push([
        tr(lang, 'Промокод {code}', { code: order.promoCode ?? '' }),
        `−${money(order.promoDiscount)}`,
      ]);
    const total: [string, string] =
      order.currency === 'BYN'
        ? [tr(lang, 'Итого, BYN'), money(order.total)]
        : [
            tr(lang, 'Итого, BYN'),
            `${money(order.total)} (${money(order.totalInCurrency, order.currency)})`,
          ];
    return layout(lang, 'order_paid', tr(lang, 'Заказ №{id} оплачен', { id: order.id }), name, [
      {
        p: tr(lang, 'Спасибо за покупку! Заказ №{id} оплачен, абонементы уже в личном кабинете.', {
          id: order.id,
        }),
      },
      { table: { rows, total } },
      { muted: tr(lang, 'Квитанция в формате PDF приложена к письму.') },
      {
        button: {
          label: tr(lang, 'Открыть личный кабинет'),
          href: appLink(`/cabinet/orders/${order.id}`),
        },
      },
    ]);
  },

  orderRefunded(lang: Lang, name: string, orderId: number, amount: string): RenderedMail {
    return layout(
      lang,
      'order_refunded',
      tr(lang, 'Возврат по заказу №{id}', { id: orderId }),
      name,
      [
        {
          p: tr(
            lang,
            'По заказу №{id} оформлен возврат на сумму {amount}. Абонементы из заказа отменены.',
            {
              id: orderId,
              amount: `${fmtNum(lang, Number(amount))} BYN`,
            },
          ),
        },
        {
          button: {
            label: tr(lang, 'Открыть личный кабинет'),
            href: appLink(`/cabinet/orders/${orderId}`),
          },
        },
      ],
    );
  },
};
