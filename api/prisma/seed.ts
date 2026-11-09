// Seed Bison Fitness: demo data, all dates are calculated relative to the current day.
// Run: npm run seed. Re-running without --reset (or SEED_RESET=1) changes nothing if data already exists.
// Data is created via regular INSERT/UPDATE, so all DB triggers (seat limits, visit deduction,
// extension on freeze) fire the same way as during normal app operation. Disabling triggers is not required:
// classes are created as SCHEDULED, bookings and visits are added, then past classes are moved to COMPLETED.
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const DAY = 86_400_000;
const HOUR = 3_600_000;
const TZ_SHIFT = 3 * HOUR; // Europe/Minsk = UTC+3
const now = Date.now();
const todayMs = Math.floor(now / DAY) * DAY; // 00:00 UTC of the current day (matches current_date in the DB with UTC timezone)
const dayDate = (off: number) => new Date(todayMs + off * DAY);

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261104);
const pick = <T>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)];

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

// ---------------------------------------------------------------- reference data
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
const TYPES: {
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
// p - probability of attending a suitable class; vUntil - last day of activity (offset from today).
type MDef = {
  m: string;
  start: number;
  vUntil?: number;
  freezes?: { start: number; days: number; state: 'completed' | 'active' }[];
  renewal?: boolean;
  status?: 'CANCELLED';
};
type Scenario = {
  memberships: MDef[];
  p: number;
  reg?: number;
  note?: string;
  extraPayments?: {
    amount: number;
    status: 'PENDING' | 'FAILED' | 'REFUNDED';
    method: 'CARD_DEMO' | 'CASH' | 'TRANSFER';
  }[];
};
const P = 0.04;
const BOOST = 2; // overall attendance probability multiplier (density of demo data)
const SCEN: Scenario[] = [];
const put = (idx: number, s: Scenario) => {
  SCEN[idx] = s;
};
for (let i = 1; i <= 4; i++)
  put(i, {
    p: 0.05,
    note: 'отток: нет посещений 30+ дней при действующем абонементе',
    memberships: [{ m: 'Безлимит Год', start: -100, vUntil: -45 - i }],
  });
for (let i = 5; i <= 7; i++)
  put(i, {
    p: 0.05,
    note: 'отток: абонемент закончился 45 дней назад, нет посещений',
    memberships: [{ m: 'Безлимит Месяц', start: -75, vUntil: -47 }],
  });
for (let i = 8; i <= 9; i++)
  put(i, {
    p: 0.05,
    note: 'отток: абонемент закончился 20 дней назад без продления',
    memberships: [{ m: 'Безлимит Месяц', start: -50, vUntil: -22 }],
  });
for (let i = 10; i <= 11; i++)
  put(i, {
    p: 0.05,
    note: 'граница: абонемент закончился 5 дней назад (ещё не отток)',
    memberships: [{ m: 'Безлимит Месяц', start: -35, vUntil: -6 }],
  });
put(12, {
  p: P,
  note: 'активная заморозка 7 дней (+ завершённая ранее)',
  memberships: [
    {
      m: 'Безлимит 3 месяца',
      start: -45,
      vUntil: -3,
      freezes: [
        { start: -30, days: 7, state: 'completed' },
        { start: -2, days: 7, state: 'active' },
      ],
    },
  ],
});
put(13, {
  p: P,
  note: 'активная заморозка 10 дней',
  memberships: [
    {
      m: 'Безлимит 3 месяца',
      start: -40,
      vUntil: -3,
      freezes: [{ start: -2, days: 10, state: 'active' }],
    },
  ],
});
put(14, {
  p: P,
  note: 'активная заморозка 14 дней',
  memberships: [
    {
      m: 'Безлимит 3 месяца',
      start: -35,
      vUntil: -3,
      freezes: [{ start: -2, days: 14, state: 'active' }],
    },
  ],
});
put(15, {
  p: P,
  note: 'завершённая заморозка 7 дней',
  memberships: [
    { m: 'Безлимит 3 месяца', start: -60, freezes: [{ start: -35, days: 7, state: 'completed' }] },
  ],
});
put(16, {
  p: P,
  note: 'завершённая заморозка 10 дней',
  memberships: [
    { m: 'Безлимит 3 месяца', start: -60, freezes: [{ start: -40, days: 10, state: 'completed' }] },
  ],
});
put(17, {
  p: P,
  note: 'завершённая заморозка 14 дней',
  memberships: [
    { m: 'Безлимит 3 месяца', start: -55, freezes: [{ start: -30, days: 14, state: 'completed' }] },
  ],
});
put(18, {
  p: P,
  note: 'две завершённые заморозки (лимит 2 в год исчерпан)',
  memberships: [
    {
      m: 'Безлимит 3 месяца',
      start: -70,
      freezes: [
        { start: -50, days: 5, state: 'completed' },
        { start: -30, days: 7, state: 'completed' },
      ],
    },
  ],
});
put(19, {
  p: 0,
  reg: -3,
  note: 'новый клиент без абонемента; ожидает онлайн-оплату',
  memberships: [],
  extraPayments: [{ amount: 180, status: 'PENDING', method: 'CARD_DEMO' }],
});
put(20, {
  p: 0,
  reg: -1,
  note: 'новый клиент; отменённый абонемент и неуспешная/возвращённая оплата',
  memberships: [{ m: 'Пакет 8 посещений', start: -10, status: 'CANCELLED' }],
  extraPayments: [
    { amount: 120, status: 'REFUNDED', method: 'CARD_DEMO' },
    { amount: 120, status: 'FAILED', method: 'CARD_DEMO' },
  ],
});
put(21, {
  p: 0.08,
  note: 'разовое посещение использовано (абонемент исчерпан)',
  memberships: [{ m: 'Разовое посещение', start: -20 }],
});
put(22, {
  p: 0,
  note: 'разовое посещение, не использовано',
  memberships: [{ m: 'Разовое посещение', start: -3 }],
});
put(23, {
  p: 0.09,
  note: 'пакет 8, почти исчерпан',
  memberships: [{ m: 'Пакет 8 посещений', start: -25 }],
});
put(24, {
  p: 0.09,
  note: 'пакет 8, почти исчерпан',
  memberships: [{ m: 'Пакет 8 посещений', start: -22 }],
});
put(25, { p: 0.05, memberships: [{ m: 'Пакет 8 посещений', start: -12 }] });
put(26, { p: 0.05, memberships: [{ m: 'Пакет 8 посещений', start: -5 }] });
[-30, -20, -10, -4].forEach((s, i) =>
  put(27 + i, { p: 0.1, note: 'пакет йоги', memberships: [{ m: 'Йога 10 занятий', start: s }] }),
);
[-30, -15, -3].forEach((s, i) =>
  put(31 + i, {
    p: 0.07,
    note: 'персональные тренировки',
    memberships: [{ m: 'Персональный пакет 5', start: s }],
  }),
);
[-30, -45, -20, -10, -8].forEach((s, i) =>
  put(34 + i, { p: P, memberships: [{ m: 'Безлимит 3 месяца', start: s }] }),
);
put(39, {
  p: P,
  note: 'продление: месяц, затем год',
  memberships: [
    { m: 'Безлимит Месяц', start: -62, vUntil: -33 },
    { m: 'Безлимит Год', start: -30, renewal: true },
  ],
});
put(40, {
  p: P,
  note: 'продление: пакет, затем 3 месяца',
  memberships: [
    { m: 'Пакет 8 посещений', start: -50, vUntil: -21 },
    { m: 'Безлимит 3 месяца', start: -20, renewal: true },
  ],
});

interface MS {
  id: number;
  total: number | null;
  services: Set<number>;
  startMs: number;
  endMs: number;
  used: number;
  future: number;
  freezes: [number, number][];
  status: string;
  vUntilMs: number;
}
interface CS {
  clientId: number;
  idx: number;
  p: number;
  ms: MS[];
  busy: [number, number][];
}
interface WK {
  id: number;
  typeId: number;
  roomId: number;
  trainerId: number;
  start: number;
  end: number;
  capacity: number;
  status: string;
  booked: number;
}

async function main() {
  const reset =
    process.argv.includes('--reset') ||
    process.env.SEED_RESET === '1' ||
    process.env.SEED_RESET === 'true';
  if (reset) {
    await prisma.$executeRawUnsafe(
      `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`,
    );
    console.log('Таблицы очищены (TRUNCATE ... RESTART IDENTITY CASCADE), settings сохранены.');
  } else if ((await prisma.user.count()) > 0) {
    console.log(
      'БД уже заполнена: seed пропущен (для перезаполнения: npm run seed -- --reset или SEED_RESET=1).',
    );
    return;
  }

  const hash = await bcrypt.hash('Demo123!', 10);
  const mkUser = (
    email: string,
    role: 'ADMIN' | 'MANAGER' | 'TRAINER' | 'CLIENT',
    fullName: string,
    phone: string,
    createdAt: Date,
  ) =>
    prisma.user.create({ data: { email, passwordHash: hash, role, fullName, phone, createdAt } });
  const regBase = dayDate(-120);

  // --- staff
  await mkUser('admin@bison.fit', 'ADMIN', 'Администратор Bison Fitness', '+375291000001', regBase);
  await mkUser(
    'manager@bison.fit',
    'MANAGER',
    'Руководитель Bison Fitness',
    '+375291000002',
    regBase,
  );

  // --- reference data
  const rooms: Record<string, number> = {};
  for (const r of ROOMS)
    rooms[r.name] = (await prisma.room.create({ data: { name: r.name, capacity: r.capacity } })).id;
  const services: Record<string, number> = {};
  for (const s of SERVICES)
    services[s] = (
      await prisma.service.create({ data: { name: s, description: `Услуга клуба: ${s}` } })
    ).id;
  const types: Record<string, number> = {};
  const typeService: Record<number, number> = {};
  for (const t of TYPES) {
    const row = await prisma.workoutType.create({
      data: {
        name: t.name,
        serviceId: services[t.service],
        isPersonal: !!t.personal,
        description: t.description,
      },
    });
    types[t.name] = row.id;
    typeService[row.id] = services[t.service];
  }
  const memberships: Record<
    string,
    { id: number; total: number | null; services: Set<number>; days: number; price: number }
  > = {};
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

  // --- trainers
  const trainerIds: number[] = [];
  for (let i = 0; i < TRAINERS.length; i++) {
    const t = TRAINERS[i];
    const u = await mkUser(
      `trainer${i + 1}@bison.fit`,
      'TRAINER',
      t.name,
      `+3752910001${String(i + 1).padStart(2, '0')}`,
      regBase,
    );
    trainerIds.push(
      (
        await prisma.trainer.create({
          data: {
            userId: u.id,
            specialization: t.spec,
            bio: `Тренер Bison Fitness: ${t.spec.toLowerCase()}.`,
          },
        })
      ).id,
    );
  }

  // --- schedule: 6 weeks (-21..+21 days) full + archive (-90..-22 days) at half the density
  const busyTrainer = new Set<string>();
  const workoutRows: any[] = [];
  for (let off = -90; off <= 21; off++) {
    const dow = new Date(todayMs + off * DAY).getUTCDay(); // 0 - Sunday
    for (const room of ROOMS) {
      room.slots.forEach((hour, si) => {
        if ((dow === 0 || dow === 6) && si % 2 === 1) return; // half as many classes on weekends
        if (dow === 0 && room.types[0] === 'Персональная тренировка') return;
        if (off < -21 && (((si + off) % 2) + 2) % 2 !== 0) return;
        const typeName = room.types[(off + 100 + si) % room.types.length];
        const trainerCands = TRAINERS.map((t, i) => ({ t, i })).filter((x) =>
          x.t.types.includes(typeName),
        );
        const startMs = todayMs + off * DAY + hour * HOUR - TZ_SHIFT;
        for (let k = 0; k < trainerCands.length; k++) {
          const c = trainerCands[(off + 100 + si + k) % trainerCands.length];
          const key = `${c.i}:${startMs}`;
          if (busyTrainer.has(key)) continue;
          busyTrainer.add(key);
          const tcap = TYPES.find((t) => t.name === typeName)!.capacity;
          workoutRows.push({
            typeId: types[typeName],
            roomId: rooms[room.name],
            trainerId: trainerIds[c.i],
            startTime: new Date(startMs),
            endTime: new Date(startMs + HOUR),
            capacity: tcap,
            status: 'SCHEDULED',
          });
          break;
        }
      });
    }
  }
  // cancelled classes (no bookings): two in the past and two in the future
  for (const off of [-10, -5, 4, 9]) {
    const cand = workoutRows.find(
      (w, i) =>
        w.startTime.getTime() > todayMs + off * DAY + 12 * HOUR - TZ_SHIFT &&
        w.typeId !== types['Персональная тренировка'],
    );
    if (cand) cand.status = 'CANCELLED';
  }
  await prisma.workout.createMany({ data: workoutRows });
  const workouts: WK[] = (await prisma.workout.findMany({ orderBy: { startTime: 'asc' } })).map(
    (w) => ({
      id: w.id,
      typeId: w.typeId,
      roomId: w.roomId,
      trainerId: w.trainerId,
      start: w.startTime.getTime(),
      end: w.endTime.getTime(),
      capacity: w.capacity,
      status: w.status,
      booked: 0,
    }),
  );
  const wById = new Map(workouts.map((w) => [w.id, w]));

  // --- clients, memberships, payments, historical freezes
  const clients: CS[] = [];
  for (let i = 1; i <= 40; i++) {
    const sc = SCEN[i] ?? { p: P, memberships: [] };
    const female = i % 2 === 0;
    const sn = SURNAMES[(i * 7) % SURNAMES.length];
    const fullName = `${female ? sn[1] : sn[0]} ${pick(female ? FEMALE : MALE)} ${pick(female ? PATR_F : PATR_M)}`;
    const firstStart = sc.memberships.length
      ? Math.min(...sc.memberships.map((m) => m.start))
      : (sc.reg ?? -5);
    const registered = dayDate(firstStart - 2);
    const u = await mkUser(
      `client${String(i).padStart(2, '0')}@bison.fit`,
      'CLIENT',
      fullName,
      `+37529${String(5000000 + i * 12345).slice(0, 7)}`,
      registered,
    );
    const c = await prisma.client.create({
      data: {
        userId: u.id,
        registeredAt: registered,
        birthDate: new Date(
          Date.UTC(
            1975 + Math.floor(rnd() * 30),
            Math.floor(rnd() * 12),
            1 + Math.floor(rnd() * 27),
          ),
        ),
        notes: sc.note ?? null,
      },
    });
    const cs: CS = { clientId: c.id, idx: i, p: sc.p, ms: [], busy: [] };
    for (const md of sc.memberships) {
      const def = memberships[md.m];
      const start = dayDate(md.start);
      const cm = await prisma.clientMembership.create({
        data: {
          clientId: c.id,
          membershipId: def.id,
          startDate: start,
          endDate: dayDate(md.start + def.days),
          status: md.status ?? 'ACTIVE',
          createdAt: start,
        },
      });
      const ms: MS = {
        id: cm.id,
        total: def.total,
        services: def.services,
        startMs: start.getTime(),
        endMs: cm.endDate.getTime(),
        used: 0,
        future: 0,
        freezes: [],
        status: cm.status,
        vUntilMs: md.vUntil === undefined ? Infinity : todayMs + md.vUntil * DAY,
      };
      if (md.status !== 'CANCELLED') {
        await prisma.payment.create({
          data: {
            clientId: c.id,
            clientMembershipId: cm.id,
            amount: def.price,
            status: 'PAID',
            purpose: md.renewal ? 'RENEWAL' : 'PURCHASE',
            method: (['CARD_DEMO', 'CASH', 'TRANSFER'] as const)[(i + md.start + 100) % 3],
            createdAt: new Date(start.getTime() + 10 * HOUR),
            paidAt: new Date(start.getTime() + 10 * HOUR),
          },
        });
      } else {
        await prisma.payment.create({
          data: {
            clientId: c.id,
            clientMembershipId: cm.id,
            amount: def.price,
            status: 'REFUNDED',
            purpose: 'PURCHASE',
            method: 'CARD_DEMO',
            createdAt: new Date(start.getTime() + 10 * HOUR),
            paidAt: new Date(start.getTime() + 10 * HOUR),
          },
        });
      }
      for (const f of (md.freezes ?? []).filter((x) => x.state === 'completed')) {
        const sd = dayDate(f.start);
        const fr = await prisma.freeze.create({
          data: {
            clientMembershipId: cm.id,
            startDate: sd,
            endDate: dayDate(f.start + f.days - 1),
            days: f.days,
            status: 'ACTIVE',
            createdAt: sd,
          },
        });
        await prisma.freeze.update({ where: { id: fr.id }, data: { status: 'COMPLETED' } });
        ms.freezes.push([sd.getTime(), dayDate(f.start + f.days - 1).getTime()]);
      }
      const fresh = await prisma.clientMembership.findUniqueOrThrow({ where: { id: cm.id } });
      ms.endMs = fresh.endDate.getTime();
      ms.status = fresh.status;
      cs.ms.push(ms);
    }
    for (const ep of sc.extraPayments ?? []) {
      await prisma.payment.create({
        data: {
          clientId: c.id,
          amount: ep.amount,
          method: ep.method,
          status: ep.status,
          purpose: 'PURCHASE',
          createdAt: dayDate(sc.reg ?? -2),
          paidAt: ep.status === 'REFUNDED' ? dayDate(sc.reg ?? -2) : null,
        },
      });
    }
    clients.push(cs);
  }

  const localDay = (ms: number) => Math.floor((ms + TZ_SHIFT) / DAY) * DAY;
  const eligible = (cs: CS, w: WK, past: boolean): MS | undefined => {
    if (w.status === 'CANCELLED' || w.booked >= w.capacity) return undefined;
    if (cs.busy.some(([a, b]) => w.start < b && a < w.end)) return undefined;
    const d = localDay(w.start);
    return cs.ms.find(
      (m) =>
        m.status !== 'CANCELLED' &&
        m.services.has(typeService[w.typeId]) &&
        d >= m.startMs &&
        d <= m.endMs &&
        !m.freezes.some(([a, b]) => d >= a && d <= b) &&
        (m.total === null || m.used + m.future < m.total) &&
        (!past || d <= m.vUntilMs),
    );
  };
  const hourMult = (w: WK) => {
    const h = new Date(w.start + TZ_SHIFT).getUTCHours();
    return h >= 18 ? 2 : h <= 10 ? 1 : 0.7;
  };

  // --- bookings and visits for past classes (chronologically)
  let bookingsN = 0,
    visitsN = 0;
  for (const w of workouts) {
    if (w.end >= now) break;
    for (const cs of clients) {
      if (rnd() >= cs.p * BOOST * hourMult(w)) continue;
      const m = eligible(cs, w, true);
      if (!m) continue;
      const cancelled = rnd() < 0.05;
      const createdAt = new Date(w.start - (1 + Math.floor(rnd() * 3)) * DAY);
      if (cancelled) {
        await prisma.booking.create({
          data: {
            clientId: cs.clientId,
            workoutId: w.id,
            clientMembershipId: m.id,
            status: 'CANCELLED',
            createdAt,
            cancelledAt: new Date(w.start - 6 * HOUR),
          },
        });
        bookingsN++;
        continue;
      }
      const b = await prisma.booking.create({
        data: { clientId: cs.clientId, workoutId: w.id, clientMembershipId: m.id, createdAt },
      });
      w.booked++;
      cs.busy.push([w.start, w.end]);
      bookingsN++;
      const attended = rnd() > 0.08;
      await prisma.visit.create({
        data: {
          clientId: cs.clientId,
          workoutId: w.id,
          bookingId: b.id,
          clientMembershipId: m.id,
          status: attended ? 'ATTENDED' : 'MISSED',
          visitedAt: new Date(w.start + 5 * 60_000),
        },
      });
      if (attended) m.used++;
      visitsN++;
    }
  }

  // --- active freezes (after visits so they don't interfere with their generation)
  for (const cs of clients) {
    const def = SCEN[cs.idx]?.memberships ?? [];
    for (let k = 0; k < def.length; k++) {
      for (const f of (def[k].freezes ?? []).filter((x) => x.state === 'active')) {
        const sd = dayDate(f.start),
          ed = dayDate(f.start + f.days - 1);
        await prisma.freeze.create({
          data: {
            clientMembershipId: cs.ms[k].id,
            startDate: sd,
            endDate: ed,
            days: f.days,
            status: 'ACTIVE',
            createdAt: sd,
          },
        });
        const fresh = await prisma.clientMembership.findUniqueOrThrow({
          where: { id: cs.ms[k].id },
        });
        cs.ms[k].freezes.push([sd.getTime(), ed.getTime()]);
        cs.ms[k].endMs = fresh.endDate.getTime();
        cs.ms[k].status = fresh.status;
      }
    }
  }

  const book = async (cs: CS, w: WK, m: MS) => {
    const cancelled = rnd() < 0.06;
    await prisma.booking.create({
      data: cancelled
        ? {
            clientId: cs.clientId,
            workoutId: w.id,
            clientMembershipId: m.id,
            status: 'CANCELLED',
            cancelledAt: new Date(now - HOUR),
          }
        : { clientId: cs.clientId, workoutId: w.id, clientMembershipId: m.id },
    });
    bookingsN++;
    if (cancelled) return false;
    w.booked++;
    m.future++;
    cs.busy.push([w.start, w.end]);
    return true;
  };

  // --- demo: upcoming classes with exactly one free seat left
  const demoSeats: { id: number; start: string; type: string }[] = [];
  const typeName = (id: number) => Object.keys(types).find((k) => types[k] === id)!;
  const demoCandidates = workouts.filter(
    (w) =>
      w.start > now + 12 * HOUR &&
      w.status === 'SCHEDULED' &&
      ['Хатха-йога', 'Пилатес', 'Бокс'].includes(typeName(w.typeId)),
  );
  for (const w of demoCandidates) {
    if (demoSeats.length >= 3) break;
    const need = 5;
    w.capacity = need + 1;
    await prisma.workout.update({ where: { id: w.id }, data: { capacity: need + 1 } });
    let got = 0;
    for (const cs of clients) {
      if (got >= need) break;
      const m = eligible(cs, w, false);
      if (!m || cs.p === 0 || SCEN[cs.idx]?.memberships.some((x) => x.vUntil !== undefined))
        continue;
      if (await book(cs, w, m)) got++;
    }
    demoSeats.push({ id: w.id, start: new Date(w.start).toISOString(), type: typeName(w.typeId) });
    if (got !== need) {
      w.capacity = Math.max(got + 1, 1);
      await prisma.workout.update({ where: { id: w.id }, data: { capacity: w.capacity } });
    }
  }
  const demoIds = new Set(demoSeats.map((d) => d.id));

  // --- future bookings (except demo classes)
  for (const w of workouts) {
    if (w.start <= now || demoIds.has(w.id)) continue;
    for (const cs of clients) {
      if (rnd() >= cs.p * BOOST * 0.9 * hourMult(w)) continue;
      const m = eligible(cs, w, false);
      if (!m || m.status === 'FROZEN' || m.vUntilMs !== Infinity) continue;
      await book(cs, w, m);
    }
  }

  // --- finalization: past classes completed; expired memberships transitioned by a DB function
  await prisma.$executeRaw`UPDATE workouts SET status = 'COMPLETED' WHERE status = 'SCHEDULED' AND end_time < now()`;
  const expired = await prisma.$queryRaw<{ n: number }[]>`SELECT expire_memberships() AS n`;

  // --- totals
  const counts = await prisma.$queryRawUnsafe<{ t: string; n: bigint }[]>(
    [...TABLES, 'settings']
      .map((t) => `SELECT '${t}' AS t, count(*) AS n FROM "${t}"`)
      .join(' UNION ALL '),
  );
  console.log('Строк по таблицам:');
  counts.forEach((r) => console.log(`  ${r.t.padEnd(20)} ${r.n}`));
  console.log(
    `Записей создано: ${bookingsN}, отметок посещения: ${visitsN}, абонементов переведено в EXPIRED: ${expired[0]?.n}`,
  );
  console.log('Занятия с одним свободным местом (демо):', JSON.stringify(demoSeats));
  const churn = await prisma.$queryRaw<
    { client_id: number; reason: string }[]
  >`SELECT client_id, reason FROM churn_clients(current_date)`;
  console.log(`Клиентов в оттоке на сегодня: ${churn.length}`);
  console.log(
    'Учётные записи (пароль Demo123!): admin@bison.fit, manager@bison.fit, trainer1..7@bison.fit, client01..40@bison.fit',
  );
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
