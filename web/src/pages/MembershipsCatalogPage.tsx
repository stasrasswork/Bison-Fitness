import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { ClientMembership, Membership, Payment } from '../api/types';
import { fmtMoney, plural } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { Empty, QueryState } from '../components/States';
import { PageHeader } from '../components/ui';
import { PaymentModal } from '../components/PaymentModal';
import { useToast } from '../components/Toast';

export function visitsLabel(m: { visitsTotal: number | null }): string {
  return m.visitsTotal === null
    ? 'Безлимит'
    : m.visitsTotal + ' ' + plural(m.visitsTotal, 'посещение', 'посещения', 'посещений');
}

export default function MembershipsCatalogPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({
    queryKey: ['memberships'],
    queryFn: () => api.get<Membership[]>('/memberships'),
  });
  const [selected, setSelected] = useState<Membership | null>(null);

  const buy = useMutation({
    mutationFn: (v: { m: Membership; simulate: 'success' | 'fail' }) =>
      api.post<{ clientMembership: ClientMembership; payment: Payment }>('/my/memberships', {
        membershipId: v.m.id,
        payment: { simulate: v.simulate },
      }),
  });

  const onPay = async (simulate: 'success' | 'fail') => {
    if (!selected) return;
    await buy.mutateAsync({ m: selected, simulate });
    toast.success('Оплата прошла успешно. Абонемент «' + selected.name + '» оформлен.');
    setSelected(null);
    qc.invalidateQueries({ queryKey: ['my-memberships'] });
    qc.invalidateQueries({ queryKey: ['payments'] });
    navigate('/cabinet/memberships');
  };

  return (
    <>
      <PageHeader
        title="Абонементы"
        subtitle="Выберите подходящий формат: с ограниченным числом посещений или безлимитный."
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.length === 0}
        empty={<Empty title="Абонементы пока не опубликованы" />}
      >
        {(list) => (
          <div className="grid grid-3">
            {list.map((m) => (
              <article key={m.id} className="card plan">
                <h2>{m.name}</h2>
                <p className="plan-price">{fmtMoney(m.price)}</p>
                <ul className="plan-facts">
                  <li>
                    Срок: {m.durationDays} {plural(m.durationDays, 'день', 'дня', 'дней')}
                  </li>
                  <li>{visitsLabel(m)}</li>
                </ul>
                {m.description && <p className="muted small">{m.description}</p>}
                <p className="small">
                  <strong>Услуги:</strong>
                </p>
                <ul className="chips">
                  {m.services.map((s) => (
                    <li key={s.id}>{s.name}</li>
                  ))}
                </ul>
                <div className="plan-action">
                  {user?.role === 'CLIENT' ? (
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={() => setSelected(m)}
                    >
                      Купить
                    </button>
                  ) : !user ? (
                    <Link
                      to="/login"
                      state={{ from: '/memberships' }}
                      className="btn btn-secondary btn-block"
                    >
                      Войти для покупки
                    </Link>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </QueryState>
      {selected && (
        <PaymentModal
          title="Покупка абонемента"
          description={
            selected.name +
            ': ' +
            selected.durationDays +
            ' дн., ' +
            visitsLabel(selected).toLowerCase()
          }
          amount={selected.price}
          onPay={onPay}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
