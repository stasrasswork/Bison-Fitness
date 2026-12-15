// Server-side translations for e-mails and PDF documents.
// As in the web app, the Russian text is the key; English is looked up in EN.
export type Lang = 'ru' | 'en';
export const LANGS: Lang[] = ['ru', 'en'];

export function normalizeLang(value: unknown): Lang {
  if (typeof value !== 'string') return 'ru';
  return value.toLowerCase().startsWith('en') ? 'en' : 'ru';
}

const EN: Record<string, string> = {
  // e-mail: common
  'Здравствуйте, {name}!': 'Hello, {name}!',
  'Это письмо отправлено автоматически, отвечать на него не нужно.':
    'This message was sent automatically, please do not reply.',
  'Фитнес-клуб Bison Fitness, Минск, пр-т Независимости, 1':
    'Bison Fitness club, Minsk, Nezavisimosti Ave, 1',
  'Открыть личный кабинет': 'Open my account',
  'Проверка отправки писем': 'E-mail delivery test',
  'Если вы читаете это письмо, SMTP-сервер настроен правильно.':
    'If you are reading this message, the SMTP server is configured correctly.',
  // welcome
  'Добро пожаловать в Bison Fitness': 'Welcome to Bison Fitness',
  'Регистрация прошла успешно. Ваш логин: {email}.':
    'Your registration was successful. Your login: {email}.',
  'В личном кабинете можно купить абонемент, записаться на занятия и посмотреть историю заказов.':
    'In your account you can buy a membership, book classes and view your order history.',
  // password changed
  'Пароль изменён': 'Your password has been changed',
  'Пароль от вашей учётной записи был изменён {when}.':
    'The password for your account was changed on {when}.',
  'Пароль изменён администратором клуба.': 'The password was changed by a club administrator.',
  'Все ранее выданные сеансы входа завершены.': 'All previous sign-in sessions have been ended.',
  'Если это были не вы, немедленно восстановите доступ по ссылке «Забыли пароль?» и сообщите администратору клуба.':
    'If this was not you, restore access right away using the "Forgot password?" link and contact the club administrator.',
  // reset
  'Восстановление пароля': 'Password reset',
  'Мы получили запрос на восстановление пароля. Нажмите кнопку, чтобы задать новый пароль.':
    'We received a request to reset your password. Click the button to set a new password.',
  'Задать новый пароль': 'Set a new password',
  'Ссылка действует {minutes} мин. и может быть использована один раз.':
    'The link is valid for {minutes} minutes and can be used once.',
  'Если вы не запрашивали восстановление, просто проигнорируйте это письмо: пароль не изменится.':
    'If you did not request a reset, just ignore this message: your password will not change.',
  // order
  'Заказ №{id} оплачен': 'Order #{id} has been paid',
  'Спасибо за покупку! Заказ №{id} оплачен, абонементы уже в личном кабинете.':
    'Thank you for your purchase! Order #{id} has been paid; the memberships are already in your account.',
  'Возврат по заказу №{id}': 'Refund for order #{id}',
  'По заказу №{id} оформлен возврат на сумму {amount}. Абонементы из заказа отменены.':
    'A refund of {amount} has been issued for order #{id}. Memberships from the order were cancelled.',
  'Квитанция в формате PDF приложена к письму.': 'A PDF receipt is attached to this message.',
  // receipt / order labels
  Квитанция: 'Receipt',
  'Заказ №{id}': 'Order #{id}',
  'Дата заказа': 'Order date',
  'Дата оплаты': 'Payment date',
  Статус: 'Status',
  Клиент: 'Client',
  Позиция: 'Item',
  Цена: 'Price',
  'Кол-во': 'Qty',
  Сумма: 'Amount',
  Подытог: 'Subtotal',
  'Скидка постоянного клиента': 'Loyalty discount',
  'Промокод {code}': 'Promo code {code}',
  'Итого, BYN': 'Total, BYN',
  'К оплате в {currency} (курс {rate})': 'Paid in {currency} (rate {rate})',
  Оплачен: 'Paid',
  'Ошибка оплаты': 'Payment failed',
  Возвращён: 'Refunded',
  'Способ оплаты: банковская карта (демо-режим).': 'Payment method: bank card (demo mode).',
  'Документ сформирован автоматически: {when}': 'Document generated automatically: {when}',
  'Стр. {n} из {total}': 'Page {n} of {total}',
  // analytics report
  'Аналитический отчёт': 'Analytics report',
  'Период: {from} — {to}': 'Period: {from} to {to}',
  'Сформировал: {name}': 'Prepared by: {name}',
  'Ключевые показатели': 'Key indicators',
  'Активные клиенты': 'Active clients',
  'Новые клиенты': 'New clients',
  Продажи: 'Sales',
  'Выручка, BYN': 'Revenue, BYN',
  Записи: 'Bookings',
  Посещаемость: 'Attendance',
  'Загрузка залов': 'Hall load',
  Отток: 'Churn',
  'Предстоящие занятия': 'Upcoming classes',
  Заказы: 'Orders',
  'Средний чек, BYN': 'Average order, BYN',
  'Скидки, BYN': 'Discounts, BYN',
  'Выручка по периодам, BYN': 'Revenue by period, BYN',
  'Продажи по абонементам': 'Sales by membership',
  Абонемент: 'Membership',
  'Оформленные абонементы': 'Issued memberships',
  'Действует с': 'Valid from',
  'Действует по': 'Valid to',
  'Кол-во продаж': 'Sales count',
  Доля: 'Share',
  'Доля скидок': 'Discount share',
  Возвраты: 'Refunds',
  'Способы оплаты': 'Payment methods',
  'Возвраты: {count} на {amount} BYN': 'Refunds: {count} for {amount} BYN',
  'Записи и посещения по периодам': 'Bookings and visits by period',
  Записано: 'Booked',
  Пришли: 'Attended',
  'Не пришли': 'Missed',
  'Посещаемость по типам тренировок': 'Attendance by workout type',
  'Тип тренировки': 'Workout type',
  Явка: 'Turnout',
  'Загрузка по залам, %': 'Load by room, %',
  Зал: 'Room',
  Занятий: 'Classes',
  'Занято мест': 'Seats taken',
  'Мест всего': 'Total seats',
  Загрузка: 'Load',
  'Тепловая карта загрузки (день недели × час), %': 'Load heatmap (weekday × hour), %',
  'Загрузка тренеров': 'Trainer load',
  Тренер: 'Trainer',
  Часы: 'Hours',
  Заполняемость: 'Fill rate',
  'Уник. клиентов': 'Unique clients',
  'Отток клиентов': 'Client churn',
  'В оттоке: {n} из {total} ({pct}%)': 'Churned: {n} of {total} ({pct}%)',
  'Динамика оттока по месяцам, %': 'Monthly churn rate, %',
  'Клиенты в зоне риска (топ-15)': 'Clients at risk (top 15)',
  'Последний визит': 'Last visit',
  'Дней без визитов': 'Days without visits',
  'Оплачено, BYN': 'Paid, BYN',
  'Заказы, скидки и валюты': 'Orders, discounts and currencies',
  'Оплаченные заказы': 'Paid orders',
  'Неуспешные оплаты': 'Failed payments',
  'Конверсия оплаты': 'Payment conversion',
  'Заказы по валютам оплаты': 'Orders by payment currency',
  Валюта: 'Currency',
  'Сумма в валюте': 'Amount in currency',
  Промокоды: 'Promo codes',
  Код: 'Code',
  Применений: 'Uses',
  'Сумма скидки, BYN': 'Discount amount, BYN',
  Выводы: 'Conclusions',
  'Нет данных за период': 'No data for the period',
  Пн: 'Mon',
  Вт: 'Tue',
  Ср: 'Wed',
  Чт: 'Thu',
  Пт: 'Fri',
  Сб: 'Sat',
  Вс: 'Sun',
  'Самый популярный абонемент: «{name}» ({count} продаж).':
    'Most popular membership: "{name}" ({count} sales).',
  'Средняя загрузка залов {pct}%: {verdict}.': 'Average hall load is {pct}%: {verdict}.',
  'есть резерв для новых занятий': 'there is room for more classes',
  'залы загружены оптимально': 'rooms are loaded optimally',
  'залы перегружены, стоит расширить расписание':
    'rooms are overloaded, consider extending the schedule',
  'Явка на записанные занятия {pct}%.': 'Turnout for booked classes is {pct}%.',
  'Самый загруженный зал: «{name}» ({pct}%).': 'Busiest room: "{name}" ({pct}%).',
  'Отток {pct}%: {n} клиентов требуют внимания (звонок, персональное предложение).':
    'Churn is {pct}%: {n} clients need attention (call, personal offer).',
  'Скидки по заказам составили {amount} BYN ({pct}% от суммы до скидок).':
    'Order discounts totalled {amount} BYN ({pct}% of the pre-discount amount).',
  'Карта (демо)': 'Card (demo)',
  Наличные: 'Cash',
  Перевод: 'Transfer',
  'без посещений': 'no visits',
  ч: 'h',
  'абонемент истёк': 'membership expired',
};

export function tr(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let text = lang === 'en' ? (EN[key] ?? key) : key;
  if (vars) {
    for (const [name, value] of Object.entries(vars))
      text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}

export function localeOf(lang: Lang): string {
  return lang === 'en' ? 'en-GB' : 'ru-RU';
}

export function fmtDateTime(lang: Lang, d: Date): string {
  return new Intl.DateTimeFormat(localeOf(lang), {
    timeZone: 'Europe/Minsk',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function fmtDate(lang: Lang, d: Date | string): string {
  const date = typeof d === 'string' ? new Date(d.length === 10 ? `${d}T12:00:00Z` : d) : d;
  return new Intl.DateTimeFormat(localeOf(lang), {
    timeZone: 'Europe/Minsk',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function fmtNum(lang: Lang, n: number, digits = 2): string {
  return n.toLocaleString(localeOf(lang), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
