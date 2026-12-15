import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, homePathFor, canAccessPath, type Portal } from '../auth/AuthContext';
import { api, ApiError } from '../api/client';
import { useToast } from '../components/Toast';
import type { Role } from '../api/types';
import { Field } from '../components/ui';
import { errorText } from '../components/States';
import { useI18n } from '../i18n';

function fieldErrors(e: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (e instanceof ApiError && e.code === 'VALIDATION_ERROR' && Array.isArray(e.details)) {
    for (const d of e.details as { path: string; message: string }[]) out[d.path] = d.message;
  }
  return out;
}

const DEMO_PASSWORD = 'Demo123!';
const DEMO_ACCOUNTS: Record<Portal, { label: string; email: string }[]> = {
  client: [
    { label: 'Клиент', email: 'client01@bison.fit' },
    { label: 'Тренер', email: 'trainer1@bison.fit' },
  ],
  staff: [
    { label: 'Администратор', email: 'admin@bison.fit' },
    { label: 'Руководитель', email: 'manager@bison.fit' },
  ],
};

function LoginForm({ portal }: { portal: Portal }) {
  const { t } = useI18n();
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const rawFrom = (location.state as { from?: string } | null)?.from;
  const targetFor = (role: Role) =>
    rawFrom && canAccessPath(rawFrom, role) ? rawFrom : homePathFor(role);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={targetFor(user.role)} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError(t('Введите e-mail и пароль'));
      return;
    }
    setBusy(true);
    try {
      const u = await login(email.trim(), password, portal);
      navigate(targetFor(u.role), { replace: true });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const staff = portal === 'staff';
  return (
    <div className={'auth-card' + (staff ? ' auth-card-staff' : '')}>
      {staff && <span className="auth-portal-tag">{t('Служебный вход')}</span>}
      <h1>{staff ? t('Вход для сотрудников') : t('Вход')}</h1>
      <p className="muted">
        {staff
          ? t(
              'Для администраторов и руководителей клуба. Все попытки входа записываются в журнал безопасности.',
            )
          : t('Войдите в личный кабинет Bison Fitness.')}
      </p>
      <form className="form" onSubmit={submit} noValidate>
        <Field label={t('E-mail')}>
          <input
            type="email"
            name="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label={t('Пароль')}>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          {busy ? t('Входим...') : t('Войти')}
        </button>
      </form>
      <p className="small auth-links">
        <Link to="/forgot-password">{t('Забыли пароль?')}</Link>
      </p>
      <div className="demo-logins">
        <p className="muted small">{t('Демо-доступ (пароль у всех «Demo123!»):')}</p>
        <div className="demo-logins-grid">
          {DEMO_ACCOUNTS[portal].map((a) => (
            <button
              key={a.email}
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setEmail(a.email);
                setPassword(DEMO_PASSWORD);
                setError(null);
              }}
            >
              {t(a.label)}
            </button>
          ))}
        </div>
      </div>
      {staff ? (
        <p className="muted small">
          {t('Вы клиент или тренер?')} <Link to="/login">{t('Обычный вход')}</Link>
        </p>
      ) : (
        <>
          <p className="muted small">
            {t('Нет аккаунта?')} <Link to="/register">{t('Зарегистрируйтесь')}</Link>
          </p>
          <p className="muted small">
            {t('Сотрудник клуба?')} <Link to="/admin/login">{t('Вход для сотрудников')}</Link>
          </p>
        </>
      )}
    </div>
  );
}

export function LoginPage() {
  return <LoginForm portal="client" />;
}

export function StaffLoginPage() {
  return <LoginForm portal="staff" />;
}

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(t('Введите корректный e-mail'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() }, false);
      setSent(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-card">
      <h1>{t('Восстановление пароля')}</h1>
      {sent ? (
        <>
          <div className="alert alert-success" role="status">
            {t(
              'Если такой e-mail зарегистрирован, мы отправили на него письмо со ссылкой для смены пароля. Ссылка действует ограниченное время и может быть использована один раз.',
            )}
          </div>
          <p className="muted small">
            <Link to="/login">{t('Вернуться ко входу')}</Link>
          </p>
        </>
      ) : (
        <>
          <p className="muted">
            {t(
              'Укажите e-mail, с которым вы регистрировались. Мы пришлём ссылку для создания нового пароля.',
            )}
          </p>
          <form className="form" onSubmit={submit} noValidate>
            <Field label={t('E-mail')}>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}
            <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
              {busy ? t('Отправляем...') : t('Отправить ссылку')}
            </button>
          </form>
          <p className="muted small">
            <Link to="/login">{t('Вернуться ко входу')}</Link>
          </p>
        </>
      )}
    </div>
  );
}

export function ResetPasswordPage() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [pw, setPw] = useState({ password: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v: Record<string, string> = {};
    if (pw.password.length < 8 || !/[A-Za-zА-Яа-я]/.test(pw.password) || !/\d/.test(pw.password))
      v.password = t('Не менее 8 символов, буква и цифра');
    if (pw.confirm !== pw.password) v.confirm = t('Пароли не совпадают');
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/reset-password', { token, newPassword: pw.password }, false);
      setDone(true);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-card">
      <h1>{t('Новый пароль')}</h1>
      {!token ? (
        <div className="alert alert-error" role="alert">
          {t('Ссылка для восстановления недействительна или устарела, запросите новую')}
        </div>
      ) : done ? (
        <>
          <div className="alert alert-success" role="status">
            {t(
              'Пароль изменён. Все прежние сеансы входа завершены, на почту отправлено уведомление.',
            )}
          </div>
          <Link className="btn btn-primary btn-block" to="/login">
            {t('Войти')}
          </Link>
        </>
      ) : (
        <form className="form" onSubmit={submit} noValidate>
          <Field
            label={t('Новый пароль')}
            error={errors.password}
            hint={t('Не менее 8 символов, буква и цифра')}
          >
            <input
              type="password"
              autoComplete="new-password"
              value={pw.password}
              onChange={(e) => setPw({ ...pw, password: e.target.value })}
            />
          </Field>
          <Field label={t('Повторите пароль')} error={errors.confirm}>
            <input
              type="password"
              autoComplete="new-password"
              value={pw.confirm}
              onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
            />
          </Field>
          {error && (
            <div className="alert alert-error" role="alert">
              {error} <Link to="/forgot-password">{t('Запросить новую ссылку')}</Link>
            </div>
          )}
          <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
            {busy ? t('Сохраняем...') : t('Сохранить пароль')}
          </button>
        </form>
      )}
    </div>
  );
}

export function RegisterPage() {
  const { t } = useI18n();
  const { user, register } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirm: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homePathFor(user.role)} replace />;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  const validate = (): Record<string, string> => {
    const v: Record<string, string> = {};
    if (form.fullName.trim().length < 3) v.fullName = t('Укажите ФИО полностью');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) v.email = t('Введите корректный e-mail');
    if (form.phone && !/^\+?[0-9\s()-]{7,20}$/.test(form.phone))
      v.phone = t('Телефон в формате +375291234567');
    if (
      form.password.length < 8 ||
      !/[A-Za-zА-Яа-я]/.test(form.password) ||
      !/\d/.test(form.password)
    ) {
      v.password = t('Не менее 8 символов, буква и цифра');
    }
    if (form.confirm !== form.password) v.confirm = t('Пароли не совпадают');
    return v;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    try {
      await register({
        email: form.email.trim(),
        password: form.password,
        fullName: form.fullName.trim(),
        phone: form.phone.trim() || undefined,
      });
      toast.success(
        t('Аккаунт создан. Письмо с подтверждением регистрации отправлено на {email}', {
          email: form.email.trim(),
        }),
      );
      navigate('/cabinet/memberships', { replace: true });
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe);
      else setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-card">
      <h1>{t('Регистрация')}</h1>
      <p className="muted">
        {t('Создайте аккаунт клиента, чтобы записываться на тренировки и покупать абонементы.')}
      </p>
      <form className="form" onSubmit={submit} noValidate>
        <Field label={t('ФИО')} error={errors.fullName}>
          <input
            name="fullName"
            autoComplete="name"
            value={form.fullName}
            onChange={set('fullName')}
          />
        </Field>
        <Field label={t('E-mail')} error={errors.email}>
          <input
            type="email"
            name="email"
            autoComplete="email"
            value={form.email}
            onChange={set('email')}
          />
        </Field>
        <Field label={t('Телефон (необязательно)')} error={errors.phone}>
          <input
            type="tel"
            name="phone"
            autoComplete="tel"
            value={form.phone}
            onChange={set('phone')}
            placeholder="+375291234567"
          />
        </Field>
        <Field
          label={t('Пароль')}
          error={errors.password}
          hint={t('Не менее 8 символов, буква и цифра')}
        >
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            value={form.password}
            onChange={set('password')}
          />
        </Field>
        <Field label={t('Повторите пароль')} error={errors.confirm}>
          <input
            type="password"
            name="confirm"
            autoComplete="new-password"
            value={form.confirm}
            onChange={set('confirm')}
          />
        </Field>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <button className="btn btn-primary btn-block" type="submit" disabled={busy}>
          {busy ? t('Создаём аккаунт...') : t('Зарегистрироваться')}
        </button>
      </form>
      <p className="muted small">
        {t('Уже есть аккаунт?')} <Link to="/login">{t('Войти')}</Link>
      </p>
    </div>
  );
}
