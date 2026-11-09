export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const unauthorized = (message = 'Требуется авторизация') =>
  new AppError(401, 'UNAUTHORIZED', message);
export const forbidden = (message = 'Недостаточно прав для выполнения операции') =>
  new AppError(403, 'FORBIDDEN', message);
export const notFound = (message = 'Ресурс не найден') => new AppError(404, 'NOT_FOUND', message);
export const conflict = (code: string, message: string, details?: unknown) =>
  new AppError(409, code, message, details);
export const unprocessable = (code: string, message: string, details?: unknown) =>
  new AppError(422, code, message, details);

interface DbErrorInfo {
  status: number;
  code: string;
  message: string;
}

const BUSINESS_CODES: Record<string, DbErrorInfo> = {
  NO_FREE_SEATS: {
    status: 409,
    code: 'NO_FREE_SEATS',
    message: 'На занятии не осталось свободных мест',
  },
  WORKOUT_NOT_BOOKABLE: {
    status: 409,
    code: 'WORKOUT_NOT_BOOKABLE',
    message: 'Занятие отменено или уже завершено, запись невозможна',
  },
  WORKOUT_NOT_FOUND: { status: 404, code: 'NOT_FOUND', message: 'Занятие не найдено' },
  MEMBERSHIP_CLIENT_MISMATCH: {
    status: 422,
    code: 'MEMBERSHIP_NOT_COVERED',
    message: 'Абонемент принадлежит другому клиенту',
  },
  CAPACITY_EXCEEDS_ROOM: {
    status: 422,
    code: 'CAPACITY_EXCEEDS_ROOM',
    message: 'Вместимость занятия больше вместимости зала',
  },
  CAPACITY_BELOW_BOOKED: {
    status: 409,
    code: 'CAPACITY_BELOW_BOOKED',
    message: 'Вместимость занятия меньше числа уже записанных клиентов',
  },
  NO_VISITS_LEFT: {
    status: 409,
    code: 'NO_VISITS_LEFT',
    message: 'В абонементе не осталось посещений',
  },
  MEMBERSHIP_NOT_ACTIVE: {
    status: 409,
    code: 'MEMBERSHIP_NOT_ACTIVE',
    message: 'Абонемент не действует (истёк, заморожен или отменён)',
  },
  FREEZE_TOO_LONG: {
    status: 422,
    code: 'FREEZE_TOO_LONG',
    message: 'Заморозка длиннее допустимого срока',
  },
  FREEZE_LIMIT_PER_YEAR: {
    status: 409,
    code: 'FREEZE_LIMIT_PER_YEAR',
    message: 'Исчерпан лимит заморозок за год',
  },
};

const CONSTRAINT_MESSAGES: Array<[RegExp, DbErrorInfo]> = [
  [
    /users_email_key|\(email\)|"email"/,
    {
      status: 409,
      code: 'EMAIL_TAKEN',
      message: 'Пользователь с таким e-mail уже зарегистрирован',
    },
  ],
  [
    /uq_bookings_active_client_workout/,
    { status: 409, code: 'ALREADY_BOOKED', message: 'Вы уже записаны на это занятие' },
  ],
  [
    /uq_visits_client_workout/,
    { status: 409, code: 'CONFLICT', message: 'Посещение уже отмечено' },
  ],
  [
    /rooms_name_key|services_name_key|workout_types_name_key|memberships_name_key|\(name\)|"name"/,
    { status: 409, code: 'NAME_TAKEN', message: 'Запись с таким названием уже существует' },
  ],
  [
    /excl_workouts_room_overlap/,
    { status: 409, code: 'ROOM_BUSY', message: 'В это время зал занят другим занятием' },
  ],
  [
    /excl_workouts_trainer_overlap/,
    { status: 409, code: 'TRAINER_BUSY', message: 'В это время тренер занят другим занятием' },
  ],
];

const DRIVER_MARKER = 'Error occurred during query execution:';

/** Error text without the source code fragment that Prisma prepends to the message. */
function extractText(err: unknown): string {
  if (!err || typeof err !== 'object') return String(err ?? '');
  const e = err as {
    message?: string;
    meta?: { message?: string; target?: unknown; constraint?: unknown };
  };
  const message = e.message ?? '';
  const markerAt = message.indexOf(DRIVER_MARKER);
  const driverPart = markerAt >= 0 ? message.slice(markerAt) : e.meta ? '' : message;
  return [
    driverPart,
    e.meta?.message,
    JSON.stringify(e.meta?.target ?? ''),
    JSON.stringify(e.meta?.constraint ?? ''),
  ]
    .filter(Boolean)
    .join(' ');
}

export function mapDbError(err: unknown): AppError | null {
  const text = extractText(err);
  const code = (err as { code?: string } | null)?.code;

  for (const key of Object.keys(BUSINESS_CODES)) {
    if (text.includes(key)) {
      const info = BUSINESS_CODES[key];
      return new AppError(info.status, info.code, info.message);
    }
  }
  if (/23P01|exclusion constraint|excl_workouts/.test(text)) {
    const info = /trainer/.test(text) ? CONSTRAINT_MESSAGES[5][1] : CONSTRAINT_MESSAGES[4][1];
    return new AppError(info.status, info.code, info.message);
  }
  if (code === 'P2002' || /23505|unique constraint|Unique constraint/.test(text)) {
    for (const [re, info] of CONSTRAINT_MESSAGES) {
      if (re.test(text)) return new AppError(info.status, info.code, info.message);
    }
    return new AppError(409, 'CONFLICT', 'Запись с такими данными уже существует');
  }
  if (code === 'P2003' || /23503|foreign key/i.test(text)) {
    return new AppError(
      409,
      'RESOURCE_IN_USE',
      'Запись используется в других данных и не может быть изменена или удалена',
    );
  }
  if (/23514|check constraint/i.test(text)) {
    return new AppError(
      422,
      'VALIDATION_ERROR',
      'Значение нарушает ограничение целостности данных',
    );
  }
  if (code === 'P2025') {
    return new AppError(404, 'NOT_FOUND', 'Запись не найдена');
  }
  if (code === 'P2034' || /40001|serialization|deadlock|could not serialize/i.test(text)) {
    return new AppError(409, 'CONFLICT', 'Конфликт одновременных операций, повторите запрос');
  }
  return null;
}

export function isSerializationError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === 'P2034' || /40001|could not serialize|deadlock detected/i.test(extractText(err));
}
