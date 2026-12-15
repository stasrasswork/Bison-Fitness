import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import type { Role } from '../api/types';
import { ROLE_LABEL } from '../api/format';
import { useI18n } from '../i18n';
import { LogoMark } from './Logo';
import { api } from '../api/client';
import { CURRENCIES, useCurrency } from '../api/currency';
import type { Currency } from '../api/types';
import { useCartCount } from '../pages/ShopPages';

interface NavItem {
  to: string;
  label: string;
  /** Extra path prefixes that keep the item highlighted (sections with a sub-menu). */
  match?: string[];
}

const FOCUSABLE = 'a[href], button:not([disabled]), select, input, [tabindex]:not([tabindex="-1"])';

function navFor(role: Role | null): NavItem[] {
  switch (role) {
    case 'CLIENT':
      return [
        { to: '/workouts', label: 'Расписание' },
        { to: '/memberships', label: 'Абонементы' },
        { to: '/cabinet/memberships', label: 'Личный кабинет' },
      ];
    case 'TRAINER':
      return [
        { to: '/trainer', label: 'Моё расписание' },
        { to: '/workouts', label: 'Расписание клуба' },
      ];
    case 'ADMIN':
      return [
        { to: '/analytics', label: 'Дашборды' },
        { to: '/admin/clients', label: 'Клиенты' },
        { to: '/admin/schedule', label: 'Расписание' },
        { to: '/admin/bookings', label: 'Записи' },
        {
          to: '/admin/orders',
          label: 'Продажи',
          match: ['/admin/payments', '/admin/discounts'],
        },
        { to: '/admin/dictionaries/rooms', label: 'Справочники' },
        { to: '/admin/settings', label: 'Настройки', match: ['/admin/security'] },
      ];
    case 'MANAGER':
      return [
        { to: '/analytics', label: 'Дашборды' },
        { to: '/manager/orders', label: 'Заказы' },
        { to: '/settings', label: 'Настройки' },
      ];
    default:
      return [
        { to: '/', label: 'Главная' },
        { to: '/workouts', label: 'Расписание' },
        { to: '/memberships', label: 'Абонементы' },
      ];
  }
}

function CurrencySwitch() {
  const { t } = useI18n();
  const { currency, setCurrency } = useCurrency();
  return (
    <label className="menu-field">
      <span className="field-label">{t('Валюта цен')}</span>
      <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)}>
        {CURRENCIES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  );
}

function CartLink() {
  const { t } = useI18n();
  const count = useCartCount(true);
  return (
    <Link to="/cabinet/cart" className="menu-link">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path
          fill="currentColor"
          d="M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM5.2 4l.4 2H21l-2.2 8.4a2 2 0 0 1-1.9 1.6H8.1a2 2 0 0 1-2-1.6L3.6 4H1V2h4a1 1 0 0 1 1 .8L6.2 4Z"
        />
      </svg>
      <span className="menu-link-text">{t('Корзина')}</span>
      {count > 0 && <span className="cart-count">{count}</span>}
    </Link>
  );
}

export function Layout() {
  const { user, logout, setUser } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const burgerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) burgerRef.current?.focus();
  }, []);

  // Keep the account language in sync: e-mails and PDF receipts use it.
  useEffect(() => {
    if (!user || user.locale === lang) return;
    api
      .patch<typeof user>('/auth/me', { locale: lang })
      .then((u) => setUser(u))
      .catch(() => undefined);
  }, [lang, user, setUser]);

  // Navigating somewhere closes the panel; focus is left where the user clicked.
  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  // While the panel is open: lock page scroll, move focus into it, close on Escape,
  // and keep Tab inside the panel.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel?.querySelector<HTMLElement>(FOCUSABLE)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
        return;
      }
      if (e.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !panel.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, closeMenu]);

  const items = navFor(user?.role ?? null);

  const onLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        {t('К содержимому')}
      </a>
      <header className="navbar">
        <div className="navbar-inner container">
          <Link to="/" className="brand" aria-label={t('Bison Fitness, на главную')}>
            <LogoMark size={34} />
            <span>Bison Fitness</span>
          </Link>
          <button
            ref={burgerRef}
            type="button"
            className="burger"
            aria-label={open ? t('Закрыть меню') : t('Открыть меню')}
            aria-expanded={open}
            aria-controls="site-menu"
            onClick={() => (open ? closeMenu(true) : setOpen(true))}
          >
            <span />
            <span />
            <span />
          </button>
        </div>
        <div
          className="menu-overlay"
          hidden={!open}
          aria-hidden="true"
          onClick={() => closeMenu(true)}
        />
        <div
          id="site-menu"
          ref={panelRef}
          className="menu-panel"
          role="dialog"
          aria-modal="true"
          aria-label={t('Меню')}
          tabIndex={-1}
          hidden={!open}
        >
          <div className="menu-body">
            {items.length > 0 && (
              <nav className="menu-section" aria-label={t('Основное меню')}>
                <h2 className="menu-title">{t('Разделы')}</h2>
                <ul className="menu-links">
                  {items.map((i) => (
                    <li key={i.to}>
                      <NavLink
                        to={i.to}
                        end={i.to === '/'}
                        className={({ isActive }) =>
                          'menu-link' +
                          (isActive || i.match?.some((m) => location.pathname.startsWith(m))
                            ? ' active'
                            : '')
                        }
                      >
                        {t(i.label)}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>
            )}

            <section className="menu-section" aria-label={t('Настройки интерфейса')}>
              <h2 className="menu-title">{t('Настройки интерфейса')}</h2>
              <div className="menu-prefs">
                <div className="menu-field">
                  <span className="field-label">{t('Язык интерфейса')}</span>
                  <div className="seg lang-switch" role="group" aria-label={t('Язык интерфейса')}>
                    <button
                      type="button"
                      className={lang === 'ru' ? 'on' : ''}
                      aria-pressed={lang === 'ru'}
                      onClick={() => setLang('ru')}
                    >
                      RU
                    </button>
                    <button
                      type="button"
                      className={lang === 'en' ? 'on' : ''}
                      aria-pressed={lang === 'en'}
                      onClick={() => setLang('en')}
                    >
                      EN
                    </button>
                  </div>
                </div>
                {(!user || user.role === 'CLIENT') && <CurrencySwitch />}
              </div>
            </section>

            <section className="menu-section" aria-label={t('Аккаунт')}>
              <h2 className="menu-title">{t('Аккаунт')}</h2>
              {user ? (
                <>
                  <Link
                    to={user.role === 'CLIENT' ? '/cabinet/profile' : '/profile'}
                    className="user-chip"
                  >
                    <span className="user-name">{user.fullName}</span>
                    <span className="user-role">{t(ROLE_LABEL[user.role])}</span>
                  </Link>
                  {user.role === 'CLIENT' && (
                    <ul className="menu-links">
                      <li>
                        <CartLink />
                      </li>
                    </ul>
                  )}
                  <button type="button" className="btn btn-secondary menu-btn" onClick={onLogout}>
                    {t('Выйти')}
                  </button>
                </>
              ) : (
                <div className="menu-auth">
                  <Link to="/login" className="btn btn-secondary">
                    {t('Войти')}
                  </Link>
                  <Link to="/register" className="btn btn-primary">
                    {t('Регистрация')}
                  </Link>
                </div>
              )}
            </section>
          </div>
        </div>
      </header>
      <main id="main" className="container main">
        <Outlet />
      </main>
      <footer className="footer">
        <div className="container footer-inner">
          <div className="brand brand-footer">
            <LogoMark size={28} />
            <span>Bison Fitness</span>
          </div>
          <p>
            {t(
              'Фитнес-клуб Bison Fitness. Минск, пр-т Независимости, 1. Ежедневно с 07:00 до 23:00.',
            )}
          </p>
          <p className="muted">
            {t('© 2026 Bison Fitness. Учебный проект: оплата в демо-режиме.')}{' '}
            {!user && <Link to="/admin/login">{t('Вход для сотрудников')}</Link>}
          </p>
        </div>
      </footer>
    </div>
  );
}

function SubNav({ items }: { items: NavItem[] }) {
  const { t } = useI18n();
  return (
    <nav className="subnav" aria-label={t('Разделы')}>
      {items.map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          className={({ isActive }) => 'subnav-link' + (isActive ? ' active' : '')}
        >
          {t(i.label)}
        </NavLink>
      ))}
    </nav>
  );
}

export function CabinetLayout() {
  return (
    <>
      <SubNav
        items={[
          { to: '/cabinet/memberships', label: 'Мои абонементы' },
          { to: '/cabinet/bookings', label: 'Мои записи' },
          { to: '/cabinet/cart', label: 'Корзина' },
          { to: '/cabinet/orders', label: 'Заказы' },
          { to: '/cabinet/visits', label: 'История посещений' },
          { to: '/cabinet/payments', label: 'Платежи' },
          { to: '/cabinet/profile', label: 'Профиль' },
        ]}
      />
      <Outlet />
    </>
  );
}

export function DictLayout() {
  return (
    <>
      <SubNav
        items={[
          { to: '/admin/dictionaries/rooms', label: 'Залы' },
          { to: '/admin/dictionaries/services', label: 'Услуги' },
          { to: '/admin/dictionaries/workout-types', label: 'Типы тренировок' },
          { to: '/admin/dictionaries/trainers', label: 'Тренеры' },
          { to: '/admin/dictionaries/memberships', label: 'Абонементы' },
          { to: '/admin/dictionaries/users', label: 'Пользователи' },
        ]}
      />
      <Outlet />
    </>
  );
}

export function SalesLayout() {
  return (
    <>
      <SubNav
        items={[
          { to: '/admin/orders', label: 'Заказы' },
          { to: '/admin/payments', label: 'Платежи' },
          { to: '/admin/discounts', label: 'Промокоды' },
        ]}
      />
      <Outlet />
    </>
  );
}

export function AdminSettingsLayout() {
  return (
    <>
      <SubNav
        items={[
          { to: '/admin/settings', label: 'Параметры' },
          { to: '/admin/security', label: 'Безопасность' },
        ]}
      />
      <Outlet />
    </>
  );
}

export function AnalyticsLayout() {
  return (
    <>
      <SubNav
        items={[
          { to: '/analytics/summary', label: 'Сводка' },
          { to: '/analytics/hall-load', label: 'Загрузка залов' },
          { to: '/analytics/trainer-load', label: 'Загрузка тренеров' },
          { to: '/analytics/churn', label: 'Отток' },
          { to: '/analytics/sales', label: 'Продажи' },
          { to: '/analytics/attendance', label: 'Посещаемость' },
          { to: '/analytics/orders', label: 'Заказы' },
          { to: '/analytics/reports', label: 'Отчёты' },
        ]}
      />
      <Outlet />
    </>
  );
}
