// English strings for the cart, orders, discounts, currencies, security pages,
// staff login / password recovery, PDF reports and the related server messages.
// Key = Russian source text. Missing keys fall back to the Russian text.
export const EN_SHOP: Record<string, string> = {
  // Navigation
  Заказы: 'Orders',
  Промокоды: 'Promo codes',
  Безопасность: 'Security',
  Параметры: 'Parameters',
  'Валюта цен': 'Price currency',
  'Корзина: {n}': 'Cart: {n}',
  Корзина: 'Cart',
  'Вход для сотрудников': 'Staff sign-in',

  // Formats / labels
  'Оплата отклонена': 'Payment declined',
  Процент: 'Percent',
  'Фиксированная сумма': 'Fixed amount',
  'Скидка постоянного клиента: сумма оплат от, BYN': 'Loyalty discount: total paid from, BYN',
  'Скидка постоянного клиента, %': 'Loyalty discount, %',
  'Блокировка входа после неудачных попыток подряд':
    'Lock sign-in after consecutive failed attempts',
  'Длительность блокировки входа, минут': 'Sign-in lock duration, minutes',
  'Срок действия ссылки сброса пароля, минут': 'Password reset link lifetime, minutes',

  // Settings descriptions (stored in the DB in Russian)
  'Максимальная длительность одной заморозки, дней': 'Maximum length of a single freeze, days',
  'Максимум заморозок одного клиента за год (365 дней до начала новой)':
    'Maximum freezes per client per year (365 days before the new one starts)',
  'Отмена записи не позднее чем за N часов до начала занятия':
    'Bookings can be cancelled no later than N hours before the class',
  'Отток: дней без посещений': 'Churn: days without visits',
  'Отток: дней после окончания абонемента без продления':
    'Churn: days after membership expiry without renewal',
  'Скидка постоянного клиента: сумма оплат, BYN, начиная с которой она действует':
    'Loyalty discount: total paid, BYN, from which it applies',
  'Блокировка входа: число неудачных попыток подряд': 'Sign-in lock: consecutive failed attempts',
  'Блокировка входа: длительность, минут': 'Sign-in lock: duration, minutes',
  'Срок действия ссылки для сброса пароля, минут': 'Password reset link lifetime, minutes',
  'Пороговые значения бизнес-правил: заморозка, отмена записи, отток, скидки, защита входа.':
    'Business rule thresholds: freezes, booking cancellation, churn, discounts, sign-in protection.',

  // Orders analytics
  'Заказы и скидки': 'Orders and discounts',
  'Конверсия оплаты, средний чек, эффективность промокодов, валюты оплаты и брошенные корзины.':
    'Payment conversion, average order value, promo code performance, payment currencies and abandoned carts.',
  'Оплаченные заказы': 'Paid orders',
  'покупателей: {n}': 'buyers: {n}',
  'Конверсия оплаты': 'Payment conversion',
  'отклонено: {n}': 'declined: {n}',
  'Средний чек': 'Average order value',
  'продано абонементов: {n}': 'memberships sold: {n}',
  Скидки: 'Discounts',
  '{pct}% от суммы до скидок': '{pct}% of the pre-discount amount',
  'Открытые корзины': 'Open carts',
  'Заказов в выбранном периоде нет': 'No orders in the selected period',
  'Заказы по периодам': 'Orders by period',
  Отклонено: 'Declined',
  'Выручка по валютам оплаты, BYN': 'Revenue by payment currency, BYN',
  Валюта: 'Currency',
  'Сумма в валюте': 'Amount in currency',
  'Самые продаваемые абонементы (шт.)': 'Best-selling memberships (units)',
  Продано: 'Sold',
  'Эффективность промокодов': 'Promo code performance',
  'Промокоды в периоде не применялись': 'No promo codes were used in the period',
  Код: 'Code',
  Применений: 'Uses',
  Скидка: 'Discount',
  'Брошенные корзины': 'Abandoned carts',
  'Клиентов с неоформленной корзиной: {n}, единиц: {u}.':
    'Clients with an unpaid cart: {n}, units: {u}.',
  'Открытых корзин нет': 'No open carts',
  'В корзинах, шт.': 'In carts, units',

  // Auth: staff portal, recovery
  'Служебный вход': 'Staff portal',
  'Для администраторов и руководителей клуба. Все попытки входа записываются в журнал безопасности.':
    'For club administrators and managers. Every sign-in attempt is recorded in the security log.',
  'Забыли пароль?': 'Forgot your password?',
  'Вы клиент или тренер?': 'Are you a client or a trainer?',
  'Обычный вход': 'Regular sign-in',
  'Сотрудник клуба?': 'Club staff?',
  'Восстановление пароля': 'Password recovery',
  'Если такой e-mail зарегистрирован, мы отправили на него письмо со ссылкой для смены пароля. Ссылка действует ограниченное время и может быть использована один раз.':
    'If this e-mail is registered, we have sent it a link to set a new password. The link is valid for a limited time and can be used once.',
  'Вернуться ко входу': 'Back to sign-in',
  'Укажите e-mail, с которым вы регистрировались. Мы пришлём ссылку для создания нового пароля.':
    'Enter the e-mail you registered with. We will send you a link to create a new password.',
  'Отправляем...': 'Sending...',
  'Отправить ссылку': 'Send link',
  'Запросить новую ссылку': 'Request a new link',
  'Сохраняем...': 'Saving...',
  'Сохранить пароль': 'Save password',
  'Пароль изменён. Все прежние сеансы входа завершены, на почту отправлено уведомление.':
    'Password changed. All previous sessions were signed out and a notification was e-mailed.',
  'Пароль изменён. Другие сеансы завершены, на почту отправлено уведомление.':
    'Password changed. Other sessions were signed out and a notification was e-mailed.',
  'Аккаунт создан. Письмо с подтверждением регистрации отправлено на {email}':
    'Account created. A registration confirmation was sent to {email}',

  // Reports
  'Заказы, скидки и валюты': 'Orders, discounts and currencies',
  'Оплаченные и отклонённые заказы, средний чек, промокоды, валюты оплаты.':
    'Paid and declined orders, average order value, promo codes, payment currencies.',
  'PDF-отчёт сохранён': 'PDF report saved',
  'Выберите период и скачайте отчёт в PDF (с графиками, таблицами и выводами) или CSV.':
    'Choose a period and download a report as PDF (with charts, tables and conclusions) or CSV.',
  'Полный аналитический отчёт (PDF)': 'Full analytics report (PDF)',
  'Ключевые показатели, продажи, заказы и скидки, посещаемость, загрузка залов и тренеров, отток клиентов и выводы. Язык отчёта совпадает с языком интерфейса.':
    'Key metrics, sales, orders and discounts, attendance, room and trainer load, client churn and conclusions. The report uses the interface language.',
  'Формируем PDF...': 'Generating PDF...',
  'Скачать полный отчёт PDF': 'Download full PDF report',
  'Скачать PDF': 'Download PDF',

  // Security page
  'Успешный вход': 'Successful sign-in',
  'Неудачный вход': 'Failed sign-in',
  'Блокировка входа': 'Sign-in locked',
  'Вход не через свой портал': 'Sign-in through the wrong portal',
  'Запрос сброса пароля': 'Password reset requested',
  'Сброс пароля по ссылке': 'Password reset via link',
  'Изменение пользователя': 'User changed',
  'Заказ оплачен': 'Order paid',
  'Оплата заказа отклонена': 'Order payment declined',
  'Возврат заказа': 'Order refund',
  'Промокод создан': 'Promo code created',
  'Промокод изменён': 'Promo code changed',
  'Промокод удалён': 'Promo code deleted',
  'Обновление курсов валют': 'Exchange rates update',
  'Выгрузка PDF-отчёта': 'PDF report export',
  Отправлено: 'Sent',
  'Не отправлено': 'Not sent',
  'Сброс пароля': 'Password reset',
  'Тестовое письмо': 'Test e-mail',
  Событие: 'Event',
  Поиск: 'Search',
  'E-mail, имя или IP': 'E-mail, name or IP',
  'Событий не найдено': 'No events found',
  Пользователь: 'User',
  Объект: 'Object',
  Подробности: 'Details',
  'Тестовое письмо отправлено на {email}': 'Test e-mail sent to {email}',
  'Письмо не отправлено: {error}': 'E-mail not sent: {error}',
  'Письмо не отправлено: проверьте настройки SMTP (статус {status})':
    'E-mail not sent: check the SMTP settings (status {status})',
  'SMTP-сервер не настроен: письма не отправляются, а только записываются в журнал. Задайте переменные SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS и MAIL_FROM (см. README).':
    'No SMTP server is configured: e-mails are only logged, not sent. Set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and MAIL_FROM (see README).',
  'Отправить тестовое письмо себе': 'Send a test e-mail to myself',
  'Писем пока не было': 'No e-mails yet',
  Кому: 'To',
  Тема: 'Subject',
  'Журнал входов и действий с персональными данными и деньгами, журнал отправленных писем.':
    'Log of sign-ins and of actions on personal data and money; log of sent e-mails.',
  'Журнал аудита': 'Audit log',
  Письма: 'E-mails',
  'Ошибка отправки': 'Delivery error',
  'Как защищены данные': 'How data is protected',
  'Пароли хранятся только в виде bcrypt-хэшей; ссылки для сброса пароля одноразовые и хранятся как SHA-256.':
    'Passwords are stored only as bcrypt hashes; password reset links are single-use and stored as SHA-256.',
  'После серии неудачных попыток вход блокируется на время, заданное в настройках; ограничена частота запросов входа и восстановления.':
    'After a series of failed attempts sign-in is locked for the time set in settings; sign-in and recovery requests are rate-limited.',
  'Смена пароля завершает все прежние сеансы (refresh-токены) и сопровождается письмом владельцу.':
    'Changing the password ends all previous sessions (refresh tokens) and the owner gets an e-mail.',
  'Отдельные входы для клиентов и сотрудников; права проверяются на сервере для каждого запроса.':
    'Separate sign-in for clients and staff; permissions are checked on the server for every request.',
  'Ответы с персональными данными не кэшируются (Cache-Control: no-store), заголовки безопасности Helmet, параметризованные SQL-запросы.':
    'Responses with personal data are not cached (Cache-Control: no-store); Helmet security headers; parameterised SQL queries.',
  'Ограничения целостности в БД (CHECK, FK, UNIQUE) не позволяют записать некорректные суммы, скидки и количества.':
    'Database integrity constraints (CHECK, FK, UNIQUE) prevent invalid amounts, discounts and quantities.',

  // Currency rates
  НБРБ: 'NBRB',
  Вручную: 'Manual',
  'Начальное значение': 'Initial value',
  'Базовая валюта': 'Base currency',
  'Курс сохранён': 'Rate saved',
  'Курс {code}': '{code} rate',
  'Курсы обновлены по данным НБРБ': 'Rates updated from the National Bank (NBRB)',
  'Не удалось получить курсы: {list}': 'Could not fetch rates: {list}',
  'Курсы валют': 'Exchange rates',
  'Обновляем...': 'Updating...',
  'Обновить из НБРБ': 'Update from NBRB',
  'Цены хранятся в BYN. При оплате в другой валюте сумма пересчитывается по курсу и фиксируется в заказе.':
    'Prices are kept in BYN. When paying in another currency the amount is converted at the current rate and fixed in the order.',
  'BYN за 1 единицу': 'BYN per unit',
  Источник: 'Source',
  Обновлён: 'Updated',

  // Cart
  '«{name}» добавлен в корзину': '“{name}” added to the cart',
  'Добавляем...': 'Adding...',
  'В корзину': 'Add to cart',
  'Промокод может содержать только латинские буквы, цифры, «-» и «_»':
    'A promo code may contain only Latin letters, digits, “-” and “_”',
  'Заказ №{id} оплачен. Квитанция отправлена на e-mail.':
    'Order #{id} paid. The receipt was e-mailed to you.',
  'Соберите заказ из нескольких абонементов, примените промокод и выберите валюту оплаты.':
    'Build an order from several memberships, apply a promo code and choose the payment currency.',
  'Корзина пуста': 'Your cart is empty',
  'Перейти в каталог абонементов': 'Go to the membership catalogue',
  'Снят с продажи': 'No longer sold',
  'Кол-во': 'Qty',
  'Количество: {name}': 'Quantity: {name}',
  Уменьшить: 'Decrease',
  Увеличить: 'Increase',
  'Несколько единиц одного абонемента оформляются подряд: следующий начинается на следующий день после окончания предыдущего.':
    'Several units of one membership are issued back to back: the next one starts the day after the previous one ends.',
  'Очистить корзину': 'Clear cart',
  'Итог заказа': 'Order summary',
  'Валюта оплаты': 'Payment currency',
  Промокод: 'Promo code',
  Убрать: 'Remove',
  Применить: 'Apply',
  Подытог: 'Subtotal',
  'Скидка постоянного клиента ({pct}%)': 'Loyalty discount ({pct}%)',
  'Промокод {code}': 'Promo code {code}',
  Итого: 'Total',
  'К оплате в {currency}': 'To pay in {currency}',
  'Курс НБРБ: 1 {currency} = {rate} BYN': 'NBRB rate: 1 {currency} = {rate} BYN',
  'До скидки постоянного клиента осталось оплатить {amount}':
    'Pay {amount} more to get the loyalty discount',
  'Оформить и оплатить': 'Check out and pay',
  'Удалите из корзины абонементы, снятые с продажи':
    'Remove memberships that are no longer sold from the cart',
  'Оплата заказа': 'Order payment',
  '{n} поз. в корзине': '{n} item(s) in the cart',
  'Очистить корзину?': 'Clear the cart?',
  'Все позиции будут удалены из корзины.': 'All items will be removed from the cart.',
  Очистить: 'Clear',

  // Orders
  'Квитанция PDF сохранена': 'PDF receipt saved',
  'Сначала новые': 'Newest first',
  'Сначала старые': 'Oldest first',
  'Сначала дорогие': 'Most expensive first',
  'Сначала дешёвые': 'Cheapest first',
  'История заказов': 'Order history',
  Сортировка: 'Sort',
  'Заказов пока нет': 'No orders yet',
  Состав: 'Items',
  'Формируем...': 'Generating...',
  'Заказ №{id}': 'Order #{id}',
  'К списку заказов': 'Back to orders',
  'Квитанция PDF': 'PDF receipt',
  'Состав заказа': 'Order items',
  'Скидка постоянного клиента': 'Loyalty discount',
  'Оформленные абонементы': 'Issued memberships',
  Платёж: 'Payment',
  'Возврат заказа №{id}': 'Refund order #{id}',
  'Все платежи заказа будут возвращены, абонементы отменены, записи на занятия сняты. Клиент получит письмо.':
    'All payments of the order will be refunded, memberships cancelled and class bookings removed. The client will get an e-mail.',
  'Поиск по номеру заказа, клиенту, e-mail, абонементу или промокоду.':
    'Search by order number, client, e-mail, membership or promo code.',
  '№, клиент, e-mail, промокод': 'No., client, e-mail, promo code',
  'С промокодом': 'With promo code',
  'Без промокода': 'Without promo code',
  'По дате оплаты': 'By payment date',
  'Заказов не найдено': 'No orders found',
  'Найдено: {n}. Сумма {status}: {total}, скидки: {discounts}':
    'Found: {n}. Total {status}: {total}, discounts: {discounts}',
  оплаченных: 'paid',

  // Discounts
  'Скидки по промокоду применяются в корзине после скидки постоянного клиента.':
    'Promo code discounts are applied in the cart after the loyalty discount.',
  промокод: 'promo code',
  'Мин. сумма': 'Min. amount',
  Срок: 'Validity',
  Бессрочно: 'No end date',
  Использован: 'Used',
  'Латинские буквы, цифры, «-» и «_»': 'Latin letters, digits, “-” and “_”',
  'Тип скидки': 'Discount type',
  'Размер скидки': 'Discount value',
  'Процент (до 90) или сумма в BYN': 'Percent (up to 90) or amount in BYN',
  'Минимальная сумма заказа, BYN': 'Minimum order amount, BYN',
  'Действует с': 'Valid from',
  'Действует по': 'Valid until',
  'Лимит использований': 'Usage limit',
  'Поиск по коду или описанию': 'Search by code or description',
  'Пусто — без ограничений': 'Empty means unlimited',

  // Server messages (shown through t(error.message))
  'В корзине может быть не более 12 единиц одного абонемента':
    'The cart may hold at most 12 units of one membership',
  'Позиция в корзине не найдена': 'Cart item not found',
  'В корзине есть абонемент, снятый с продажи: удалите его, чтобы продолжить':
    'The cart contains a membership that is no longer sold: remove it to continue',
  'Оплата отклонена банком. Заказ не оформлен, корзина сохранена: попробуйте ещё раз':
    'The bank declined the payment. The order was not placed and the cart was kept: please try again',
  'Лимит использований промокода исчерпан': 'This promo code has reached its usage limit',
  'Курс валюты не найден': 'Exchange rate not found',
  'Курс базовой валюты BYN всегда равен 1': 'The base currency BYN always has a rate of 1',
  'Не удалось получить курс НБРБ': 'Could not fetch the NBRB rate',
  'Промокод не найден или отключён': 'Promo code not found or disabled',
  'Промокод ещё не действует': 'This promo code is not active yet',
  'Срок действия промокода истёк': 'This promo code has expired',
  'Сумма заказа меньше минимальной для этого промокода':
    'The order amount is below the minimum for this promo code',
  'Процентная скидка не может превышать 90%': 'A percentage discount cannot exceed 90%',
  'Дата начала действия позже даты окончания': 'The start date is after the end date',
  'Промокод не найден': 'Promo code not found',
  'Лимит использований меньше числа уже сделанных применений':
    'The usage limit is below the number of times it has already been used',
  'Промокод уже использован в заказах: его можно только отключить':
    'This promo code has been used in orders: it can only be disabled',
  'Заказ не найден': 'Order not found',
  'Вернуть можно только оплаченный заказ': 'Only a paid order can be refunded',
  'Слишком много неудачных попыток. Вход временно заблокирован, повторите позже или восстановите пароль':
    'Too many failed attempts. Sign-in is temporarily locked: try again later or reset your password',
  'Для сотрудников клуба предусмотрен отдельный вход: /admin/login':
    'Club staff have a separate sign-in: /admin/login',
  'Вход для персонала доступен только администраторам и руководителям':
    'The staff portal is only for administrators and managers',
  'Пароль был изменён, войдите заново': 'Your password was changed, please sign in again',
  'Новый пароль совпадает с текущим': 'The new password is the same as the current one',
  'Ссылка для восстановления недействительна или устарела, запросите новую':
    'The recovery link is invalid or expired, please request a new one',
  'Значение настройки вне допустимого диапазона': 'The setting value is out of the allowed range',
  'Абонемент не найден у этого клиента': 'This client has no such membership',
  'Платёж не найден': 'Payment not found',
  'Платёж не ожидает оплаты': 'This payment is not awaiting payment',
  'Оплата отклонена банком, попробуйте ещё раз': 'The bank declined the payment, please try again',
  'Возврат возможен только для оплаченного платежа': 'Only a paid payment can be refunded',
  'Настройка не найдена': 'Setting not found',
  'Значение настройки должно быть целым неотрицательным числом':
    'The setting value must be a non-negative integer',
  'Нельзя деактивировать собственную учётную запись': 'You cannot deactivate your own account',
  'Роль тренера изменить нельзя': 'The trainer role cannot be changed',
  'Нельзя изменить собственную роль': 'You cannot change your own role',
  'Без абонемента': 'No membership',
};
