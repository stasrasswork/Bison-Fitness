import { locale, plural as i18nPlural } from '../i18n';

const TZ = 'Europe/Minsk';

// Intl formatters are cached per locale because the UI language can change at runtime.
const cache = new Map<string, Intl.DateTimeFormat>();
function dtf(key: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const id = `${locale()}|${key}`;
  let f = cache.get(id);
  if (!f) {
    f = new Intl.DateTimeFormat(locale(), { timeZone: TZ, ...options });
    cache.set(id, f);
  }
  return f;
}
const isoDayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function fmtDate(value: string | null | undefined): string {
  if (!value) return '-';
  return dtf('date', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    new Date(value.length === 10 ? value + 'T12:00:00Z' : value),
  );
}
export function fmtTime(value: string): string {
  return dtf('time', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}
export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  return fmtDate(value) + ' ' + fmtTime(value);
}
export function fmtDayLong(value: string): string {
  const s = dtf('dayLong', { weekday: 'long', day: 'numeric', month: 'long' }).format(
    new Date(value),
  );
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export function isoDay(value: string | Date): string {
  return isoDayFmt.format(typeof value === 'string' ? new Date(value) : value);
}
export function todayIso(): string {
  return isoDay(new Date());
}
export function addDaysIso(day: string, days: number): string {
  const d = new Date(day + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function mondayOf(day: string): string {
  const d = new Date(day + 'T12:00:00Z');
  const wd = (d.getUTCDay() + 6) % 7;
  return addDaysIso(day, -wd);
}
export function fmtMoney(value: string | number): string {
  const n = typeof value === 'number' ? value : Number(value);
  return (
    n.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' BYN'
  );
}
export function fmtNumber(n: number, digits = 0): string {
  return n.toLocaleString(locale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Russian plural forms; English uses one / other. Delegates to the i18n module. */
export function plural(n: number, one: string, few: string, many: string): string {
  return i18nPlural(n, one, few, many);
}

export const ROLE_LABEL: Record<string, string> = {
  CLIENT: 'Клиент',
  TRAINER: 'Тренер',
  ADMIN: 'Администратор',
  MANAGER: 'Руководитель',
};
export const MEMBERSHIP_STATUS: Record<string, string> = {
  ACTIVE: 'Действует',
  FROZEN: 'Заморожен',
  EXPIRED: 'Истёк',
  CANCELLED: 'Отменён',
};
export const WORKOUT_STATUS: Record<string, string> = {
  SCHEDULED: 'Запланировано',
  CANCELLED: 'Отменено',
  COMPLETED: 'Проведено',
};
export const BOOKING_STATUS: Record<string, string> = { BOOKED: 'Записан', CANCELLED: 'Отменена' };
export const VISIT_STATUS: Record<string, string> = { ATTENDED: 'Пришёл', MISSED: 'Не пришёл' };
export const PAYMENT_STATUS: Record<string, string> = {
  PENDING: 'Ожидает',
  PAID: 'Оплачен',
  FAILED: 'Ошибка',
  REFUNDED: 'Возвращён',
};
export const PAYMENT_METHOD: Record<string, string> = {
  CARD_DEMO: 'Карта (демо)',
  CASH: 'Наличные',
  TRANSFER: 'Перевод',
};
export const PAYMENT_PURPOSE: Record<string, string> = {
  PURCHASE: 'Покупка',
  RENEWAL: 'Продление',
};
export const ORDER_STATUS: Record<string, string> = {
  PAID: 'Оплачен',
  FAILED: 'Оплата отклонена',
  REFUNDED: 'Возвращён',
};
export const DISCOUNT_TYPE: Record<string, string> = {
  PERCENT: 'Процент',
  FIXED: 'Фиксированная сумма',
};
export const FREEZE_STATUS: Record<string, string> = {
  ACTIVE: 'Идёт',
  COMPLETED: 'Завершена',
  CANCELLED: 'Отменена',
};
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
// Source strings; render through t() at the call site. Keep these keys in sync with dict files.
export const SETTING_LABEL: Record<string, string> = {
  freeze_max_days: 'Максимальная длительность заморозки, дней',
  freeze_max_per_year: 'Максимальное число заморозок в год',
  cancel_min_hours: 'Отмена записи не позднее чем за, часов',
  churn_days_no_visit: 'Отток: дней без посещений',
  churn_days_after_expiry: 'Отток: дней после окончания абонемента без продления',
  loyalty_min_paid: 'Скидка постоянного клиента: сумма оплат от, BYN',
  loyalty_discount_pct: 'Скидка постоянного клиента, %',
  login_max_failed: 'Блокировка входа после неудачных попыток подряд',
  login_lock_minutes: 'Длительность блокировки входа, минут',
  reset_token_ttl_min: 'Срок действия ссылки сброса пароля, минут',
};
