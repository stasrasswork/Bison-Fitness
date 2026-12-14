import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Membership, Room, Service, Trainer, User, WorkoutType } from '../api/types';
import { fmtDate, fmtMoney, ROLE_LABEL } from '../api/format';
import { CrudPage, type CrudConfig } from '../components/CrudPage';
import { visitsLabel } from './MembershipsCatalogPage';
import { useI18n } from '../i18n';

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const orNull = (v: unknown) => (String(v ?? '').trim() === '' ? null : String(v).trim());

export function RoomsPage() {
  const { t } = useI18n();
  const cfg: CrudConfig<Room> = {
    title: t('Залы'),
    singular: t('зал'),
    endpoint: '/rooms',
    queryKey: 'rooms',
    canDelete: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.name,
    columns: [
      { header: t('Название'), render: (r) => r.name },
      { header: t('Вместимость'), className: 'num', render: (r) => r.capacity },
    ],
    fields: [
      { name: 'name', label: t('Название'), type: 'text', required: true },
      { name: 'capacity', label: t('Вместимость'), type: 'number', required: true, min: 1 },
    ],
    initial: (r) => ({ name: r?.name ?? '', capacity: str(r?.capacity) }),
    toBody: (v) => ({ name: String(v.name).trim(), capacity: Number(v.capacity) }),
  };
  return <CrudPage cfg={cfg} />;
}

export function ServicesPage() {
  const { t } = useI18n();
  const cfg: CrudConfig<Service> = {
    title: t('Услуги'),
    singular: t('услуга'),
    endpoint: '/services',
    queryKey: 'services',
    canDelete: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.name,
    columns: [
      { header: t('Название'), render: (r) => r.name },
      { header: t('Описание'), className: 'wrap', render: (r) => r.description ?? '-' },
    ],
    fields: [
      { name: 'name', label: t('Название'), type: 'text', required: true },
      { name: 'description', label: t('Описание'), type: 'textarea' },
    ],
    initial: (r) => ({ name: r?.name ?? '', description: r?.description ?? '' }),
    toBody: (v) => ({ name: String(v.name).trim(), description: orNull(v.description) }),
  };
  return <CrudPage cfg={cfg} />;
}

export function WorkoutTypesPage() {
  const { t } = useI18n();
  const services = useQuery({
    queryKey: ['services', 'all'],
    queryFn: () => api.get<Service[]>('/services', { all: 'true' }),
  });
  const options = (services.data ?? []).map((s) => ({ value: String(s.id), label: s.name }));
  const cfg: CrudConfig<WorkoutType> = {
    title: t('Типы тренировок'),
    singular: t('тип тренировки'),
    endpoint: '/workout-types',
    queryKey: 'workout-types',
    canDelete: true,
    rowName: (r) => r.name,
    extraKey: options.length,
    columns: [
      { header: t('Название'), render: (r) => r.name },
      { header: t('Услуга'), render: (r) => r.serviceName },
      {
        header: t('Формат'),
        render: (r) => (r.isPersonal ? t('Персональная') : t('Групповая')),
      },
      { header: t('Описание'), className: 'wrap', render: (r) => r.description ?? '-' },
    ],
    fields: [
      { name: 'name', label: t('Название'), type: 'text', required: true },
      { name: 'serviceId', label: t('Услуга'), type: 'select', required: true, options },
      { name: 'description', label: t('Описание'), type: 'textarea' },
      { name: 'isPersonal', label: t('Персональная тренировка'), type: 'checkbox' },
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
  const { t } = useI18n();
  const cfg: CrudConfig<Trainer> = {
    title: t('Тренеры'),
    singular: t('тренер'),
    endpoint: '/trainers',
    queryKey: 'trainers',
    canDelete: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.fullName,
    columns: [
      { header: t('ФИО'), render: (r) => r.fullName },
      { header: t('E-mail'), render: (r) => r.email ?? '-' },
      { header: t('Телефон'), render: (r) => r.phone ?? '-' },
      { header: t('Специализация'), className: 'wrap', render: (r) => r.specialization },
    ],
    fields: [
      { name: 'fullName', label: t('ФИО'), type: 'text', required: true, minLength: 3 },
      { name: 'email', label: t('E-mail'), type: 'email', required: true, on: 'create' },
      {
        name: 'password',
        label: t('Пароль'),
        type: 'password',
        required: true,
        on: 'create',
        hint: t('Не менее 8 символов, буква и цифра'),
      },
      { name: 'phone', label: t('Телефон'), type: 'text' },
      { name: 'specialization', label: t('Специализация'), type: 'text', required: true },
      { name: 'bio', label: t('О тренере'), type: 'textarea' },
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
  const { t } = useI18n();
  const services = useQuery({
    queryKey: ['services', 'all'],
    queryFn: () => api.get<Service[]>('/services', { all: 'true' }),
  });
  const options = (services.data ?? []).map((s) => ({ value: String(s.id), label: s.name }));
  const cfg: CrudConfig<Membership> = {
    title: t('Абонементы'),
    subtitle: t('Типы абонементов и состав услуг.'),
    singular: t('абонемент'),
    endpoint: '/memberships',
    queryKey: 'memberships',
    canDelete: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.name,
    extraKey: options.length,
    columns: [
      { header: t('Название'), render: (r) => r.name },
      { header: t('Цена'), className: 'num', render: (r) => fmtMoney(r.price) },
      { header: t('Срок, дней'), className: 'num', render: (r) => r.durationDays },
      { header: t('Посещения'), render: (r) => visitsLabel(r) },
      {
        header: t('Услуги'),
        className: 'wrap',
        render: (r) => r.services.map((s) => s.name).join(', '),
      },
    ],
    fields: [
      { name: 'name', label: t('Название'), type: 'text', required: true },
      { name: 'description', label: t('Описание'), type: 'textarea' },
      { name: 'price', label: t('Цена, BYN'), type: 'number', required: true, min: 0 },
      {
        name: 'durationDays',
        label: t('Срок действия, дней'),
        type: 'number',
        required: true,
        min: 1,
      },
      {
        name: 'visitsTotal',
        label: t('Число посещений'),
        type: 'number',
        min: 1,
        hint: t('Оставьте пустым для безлимитного абонемента'),
      },
      {
        name: 'serviceIds',
        label: t('Состав услуг *'),
        type: 'multi',
        required: true,
        options,
      },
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
  const { t } = useI18n();
  const cfg: CrudConfig<User> = {
    title: t('Пользователи'),
    subtitle: t('Учётные записи всех ролей. Тренеров создавайте в разделе «Тренеры».'),
    singular: t('пользователь'),
    endpoint: '/users',
    queryKey: 'users',
    canDelete: false,
    paged: true,
    searchable: true,
    isActive: (r) => r.isActive,
    rowName: (r) => r.fullName,
    roleFilter: Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label: t(label) })),
    columns: [
      { header: t('ФИО'), render: (r) => r.fullName },
      { header: t('E-mail'), render: (r) => r.email },
      { header: t('Роль'), render: (r) => t(ROLE_LABEL[r.role]) },
      { header: t('Создан'), render: (r) => fmtDate(r.createdAt) },
    ],
    fields: [
      { name: 'fullName', label: t('ФИО'), type: 'text', required: true, minLength: 3 },
      { name: 'email', label: t('E-mail'), type: 'email', required: true, on: 'create' },
      {
        name: 'password',
        label: t('Пароль'),
        type: 'password',
        required: true,
        on: 'create',
        hint: t('Не менее 8 символов, буква и цифра'),
      },
      { name: 'phone', label: t('Телефон'), type: 'text' },
      {
        name: 'role',
        label: t('Роль'),
        type: 'select',
        required: true,
        options: [
          { value: 'CLIENT', label: t(ROLE_LABEL.CLIENT) },
          { value: 'ADMIN', label: t(ROLE_LABEL.ADMIN) },
          { value: 'MANAGER', label: t(ROLE_LABEL.MANAGER) },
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
