import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, downloadFile } from '../api/client';
import type { Cart, Currency, Discount, Order, OrdersPage } from '../api/types';
import {
  DISCOUNT_TYPE,
  fmtDate,
  fmtDateTime,
  fmtMoney,
  fmtNumber,
  MEMBERSHIP_STATUS,
  ORDER_STATUS,
  PAYMENT_STATUS,
} from '../api/format';
import { CURRENCIES, fmtCurrency, useCurrency } from '../api/currency';
import { useAuth } from '../auth/AuthContext';
import { plural, useI18n } from '../i18n';
import { Empty, errorText, QueryState } from '../components/States';
import { Badge, ConfirmModal, Field, PageHeader, Pagination } from '../components/ui';
import { DataTable } from '../components/DataTable';
import { PaymentModal } from '../components/PaymentModal';
import { useToast } from '../components/Toast';
import { CrudPage, type CrudConfig } from '../components/CrudPage';

const MAX_QTY = 12;

function invalidateShop(qc: ReturnType<typeof useQueryClient>) {
  for (const k of ['cart', 'orders', 'my-memberships', 'payments'])
    qc.invalidateQueries({ queryKey: [k] });
}

/** "В корзину" button with an optional quantity, used in the membership catalog. */
export function AddToCartButton({ membershipId, name }: { membershipId: number; name: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const add = useMutation({
    mutationFn: () => api.post<Cart>('/my/cart/items', { membershipId, quantity: 1 }),
    onSuccess: () => {
      toast.success(t('«{name}» добавлен в корзину', { name }));
      qc.invalidateQueries({ queryKey: ['cart'] });
    },
    onError: (e) => toast.error(errorText(e)),
  });
  return (
    <button
      type="button"
      className="btn btn-secondary btn-block"
      disabled={add.isPending}
      onClick={() => add.mutate()}
    >
      {add.isPending ? t('Добавляем...') : t('В корзину')}
    </button>
  );
}

export function useCartCount(enabled: boolean): number {
  const q = useQuery({
    queryKey: ['cart', 'summary'],
    queryFn: () => api.get<Cart>('/my/cart'),
    enabled,
    staleTime: 30_000,
  });
  return q.data?.count ?? 0;
}

function SummaryRow({
  label,
  value,
  strong,
  accent,
}: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
}) {
  return (
    <div
      className={
        'summary-row' + (strong ? ' summary-strong' : '') + (accent ? ' summary-accent' : '')
      }
    >
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

export function CartPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const { currency, setCurrency } = useCurrency();
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<string | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [clearing, setClearing] = useState(false);

  const q = useQuery({
    queryKey: ['cart', 'page', currency, promo],
    queryFn: async () => {
      if (!promo) return api.get<Cart>('/my/cart', { currency });
      try {
        return await api.post<Cart>('/my/cart/quote', { currency, promoCode: promo });
      } catch (e) {
        if (e instanceof ApiError && e.code.startsWith('PROMO')) {
          setPromoError(errorText(e));
          setPromo(null);
          return api.get<Cart>('/my/cart', { currency });
        }
        throw e;
      }
    },
    placeholderData: keepPreviousData,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['cart'] });
  const setQty = useMutation({
    mutationFn: (v: { id: number; quantity: number }) =>
      api.patch<Cart>('/my/cart/items/' + v.id, { quantity: v.quantity }),
    onSuccess: refresh,
    onError: (e) => toast.error(errorText(e)),
  });
  const remove = useMutation({
    mutationFn: (id: number) => api.del<Cart>('/my/cart/items/' + id),
    onSuccess: refresh,
    onError: (e) => toast.error(errorText(e)),
  });
  const clear = useMutation({
    mutationFn: () => api.del('/my/cart'),
    onSuccess: () => {
      setClearing(false);
      refresh();
    },
  });

  const applyPromo = (e: FormEvent) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    setPromoError(null);
    if (!code) return;
    if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
      setPromoError(t('Промокод может содержать только латинские буквы, цифры, «-» и «_»'));
      return;
    }
    setPromo(code);
  };

  const pay = async (simulate: 'success' | 'fail') => {
    try {
      const order = await api.post<Order>('/my/cart/checkout', {
        currency,
        promoCode: promo,
        payment: { simulate },
      });
      setPaying(false);
      invalidateShop(qc);
      toast.success(t('Заказ №{id} оплачен. Квитанция отправлена на e-mail.', { id: order.id }));
      navigate('/cabinet/orders/' + order.id);
    } catch (e) {
      invalidateShop(qc);
      throw e;
    }
  };

  return (
    <>
      <PageHeader
        title={t('Корзина')}
        subtitle={t(
          'Соберите заказ из нескольких абонементов, примените промокод и выберите валюту оплаты.',
        )}
      />
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Empty title={t('Корзина пуста')}>
            <Link to="/memberships">{t('Перейти в каталог абонементов')}</Link>
          </Empty>
        }
      >
        {(cart) => {
          const p = cart.pricing;
          const unavailable = cart.items.some((i) => !i.isActive);
          return (
            <div className="cart-layout">
              <section className="card">
                <DataTable
                  rows={cart.items}
                  rowKey={(i) => i.membershipId}
                  columns={[
                    {
                      header: t('Абонемент'),
                      render: (i) => (
                        <div>
                          <strong>{i.name}</strong>
                          <div className="muted small">
                            {i.durationDays} {t(plural(i.durationDays, 'день', 'дня', 'дней'))}
                            {' · '}
                            {i.visitsTotal === null
                              ? t('Безлимит')
                              : `${i.visitsTotal} ${t(plural(i.visitsTotal, 'посещение', 'посещения', 'посещений'))}`}
                          </div>
                          {!i.isActive && <Badge tone="bad" label={t('Снят с продажи')} />}
                        </div>
                      ),
                    },
                    { header: t('Цена'), className: 'num', render: (i) => fmtMoney(i.price) },
                    {
                      header: t('Кол-во'),
                      render: (i) => (
                        <div
                          className="qty"
                          role="group"
                          aria-label={t('Количество: {name}', { name: i.name })}
                        >
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-label={t('Уменьшить')}
                            disabled={i.quantity <= 1 || setQty.isPending}
                            onClick={() =>
                              setQty.mutate({ id: i.membershipId, quantity: i.quantity - 1 })
                            }
                          >
                            −
                          </button>
                          <span className="qty-value">{i.quantity}</span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-label={t('Увеличить')}
                            disabled={i.quantity >= MAX_QTY || setQty.isPending}
                            onClick={() =>
                              setQty.mutate({ id: i.membershipId, quantity: i.quantity + 1 })
                            }
                          >
                            +
                          </button>
                        </div>
                      ),
                    },
                    { header: t('Сумма'), className: 'num', render: (i) => fmtMoney(i.lineTotal) },
                    {
                      header: '',
                      render: (i) => (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => remove.mutate(i.membershipId)}
                        >
                          {t('Удалить')}
                        </button>
                      ),
                    },
                  ]}
                />
                <p className="muted small">
                  {t(
                    'Несколько единиц одного абонемента оформляются подряд: следующий начинается на следующий день после окончания предыдущего.',
                  )}
                </p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setClearing(true)}
                >
                  {t('Очистить корзину')}
                </button>
              </section>

              <aside className="card cart-summary" aria-label={t('Итог заказа')}>
                <h2>{t('Итог заказа')}</h2>
                <Field label={t('Валюта оплаты')}>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as Currency)}
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
                <form className="promo-form" onSubmit={applyPromo} noValidate>
                  <Field label={t('Промокод')} error={promoError ?? undefined}>
                    <input
                      value={promoInput}
                      onChange={(e) => setPromoInput(e.target.value)}
                      placeholder="WELCOME10"
                      autoComplete="off"
                      maxLength={32}
                    />
                  </Field>
                  {promo ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => {
                        setPromo(null);
                        setPromoInput('');
                      }}
                    >
                      {t('Убрать')}
                    </button>
                  ) : (
                    <button type="submit" className="btn btn-secondary">
                      {t('Применить')}
                    </button>
                  )}
                </form>
                <div className="summary">
                  <SummaryRow label={t('Подытог')} value={fmtMoney(p.subtotal)} />
                  {Number(p.loyaltyDiscount) > 0 && (
                    <SummaryRow
                      label={t('Скидка постоянного клиента ({pct}%)', { pct: p.loyaltyPct })}
                      value={'−' + fmtMoney(p.loyaltyDiscount)}
                      accent
                    />
                  )}
                  {p.promoCode && (
                    <SummaryRow
                      label={t('Промокод {code}', { code: p.promoCode })}
                      value={'−' + fmtMoney(p.promoDiscount)}
                      accent
                    />
                  )}
                  <SummaryRow label={t('Итого')} value={fmtMoney(p.total)} strong />
                  {p.currency !== 'BYN' && (
                    <>
                      <SummaryRow
                        label={t('К оплате в {currency}', { currency: p.currency })}
                        value={fmtCurrency(Number(p.totalInCurrency), p.currency)}
                        strong
                      />
                      <p className="muted small">
                        {t('Курс НБРБ: 1 {currency} = {rate} BYN', {
                          currency: p.currency,
                          rate: fmtNumber(p.rate, 4),
                        })}
                      </p>
                    </>
                  )}
                </div>
                {p.loyaltyLeft && (
                  <p className="notice small">
                    {t('До скидки постоянного клиента осталось оплатить {amount}', {
                      amount: fmtMoney(p.loyaltyLeft),
                    })}
                  </p>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={unavailable}
                  onClick={() => setPaying(true)}
                >
                  {t('Оформить и оплатить')}
                </button>
                {unavailable && (
                  <p className="field-error">
                    {t('Удалите из корзины абонементы, снятые с продажи')}
                  </p>
                )}
              </aside>

              {paying && (
                <PaymentModal
                  title={t('Оплата заказа')}
                  description={t('{n} поз. в корзине', { n: cart.count })}
                  amount={p.total}
                  amountText={
                    p.currency === 'BYN'
                      ? undefined
                      : `${fmtCurrency(Number(p.totalInCurrency), p.currency)} (${fmtMoney(p.total)})`
                  }
                  onPay={pay}
                  onClose={() => setPaying(false)}
                />
              )}
            </div>
          );
        }}
      </QueryState>
      {clearing && (
        <ConfirmModal
          title={t('Очистить корзину?')}
          text={t('Все позиции будут удалены из корзины.')}
          confirmLabel={t('Очистить')}
          danger
          busy={clear.isPending}
          onConfirm={() => clear.mutate()}
          onClose={() => setClearing(false)}
        />
      )}
    </>
  );
}

function OrderTotal({ o }: { o: Order }) {
  return (
    <>
      {fmtMoney(o.total)}
      {o.currency !== 'BYN' && (
        <div className="muted small">{fmtCurrency(Number(o.totalInCurrency), o.currency)}</div>
      )}
    </>
  );
}

function useReceiptDownload(admin: boolean) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState<number | null>(null);
  const download = async (id: number) => {
    setBusy(id);
    try {
      await downloadFile(
        (admin ? '/orders/' : '/my/orders/') + id + '/receipt.pdf',
        { lang },
        `bison-receipt-${id}.pdf`,
      );
      toast.success(t('Квитанция PDF сохранена'));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  return { busy, download };
}

const SORTS = [
  { v: 'createdAt:desc', l: 'Сначала новые' },
  { v: 'createdAt:asc', l: 'Сначала старые' },
  { v: 'total:desc', l: 'Сначала дорогие' },
  { v: 'total:asc', l: 'Сначала дешёвые' },
];

export function MyOrdersPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('createdAt:desc');
  const [page, setPage] = useState(1);
  const receipt = useReceiptDownload(false);
  const [field, order] = sort.split(':');
  const q = useQuery({
    queryKey: ['orders', 'my', status, sort, page],
    queryFn: () =>
      api.get<OrdersPage>('/my/orders', { status, sort: field, order, page, pageSize: 10 }),
    placeholderData: keepPreviousData,
  });
  return (
    <>
      <PageHeader
        title={t('История заказов')}
        actions={
          <Link className="btn btn-primary" to="/cabinet/cart">
            {t('Корзина')}
          </Link>
        }
      />
      <section className="filters">
        <label>
          <span className="field-label">{t('Статус')}</span>
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">{t('Все')}</option>
            {Object.entries(ORDER_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">{t('Сортировка')}</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map((s) => (
              <option key={s.v} value={s.v}>
                {t(s.l)}
              </option>
            ))}
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <Empty title={t('Заказов пока нет')}>
            <Link to="/memberships">{t('Перейти в каталог абонементов')}</Link>
          </Empty>
        }
      >
        {(d) => (
          <>
            <DataTable
              rows={d.items}
              rowKey={(o) => o.id}
              columns={[
                { header: '№', render: (o) => <Link to={'/cabinet/orders/' + o.id}>{o.id}</Link> },
                { header: t('Дата'), render: (o) => fmtDateTime(o.createdAt) },
                {
                  header: t('Состав'),
                  className: 'wrap',
                  render: (o) => o.items.map((i) => `${i.name} × ${i.quantity}`).join(', '),
                },
                {
                  header: t('Скидка'),
                  className: 'num',
                  render: (o) => {
                    const d = Number(o.loyaltyDiscount) + Number(o.promoDiscount);
                    return d > 0 ? '−' + fmtMoney(d) : '—';
                  },
                },
                { header: t('Сумма'), className: 'num', render: (o) => <OrderTotal o={o} /> },
                {
                  header: t('Статус'),
                  render: (o) => <Badge status={o.status} label={t(ORDER_STATUS[o.status])} />,
                },
                {
                  header: '',
                  render: (o) =>
                    o.status !== 'FAILED' ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={receipt.busy !== null}
                        onClick={() => receipt.download(o.id)}
                      >
                        {receipt.busy === o.id ? t('Формируем...') : 'PDF'}
                      </button>
                    ) : null,
                },
              ]}
            />
            <Pagination
              page={d.meta.page}
              pageSize={d.meta.pageSize}
              total={d.meta.total}
              onPage={setPage}
            />
          </>
        )}
      </QueryState>
    </>
  );
}

export function OrderDetailPage({ admin = false }: { admin?: boolean }) {
  const { t } = useI18n();
  const { id } = useParams();
  const { user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const receipt = useReceiptDownload(admin);
  const [refunding, setRefunding] = useState(false);
  const q = useQuery({
    queryKey: ['orders', admin ? 'admin' : 'my', 'detail', id],
    queryFn: () => api.get<Order>((admin ? '/orders/' : '/my/orders/') + id),
  });
  const refund = useMutation({
    mutationFn: () => api.post<Order>('/orders/' + id + '/refund'),
    onSuccess: () => {
      toast.success(t('Возврат выполнен'));
      setRefunding(false);
      invalidateShop(qc);
    },
    onError: (e) => {
      toast.error(errorText(e));
      setRefunding(false);
    },
  });
  return (
    <QueryState q={q}>
      {(o) => (
        <>
          <PageHeader
            title={t('Заказ №{id}', { id: o.id })}
            subtitle={fmtDateTime(o.createdAt)}
            actions={
              <>
                <Link
                  className="btn btn-secondary"
                  to={admin ? '/admin/orders' : '/cabinet/orders'}
                >
                  {t('К списку заказов')}
                </Link>
                {o.status !== 'FAILED' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={receipt.busy !== null}
                    onClick={() => receipt.download(o.id)}
                  >
                    {receipt.busy ? t('Формируем...') : t('Квитанция PDF')}
                  </button>
                )}
                {admin && user?.role === 'ADMIN' && o.status === 'PAID' && (
                  <button
                    type="button"
                    className="btn btn-danger-outline"
                    onClick={() => setRefunding(true)}
                  >
                    {t('Возврат заказа')}
                  </button>
                )}
              </>
            }
          />
          <div className="stat-grid">
            <div className="stat">
              <span className="stat-label">{t('Статус')}</span>
              <Badge status={o.status} label={t(ORDER_STATUS[o.status])} />
            </div>
            <div className="stat">
              <span className="stat-label">{t('Итого')}</span>
              <span className="stat-value">{fmtMoney(o.total)}</span>
            </div>
            <div className="stat">
              <span className="stat-label">{t('Валюта оплаты')}</span>
              <span className="stat-value">
                {fmtCurrency(Number(o.totalInCurrency), o.currency)}
              </span>
              {o.currency !== 'BYN' && (
                <span className="muted small">
                  1 {o.currency} = {fmtNumber(o.exchangeRate, 4)} BYN
                </span>
              )}
            </div>
            {admin && (
              <div className="stat">
                <span className="stat-label">{t('Клиент')}</span>
                <Link to={'/admin/clients/' + o.clientId}>{o.clientName}</Link>
                <span className="muted small">{o.clientEmail}</span>
              </div>
            )}
          </div>
          <section className="card">
            <h2>{t('Состав заказа')}</h2>
            <DataTable
              rows={o.items}
              rowKey={(i) => i.membershipId}
              columns={[
                { header: t('Абонемент'), render: (i) => i.name },
                { header: t('Цена'), className: 'num', render: (i) => fmtMoney(i.unitPrice) },
                { header: t('Кол-во'), className: 'num', render: (i) => i.quantity },
                { header: t('Сумма'), className: 'num', render: (i) => fmtMoney(i.lineTotal) },
              ]}
            />
            <div className="summary summary-inline">
              <SummaryRow label={t('Подытог')} value={fmtMoney(o.subtotal)} />
              {Number(o.loyaltyDiscount) > 0 && (
                <SummaryRow
                  label={t('Скидка постоянного клиента')}
                  value={'−' + fmtMoney(o.loyaltyDiscount)}
                  accent
                />
              )}
              {o.promoCode && (
                <SummaryRow
                  label={t('Промокод {code}', { code: o.promoCode })}
                  value={'−' + fmtMoney(o.promoDiscount)}
                  accent
                />
              )}
              <SummaryRow label={t('Итого')} value={fmtMoney(o.total)} strong />
            </div>
          </section>
          {o.memberships.length > 0 && (
            <section className="card">
              <h2>{t('Оформленные абонементы')}</h2>
              <DataTable
                rows={o.memberships}
                rowKey={(m) => m.id}
                columns={[
                  { header: t('Абонемент'), render: (m) => m.name },
                  { header: t('Начало'), render: (m) => fmtDate(m.startDate) },
                  { header: t('Окончание'), render: (m) => fmtDate(m.endDate) },
                  {
                    header: t('Статус'),
                    render: (m) => (
                      <Badge status={m.status} label={t(MEMBERSHIP_STATUS[m.status])} />
                    ),
                  },
                  { header: t('Оплачено'), className: 'num', render: (m) => fmtMoney(m.amount) },
                  {
                    header: t('Платёж'),
                    render: (m) => (
                      <Badge status={m.paymentStatus} label={t(PAYMENT_STATUS[m.paymentStatus])} />
                    ),
                  },
                ]}
              />
            </section>
          )}
          {refunding && (
            <ConfirmModal
              title={t('Возврат заказа №{id}', { id: o.id })}
              text={t(
                'Все платежи заказа будут возвращены, абонементы отменены, записи на занятия сняты. Клиент получит письмо.',
              )}
              confirmLabel={t('Выполнить возврат')}
              danger
              busy={refund.isPending}
              onConfirm={() => refund.mutate()}
              onClose={() => setRefunding(false)}
            />
          )}
        </>
      )}
    </QueryState>
  );
}

function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function AdminOrdersPage() {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [currency, setCurrency] = useState('');
  const [promo, setPromo] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState('createdAt:desc');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search.trim());
  const receipt = useReceiptDownload(true);
  const [field, order] = sort.split(':');
  const filters = {
    search: debounced,
    status,
    currency,
    hasPromo: promo,
    from: from ? new Date(from + 'T00:00:00').toISOString() : undefined,
    to: to ? new Date(to + 'T23:59:59').toISOString() : undefined,
  };
  const q = useQuery({
    queryKey: ['orders', 'admin', filters, sort, page],
    queryFn: () =>
      api.get<OrdersPage>('/orders', { ...filters, sort: field, order, page, pageSize: 15 }),
    placeholderData: keepPreviousData,
  });
  const reset =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };
  return (
    <>
      <PageHeader
        title={t('Заказы')}
        subtitle={t('Поиск по номеру заказа, клиенту, e-mail, абонементу или промокоду.')}
      />
      <section className="filters">
        <label className="filter-search">
          <span className="field-label">{t('Поиск')}</span>
          <input
            type="search"
            value={search}
            placeholder={t('№, клиент, e-mail, промокод')}
            onChange={(e) => reset(setSearch)(e.target.value)}
          />
        </label>
        <label>
          <span className="field-label">{t('Статус')}</span>
          <select value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
            <option value="">{t('Все')}</option>
            {Object.entries(ORDER_STATUS).map(([k, v]) => (
              <option key={k} value={k}>
                {t(v)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">{t('Валюта')}</span>
          <select value={currency} onChange={(e) => reset(setCurrency)(e.target.value)}>
            <option value="">{t('Все')}</option>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="field-label">{t('Промокод')}</span>
          <select value={promo} onChange={(e) => reset(setPromo)(e.target.value)}>
            <option value="">{t('Все')}</option>
            <option value="true">{t('С промокодом')}</option>
            <option value="false">{t('Без промокода')}</option>
          </select>
        </label>
        <label>
          <span className="field-label">{t('С даты')}</span>
          <input
            type="date"
            value={from}
            max={to || undefined}
            onChange={(e) => reset(setFrom)(e.target.value)}
          />
        </label>
        <label>
          <span className="field-label">{t('По дату')}</span>
          <input
            type="date"
            value={to}
            min={from || undefined}
            onChange={(e) => reset(setTo)(e.target.value)}
          />
        </label>
        <label>
          <span className="field-label">{t('Сортировка')}</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map((s) => (
              <option key={s.v} value={s.v}>
                {t(s.l)}
              </option>
            ))}
            <option value="paidAt:desc">{t('По дате оплаты')}</option>
          </select>
        </label>
      </section>
      <QueryState
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={<Empty title={t('Заказов не найдено')} />}
      >
        {(d) => (
          <>
            <p className="muted small">
              {t('Найдено: {n}. Сумма {status}: {total}, скидки: {discounts}', {
                n: d.meta.total,
                status: status ? t(ORDER_STATUS[status]).toLowerCase() : t('оплаченных'),
                total: fmtMoney(d.summary.total),
                discounts: fmtMoney(d.summary.discounts),
              })}
            </p>
            <DataTable
              rows={d.items}
              rowKey={(o) => o.id}
              columns={[
                { header: '№', render: (o) => <Link to={'/admin/orders/' + o.id}>{o.id}</Link> },
                { header: t('Дата'), render: (o) => fmtDateTime(o.createdAt) },
                {
                  header: t('Клиент'),
                  render: (o) => (
                    <>
                      <Link to={'/admin/clients/' + o.clientId}>{o.clientName}</Link>
                      <div className="muted small">{o.clientEmail}</div>
                    </>
                  ),
                },
                {
                  header: t('Состав'),
                  className: 'wrap',
                  render: (o) => o.items.map((i) => `${i.name} × ${i.quantity}`).join(', '),
                },
                { header: t('Промокод'), render: (o) => o.promoCode ?? '—' },
                { header: t('Сумма'), className: 'num', render: (o) => <OrderTotal o={o} /> },
                {
                  header: t('Статус'),
                  render: (o) => <Badge status={o.status} label={t(ORDER_STATUS[o.status])} />,
                },
                {
                  header: '',
                  render: (o) =>
                    o.status !== 'FAILED' ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={receipt.busy !== null}
                        onClick={() => receipt.download(o.id)}
                      >
                        PDF
                      </button>
                    ) : null,
                },
              ]}
            />
            <Pagination
              page={d.meta.page}
              pageSize={d.meta.pageSize}
              total={d.meta.total}
              onPage={setPage}
            />
          </>
        )}
      </QueryState>
    </>
  );
}

const orNull = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s === '' ? null : s;
};

export function DiscountsPage() {
  const { t } = useI18n();
  const cfg: CrudConfig<Discount> = {
    title: t('Промокоды'),
    subtitle: t('Скидки по промокоду применяются в корзине после скидки постоянного клиента.'),
    singular: t('промокод'),
    endpoint: '/discounts',
    queryKey: 'discounts',
    canDelete: true,
    paged: true,
    searchable: true,
    searchLabel: 'Поиск по коду или описанию',
    isActive: (r) => r.isActive,
    rowName: (r) => r.code,
    columns: [
      { header: t('Код'), render: (r) => <code>{r.code}</code> },
      { header: t('Описание'), className: 'wrap', render: (r) => r.description ?? '—' },
      {
        header: t('Скидка'),
        className: 'num',
        render: (r) => (r.type === 'PERCENT' ? `${Number(r.value)}%` : fmtMoney(r.value)),
      },
      {
        header: t('Мин. сумма'),
        className: 'num',
        render: (r) => (Number(r.minAmount) > 0 ? fmtMoney(r.minAmount) : '—'),
      },
      {
        header: t('Срок'),
        render: (r) =>
          r.validFrom || r.validTo
            ? `${fmtDate(r.validFrom)} — ${fmtDate(r.validTo)}`
            : t('Бессрочно'),
      },
      {
        header: t('Использован'),
        className: 'num',
        render: (r) => (r.maxUses ? `${r.usedCount} / ${r.maxUses}` : r.usedCount),
      },
    ],
    fields: [
      {
        name: 'code',
        label: t('Код'),
        type: 'text',
        required: true,
        minLength: 3,
        hint: t('Латинские буквы, цифры, «-» и «_»'),
      },
      { name: 'description', label: t('Описание'), type: 'text' },
      {
        name: 'type',
        label: t('Тип скидки'),
        type: 'select',
        required: true,
        options: Object.entries(DISCOUNT_TYPE).map(([value, label]) => ({ value, label })),
      },
      {
        name: 'value',
        label: t('Размер скидки'),
        type: 'number',
        required: true,
        min: 0.01,
        hint: t('Процент (до 90) или сумма в BYN'),
      },
      { name: 'minAmount', label: t('Минимальная сумма заказа, BYN'), type: 'number', min: 0 },
      { name: 'validFrom', label: t('Действует с'), type: 'date' },
      { name: 'validTo', label: t('Действует по'), type: 'date' },
      {
        name: 'maxUses',
        label: t('Лимит использований'),
        type: 'number',
        min: 1,
        hint: t('Пусто — без ограничений'),
      },
    ],
    initial: (r) => ({
      code: r?.code ?? '',
      description: r?.description ?? '',
      type: r?.type ?? 'PERCENT',
      value: r ? String(Number(r.value)) : '',
      minAmount: r ? String(Number(r.minAmount)) : '',
      validFrom: r?.validFrom ?? '',
      validTo: r?.validTo ?? '',
      maxUses: r?.maxUses ? String(r.maxUses) : '',
    }),
    toBody: (v) => ({
      code: String(v.code).trim().toUpperCase(),
      description: orNull(v.description),
      type: v.type,
      value: Number(v.value),
      minAmount: String(v.minAmount ?? '').trim() === '' ? 0 : Number(v.minAmount),
      validFrom: orNull(v.validFrom),
      validTo: orNull(v.validTo),
      maxUses: String(v.maxUses ?? '').trim() === '' ? null : Number(v.maxUses),
    }),
  };
  return <CrudPage cfg={cfg} />;
}
