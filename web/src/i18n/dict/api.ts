// English texts for error messages returned by the API (ApiError.message).
// The API answers in Russian; client.ts passes every message through t(), so these keys
// make error toasts and inline errors follow the interface language.
export const EN_API: Record<string, string> = {
  'Пароль должен содержать букву': 'Password must contain a letter',
  'Пароль должен содержать цифру': 'Password must contain a digit',
  'Пароль должен содержать не менее 8 символов': 'Password must be at least 8 characters long',
  'Дата начала периода позже даты окончания': 'Period start date is after the end date',
  'Профиль клиента не найден': 'Client profile not found',
  'Промокод может содержать только латинские буквы, цифры, «-» и «_»':
    'Promo code may contain only Latin letters, digits, "-" and "_"',
  'Параметры from и to задаются вместе': 'The from and to parameters must be given together',
  'Время окончания должно быть позже времени начала': 'End time must be later than start time',

  // access and generic
  'Маршрут не найден': 'Route not found',
  'Некорректный JSON в теле запроса': 'Invalid JSON in request body',
  'База данных временно недоступна': 'Database is temporarily unavailable',
  'Конфликт одновременных операций, повторите запрос':
    'Concurrent update conflict, please try again',
  'Слишком много попыток входа. Повторите позже': 'Too many sign-in attempts. Try again later',

  // schedule, rooms, trainers
  'На занятии не осталось свободных мест': 'No free spots left in this class',
  'Занятие отменено или уже завершено, запись невозможна':
    'The class is cancelled or already finished, booking is not possible',
  'Вместимость занятия больше вместимости зала': 'Class capacity exceeds the room capacity',
  'Вместимость занятия меньше числа уже записанных клиентов':
    'Class capacity is less than the number of clients already booked',
  'Запись с таким названием уже существует': 'A record with this name already exists',
  'В это время зал занят другим занятием': 'The room is booked by another class at this time',
  'В это время тренер занят другим занятием': 'The trainer is booked by another class at this time',
  'Запись используется в других данных и не может быть изменена или удалена':
    'The record is used by other data and cannot be changed or deleted',
  'Значение нарушает ограничение целостности данных':
    'The value violates a data integrity constraint',
  'Тип тренировки не найден': 'Workout type not found',
  'Зал не найден': 'Room not found',
  'Зал деактивирован': 'Room is deactivated',
  'Тренер не найден': 'Trainer not found',
  'Тренер деактивирован': 'Trainer is deactivated',
  'Дата окончания периода должна быть позже начала': 'End date must be after the start date',
  'Отменённое или завершённое занятие нельзя изменить':
    'A cancelled or finished class cannot be changed',
  'Занятие уже отменено': 'The class is already cancelled',
  'На занятие есть записи или посещения, используйте отмену занятия':
    'The class has bookings or attendance records, use class cancellation',
  'Занятие проводит другой тренер': 'The class is taught by another trainer',

  // bookings and attendance
  'Абонемент заморожен, запись на занятия недоступна':
    'The membership is frozen, class booking is unavailable',
  'Срок действия абонемента истёк': 'The membership has expired',
  'Абонемент отменён': 'The membership is cancelled',
  'Абонемент не действует на дату занятия': 'The membership is not valid on the class date',
  'Абонемент не включает услугу этого занятия':
    'The membership does not include this class service',
  'Нельзя записать другого клиента': 'You cannot book another client',
  'Укажите клиента (clientId)': 'Specify the client (clientId)',
  'Клиент не найден': 'Client not found',
  'Учётная запись клиента деактивирована': 'The client account is deactivated',
  'Занятие уже началось, запись невозможна':
    'The class has already started, booking is not possible',
  'Указанный абонемент не принадлежит клиенту': 'The membership does not belong to this client',
  'У клиента нет абонемента. Оформите абонемент, чтобы записаться':
    'The client has no membership. Buy a membership to book a class',
  'У вас уже есть запись на занятие в это же время':
    'You already have a booking for a class at this time',
  'Запись принадлежит другому клиенту': 'The booking belongs to another client',
  'Запись уже отменена': 'The booking is already cancelled',
  'По записи уже отмечено посещение, отмена невозможна':
    'Attendance is already recorded for this booking, it cannot be cancelled',
  'Занятие отменено, посещение отметить нельзя':
    'The class is cancelled, attendance cannot be recorded',
  'Отметить посещение можно только после начала занятия':
    'Attendance can be recorded only after the class has started',
  'У клиента нет активной записи на это занятие': 'The client has no active booking for this class',
  'Отметка посещения не найдена': 'Attendance record not found',
  'Посещение уже отмечено': 'Attendance is already recorded',
  'В абонементе не осталось посещений': 'No visits left in this membership',
  'Абонемент не действует (истёк, заморожен или отменён)':
    'The membership is not active (expired, frozen or cancelled)',
  'Абонемент принадлежит другому клиенту': 'The membership belongs to another client',

  // memberships and freezes
  'Абонемент клиента не найден': 'Client membership not found',
  'Продлеваемый абонемент не найден': 'Membership to renew not found',
  'Отменённый абонемент продлить нельзя, оформите новый':
    'A cancelled membership cannot be renewed, buy a new one',
  'Дата начала не может быть в прошлом или позже чем через год':
    'The start date cannot be in the past or more than a year ahead',
  'Оплата отклонена. Абонемент не оформлен, попробуйте ещё раз':
    'Payment declined. The membership was not issued, please try again',
  'Абонемент уже отменён': 'The membership is already cancelled',
  'Абонемент уже заморожен': 'The membership is already frozen',
  'Заморозить можно только действующий абонемент': 'Only an active membership can be frozen',
  'Заморозка не найдена': 'Freeze not found',
  'Заморозка принадлежит другому клиенту': 'The freeze belongs to another client',
  'Заморозка уже завершена или отменена': 'The freeze is already completed or cancelled',
  'Заморозка длиннее допустимого срока': 'The freeze is longer than the allowed period',
  'Исчерпан лимит заморозок за год': 'The yearly freeze limit has been reached',
  'Абонемент не найден у этого клиента': 'Membership not found for this client',

  // cart, orders, payments, discounts
  'Вид абонемента не найден': 'Membership type not found',
  'Этот вид абонемента снят с продажи': 'This membership type is no longer on sale',
  'В корзине может быть не более 12 единиц одного абонемента':
    'The cart can hold at most 12 units of one membership',
  'Позиция в корзине не найдена': 'Cart item not found',
  'В корзине есть абонемент, снятый с продажи: удалите его, чтобы продолжить':
    'The cart contains a membership that is no longer on sale: remove it to continue',
  'Оплата отклонена банком. Заказ не оформлен, корзина сохранена: попробуйте ещё раз':
    'Payment declined by the bank. The order was not placed and your cart is saved: please try again',
  'Оплата отклонена банком, попробуйте ещё раз': 'Payment declined by the bank, please try again',
  'Вернуть можно только оплаченный заказ': 'Only a paid order can be refunded',
  'Платёж не найден': 'Payment not found',
  'Платёж не ожидает оплаты': 'The payment is not awaiting payment',
  'Возврат возможен только для оплаченного платежа': 'Refund is possible only for a paid payment',
  'Лимит использований промокода исчерпан': 'The promo code usage limit has been reached',
  'Промокод не найден или отключён': 'Promo code not found or disabled',
  'Промокод ещё не действует': 'The promo code is not active yet',
  'Срок действия промокода истёк': 'The promo code has expired',
  'Сумма заказа меньше минимальной для этого промокода':
    'The order total is below the minimum for this promo code',
  'Процентная скидка не может превышать 90%': 'A percentage discount cannot exceed 90%',
  'Дата начала действия позже даты окончания': 'The start date is after the end date',
  'Промокод не найден': 'Promo code not found',
  'Лимит использований меньше числа уже сделанных применений':
    'The usage limit is lower than the number of uses already made',
  'Промокод уже использован в заказах: его можно только отключить':
    'The promo code has been used in orders, it can only be disabled',

  // currency and settings
  'Не удалось получить курс НБРБ': 'Failed to fetch the NBRB rate',
  'Настройка не найдена': 'Setting not found',
  'Значение настройки должно быть целым неотрицательным числом':
    'The setting value must be a non-negative whole number',
  'Значение настройки вне допустимого диапазона': 'The setting value is outside the allowed range',

  // auth and users
  'Слишком много неудачных попыток. Вход временно заблокирован, повторите позже или восстановите пароль':
    'Too many failed attempts. Sign-in is temporarily blocked: try again later or reset your password',
  'Неверный e-mail или пароль': 'Invalid e-mail or password',
  'Учётная запись деактивирована': 'The account is deactivated',
  'Для сотрудников клуба предусмотрен отдельный вход: /admin/login':
    'Club staff use a separate sign-in: /admin/login',
  'Вход для персонала доступен только администраторам и руководителям':
    'Staff sign-in is available only to administrators and managers',
  'Токен уже использован или отозван': 'The token has already been used or revoked',
  'Пароль был изменён, войдите заново': 'The password was changed, please sign in again',
  'Текущий пароль указан неверно': 'The current password is incorrect',
  'Новый пароль совпадает с текущим': 'The new password must differ from the current one',
  'Ссылка для восстановления недействительна или устарела, запросите новую':
    'The reset link is invalid or has expired, please request a new one',
  'Срок действия токена истёк': 'The token has expired',
  'Недействительный токен': 'Invalid token',
  'Нельзя деактивировать собственную учётную запись': 'You cannot deactivate your own account',
  'Роль тренера изменить нельзя': 'The trainer role cannot be changed',
  'Нельзя изменить собственную роль': 'You cannot change your own role',
  'Пользователь с таким e-mail уже зарегистрирован':
    'A user with this e-mail is already registered',
  'Запись с такими данными уже существует': 'A record with these details already exists',
  'Заказ не найден': 'Order not found',

  // e-mail diagnostics shown after a test send
  'SMTP не настроен (SMTP_HOST пуст): письмо не отправлено':
    'SMTP is not configured (SMTP_HOST is empty): the e-mail was not sent',
  'Проверка SMTP не прошла': 'SMTP check failed',
  'Письмо отправлено': 'E-mail sent',
  'Повтор отправки письма': 'E-mail resend',
  'Не удалось отправить письмо': 'Failed to send the e-mail',
  'Не удалось подготовить письмо': 'Failed to prepare the e-mail',
  'Письмо не подготовлено': 'The e-mail was not prepared',
  'Ошибка отправки письма': 'E-mail sending error',
};
