import type { Request, Response } from 'express';
import type { Role } from '@prisma/client';
import { authController } from '../controllers/authController.js';
import { catalogController as cat } from '../controllers/catalogController.js';
import { workoutController } from '../controllers/workoutController.js';
import { adminController } from '../controllers/adminController.js';
import { clientOpsController as ops } from '../controllers/clientOpsController.js';
import { analyticsController as an } from '../controllers/analyticsController.js';

export type Access = 'PUBLIC' | 'AUTH' | Role[];
export type Handler = (req: Request, res: Response) => unknown;

export interface RouteDef {
  method: 'get' | 'post' | 'patch' | 'put' | 'delete';
  path: string;
  access: Access;
  tag: string;
  summary: string;
  handler: Handler;
  body?: Record<string, unknown>;
  query?: Record<string, unknown>;
  rateLimit?: 'login';
  status?: number;
  csv?: boolean;
}

const A: Role[] = ['ADMIN'];
const AM: Role[] = ['ADMIN', 'MANAGER'];
const C: Role[] = ['CLIENT'];
const T: Role[] = ['TRAINER'];
const TA: Role[] = ['TRAINER', 'ADMIN'];
const CA: Role[] = ['CLIENT', 'ADMIN'];

const range = { from: 'date?', to: 'date?' };

export const routeTable: RouteDef[] = [
  // Auth
  { method: 'post', path: '/auth/register', access: 'PUBLIC', tag: 'Auth', summary: 'Регистрация клиента', handler: authController.register, status: 201, body: { email: 'string', password: 'string', fullName: 'string', phone: 'string?', birthDate: 'date?' } },
  { method: 'post', path: '/auth/login', access: 'PUBLIC', tag: 'Auth', summary: 'Вход (rate limit)', handler: authController.login, rateLimit: 'login', body: { email: 'string', password: 'string' } },
  { method: 'post', path: '/auth/refresh', access: 'PUBLIC', tag: 'Auth', summary: 'Обновление пары токенов (ротация)', handler: authController.refresh, body: { refreshToken: 'string?' } },
  { method: 'post', path: '/auth/logout', access: 'PUBLIC', tag: 'Auth', summary: 'Выход (отзыв refresh-токена)', handler: authController.logout, status: 204, body: { refreshToken: 'string?' } },
  { method: 'get', path: '/auth/me', access: 'AUTH', tag: 'Auth', summary: 'Текущий пользователь', handler: authController.me },
  { method: 'patch', path: '/auth/me', access: 'AUTH', tag: 'Auth', summary: 'Изменение профиля', handler: authController.updateMe, body: { fullName: 'string?', phone: 'string?', birthDate: 'date?', notes: 'string?', specialization: 'string?', bio: 'string?' } },
  { method: 'post', path: '/auth/change-password', access: 'AUTH', tag: 'Auth', summary: 'Смена пароля', handler: authController.changePassword, status: 204, body: { currentPassword: 'string', newPassword: 'string' } },

  // Catalog and dictionaries
  { method: 'get', path: '/rooms', access: 'PUBLIC', tag: 'Справочники', summary: 'Залы', handler: cat.rooms.list, query: { all: 'boolean?' } },
  { method: 'get', path: '/rooms/:id', access: 'PUBLIC', tag: 'Справочники', summary: 'Зал', handler: cat.rooms.get },
  { method: 'post', path: '/rooms', access: A, tag: 'Справочники', summary: 'Создать зал', handler: cat.rooms.create, status: 201, body: { name: 'string', capacity: 'integer' } },
  { method: 'patch', path: '/rooms/:id', access: A, tag: 'Справочники', summary: 'Изменить зал', handler: cat.rooms.update, body: { name: 'string?', capacity: 'integer?', isActive: 'boolean?' } },
  { method: 'delete', path: '/rooms/:id', access: A, tag: 'Справочники', summary: 'Удалить зал', handler: cat.rooms.remove, status: 204 },
  { method: 'get', path: '/services', access: 'PUBLIC', tag: 'Справочники', summary: 'Услуги', handler: cat.services.list, query: { all: 'boolean?' } },
  { method: 'get', path: '/services/:id', access: 'PUBLIC', tag: 'Справочники', summary: 'Услуга', handler: cat.services.get },
  { method: 'post', path: '/services', access: A, tag: 'Справочники', summary: 'Создать услугу', handler: cat.services.create, status: 201, body: { name: 'string', description: 'string?' } },
  { method: 'patch', path: '/services/:id', access: A, tag: 'Справочники', summary: 'Изменить услугу', handler: cat.services.update, body: { name: 'string?', description: 'string?', isActive: 'boolean?' } },
  { method: 'delete', path: '/services/:id', access: A, tag: 'Справочники', summary: 'Удалить услугу', handler: cat.services.remove, status: 204 },
  { method: 'get', path: '/workout-types', access: 'PUBLIC', tag: 'Справочники', summary: 'Типы тренировок', handler: cat.workoutTypes.list, query: { all: 'boolean?', serviceId: 'integer?' } },
  { method: 'get', path: '/workout-types/:id', access: 'PUBLIC', tag: 'Справочники', summary: 'Тип тренировки', handler: cat.workoutTypes.get },
  { method: 'post', path: '/workout-types', access: A, tag: 'Справочники', summary: 'Создать тип тренировки', handler: cat.workoutTypes.create, status: 201, body: { serviceId: 'integer', name: 'string', description: 'string?', isPersonal: 'boolean?' } },
  { method: 'patch', path: '/workout-types/:id', access: A, tag: 'Справочники', summary: 'Изменить тип тренировки', handler: cat.workoutTypes.update, body: { serviceId: 'integer?', name: 'string?', description: 'string?', isPersonal: 'boolean?' } },
  { method: 'delete', path: '/workout-types/:id', access: A, tag: 'Справочники', summary: 'Удалить тип тренировки', handler: cat.workoutTypes.remove, status: 204 },
  { method: 'get', path: '/trainers', access: 'PUBLIC', tag: 'Справочники', summary: 'Тренеры', handler: cat.trainers.list, query: { all: 'boolean?' } },
  { method: 'get', path: '/trainers/:id', access: 'PUBLIC', tag: 'Справочники', summary: 'Тренер', handler: cat.trainers.get },
  { method: 'post', path: '/trainers', access: A, tag: 'Справочники', summary: 'Создать тренера (user + trainer)', handler: cat.trainers.create, status: 201, body: { email: 'string', password: 'string', fullName: 'string', phone: 'string?', specialization: 'string', bio: 'string?' } },
  { method: 'patch', path: '/trainers/:id', access: A, tag: 'Справочники', summary: 'Изменить тренера', handler: cat.trainers.update, body: { fullName: 'string?', phone: 'string?', specialization: 'string?', bio: 'string?', isActive: 'boolean?' } },
  { method: 'delete', path: '/trainers/:id', access: A, tag: 'Справочники', summary: 'Удалить тренера', handler: cat.trainers.remove, status: 204 },
  { method: 'get', path: '/memberships', access: 'PUBLIC', tag: 'Справочники', summary: 'Каталог абонементов', handler: cat.memberships.list, query: { all: 'boolean?' } },
  { method: 'get', path: '/memberships/:id', access: 'PUBLIC', tag: 'Справочники', summary: 'Абонемент', handler: cat.memberships.get },
  { method: 'post', path: '/memberships', access: A, tag: 'Справочники', summary: 'Создать абонемент с составом услуг', handler: cat.memberships.create, status: 201, body: { name: 'string', description: 'string?', price: 'number', durationDays: 'integer', visitsTotal: 'integer?', serviceIds: 'integer[]' } },
  { method: 'patch', path: '/memberships/:id', access: A, tag: 'Справочники', summary: 'Изменить абонемент', handler: cat.memberships.update, body: { name: 'string?', description: 'string?', price: 'number?', durationDays: 'integer?', visitsTotal: 'integer?', isActive: 'boolean?', serviceIds: 'integer[]?' } },
  { method: 'delete', path: '/memberships/:id', access: A, tag: 'Справочники', summary: 'Удалить абонемент', handler: cat.memberships.remove, status: 204 },

  // Users and clients
  { method: 'get', path: '/users', access: A, tag: 'Пользователи', summary: 'Список пользователей', handler: adminController.listUsers, query: { role: ['CLIENT', 'TRAINER', 'ADMIN', 'MANAGER'], isActive: 'boolean?', search: 'string?', sort: ['id', 'email', 'fullName', 'createdAt'], order: ['asc', 'desc'], page: 'integer?', pageSize: 'integer?' } },
  { method: 'post', path: '/users', access: A, tag: 'Пользователи', summary: 'Создать пользователя', handler: adminController.createUser, status: 201, body: { email: 'string', password: 'string', fullName: 'string', phone: 'string?', role: ['CLIENT', 'ADMIN', 'MANAGER'] } },
  { method: 'patch', path: '/users/:id', access: A, tag: 'Пользователи', summary: 'Изменить пользователя, роль, деактивация', handler: adminController.updateUser, body: { fullName: 'string?', phone: 'string?', role: ['CLIENT', 'ADMIN', 'MANAGER'], isActive: 'boolean?', password: 'string?' } },
  { method: 'get', path: '/clients', access: A, tag: 'Пользователи', summary: 'Список клиентов', handler: adminController.listClients, query: { search: 'string?', isActive: 'boolean?', churned: 'boolean?', sort: ['id', 'fullName', 'registeredAt'], order: ['asc', 'desc'], page: 'integer?', pageSize: 'integer?' } },
  { method: 'get', path: '/clients/:id', access: A, tag: 'Пользователи', summary: 'Карточка клиента', handler: adminController.getClient },
  { method: 'post', path: '/clients', access: A, tag: 'Пользователи', summary: 'Создать клиента', handler: adminController.createClient, status: 201, body: { email: 'string', password: 'string', fullName: 'string', phone: 'string?', birthDate: 'date?', notes: 'string?' } },
  { method: 'patch', path: '/clients/:id', access: A, tag: 'Пользователи', summary: 'Изменить клиента, деактивировать', handler: adminController.updateClient, body: { fullName: 'string?', phone: 'string?', birthDate: 'date?', notes: 'string?', isActive: 'boolean?' } },

  // Schedule
  { method: 'get', path: '/workouts', access: 'PUBLIC', tag: 'Расписание', summary: 'Расписание с фильтрами (кэш Redis по неделе)', handler: workoutController.list, query: { week: 'date?', date: 'date?', from: 'datetime?', to: 'datetime?', typeId: 'integer?', trainerId: 'integer?', roomId: 'integer?', onlyFree: 'boolean?', status: ['SCHEDULED', 'CANCELLED', 'COMPLETED'] } },
  { method: 'get', path: '/workouts/:id', access: 'PUBLIC', tag: 'Расписание', summary: 'Карточка занятия (свободные места из БД)', handler: workoutController.get },
  { method: 'post', path: '/workouts', access: A, tag: 'Расписание', summary: 'Создать занятие', handler: workoutController.create, status: 201, body: { typeId: 'integer', roomId: 'integer', trainerId: 'integer', startTime: 'datetime', endTime: 'datetime', capacity: 'integer?' } },
  { method: 'patch', path: '/workouts/:id', access: A, tag: 'Расписание', summary: 'Изменить занятие', handler: workoutController.update, body: { typeId: 'integer?', roomId: 'integer?', trainerId: 'integer?', startTime: 'datetime?', endTime: 'datetime?', capacity: 'integer?' } },
  { method: 'post', path: '/workouts/:id/cancel', access: A, tag: 'Расписание', summary: 'Отменить занятие', handler: workoutController.cancel },
  { method: 'delete', path: '/workouts/:id', access: A, tag: 'Расписание', summary: 'Удалить занятие без записей', handler: workoutController.remove, status: 204 },
  { method: 'get', path: '/workouts/:id/roster', access: TA, tag: 'Расписание', summary: 'Список записанных на занятие', handler: workoutController.roster },
  { method: 'get', path: '/trainer/workouts', access: T, tag: 'Расписание', summary: 'Занятия текущего тренера', handler: workoutController.trainerWorkouts, query: { from: 'datetime?', to: 'datetime?', page: 'integer?', pageSize: 'integer?' } },

  // Client memberships and freezes
  { method: 'get', path: '/my/memberships', access: C, tag: 'Абонементы', summary: 'Мои абонементы', handler: ops.myMemberships, query: { status: ['ACTIVE', 'FROZEN', 'EXPIRED', 'CANCELLED'] } },
  { method: 'post', path: '/my/memberships', access: C, tag: 'Абонементы', summary: 'Купить абонемент (демо-оплата)', handler: ops.myPurchase, status: 201, body: { membershipId: 'integer', startDate: 'date?', payment: { simulate: ['success', 'fail'] } } },
  { method: 'post', path: '/my/memberships/:id/renew', access: C, tag: 'Абонементы', summary: 'Продлить абонемент (демо-оплата)', handler: ops.myRenew, status: 201, body: { membershipId: 'integer?', payment: { simulate: ['success', 'fail'] } } },
  { method: 'get', path: '/clients/:clientId/memberships', access: A, tag: 'Абонементы', summary: 'Абонементы клиента', handler: ops.adminListMemberships, query: { status: ['ACTIVE', 'FROZEN', 'EXPIRED', 'CANCELLED'] } },
  { method: 'post', path: '/clients/:clientId/memberships', access: A, tag: 'Абонементы', summary: 'Оформить абонемент клиенту', handler: ops.adminPurchase, status: 201, body: { membershipId: 'integer', startDate: 'date?', method: ['CASH', 'TRANSFER', 'CARD_DEMO'], amount: 'number?' } },
  { method: 'post', path: '/clients/:clientId/memberships/:id/renew', access: A, tag: 'Абонементы', summary: 'Продлить абонемент клиента', handler: ops.adminRenew, status: 201, body: { membershipId: 'integer?', method: ['CASH', 'TRANSFER', 'CARD_DEMO'], amount: 'number?' } },
  { method: 'post', path: '/client-memberships/:id/cancel', access: A, tag: 'Абонементы', summary: 'Отменить абонемент клиента', handler: ops.cancelMembership },
  { method: 'get', path: '/client-memberships/:id/freezes', access: CA, tag: 'Абонементы', summary: 'Заморозки абонемента', handler: ops.listFreezes },
  { method: 'post', path: '/client-memberships/:id/freezes', access: CA, tag: 'Абонементы', summary: 'Заморозить абонемент', handler: ops.createFreeze, status: 201, body: { days: 'integer' } },
  { method: 'post', path: '/freezes/:id/cancel', access: CA, tag: 'Абонементы', summary: 'Разморозить досрочно', handler: ops.cancelFreeze },

  // Bookings
  { method: 'post', path: '/bookings', access: CA, tag: 'Записи', summary: 'Записаться на занятие', handler: ops.book, status: 201, body: { workoutId: 'integer', clientId: 'integer?', clientMembershipId: 'integer?' } },
  { method: 'get', path: '/bookings/my', access: C, tag: 'Записи', summary: 'Мои записи', handler: ops.myBookings, query: { status: ['BOOKED', 'CANCELLED'], from: 'datetime?', to: 'datetime?', page: 'integer?', pageSize: 'integer?' } },
  { method: 'get', path: '/bookings', access: A, tag: 'Записи', summary: 'Все записи', handler: ops.listBookings, query: { clientId: 'integer?', workoutId: 'integer?', status: ['BOOKED', 'CANCELLED'], from: 'datetime?', to: 'datetime?', sort: ['createdAt', 'startTime'], order: ['asc', 'desc'], page: 'integer?', pageSize: 'integer?' } },
  { method: 'post', path: '/bookings/:id/cancel', access: CA, tag: 'Записи', summary: 'Отменить запись', handler: ops.cancelBooking },

  // Visits
  { method: 'put', path: '/workouts/:workoutId/visits/:clientId', access: TA, tag: 'Посещаемость', summary: 'Отметить посещение', handler: ops.markVisit, body: { status: ['ATTENDED', 'MISSED'] } },
  { method: 'delete', path: '/workouts/:workoutId/visits/:clientId', access: TA, tag: 'Посещаемость', summary: 'Снять отметку посещения', handler: ops.unmarkVisit, status: 204 },
  { method: 'get', path: '/visits/my', access: C, tag: 'Посещаемость', summary: 'Мои посещения', handler: ops.myVisits, query: { ...range, page: 'integer?', pageSize: 'integer?' } },
  { method: 'get', path: '/visits', access: A, tag: 'Посещаемость', summary: 'Посещения', handler: ops.listVisits, query: { clientId: 'integer?', workoutId: 'integer?', status: ['ATTENDED', 'MISSED'], page: 'integer?', pageSize: 'integer?' } },

  // Payments
  { method: 'post', path: '/my/payments/:id/pay', access: C, tag: 'Платежи', summary: 'Оплатить ожидающий платёж (демо-оплата)', handler: ops.myPayPending, body: { payment: { simulate: ['success', 'fail'] } } },
  { method: 'get', path: '/payments/my', access: C, tag: 'Платежи', summary: 'Мои платежи', handler: ops.myPayments, query: { page: 'integer?', pageSize: 'integer?' } },
  { method: 'get', path: '/payments', access: A, tag: 'Платежи', summary: 'Платежи', handler: ops.listPayments, query: { clientId: 'integer?', status: ['PENDING', 'PAID', 'FAILED', 'REFUNDED'], method: ['CARD_DEMO', 'CASH', 'TRANSFER'], purpose: ['PURCHASE', 'RENEWAL'], from: 'datetime?', to: 'datetime?', sort: ['createdAt', 'amount', 'paidAt'], order: ['asc', 'desc'], page: 'integer?', pageSize: 'integer?' } },
  { method: 'post', path: '/payments', access: A, tag: 'Платежи', summary: 'Ручная регистрация платежа', handler: ops.createPayment, status: 201, body: { clientId: 'integer', amount: 'number', method: ['CASH', 'TRANSFER'], purpose: ['PURCHASE', 'RENEWAL'], clientMembershipId: 'integer?', status: ['PAID', 'PENDING'] } },
  { method: 'post', path: '/payments/:id/refund', access: A, tag: 'Платежи', summary: 'Возврат платежа', handler: ops.refundPayment },

  // Settings
  { method: 'get', path: '/settings', access: AM, tag: 'Настройки', summary: 'Пороги бизнес-правил', handler: adminController.listSettings },
  { method: 'patch', path: '/settings/:key', access: A, tag: 'Настройки', summary: 'Изменить настройку', handler: adminController.updateSetting, body: { value: 'string' } },

  // Analytics
  { method: 'get', path: '/analytics/summary', access: AM, tag: 'Аналитика', summary: 'KPI', handler: an.summary, query: range },
  { method: 'get', path: '/analytics/hall-load', access: AM, tag: 'Аналитика', summary: 'Загрузка залов (тепловая карта)', handler: an.hallLoad, query: { ...range, roomId: 'integer?' } },
  { method: 'get', path: '/analytics/hall-load/export.csv', access: AM, tag: 'Аналитика', summary: 'CSV: загрузка залов', handler: an.hallLoadCsv, query: { ...range, roomId: 'integer?' }, csv: true },
  { method: 'get', path: '/analytics/trainer-load', access: AM, tag: 'Аналитика', summary: 'Загрузка тренеров', handler: an.trainerLoad, query: { ...range, sort: ['workoutsCount', 'hours', 'avgFillPct', 'uniqueClients', 'fullName'], order: ['asc', 'desc'] } },
  { method: 'get', path: '/analytics/trainer-load/export.csv', access: AM, tag: 'Аналитика', summary: 'CSV: загрузка тренеров', handler: an.trainerLoadCsv, query: range, csv: true },
  { method: 'get', path: '/analytics/churn', access: AM, tag: 'Аналитика', summary: 'Отток: список, churn rate, динамика', handler: an.churn, query: { asOf: 'date?', months: 'integer?', sort: ['daysSinceVisit', 'fullName', 'lastMembershipEnd', 'totalPaid'], order: ['asc', 'desc'] } },
  { method: 'get', path: '/analytics/churn/export.csv', access: AM, tag: 'Аналитика', summary: 'CSV: отток', handler: an.churnCsv, query: { asOf: 'date?' }, csv: true },
  { method: 'get', path: '/analytics/sales', access: AM, tag: 'Аналитика', summary: 'Продажи', handler: an.sales, query: { ...range, groupBy: ['day', 'week', 'month'] } },
  { method: 'get', path: '/analytics/sales/export.csv', access: AM, tag: 'Аналитика', summary: 'CSV: продажи', handler: an.salesCsv, query: { ...range, groupBy: ['day', 'week', 'month'] }, csv: true },
  { method: 'get', path: '/analytics/attendance', access: AM, tag: 'Аналитика', summary: 'Посещаемость', handler: an.attendance, query: { ...range, groupBy: ['day', 'week', 'month'] } },
  { method: 'get', path: '/analytics/attendance/export.csv', access: AM, tag: 'Аналитика', summary: 'CSV: посещаемость', handler: an.attendanceCsv, query: { ...range, groupBy: ['day', 'week', 'month'] }, csv: true },
];
