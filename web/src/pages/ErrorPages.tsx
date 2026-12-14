import { Link } from 'react-router-dom';
import { useAuth, homePathFor } from '../auth/AuthContext';
import { useI18n } from '../i18n';

export function ForbiddenPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  return (
    <div className="error-page">
      <p className="error-code">403</p>
      <h1>{t('Доступ запрещён')}</h1>
      <p className="muted">{t('У вашей роли нет прав для просмотра этой страницы.')}</p>
      <Link className="btn btn-primary" to={user ? homePathFor(user.role) : '/login'}>
        {user ? t('Перейти в свой раздел') : t('Войти')}
      </Link>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="error-page">
      <p className="error-code">404</p>
      <h1>{t('Страница не найдена')}</h1>
      <p className="muted">
        {t('Возможно, адрес введён с ошибкой или страница была удалена.')}
      </p>
      <Link className="btn btn-primary" to="/">
        {t('На главную')}
      </Link>
    </div>
  );
}
