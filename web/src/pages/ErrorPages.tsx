import { Link } from 'react-router-dom';
import { useAuth, homePathFor } from '../auth/AuthContext';

export function ForbiddenPage() {
  const { user } = useAuth();
  return (
    <div className="error-page">
      <p className="error-code">403</p>
      <h1>Доступ запрещён</h1>
      <p className="muted">У вашей роли нет прав для просмотра этой страницы.</p>
      <Link className="btn btn-primary" to={user ? homePathFor(user.role) : '/login'}>
        {user ? 'Перейти в свой раздел' : 'Войти'}
      </Link>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="error-page">
      <p className="error-code">404</p>
      <h1>Страница не найдена</h1>
      <p className="muted">Возможно, адрес введён с ошибкой или страница была удалена.</p>
      <Link className="btn btn-primary" to="/">
        На главную
      </Link>
    </div>
  );
}
