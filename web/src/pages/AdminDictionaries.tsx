import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Membership, Room, Service, Trainer, User, WorkoutType } from '../api/types';
import { fmtDate, fmtMoney, ROLE_LABEL } from '../api/format';
import { CrudPage, type CrudConfig } from '../components/CrudPage';
import { visitsLabel } from './MembershipsCatalogPage';

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const orNull = (v: unknown) => (String(v ?? '').trim() === '' ? null : String(v).trim());

export function RoomsPage() {
  const cfg: CrudConfig<Room> = {
    title: 'Залы',
    singular: 'зал',
    endpoint: '/rooms',
    queryKey: 'rooms',
    canDelete: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.name,
    columns: [
      { header: 'Название', render: (r) => r.name },
      { header: 'Вместимость', className: 'num', render: (r) => r.capacity },
    ],
    fields: [
      { name: 'name', label: 'Название', type: 'text', required: true },
      { name: 'capacity', label: 'Вместимость', type: 'number', required: true, min: 1 },
    ],
    initial: (r) => ({ name: r?.name ?? '', capacity: str(r?.capacity) }),
    toBody: (v) => ({ name: String(v.name).trim(), capacity: Number(v.capacity) }),
  };
  return <CrudPage cfg={cfg} />;
}

export function ServicesPage() {
  const cfg: CrudConfig<Service> = {
    title: 'Услуги',
    singular: 'услуга',
    endpoint: '/services',
    queryKey: 'services',
    canDelete: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.name,
    columns: [
      { header: 'Название', render: (r) => r.name },
      { header: 'Описание', className: 'wrap', render: (r) => r.description ?? '-' },
    ],
    fields: [
      { name: 'name', label: 'Название', type: 'text', required: true },
      { name: 'description', label: 'Описание', type: 'textarea' },
    ],
    initial: (r) => ({ name: r?.name ?? '', description: r?.description ?? '' }),
    toBody: (v) => ({ name: String(v.name).trim(), description: orNull(v.description) }),
  };
  return <CrudPage cfg={cfg} />;
}

export function WorkoutTypesPage() {
  const services = useQuery({
    queryKey: ['services', 'all'],
    queryFn: () => api.get<Service[]>('/services', { all: 'true' }),
  });
  const options = (services.data ?? []).map((s) => ({ value: String(s.id), label: s.name }));
  const cfg: CrudConfig<WorkoutType> = {
    title: 'Типы тренировок',
    singular: 'тип тренировки',
    endpoint: '/workout-types',
    queryKey: 'workout-types',
    canDelete: true,
    rowName: (r) => r.name,
    extraKey: options.length,
    columns: [
      { header: 'Название', render: (r) => r.name },
      { header: 'Услуга', render: (r) => r.serviceName },
      { header: 'Формат', render: (r) => (r.isPersonal ? 'Персональная' : 'Групповая') },
      { header: 'Описание', className: 'wrap', render: (r) => r.description ?? '-' },
    ],
    fields: [
      { name: 'name', label: 'Название', type: 'text', required: true },
      { name: 'serviceId', label: 'Услуга', type: 'select', required: true, options },
      { name: 'description', label: 'Описание', type: 'textarea' },
      { name: 'isPersonal', label: 'Персональная тренировка', type: 'checkbox' },
    ],
    initial: (r) => ({
      name: r?.name ?? '',
      serviceId: str(r?.serviceId),
      description: r?.description ?? '',
      isPersonal: r?.isPersonal ?? false,
    }),
    toBody: (v) => ({
      name: String(v.name).trim(),
      serviceId: Number(v.serviceId),
      description: orNull(v.description),
      isPersonal: v.isPersonal === true,
    }),
  };
  return <CrudPage cfg={cfg} />;
}

export function TrainersPage() {
  const cfg: CrudConfig<Trainer> = {
    title: 'Тренеры',
    singular: 'тренер',
    endpoint: '/trainers',
    queryKey: 'trainers',
    canDelete: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.fullName,
    columns: [
      { header: 'ФИО', render: (r) => r.fullName },
      { header: 'E-mail', render: (r) => r.email ?? '-' },
      { header: 'Телефон', render: (r) => r.phone ?? '-' },
      { header: 'Специализация', className: 'wrap', render: (r) => r.specialization },
    ],
    fields: [
      { name: 'fullName', label: 'ФИО', type: 'text', required: true, minLength: 3 },
      { name: 'email', label: 'E-mail', type: 'email', required: true, on: 'create' },
      {
        name: 'password',
        label: 'Пароль',
        type: 'password',
        required: true,
        on: 'create',
        hint: 'Не менее 8 символов, буква и цифра',
      },
      { name: 'phone', label: 'Телефон', type: 'text' },
      { name: 'specialization', label: 'Специализация', type: 'text', required: true },
      { name: 'bio', label: 'О тренере', type: 'textarea' },
    ],
    initial: (r) => ({
      fullName: r?.fullName ?? '',
      email: '',
      password: '',
      phone: r?.phone ?? '',
      specialization: r?.specialization ?? '',
      bio: r?.bio ?? '',
    }),
    toBody: (v, isEdit) => {
      const base = {
        fullName: String(v.fullName).trim(),
        phone: orNull(v.phone),
        specialization: String(v.specialization).trim(),
        bio: orNull(v.bio),
      };
      return isEdit
        ? base
        : {
            ...base,
            email: String(v.email).trim(),
            password: String(v.password),
            phone: orNull(v.phone) ?? undefined,
          };
    },
  };
  return <CrudPage cfg={cfg} />;
}

export function MembershipsAdminPage() {
  const services = useQuery({
    queryKey: ['services', 'all'],
    queryFn: () => api.get<Service[]>('/services', { all: 'true' }),
  });
  const options = (services.data ?? []).map((s) => ({ value: String(s.id), label: s.name }));
  const cfg: CrudConfig<Membership> = {
    title: 'Абонементы',
    subtitle: 'Типы абонементов и состав услуг.',
    singular: 'абонемент',
    endpoint: '/memberships',
    queryKey: 'memberships',
    canDelete: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.name,
    extraKey: options.length,
    columns: [
      { header: 'Название', render: (r) => r.name },
      { header: 'Цена', className: 'num', render: (r) => fmtMoney(r.price) },
      { header: 'Срок, дней', className: 'num', render: (r) => r.durationDays },
      { header: 'Посещения', render: (r) => visitsLabel(r) },
      {
        header: 'Услуги',
        className: 'wrap',
        render: (r) => r.services.map((s) => s.name).join(', '),
      },
    ],
    fields: [
      { name: 'name', label: 'Название', type: 'text', required: true },
      { name: 'description', label: 'Описание', type: 'textarea' },
      { name: 'price', label: 'Цена, BYN', type: 'number', required: true, min: 0 },
      {
        name: 'durationDays',
        label: 'Срок действия, дней',
        type: 'number',
        required: true,
        min: 1,
      },
      {
        name: 'visitsTotal',
        label: 'Число посещений',
        type: 'number',
        min: 1,
        hint: 'Оставьте пустым для безлимитного абонемента',
      },
      { name: 'serviceIds', label: 'Состав услуг *', type: 'multi', required: true, options },
    ],
    initial: (r) => ({
      name: r?.name ?? '',
      description: r?.description ?? '',
      price: r ? String(Number(r.price)) : '',
      durationDays: str(r?.durationDays),
      visitsTotal: str(r?.visitsTotal),
      serviceIds: r ? r.services.map((s) => s.id) : [],
    }),
    toBody: (v) => ({
      name: String(v.name).trim(),
      description: orNull(v.description),
      price: Number(v.price),
      durationDays: Number(v.durationDays),
      visitsTotal: String(v.visitsTotal ?? '').trim() === '' ? null : Number(v.visitsTotal),
      serviceIds: v.serviceIds,
    }),
  };
  return <CrudPage cfg={cfg} />;
}

export function UsersPage() {
  const cfg: CrudConfig<User> = {
    title: 'Пользователи',
    subtitle: 'Учётные записи всех ролей. Тренеров создавайте в разделе «Тренеры».',
    singular: 'пользователь',
    endpoint: '/users',
    queryKey: 'users',
    canDelete: false,
    paged: true,
    searchable: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.fullName,
    roleFilter: Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label })),
    columns: [
      { header: 'ФИО', render: (r) => r.fullName },
      { header: 'E-mail', render: (r) => r.email },
      { header: 'Роль', render: (r) => ROLE_LABEL[r.role] },
      { header: 'Создан', render: (r) => fmtDate(r.createdAt) },
    ],
    fields: [
      { name: 'fullName', label: 'ФИО', type: 'text', required: true, minLength: 3 },
      { name: 'email', label: 'E-mail', type: 'email', required: true, on: 'create' },
      {
        name: 'password',
        label: 'Пароль',
        type: 'password',
        required: true,
        on: 'create',
        hint: 'Не менее 8 символов, буква и цифра',
      },
      { name: 'phone', label: 'Телефон', type: 'text' },
      {
        name: 'role',
        label: 'Роль',
        type: 'select',
        required: true,
        options: [
          { value: 'CLIENT', label: ROLE_LABEL.CLIENT },
          { value: 'ADMIN', label: ROLE_LABEL.ADMIN },
          { value: 'MANAGER', label: ROLE_LABEL.MANAGER },
        ],
      },
    ],
    initial: (r) => ({
      fullName: r?.fullName ?? '',
      email: '',
      password: '',
      phone: r?.phone ?? '',
      role: r?.role === 'TRAINER' ? 'CLIENT' : (r?.role ?? 'CLIENT'),
    }),
    toBody: (v, isEdit, row) => {
      if (isEdit) {
        const body: Record<string, unknown> = {
          fullName: String(v.fullName).trim(),
          phone: orNull(v.phone),
        };
        if (row?.role !== 'TRAINER') body.role = v.role;
        return body;
      }
      return {
        email: String(v.email).trim(),
        password: String(v.password),
        fullName: String(v.fullName).trim(),
        phone: orNull(v.phone) ?? undefined,
        role: v.role,
      };
    },
  };
  return <CrudPage cfg={cfg} />;
}
