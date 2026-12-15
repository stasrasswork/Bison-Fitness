import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { ClientMembership, Membership, Payment } from '../api/types';
import { fmtMoney } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { plural, t, useI18n } from '../i18n';
import { Empty, QueryState } from '../components/States';
import { PageHeader } from '../components/ui';
import { PaymentModal } from '../components/PaymentModal';
import { useToast } from '../components/Toast';
import { useCurrency } from '../api/currency';
import { AddToCartButton } from './ShopPages';

export function visitsLabel(m: { visitsTotal: number | null }): string {
  return m.visitsTotal === null
    ? t('Безлимит')
    : m.visitsTotal + ' ' + t(plural(m.visitsTotal, 'посещение', 'посещения', 'посещений'));
}

export default function MembershipsCatalogPage() {
  const { t, plural } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { currency, price } = useCurrency();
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
    toast.success(
      t('Оплата прошла успешно. Абонемент «{name}» оформлен.', { name: selected.name }),
    );
    setSelected(null);
    qc.invalidateQueries({ queryKey: ['my-memberships'] });
    qc.invalidateQueries({ queryKey: ['payments'] });
    navigate('/cabinet/memberships');
  };

  return (
    <>
      <PageHeader
        title={t('Абонементы')}
        subtitle={t('Выберите подходящий формат: с ограниченным числом посещений или безлимитный.')}
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.length === 0}
        empty={<Empty title={t('Абонементы пока не опубликованы')} />}
      >
        {(list) => (
          <div className="grid grid-3">
            {list.map((m) => (
              <article key={m.id} className="card plan">
                <h2>{m.name}</h2>
                <p className="plan-price">{fmtMoney(m.price)}</p>
                {currency !== 'BYN' && (
                  <p className="muted small plan-converted">≈ {price(m.price)}</p>
                )}
                <ul className="plan-facts">
                  <li>
                    {t('Срок:')} {m.durationDays} {t(plural(m.durationDays, 'день', 'дня', 'дней'))}
                  </li>
                  <li>{visitsLabel(m)}</li>
                </ul>
                {m.description && <p className="muted small">{m.description}</p>}
                <p className="small">
                  <strong>{t('Услуги:')}</strong>
                </p>
                <ul className="chips">
                  {m.services.map((s) => (
                    <li key={s.id}>{s.name}</li>
                  ))}
                </ul>
                <div className="plan-action">
                  {user?.role === 'CLIENT' ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-block"
                        onClick={() => setSelected(m)}
                      >
                        {t('Купить')}
                      </button>
                      <AddToCartButton membershipId={m.id} name={m.name} />
                    </>
                  ) : !user ? (
                    <Link
                      to="/login"
                      state={{ from: '/memberships' }}
                      className="btn btn-secondary btn-block"
                    >
                      {t('Войти для покупки')}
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
          title={t('Покупка абонемента')}
          description={t('{name}: {days} дн., {visits}', {
            name: selected.name,
            days: selected.durationDays,
            visits: visitsLabel(selected).toLowerCase(),
          })}
          amount={selected.price}
          onPay={onPay}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
