import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../api/client';
import type { User } from '../api/types';
import { ROLE_LABEL } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n';
import { Field, PageHeader } from '../components/ui';
import { errorText } from '../components/States';
import { useToast } from '../components/Toast';

export default function ProfilePage() {
  const { t } = useI18n();
  const { user, setUser, login } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [birthDate, setBirthDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwError, setPwError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        fullName: fullName.trim(),
        phone: phone.trim() || null,
      };
      if (user?.role === 'CLIENT' && birthDate) body.birthDate = birthDate;
      return api.patch<User>('/auth/me', body);
    },
    onSuccess: (u) => {
      setUser(u);
      setError(null);
      toast.success(t('Профиль сохранён'));
    },
    onError: (e) => setError(errorText(e)),
  });

  const changePw = useMutation({
    mutationFn: async () => {
      await api.post('/auth/change-password', {
        currentPassword: pw.currentPassword,
        newPassword: pw.newPassword,
      });
      // Changing the password ends all sessions, including this one: sign in again.
      await login(user!.email, pw.newPassword);
    },
    onSuccess: () => {
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      setPwError(null);
      toast.success(t('Пароль изменён. Другие сеансы завершены, на почту отправлено уведомление.'));
    },
    onError: (e) => setPwError(errorText(e)),
  });

  if (!user) return null;

  const submitProfile = (e: FormEvent) => {
    e.preventDefault();
    if (fullName.trim().length < 3) {
      setError(t('Укажите ФИО полностью'));
      return;
    }
    save.mutate();
  };
  const submitPw = (e: FormEvent) => {
    e.preventDefault();
    if (
      pw.newPassword.length < 8 ||
      !/[A-Za-zА-Яа-я]/.test(pw.newPassword) ||
      !/\d/.test(pw.newPassword)
    ) {
      setPwError(t('Новый пароль: не менее 8 символов, буква и цифра'));
      return;
    }
    if (pw.newPassword !== pw.confirm) {
      setPwError(t('Пароли не совпадают'));
      return;
    }
    changePw.mutate();
  };

  return (
    <>
      <PageHeader title={t('Профиль')} subtitle={t(ROLE_LABEL[user.role]) + ' · ' + user.email} />
      <div className="grid grid-2">
        <section className="card">
          <h2>{t('Личные данные')}</h2>
          <form className="form" onSubmit={submitProfile} noValidate>
            <Field label={t('E-mail')}>
              <input value={user.email} disabled />
            </Field>
            <Field label={t('ФИО')}>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
              />
            </Field>
            <Field label={t('Телефон')}>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                autoComplete="tel"
                placeholder="+375291234567"
              />
            </Field>
            {user.role === 'CLIENT' && (
              <Field label={t('Дата рождения')} hint={t('Заполняется, если хотите изменить')}>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
              </Field>
            )}
            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}
            <button className="btn btn-primary" type="submit" disabled={save.isPending}>
              {t('Сохранить')}
            </button>
          </form>
        </section>
        <section className="card">
          <h2>{t('Смена пароля')}</h2>
          <form className="form" onSubmit={submitPw} noValidate>
            <Field label={t('Текущий пароль')}>
              <input
                type="password"
                autoComplete="current-password"
                value={pw.currentPassword}
                onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })}
              />
            </Field>
            <Field label={t('Новый пароль')} hint={t('Не менее 8 символов, буква и цифра')}>
              <input
                type="password"
                autoComplete="new-password"
                value={pw.newPassword}
                onChange={(e) => setPw({ ...pw, newPassword: e.target.value })}
              />
            </Field>
            <Field label={t('Повторите новый пароль')}>
              <input
                type="password"
                autoComplete="new-password"
                value={pw.confirm}
                onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
              />
            </Field>
            {pwError && (
              <div className="alert alert-error" role="alert">
                {pwError}
              </div>
            )}
            <button className="btn btn-primary" type="submit" disabled={changePw.isPending}>
              {t('Изменить пароль')}
            </button>
          </form>
        </section>
      </div>
    </>
  );
}
