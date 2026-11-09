import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import type { Role } from '../api/types';
import { ROLE_LABEL } from '../api/format';
import { LogoMark } from './Logo';

interface NavItem {
  to: string;
  label: string;
}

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
        { to: '/analytics/summary', label: 'Дашборды' },
        { to: '/admin/clients', label: 'Клиенты' },
        { to: '/admin/schedule', label: 'Расписание' },
        { to: '/admin/bookings', label: 'Записи' },
        { to: '/admin/payments', label: 'Платежи' },
        { to: '/admin/dictionaries/rooms', label: 'Справочники' },
        { to: '/admin/settings', label: 'Настройки' },
      ];
    case 'MANAGER':
      return [
        { to: '/analytics/summary', label: 'Дашборды' },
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

export function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const items = navFor(user?.role ?? null);

  const onLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="app">
      <a className="skip-link" href="#main">
        К содержимому
      </a>
      <header className="navbar">
        <div className="navbar-inner container">
          <Link to="/" className="brand" aria-label="Bison Fitness, на главную">
            <LogoMark size={34} />
            <span>Bison Fitness</span>
          </Link>
          <button
            type="button"
            className="burger"
            aria-label={open ? 'Закрыть меню' : 'Открыть меню'}
            aria-expanded={open}
            aria-controls="main-nav"
            onClick={() => setOpen((v) => !v)}
          >
            <span />
            <span />
            <span />
          </button>
          <nav
            id="main-nav"
            className={'nav' + (open ? ' nav-open' : '')}
            aria-label="Основное меню"
          >
            <ul className="nav-links">
              {items.map((i) => (
                <li key={i.to}>
                  <NavLink
                    to={i.to}
                    end={i.to === '/'}
                    className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}
                  >
                    {i.label}
                  </NavLink>
                </li>
              ))}
            </ul>
            <div className="nav-user">
              {user ? (
                <>
                  <Link
                    to={user.role === 'CLIENT' ? '/cabinet/profile' : '/profile'}
                    className="user-chip"
                    title="Профиль"
                  >
                    <span className="user-name">{user.fullName}</span>
                    <span className="user-role">{ROLE_LABEL[user.role]}</span>
                  </Link>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
                    Выйти
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" className="btn btn-secondary btn-sm">
                    Войти
                  </Link>
                  <Link to="/register" className="btn btn-primary btn-sm">
                    Регистрация
                  </Link>
                </>
              )}
            </div>
          </nav>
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
            Фитнес-клуб Bison Fitness. Минск, пр-т Независимости, 1. Ежедневно с 07:00 до 23:00.
          </p>
          <p className="muted">© 2026 Bison Fitness. Учебный проект: оплата в демо-режиме.</p>
        </div>
      </footer>
    </div>
  );
}

function SubNav({ items }: { items: NavItem[] }) {
  return (
    <nav className="subnav" aria-label="Разделы">
      {items.map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          className={({ isActive }) => 'subnav-link' + (isActive ? ' active' : '')}
        >
          {i.label}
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
        ]}
      />
      <Outlet />
    </>
  );
}
