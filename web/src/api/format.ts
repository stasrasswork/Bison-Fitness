const TZ = 'Europe/Minsk';

const dateFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TZ,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const timeFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TZ,
  hour: '2-digit',
  minute: '2-digit',
});
const dayLongFmt = new Intl.DateTimeFormat('ru-RU', {
  timeZone: TZ,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const isoDayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function fmtDate(value: string | null | undefined): string {
  if (!value) return '-';
  return dateFmt.format(new Date(value.length === 10 ? value + 'T12:00:00Z' : value));
}
export function fmtTime(value: string): string {
  return timeFmt.format(new Date(value));
}
export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  return fmtDate(value) + ' ' + fmtTime(value);
}
export function fmtDayLong(value: string): string {
  const s = dayLongFmt.format(new Date(value));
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
  return n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' BYN';
}
export function fmtNumber(n: number, digits = 0): string {
  return n.toLocaleString('ru-RU', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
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
export const FREEZE_STATUS: Record<string, string> = {
  ACTIVE: 'Идёт',
  COMPLETED: 'Завершена',
  CANCELLED: 'Отменена',
};
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const SETTING_LABEL: Record<string, string> = {
  freeze_max_days: 'Максимальная длительность заморозки, дней',
  freeze_max_per_year: 'Максимальное число заморозок в год',
  cancel_min_hours: 'Отмена записи не позднее чем за, часов',
  churn_days_no_visit: 'Отток: дней без посещений',
  churn_days_after_expiry: 'Отток: дней после окончания абонемента без продления',
};
