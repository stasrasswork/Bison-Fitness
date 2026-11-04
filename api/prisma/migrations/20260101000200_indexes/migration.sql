-- Ручная миграция 2: недостающие индексы (пункт B6 плана).
-- Уже созданы в init-миграции из schema.prisma:
--   idx_workouts_start_room            workouts(start_time, room_id)       - расписание по датам/залу, тепловая карта
--   idx_workouts_trainer_start         workouts(trainer_id, start_time)    - расписание тренера, загрузка тренеров
--   idx_bookings_workout_status        bookings(workout_id, status)        - подсчёт занятых мест, список записанных
--   idx_client_memberships_client_status_end  client_memberships(client_id, status, end_date) - поиск действующего абонемента клиента
--   idx_visits_client_visited          visits(client_id, visited_at)       - история посещений, последний визит, отток
--   idx_payments_client_paid           payments(client_id, paid_at)        - история платежей клиента
--   uq_visits_client_workout           visits(client_id, workout_id)       - одна отметка на клиента и занятие
-- Ниже - индексы для остальных частых запросов.

-- Мои записи (ЛК клиента), проверка пересечения занятий клиента: WHERE client_id=? AND status='BOOKED'.
CREATE INDEX "idx_bookings_client_status" ON "bookings" ("client_id", "status");

-- Поиск записей по абонементу (подсчёт, перенос при отмене абонемента): FK client_membership_id.
CREATE INDEX "idx_bookings_client_membership" ON "bookings" ("client_membership_id");

-- Список отметок посещаемости занятия: WHERE workout_id=? (уникальный индекс начинается с client_id).
CREATE INDEX "idx_visits_workout" ON "visits" ("workout_id");

-- Пересчёт visits_used и триггеры списания: WHERE client_membership_id=?.
CREATE INDEX "idx_visits_client_membership" ON "visits" ("client_membership_id");

-- Отчёт по продажам: SUM(amount) WHERE status='PAID' AND paid_at BETWEEN ? AND ?.
-- Частичный индекс компактнее: хранит только оплаченные платежи.
CREATE INDEX "idx_payments_paid_at" ON "payments" ("paid_at") WHERE "status" = 'PAID';

-- Платежи по абонементу клиента (FK, карточка абонемента).
CREATE INDEX "idx_payments_client_membership" ON "payments" ("client_membership_id");

-- Лимиты заморозки: WHERE client_membership_id=? AND status<>'CANCELLED' AND start_date >= ?.
CREATE INDEX "idx_freezes_membership_status" ON "freezes" ("client_membership_id", "status");

-- Ночное задание завершения заморозок: WHERE status='ACTIVE' AND end_date < current_date.
CREATE INDEX "idx_freezes_active_end" ON "freezes" ("end_date") WHERE "status" = 'ACTIVE';

-- Ночное задание expire_memberships(): WHERE status='ACTIVE' AND end_date < current_date;
-- аналитика действующих абонементов. Частичный индекс только по действующим.
CREATE INDEX "idx_client_memberships_active_end" ON "client_memberships" ("end_date") WHERE "status" = 'ACTIVE';

-- Каталог занятий с фильтром по типу тренировки: WHERE type_id=? AND start_time >= ?.
CREATE INDEX "idx_workouts_type_start" ON "workouts" ("type_id", "start_time");

-- Типы тренировок услуги (FK, справочники).
CREATE INDEX "idx_workout_types_service" ON "workout_types" ("service_id");

-- Обратный поиск абонементов, покрывающих услугу (проверка при записи): WHERE service_id=?.
-- Первичный ключ (membership_id, service_id) этот запрос не ускоряет.
CREATE INDEX "idx_membership_services_service" ON "membership_services" ("service_id");

-- Динамика регистраций новых клиентов в аналитике: WHERE registered_at BETWEEN ? AND ?.
CREATE INDEX "idx_clients_registered_at" ON "clients" ("registered_at");
