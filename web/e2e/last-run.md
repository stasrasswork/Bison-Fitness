# Результат e2e-прогона Bison Fitness

Дата: 2026-12-15T21:40:21.156Z

Всего сценариев: 43, успешно: 43, с ошибкой: 0

| Сценарий | Результат | мс |
|---|---|---|
| guest: home page | PASS | 435 |
| guest: schedule catalog with filters | PASS | 915 |
| guest: workout card with free seats | PASS | 280 |
| guest: memberships catalog | PASS | 121 |
| guest: login form and invalid credentials | PASS | 185 |
| guest: protected route redirects to login, 403 and 404 pages | PASS | 58 |
| client: registration validation | PASS | 92 |
| client: registration and automatic sign-in | PASS | 249 |
| client: booking without membership gives readable error | PASS | 192 |
| client: demo payment failure, then success (purchase) | PASS | 345 |
| client: booking a workout from the schedule | PASS | 269 |
| client: my bookings list and cancellation | PASS | 252 |
| client: freeze too long is rejected, valid freeze and unfreeze | PASS | 541 |
| client: renewal and payment history | PASS | 273 |
| client: profile edit and password change | PASS | 980 |
| client: sign out; client cannot open admin area (403) | PASS | 162 |
| client: seeded client has visit history | PASS | 371 |
| no uncaught page errors on guest/client pages | PASS | 2 |
| trainer: sign in and own schedule | PASS | 414 |
| trainer: roster and attendance marks | PASS | 437 |
| trainer: no admin or analytics access | PASS | 45 |
| admin: sign in lands on dashboards | PASS | 348 |
| admin: reference data pages | PASS | 626 |
| admin: create and edit a room | PASS | 300 |
| admin: clients list and card | PASS | 308 |
| admin: issue a membership to a client (cash) | PASS | 390 |
| admin: create a workout | PASS | 228 |
| admin: room overlap gives readable message | PASS | 142 |
| admin: trainer overlap gives readable message | PASS | 143 |
| admin: book client on behalf of the client | PASS | 250 |
| admin: cancel a workout | PASS | 150 |
| admin: manual payment and refund | PASS | 505 |
| admin: settings and bookings list | PASS | 217 |
| admin: dashboards render | PASS | 2382 |
| admin: CSV export downloads with authorization | PASS | 102 |
| no uncaught page errors in admin area | PASS | 0 |
| manager: dashboards are read-only | PASS | 763 |
| manager: settings are view-only; schedule shows no booking buttons | PASS | 95 |
| manager: admin pages and API writes are forbidden | PASS | 143 |
| session: expired access token is refreshed transparently | PASS | 430 |
| mobile: burger menu and schedule | PASS | 236 |
| mobile: client cabinet and login | PASS | 343 |
| mobile: manager dashboards | PASS | 247 |
