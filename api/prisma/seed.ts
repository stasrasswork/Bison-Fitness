// Seed Bison Fitness: demo data. All dates are calculated relative to the current day.
//
// Run: npm run seed
//   - on a non-empty DB the seed does nothing (safe to run repeatedly);
//   - npm run seed -- --reset (or SEED_RESET=1) clears the tables first and refills them.
//
// Everything is created via regular INSERT/UPDATE, so the DB triggers (seat limits, visit
// deduction, membership extension on freeze) work exactly as during normal app operation:
// classes are created as SCHEDULED, bookings and visits are added, then past classes are
// moved to COMPLETED.
//
// File layout: 1) settings, 2) data (plain lists), 3) helpers, 4) creation steps, 5) main().
// Steps run top to bottom by dependency; the random generator is seeded, so data is repeatable.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// ---------------------------------------------------------------- settings
const DEMO_PASSWORD = 'Demo123!';
const CLIENTS_COUNT = 40;
const TRAINER_PHONE_PREFIX = '+3752910001'; // + two-digit trainer number
const SCHEDULE_FROM_DAY = -90;
const SCHEDULE_TO_DAY = 21;
const FULL_SCHEDULE_FROM_DAY = -21; // before this day only every second class is created
const CANCELLED_CLASS_DAYS = [-10, -5, 4, 9]; // one cancelled class (no bookings) after each of these days
const ATTENDANCE_BOOST = 2; // multiplier for the attendance probability (density of demo data)
const DEMO_SEATS_CLASSES = 3; // upcoming classes with exactly one free seat
const DEMO_SEATS_BOOKED = 5;

// ---------------------------------------------------------------- data
// Staff accounts (trainers and clients are created from the lists below).
const STAFF = [
  {
    email: 'admin@bison.fit',
    role: 'ADMIN',
    fullName: 'Администратор Bison Fitness',
    phone: '+375291000001',
  },
  {
    email: 'manager@bison.fit',
    role: 'MANAGER',
    fullName: 'Руководитель Bison Fitness',
    phone: '+375291000002',
  },
] as const;

const ROOMS = [
  {
    name: 'Тренажёрный зал',
    capacity: 30,
    types: ['Силовой тренинг', 'Круговая тренировка'],
    slots: [8, 12, 18, 20],
  },
  {
    name: 'Зал групповых программ',
    capacity: 20,
    types: ['Зумба', 'Степ-аэробика', 'Круговая тренировка'],
    slots: [10, 19, 20],
  },
  {
    name: 'Студия йоги',
    capacity: 12,
    types: ['Хатха-йога', 'Пилатес', 'Стретчинг'],
    slots: [9, 18, 19],
  },
  { name: 'Зал единоборств', capacity: 10, types: ['Бокс', 'Кроссфит'], slots: [11, 18, 20] },
  {
    name: 'Кабинет персональных тренировок',
    capacity: 2,
    types: ['Персональная тренировка'],
    slots: [9, 12, 15, 17, 19],
  },
];
const SERVICES = [
  'Тренажёрный зал',
  'Групповые программы',
  'Йога и растяжка',
  'Единоборства',
  'Персональные тренировки',
  'Функциональный тренинг',
];
const WORKOUT_TYPES: {
  name: string;
  service: string;
  capacity: number;
  personal?: boolean;
  description: string;
}[] = [
  {
    name: 'Силовой тренинг',
    service: 'Тренажёрный зал',
    capacity: 12,
    description: 'Групповая силовая тренировка со свободными весами',
  },
  {
    name: 'Круговая тренировка',
    service: 'Функциональный тренинг',
    capacity: 12,
    description: 'Станции с чередованием нагрузки на все группы мышц',
  },
  {
    name: 'Кроссфит',
    service: 'Функциональный тренинг',
    capacity: 8,
    description: 'Высокоинтенсивный функциональный тренинг',
  },
  {
    name: 'Зумба',
    service: 'Групповые программы',
    capacity: 15,
    description: 'Танцевальная кардиотренировка',
  },
  {
    name: 'Степ-аэробика',
    service: 'Групповые программы',
    capacity: 12,
    description: 'Аэробика со степ-платформой',
  },
  {
    name: 'Хатха-йога',
    service: 'Йога и растяжка',
    capacity: 10,
    description: 'Классическая йога для всех уровней',
  },
  {
    name: 'Пилатес',
    service: 'Йога и растяжка',
    capacity: 8,
    description: 'Упражнения на укрепление корпуса и осанку',
  },
  {
    name: 'Стретчинг',
    service: 'Йога и растяжка',
    capacity: 10,
    description: 'Растяжка и мобильность',
  },
  {
    name: 'Бокс',
    service: 'Единоборства',
    capacity: 8,
    description: 'Групповая тренировка по боксу',
  },
  {
    name: 'Персональная тренировка',
    service: 'Персональные тренировки',
    capacity: 1,
    personal: true,
    description: 'Индивидуальное занятие с тренером',
  },
];
const MEMBERSHIPS = [
  {
    name: 'Разовое посещение',
    price: 25,
    days: 30,
    visits: 1 as number | null,
    services: [
      'Тренажёрный зал',
      'Групповые программы',
      'Йога и растяжка',
      'Функциональный тренинг',
    ],
    description: 'Одно посещение любого группового занятия, действует 30 дней',
  },
  {
    name: 'Пакет 8 посещений',
    price: 120,
    days: 30,
    visits: 8,
    services: [
      'Тренажёрный зал',
      'Групповые программы',
      'Йога и растяжка',
      'Функциональный тренинг',
    ],
    description: '8 посещений в течение месяца',
  },
  {
    name: 'Безлимит Месяц',
    price: 180,
    days: 30,
    visits: null,
    services: [
      'Тренажёрный зал',
      'Групповые программы',
      'Йога и растяжка',
      'Функциональный тренинг',
    ],
    description: 'Безлимитные групповые занятия на 30 дней',
  },
  {
    name: 'Безлимит 3 месяца',
    price: 480,
    days: 90,
    visits: null,
    services: [
      'Тренажёрный зал',
      'Групповые программы',
      'Йога и растяжка',
      'Функциональный тренинг',
      'Единоборства',
    ],
    description: 'Безлимит на 90 дней, включая единоборства',
  },
  {
    name: 'Безлимит Год',
    price: 1500,
    days: 365,
    visits: null,
    services: [
      'Тренажёрный зал',
      'Групповые программы',
      'Йога и растяжка',
      'Функциональный тренинг',
      'Единоборства',
    ],
    description: 'Безлимит на год, включая единоборства',
  },
  {
    name: 'Йога 10 занятий',
    price: 190,
    days: 60,
    visits: 10,
    services: ['Йога и растяжка'],
    description: '10 занятий йоги и растяжки за 60 дней',
  },
  {
    name: 'Персональный пакет 5',
    price: 400,
    days: 90,
    visits: 5,
    services: ['Персональные тренировки'],
    description: '5 персональных тренировок за 90 дней',
  },
];
const TRAINERS = [
  {
    name: 'Петров Иван Сергеевич',
    spec: 'Силовые тренировки, кроссфит',
    types: ['Силовой тренинг', 'Кроссфит', 'Круговая тренировка'],
  },
  {
    name: 'Соколова Мария Андреевна',
    spec: 'Групповые программы, танцевальный фитнес',
    types: ['Зумба', 'Степ-аэробика', 'Круговая тренировка'],
  },
  {
    name: 'Кузнецова Анна Викторовна',
    spec: 'Хатха-йога',
    types: ['Хатха-йога', 'Стретчинг', 'Пилатес'],
  },
  {
    name: 'Волкова Елена Павловна',
    spec: 'Пилатес, стретчинг',
    types: ['Пилатес', 'Стретчинг', 'Хатха-йога'],
  },
  {
    name: 'Орлов Дмитрий Игоревич',
    spec: 'Бокс, функциональный тренинг',
    types: ['Бокс', 'Кроссфит', 'Круговая тренировка'],
  },
  {
    name: 'Новиков Алексей Олегович',
    spec: 'Персональный тренинг, силовая подготовка',
    types: ['Персональная тренировка', 'Кроссфит', 'Силовой тренинг'],
  },
  {
    name: 'Морозова Ольга Николаевна',
    spec: 'Персональный тренинг, пилатес',
    types: ['Персональная тренировка', 'Зумба', 'Степ-аэробика', 'Пилатес'],
  },
];
const SURNAMES: [string, string][] = [
  ['Иванов', 'Иванова'],
  ['Смирнов', 'Смирнова'],
  ['Кравцов', 'Кравцова'],
  ['Лукашевич', 'Лукашевич'],
  ['Козлов', 'Козлова'],
  ['Новак', 'Новак'],
  ['Захаров', 'Захарова'],
  ['Романов', 'Романова'],
  ['Борисов', 'Борисова'],
  ['Андреев', 'Андреева'],
  ['Жуков', 'Жукова'],
  ['Мартынов', 'Мартынова'],
  ['Тихонов', 'Тихонова'],
  ['Гринько', 'Гринько'],
  ['Савицкий', 'Савицкая'],
  ['Ковалёв', 'Ковалёва'],
  ['Прокопенко', 'Прокопенко'],
  ['Левченко', 'Левченко'],
  ['Бондарь', 'Бондарь'],
  ['Мельник', 'Мельник'],
];
const MALE = [
  'Александр',
  'Дмитрий',
  'Сергей',
  'Андрей',
  'Максим',
  'Артём',
  'Никита',
  'Егор',
  'Павел',
  'Владимир',
];
const FEMALE = [
  'Анастасия',
  'Екатерина',
  'Виктория',
  'Дарья',
  'Полина',
  'Алина',
  'Ксения',
  'Юлия',
  'Татьяна',
  'Наталья',
];
const PATR_M = ['Александрович', 'Дмитриевич', 'Сергеевич', 'Андреевич', 'Михайлович'];
const PATR_F = ['Александровна', 'Дмитриевна', 'Сергеевна', 'Андреевна', 'Михайловна'];

// ---------------------------------------------------------------- client scenarios
// One entry per client, in order: the first entry is client01@bison.fit, the second is client02, etc.
// attendance - probability to attend a suitable class; lastVisitDay - last day of activity (offset from today).
// All days are offsets from today: -10 is ten days ago.
interface MembershipPlan {
  membership: string; // MEMBERSHIPS name
  startDay: number;
  lastVisitDay?: number; // no visits after this day (used for churn demo)
  freezes?: { startDay: number; days: number; state: 'completed' | 'active' }[];
  renewal?: boolean; // payment purpose RENEWAL instead of PURCHASE
  status?: 'CANCELLED';
}
interface ClientScenario {
  attendance: number;
  note?: string;
  registeredDay?: number; // only for clients without memberships
  memberships: MembershipPlan[];
  extraPayments?: {
    amount: number;
    status: 'PENDING' | 'FAILED' | 'REFUNDED';
    method: 'CARD_DEMO' | 'CASH' | 'TRANSFER';
  }[];
}
const CLIENT_SCENARIOS: ClientScenario[] = [
  // client01
  {
    attendance: 0.05,
    note: 'отток: нет посещений 30+ дней при действующем абонементе',
    memberships: [{ membership: 'Безлимит Год', startDay: -100, lastVisitDay: -46 }],
  },
  // client02
  {
    attendance: 0.05,
    note: 'отток: нет посещений 30+ дней при действующем абонементе',
    memberships: [{ membership: 'Безлимит Год', startDay: -100, lastVisitDay: -47 }],
  },
  // client03
  {
    attendance: 0.05,
    note: 'отток: нет посещений 30+ дней при действующем абонементе',
    memberships: [{ membership: 'Безлимит Год', startDay: -100, lastVisitDay: -48 }],
  },
  // client04
  {
    attendance: 0.05,
    note: 'отток: нет посещений 30+ дней при действующем абонементе',
    memberships: [{ membership: 'Безлимит Год', startDay: -100, lastVisitDay: -49 }],
  },
  // client05
  {
    attendance: 0.05,
    note: 'отток: абонемент закончился 45 дней назад, нет посещений',
    memberships: [{ membership: 'Безлимит Месяц', startDay: -75, lastVisitDay: -47 }],
  },
  // client06
  {
    attendance: 0.05,
    note: 'отток: абонемент закончился 45 дней назад, нет посещений',
    memberships: [{ membership: 'Безлимит Месяц', startDay: -75, lastVisitDay: -47 }],
  },
  // client07
  {
    attendance: 0.05,
    note: 'отток: абонемент закончился 45 дней назад, нет посещений',
    memberships: [{ membership: 'Безлимит Месяц', startDay: -75, lastVisitDay: -47 }],
  },
  // client08
  {
    attendance: 0.05,
    note: 'отток: абонемент закончился 20 дней назад без продления',
    memberships: [{ membership: 'Безлимит Месяц', startDay: -50, lastVisitDay: -22 }],
  },
  // client09
  {
    attendance: 0.05,
    note: 'отток: абонемент закончился 20 дней назад без продления',
    memberships: [{ membership: 'Безлимит Месяц', startDay: -50, lastVisitDay: -22 }],
  },
  // client10
  {
    attendance: 0.05,
    note: 'граница: абонемент закончился 5 дней назад (ещё не отток)',
    memberships: [{ membership: 'Безлимит Месяц', startDay: -35, lastVisitDay: -6 }],
  },
  // client11
  {
    attendance: 0.05,
    note: 'граница: абонемент закончился 5 дней назад (ещё не отток)',
    memberships: [{ membership: 'Безлимит Месяц', startDay: -35, lastVisitDay: -6 }],
  },
  // client12
  {
    attendance: 0.04,
    note: 'активная заморозка 7 дней (+ завершённая ранее)',
    memberships: [
      {
        membership: 'Безлимит 3 месяца',
        startDay: -45,
        lastVisitDay: -3,
        freezes: [
          { startDay: -30, days: 7, state: 'completed' },
          { startDay: -2, days: 7, state: 'active' },
        ],
      },
    ],
  },
  // client13
  {
    attendance: 0.04,
    note: 'активная заморозка 10 дней',
    memberships: [
      {
        membership: 'Безлимит 3 месяца',
        startDay: -40,
        lastVisitDay: -3,
        freezes: [{ startDay: -2, days: 10, state: 'active' }],
      },
    ],
  },
  // client14
  {
    attendance: 0.04,
    note: 'активная заморозка 14 дней',
    memberships: [
      {
        membership: 'Безлимит 3 месяца',
        startDay: -35,
        lastVisitDay: -3,
        freezes: [{ startDay: -2, days: 14, state: 'active' }],
      },
    ],
  },
  // client15
  {
    attendance: 0.04,
    note: 'завершённая заморозка 7 дней',
    memberships: [
      {
        membership: 'Безлимит 3 месяца',
        startDay: -60,
        freezes: [{ startDay: -35, days: 7, state: 'completed' }],
      },
    ],
  },
  // client16
  {
    attendance: 0.04,
    note: 'завершённая заморозка 10 дней',
    memberships: [
      {
        membership: 'Безлимит 3 месяца',
        startDay: -60,
        freezes: [{ startDay: -40, days: 10, state: 'completed' }],
      },
    ],
  },
  // client17
  {
    attendance: 0.04,
    note: 'завершённая заморозка 14 дней',
    memberships: [
      {
        membership: 'Безлимит 3 месяца',
        startDay: -55,
        freezes: [{ startDay: -30, days: 14, state: 'completed' }],
      },
    ],
  },
  // client18
  {
    attendance: 0.04,
    note: 'две завершённые заморозки (лимит 2 в год исчерпан)',
    memberships: [
      {
        membership: 'Безлимит 3 месяца',
        startDay: -70,
        freezes: [
          { startDay: -50, days: 5, state: 'completed' },
          { startDay: -30, days: 7, state: 'completed' },
        ],
      },
    ],
  },
  // client19
  {
    attendance: 0,
    registeredDay: -3,
    note: 'новый клиент без абонемента; ожидает онлайн-оплату',
    memberships: [],
    extraPayments: [{ amount: 180, status: 'PENDING', method: 'CARD_DEMO' }],
  },
  // client20
  {
    attendance: 0,
    registeredDay: -1,
    note: 'новый клиент; отменённый абонемент и неуспешная/возвращённая оплата',
    memberships: [{ membership: 'Пакет 8 посещений', startDay: -10, status: 'CANCELLED' }],
    extraPayments: [
      { amount: 120, status: 'REFUNDED', method: 'CARD_DEMO' },
      { amount: 120, status: 'FAILED', method: 'CARD_DEMO' },
    ],
  },
  // client21
  {
    attendance: 0.08,
    note: 'разовое посещение использовано (абонемент исчерпан)',
    memberships: [{ membership: 'Разовое посещение', startDay: -20 }],
  },
  // client22
  {
    attendance: 0,
    note: 'разовое посещение, не использовано',
    memberships: [{ membership: 'Разовое посещение', startDay: -3 }],
  },
  // client23
  {
    attendance: 0.09,
    note: 'пакет 8, почти исчерпан',
    memberships: [{ membership: 'Пакет 8 посещений', startDay: -25 }],
  },
  // client24
  {
    attendance: 0.09,
    note: 'пакет 8, почти исчерпан',
    memberships: [{ membership: 'Пакет 8 посещений', startDay: -22 }],
  },
  // client25
  { attendance: 0.05, memberships: [{ membership: 'Пакет 8 посещений', startDay: -12 }] },
  // client26
  { attendance: 0.05, memberships: [{ membership: 'Пакет 8 посещений', startDay: -5 }] },
  // client27
  {
    attendance: 0.1,
    note: 'пакет йоги',
    memberships: [{ membership: 'Йога 10 занятий', startDay: -30 }],
  },
  // client28
  {
    attendance: 0.1,
    note: 'пакет йоги',
    memberships: [{ membership: 'Йога 10 занятий', startDay: -20 }],
  },
  // client29
  {
    attendance: 0.1,
    note: 'пакет йоги',
    memberships: [{ membership: 'Йога 10 занятий', startDay: -10 }],
  },
  // client30
  {
    attendance: 0.1,
    note: 'пакет йоги',
    memberships: [{ membership: 'Йога 10 занятий', startDay: -4 }],
  },
  // client31
  {
    attendance: 0.07,
    note: 'персональные тренировки',
    memberships: [{ membership: 'Персональный пакет 5', startDay: -30 }],
  },
  // client32
  {
    attendance: 0.07,
    note: 'персональные тренировки',
    memberships: [{ membership: 'Персональный пакет 5', startDay: -15 }],
  },
  // client33
  {
    attendance: 0.07,
    note: 'персональные тренировки',
    memberships: [{ membership: 'Персональный пакет 5', startDay: -3 }],
  },
  // client34
  { attendance: 0.04, memberships: [{ membership: 'Безлимит 3 месяца', startDay: -30 }] },
  // client35
  { attendance: 0.04, memberships: [{ membership: 'Безлимит 3 месяца', startDay: -45 }] },
  // client36
  { attendance: 0.04, memberships: [{ membership: 'Безлимит 3 месяца', startDay: -20 }] },
  // client37
  { attendance: 0.04, memberships: [{ membership: 'Безлимит 3 месяца', startDay: -10 }] },
  // client38
  { attendance: 0.04, memberships: [{ membership: 'Безлимит 3 месяца', startDay: -8 }] },
  // client39
  {
    attendance: 0.04,
    note: 'продление: месяц, затем год',
    memberships: [
      { membership: 'Безлимит Месяц', startDay: -62, lastVisitDay: -33 },
      { membership: 'Безлимит Год', startDay: -30, renewal: true },
    ],
  },
  // client40
  {
    attendance: 0.04,
    note: 'продление: пакет, затем 3 месяца',
    memberships: [
      { membership: 'Пакет 8 посещений', startDay: -50, lastVisitDay: -21 },
      { membership: 'Безлимит 3 месяца', startDay: -20, renewal: true },
    ],
  },
];

const TABLES = [
  'payments',
  'freezes',
  'visits',
  'bookings',
  'workouts',
  'client_memberships',
  'membership_services',
  'memberships',
  'workout_types',
  'services',
  'rooms',
  'trainers',
  'clients',
  'users',
];

// ---------------------------------------------------------------- helpers
const DAY = 86_400_000;
const HOUR = 3_600_000;
const MINUTE = 60_000;
const TZ_SHIFT = 3 * HOUR; // club time zone Europe/Minsk = UTC+3

const now = Date.now();
// 00:00 UTC of the current day (matches current_date in a DB with UTC timezone)
const todayMs = Math.floor(now / DAY) * DAY;

// Date at 00:00 UTC, N days from today (negative - in the past).
const daysFromToday = (offset: number) => new Date(todayMs + offset * DAY);

// Seeded pseudo-random generator (mulberry32): the same data on every run.
function createRandom(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = createRandom(20261104);
const pick = <T>(items: T[]): T => items[Math.floor(random() * items.length)];

type Role = 'ADMIN' | 'MANAGER' | 'TRAINER' | 'CLIENT';

// In-memory state used to generate bookings consistently with memberships.
interface Catalog {
  rooms: Record<string, number>;
  types: Record<string, number>;
  typeNames: Record<number, string>;
  typeService: Record<number, number>; // workout type id -> service id
  memberships: Record<string, MembershipDef>;
  trainerIds: number[];
}
interface MembershipDef {
  id: number;
  total: number | null;
  services: Set<number>;
  days: number;
  price: number;
}
interface MembershipState {
  id: number;
  total: number | null; // visits in the plan, null - unlimited
  services: Set<number>;
  startMs: number;
  endMs: number;
  used: number; // attended visits
  future: number; // upcoming bookings
  freezes: [number, number][]; // [from, to] in ms
  status: string;
  lastVisitMs: number; // Infinity - no limit
}
interface ClientState {
  clientId: number;
  scenario: ClientScenario;
  memberships: MembershipState[];
  busy: [number, number][]; // time ranges of booked classes
}
interface WorkoutState {
  id: number;
  typeId: number;
  start: number;
  end: number;
  capacity: number;
  status: string;
  booked: number;
}
interface Counters {
  bookings: number;
  visits: number;
}

const createUser = (
  passwordHash: string,
  email: string,
  role: Role,
  fullName: string,
  phone: string,
  createdAt: Date,
) => prisma.user.create({ data: { email, passwordHash, role, fullName, phone, createdAt } });

const pad2 = (n: number) => String(n).padStart(2, '0');

// ---------------------------------------------------------------- steps: staff and catalog
async function createStaff(passwordHash: string) {
  const createdAt = daysFromToday(-120);
  for (const s of STAFF) {
    await createUser(passwordHash, s.email, s.role, s.fullName, s.phone, createdAt);
  }
}

async function createCatalog(): Promise<Omit<Catalog, 'trainerIds'>> {
  const rooms: Catalog['rooms'] = {};
  for (const r of ROOMS) {
    rooms[r.name] = (await prisma.room.create({ data: { name: r.name, capacity: r.capacity } })).id;
  }

  const services: Record<string, number> = {};
  for (const name of SERVICES) {
    const row = await prisma.service.create({
      data: { name, description: `Услуга клуба: ${name}` },
    });
    services[name] = row.id;
  }

  const types: Catalog['types'] = {};
  const typeNames: Catalog['typeNames'] = {};
  const typeService: Catalog['typeService'] = {};
  for (const t of WORKOUT_TYPES) {
    const row = await prisma.workoutType.create({
      data: {
        name: t.name,
        serviceId: services[t.service],
        isPersonal: !!t.personal,
        description: t.description,
      },
    });
    types[t.name] = row.id;
    typeNames[row.id] = t.name;
    typeService[row.id] = services[t.service];
  }

  const memberships: Catalog['memberships'] = {};
  for (const m of MEMBERSHIPS) {
    const row = await prisma.membership.create({
      data: {
        name: m.name,
        price: m.price,
        durationDays: m.days,
        visitsTotal: m.visits,
        description: m.description,
      },
    });
    await prisma.membershipService.createMany({
      data: m.services.map((s) => ({ membershipId: row.id, serviceId: services[s] })),
    });
    memberships[m.name] = {
      id: row.id,
      total: m.visits,
      services: new Set(m.services.map((s) => services[s])),
      days: m.days,
      price: m.price,
    };
  }

  return { rooms, types, typeNames, typeService, memberships };
}

async function createTrainers(passwordHash: string): Promise<number[]> {
  const createdAt = daysFromToday(-120);
  const trainerIds: number[] = [];
  for (const [index, t] of TRAINERS.entries()) {
    const number = index + 1;
    const user = await createUser(
      passwordHash,
      `trainer${number}@bison.fit`,
      'TRAINER',
      t.name,
      `${TRAINER_PHONE_PREFIX}${pad2(number)}`,
      createdAt,
    );
    const trainer = await prisma.trainer.create({
      data: {
        userId: user.id,
        specialization: t.spec,
        bio: `Тренер Bison Fitness: ${t.spec.toLowerCase()}.`,
      },
    });
    trainerIds.push(trainer.id);
  }
  return trainerIds;
}

// ---------------------------------------------------------------- step: schedule
// Full schedule for the last/next 3 weeks and at half the density for the archive.
// For each slot the trainer is picked in rotation among those who teach the class type
// and are free at that time.
async function createSchedule(catalog: Catalog): Promise<WorkoutState[]> {
  const rows = buildScheduleRows(catalog);
  cancelSomeClasses(rows, catalog);
  await prisma.workout.createMany({ data: rows });

  const created = await prisma.workout.findMany({ orderBy: { startTime: 'asc' } });
  return created.map((w) => ({
    id: w.id,
    typeId: w.typeId,
    start: w.startTime.getTime(),
    end: w.endTime.getTime(),
    capacity: w.capacity,
    status: w.status,
    booked: 0,
  }));
}

function buildScheduleRows(catalog: Catalog) {
  const busyTrainers = new Set<string>(); // "trainerIndex:startMs"
  const rows: any[] = [];

  for (let day = SCHEDULE_FROM_DAY; day <= SCHEDULE_TO_DAY; day++) {
    const weekday = daysFromToday(day).getUTCDay(); // 0 - Sunday
    const isWeekend = weekday === 0 || weekday === 6;

    for (const room of ROOMS) {
      room.slots.forEach((hour, slotIndex) => {
        if (isWeekend && slotIndex % 2 === 1) return; // half as many classes on weekends
        if (weekday === 0 && room.types[0] === 'Персональная тренировка') return;
        if (day < FULL_SCHEDULE_FROM_DAY && (slotIndex + day) % 2 !== 0) return; // archive: half

        const rotation = day + 100 + slotIndex; // always positive
        const typeName = room.types[rotation % room.types.length];
        const startMs = todayMs + day * DAY + hour * HOUR - TZ_SHIFT;

        const candidates = TRAINERS.map((trainer, index) => ({ trainer, index })).filter((c) =>
          c.trainer.types.includes(typeName),
        );
        for (let k = 0; k < candidates.length; k++) {
          const { index } = candidates[(rotation + k) % candidates.length];
          const busyKey = `${index}:${startMs}`;
          if (busyTrainers.has(busyKey)) continue;
          busyTrainers.add(busyKey);

          rows.push({
            typeId: catalog.types[typeName],
            roomId: catalog.rooms[room.name],
            trainerId: catalog.trainerIds[index],
            startTime: new Date(startMs),
            endTime: new Date(startMs + HOUR),
            capacity: WORKOUT_TYPES.find((t) => t.name === typeName)!.capacity,
            status: 'SCHEDULED',
          });
          break;
        }
      });
    }
  }
  return rows;
}

// Cancelled classes (no bookings): two in the past and two in the future.
function cancelSomeClasses(rows: any[], catalog: Catalog) {
  const personalTypeId = catalog.types['Персональная тренировка'];
  for (const day of CANCELLED_CLASS_DAYS) {
    const after = todayMs + day * DAY + 12 * HOUR - TZ_SHIFT;
    const row = rows.find((w) => w.startTime.getTime() > after && w.typeId !== personalTypeId);
    if (row) row.status = 'CANCELLED';
  }
}

// ---------------------------------------------------------------- step: clients
async function createClients(passwordHash: string, catalog: Catalog): Promise<ClientState[]> {
  const clients: ClientState[] = [];
  for (let number = 1; number <= CLIENTS_COUNT; number++) {
    const scenario = CLIENT_SCENARIOS[number - 1];
    const clientId = await createClientAccount(passwordHash, number, scenario);
    const memberships: MembershipState[] = [];

    for (const plan of scenario.memberships) {
      memberships.push(await createMembership(clientId, number, plan, catalog));
    }
    await createExtraPayments(clientId, scenario);

    clients.push({ clientId, scenario, memberships, busy: [] });
  }
  return clients;
}

async function createClientAccount(passwordHash: string, number: number, scenario: ClientScenario) {
  const isFemale = number % 2 === 0;
  const surnames = SURNAMES[(number * 7) % SURNAMES.length];
  const fullName = [
    isFemale ? surnames[1] : surnames[0],
    pick(isFemale ? FEMALE : MALE),
    pick(isFemale ? PATR_F : PATR_M),
  ].join(' ');

  // registered 2 days before the first membership
  const firstDay = scenario.memberships.length
    ? Math.min(...scenario.memberships.map((m) => m.startDay))
    : (scenario.registeredDay ?? -5);
  const registered = daysFromToday(firstDay - 2);

  const user = await createUser(
    passwordHash,
    `client${pad2(number)}@bison.fit`,
    'CLIENT',
    fullName,
    `+37529${String(5000000 + number * 12345).slice(0, 7)}`,
    registered,
  );
  const birthYear = 1975 + Math.floor(random() * 30);
  const birthMonth = Math.floor(random() * 12);
  const birthDay = 1 + Math.floor(random() * 27);
  const client = await prisma.client.create({
    data: {
      userId: user.id,
      registeredAt: registered,
      birthDate: new Date(Date.UTC(birthYear, birthMonth, birthDay)),
      notes: scenario.note ?? null,
    },
  });
  return client.id;
}

const PAYMENT_METHODS = ['CARD_DEMO', 'CASH', 'TRANSFER'] as const;

// Membership + its payment + completed freezes. Active freezes are added later (see createActiveFreezes).
async function createMembership(
  clientId: number,
  clientNumber: number,
  plan: MembershipPlan,
  catalog: Catalog,
): Promise<MembershipState> {
  const def = catalog.memberships[plan.membership];
  const start = daysFromToday(plan.startDay);
  const paymentTime = new Date(start.getTime() + 10 * HOUR);

  const created = await prisma.clientMembership.create({
    data: {
      clientId,
      membershipId: def.id,
      startDate: start,
      endDate: daysFromToday(plan.startDay + def.days),
      status: plan.status ?? 'ACTIVE',
      createdAt: start,
    },
  });

  const isCancelled = plan.status === 'CANCELLED';
  await prisma.payment.create({
    data: {
      clientId,
      clientMembershipId: created.id,
      amount: def.price,
      status: isCancelled ? 'REFUNDED' : 'PAID',
      purpose: plan.renewal && !isCancelled ? 'RENEWAL' : 'PURCHASE',
      method: isCancelled
        ? 'CARD_DEMO'
        : PAYMENT_METHODS[(clientNumber + plan.startDay + 100) % PAYMENT_METHODS.length],
      createdAt: paymentTime,
      paidAt: paymentTime,
    },
  });

  const freezes: [number, number][] = [];
  for (const f of (plan.freezes ?? []).filter((x) => x.state === 'completed')) {
    const from = daysFromToday(f.startDay);
    const to = daysFromToday(f.startDay + f.days - 1);
    // created as ACTIVE (the trigger extends the membership), then closed
    const freeze = await prisma.freeze.create({
      data: {
        clientMembershipId: created.id,
        startDate: from,
        endDate: to,
        days: f.days,
        status: 'ACTIVE',
        createdAt: from,
      },
    });
    await prisma.freeze.update({ where: { id: freeze.id }, data: { status: 'COMPLETED' } });
    freezes.push([from.getTime(), to.getTime()]);
  }

  // the end date could have been changed by the freeze trigger
  const fresh = await prisma.clientMembership.findUniqueOrThrow({ where: { id: created.id } });
  return {
    id: created.id,
    total: def.total,
    services: def.services,
    startMs: start.getTime(),
    endMs: fresh.endDate.getTime(),
    used: 0,
    future: 0,
    freezes,
    status: fresh.status,
    lastVisitMs: plan.lastVisitDay === undefined ? Infinity : todayMs + plan.lastVisitDay * DAY,
  };
}

// Payments not linked to a membership (pending / failed / refunded).
async function createExtraPayments(clientId: number, scenario: ClientScenario) {
  const date = daysFromToday(scenario.registeredDay ?? -2);
  for (const p of scenario.extraPayments ?? []) {
    await prisma.payment.create({
      data: {
        clientId,
        amount: p.amount,
        method: p.method,
        status: p.status,
        purpose: 'PURCHASE',
        createdAt: date,
        paidAt: p.status === 'REFUNDED' ? date : null,
      },
    });
  }
}

// ---------------------------------------------------------------- bookings and visits
const localDayStart = (ms: number) => Math.floor((ms + TZ_SHIFT) / DAY) * DAY;

// Evening classes are more popular than daytime ones.
function hourFactor(w: WorkoutState) {
  const hour = new Date(w.start + TZ_SHIFT).getUTCHours();
  if (hour >= 18) return 2;
  return hour <= 10 ? 1 : 0.7;
}

// Client's membership that suits the class, or undefined if the client cannot attend it.
function findMembership(
  client: ClientState,
  w: WorkoutState,
  catalog: Catalog,
  isPast: boolean,
): MembershipState | undefined {
  if (w.status === 'CANCELLED' || w.booked >= w.capacity) return undefined;
  if (client.busy.some(([from, to]) => w.start < to && from < w.end)) return undefined;

  const day = localDayStart(w.start);
  return client.memberships.find(
    (m) =>
      m.status !== 'CANCELLED' &&
      m.services.has(catalog.typeService[w.typeId]) &&
      day >= m.startMs &&
      day <= m.endMs &&
      !m.freezes.some(([from, to]) => day >= from && day <= to) &&
      (m.total === null || m.used + m.future < m.total) &&
      (!isPast || day <= m.lastVisitMs),
  );
}

// Past classes, chronologically: bookings (5% cancelled) and visits (8% missed).
async function createPastBookingsAndVisits(
  workouts: WorkoutState[],
  clients: ClientState[],
  catalog: Catalog,
  counters: Counters,
) {
  for (const w of workouts) {
    if (w.end >= now) break;

    for (const client of clients) {
      if (random() >= client.scenario.attendance * ATTENDANCE_BOOST * hourFactor(w)) continue;
      const membership = findMembership(client, w, catalog, true);
      if (!membership) continue;

      const isCancelled = random() < 0.05;
      const createdAt = new Date(w.start - (1 + Math.floor(random() * 3)) * DAY);
      const booking = {
        clientId: client.clientId,
        workoutId: w.id,
        clientMembershipId: membership.id,
      };

      if (isCancelled) {
        await prisma.booking.create({
          data: {
            ...booking,
            status: 'CANCELLED',
            createdAt,
            cancelledAt: new Date(w.start - 6 * HOUR),
          },
        });
        counters.bookings++;
        continue;
      }

      const created = await prisma.booking.create({ data: { ...booking, createdAt } });
      w.booked++;
      client.busy.push([w.start, w.end]);
      counters.bookings++;

      const isAttended = random() > 0.08;
      await prisma.visit.create({
        data: {
          clientId: client.clientId,
          workoutId: w.id,
          bookingId: created.id,
          clientMembershipId: membership.id,
          status: isAttended ? 'ATTENDED' : 'MISSED',
          visitedAt: new Date(w.start + 5 * MINUTE),
        },
      });
      if (isAttended) membership.used++;
      counters.visits++;
    }
  }
}

// Active freezes are created after the visits so they do not interfere with generating them.
async function createActiveFreezes(clients: ClientState[]) {
  for (const client of clients) {
    for (const [index, plan] of client.scenario.memberships.entries()) {
      const membership = client.memberships[index];
      for (const f of (plan.freezes ?? []).filter((x) => x.state === 'active')) {
        const from = daysFromToday(f.startDay);
        const to = daysFromToday(f.startDay + f.days - 1);
        await prisma.freeze.create({
          data: {
            clientMembershipId: membership.id,
            startDate: from,
            endDate: to,
            days: f.days,
            status: 'ACTIVE',
            createdAt: from,
          },
        });
        const fresh = await prisma.clientMembership.findUniqueOrThrow({
          where: { id: membership.id },
        });
        membership.freezes.push([from.getTime(), to.getTime()]);
        membership.endMs = fresh.endDate.getTime();
        membership.status = fresh.status;
      }
    }
  }
}

// Booking for an upcoming class (6% are cancelled). Returns true if the seat is taken.
async function bookUpcoming(
  client: ClientState,
  w: WorkoutState,
  membership: MembershipState,
  counters: Counters,
): Promise<boolean> {
  const isCancelled = random() < 0.06;
  const booking = {
    clientId: client.clientId,
    workoutId: w.id,
    clientMembershipId: membership.id,
  };
  await prisma.booking.create({
    data: isCancelled
      ? { ...booking, status: 'CANCELLED', cancelledAt: new Date(now - HOUR) }
      : booking,
  });
  counters.bookings++;
  if (isCancelled) return false;

  w.booked++;
  membership.future++;
  client.busy.push([w.start, w.end]);
  return true;
}

// Demo: upcoming classes where exactly one free seat is left (capacity = booked + 1).
async function createDemoSeats(
  workouts: WorkoutState[],
  clients: ClientState[],
  catalog: Catalog,
  counters: Counters,
) {
  const demoTypes = ['Хатха-йога', 'Пилатес', 'Бокс'];
  const candidates = workouts.filter(
    (w) =>
      w.start > now + 12 * HOUR &&
      w.status === 'SCHEDULED' &&
      demoTypes.includes(catalog.typeNames[w.typeId]),
  );

  const demoSeats: { id: number; start: string; type: string }[] = [];
  for (const w of candidates) {
    if (demoSeats.length >= DEMO_SEATS_CLASSES) break;

    w.capacity = DEMO_SEATS_BOOKED + 1;
    await prisma.workout.update({ where: { id: w.id }, data: { capacity: w.capacity } });

    let booked = 0;
    for (const client of clients) {
      if (booked >= DEMO_SEATS_BOOKED) break;
      const membership = findMembership(client, w, catalog, false);
      const hasLastVisitLimit = client.scenario.memberships.some(
        (m) => m.lastVisitDay !== undefined,
      );
      if (!membership || client.scenario.attendance === 0 || hasLastVisitLimit) continue;
      if (await bookUpcoming(client, w, membership, counters)) booked++;
    }

    demoSeats.push({
      id: w.id,
      start: new Date(w.start).toISOString(),
      type: catalog.typeNames[w.typeId],
    });
    if (booked !== DEMO_SEATS_BOOKED) {
      // not enough suitable clients: still leave exactly one free seat
      w.capacity = Math.max(booked + 1, 1);
      await prisma.workout.update({ where: { id: w.id }, data: { capacity: w.capacity } });
    }
  }
  return demoSeats;
}

// Upcoming bookings for all other future classes.
async function createFutureBookings(
  workouts: WorkoutState[],
  clients: ClientState[],
  catalog: Catalog,
  demoIds: Set<number>,
  counters: Counters,
) {
  for (const w of workouts) {
    if (w.start <= now || demoIds.has(w.id)) continue;

    for (const client of clients) {
      if (random() >= client.scenario.attendance * ATTENDANCE_BOOST * 0.9 * hourFactor(w)) continue;
      const membership = findMembership(client, w, catalog, false);
      if (!membership || membership.status === 'FROZEN' || membership.lastVisitMs !== Infinity) {
        continue;
      }
      await bookUpcoming(client, w, membership, counters);
    }
  }
}

// ---------------------------------------------------------------- finalization and report
// Past classes become COMPLETED; expired memberships are moved to EXPIRED by a DB function.
async function finalizeData(): Promise<number | undefined> {
  await prisma.$executeRaw`UPDATE workouts SET status = 'COMPLETED' WHERE status = 'SCHEDULED' AND end_time < now()`;
  const expired = await prisma.$queryRaw<{ n: number }[]>`SELECT expire_memberships() AS n`;
  return expired[0]?.n;
}

async function printSummary(
  counters: Counters,
  expiredCount: number | undefined,
  demoSeats: unknown[],
) {
  const countSql = [...TABLES, 'settings']
    .map((t) => `SELECT '${t}' AS t, count(*) AS n FROM "${t}"`)
    .join(' UNION ALL ');
  const counts = await prisma.$queryRawUnsafe<{ t: string; n: bigint }[]>(countSql);
  console.log('Строк по таблицам:');
  counts.forEach((r) => console.log(`  ${r.t.padEnd(20)} ${r.n}`));

  console.log(
    `Записей создано: ${counters.bookings}, отметок посещения: ${counters.visits}, абонементов переведено в EXPIRED: ${expiredCount}`,
  );
  console.log('Занятия с одним свободным местом (демо):', JSON.stringify(demoSeats));

  const churn = await prisma.$queryRaw<
    { client_id: number; reason: string }[]
  >`SELECT client_id, reason FROM churn_clients(current_date)`;
  console.log(`Клиентов в оттоке на сегодня: ${churn.length}`);
  console.log(
    `Учётные записи (пароль ${DEMO_PASSWORD}): admin@bison.fit, manager@bison.fit, trainer1..${TRAINERS.length}@bison.fit, client01..${CLIENTS_COUNT}@bison.fit`,
  );
}

// ---------------------------------------------------------------- main
// Returns false if the DB is not empty and the seed was skipped.
async function prepareDatabase(): Promise<boolean> {
  const reset =
    process.argv.includes('--reset') ||
    process.env.SEED_RESET === '1' ||
    process.env.SEED_RESET === 'true';

  if (reset) {
    const tables = TABLES.map((t) => `"${t}"`).join(', ');
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
    console.log('Таблицы очищены (TRUNCATE ... RESTART IDENTITY CASCADE), settings сохранены.');
    return true;
  }
  if ((await prisma.user.count()) > 0) {
    console.log(
      'БД уже заполнена: seed пропущен (для перезаполнения: npm run seed -- --reset или SEED_RESET=1).',
    );
    return false;
  }
  return true;
}

async function main() {
  if (!(await prepareDatabase())) return;

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const counters: Counters = { bookings: 0, visits: 0 };

  // 1. staff, catalog, trainers, schedule
  await createStaff(passwordHash);
  const catalogBase = await createCatalog();
  const trainerIds = await createTrainers(passwordHash);
  const catalog: Catalog = { ...catalogBase, trainerIds };
  const workouts = await createSchedule(catalog);

  // 2. clients with memberships and payments
  const clients = await createClients(passwordHash, catalog);

  // 3. bookings and visits
  await createPastBookingsAndVisits(workouts, clients, catalog, counters);
  await createActiveFreezes(clients);
  const demoSeats = await createDemoSeats(workouts, clients, catalog, counters);
  const demoIds = new Set(demoSeats.map((d) => d.id));
  await createFutureBookings(workouts, clients, catalog, demoIds, counters);

  // 4. finalization
  const expiredCount = await finalizeData();
  await printSummary(counters, expiredCount, demoSeats);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
