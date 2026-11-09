import { useState } from 'react';
import { Field, Modal } from './ui';
import { errorText } from './States';
import { fmtMoney } from '../api/format';

interface Props {
  title: string;
  description: string;
  amount: string;
  onPay: (simulate: 'success' | 'fail') => Promise<void>;
  onClose: () => void;
}

export function PaymentModal({ title, description, amount, onPay, onClose }: Props) {
  const [card, setCard] = useState('4242 4242 4242 4242');
  const [expiry, setExpiry] = useState('12/30');
  const [cvc, setCvc] = useState('123');
  const [holder, setHolder] = useState('IVAN IVANOV');
  const [busy, setBusy] = useState<'success' | 'fail' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const digits = card.replace(/\D/g, '');
  const errors = {
    card: digits.length === 16 ? '' : 'Введите 16 цифр номера карты',
    expiry: /^(0[1-9]|1[0-2])\/\d{2}$/.test(expiry) ? '' : 'Формат ММ/ГГ',
    cvc: /^\d{3}$/.test(cvc) ? '' : 'Три цифры',
    holder: holder.trim().length >= 3 ? '' : 'Укажите имя владельца',
  };
  const valid = !errors.card && !errors.expiry && !errors.cvc && !errors.holder;

  const pay = async (simulate: 'success' | 'fail') => {
    setTouched(true);
    if (!valid) return;
    setBusy(simulate);
    setError(null);
    try {
      await onPay(simulate);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
      <p className="muted">{description}</p>
      <p className="pay-amount">К оплате: {fmtMoney(amount)}</p>
      <div className="notice">
        Демо-режим. Данные карты проверяются только в браузере и на сервер не отправляются. Для
        имитации выберите исход оплаты.
      </div>
      <form className="form" onSubmit={(e) => e.preventDefault()} noValidate autoComplete="off">
        <Field label="Номер карты" error={touched ? errors.card : ''}>
          <input
            inputMode="numeric"
            value={card}
            onChange={(e) => setCard(e.target.value)}
            maxLength={19}
            autoComplete="off"
          />
        </Field>
        <div className="form-row">
          <Field label="Срок действия" error={touched ? errors.expiry : ''}>
            <input
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
              maxLength={5}
              placeholder="ММ/ГГ"
              autoComplete="off"
            />
          </Field>
          <Field label="CVC" error={touched ? errors.cvc : ''}>
            <input
              inputMode="numeric"
              value={cvc}
              onChange={(e) => setCvc(e.target.value)}
              maxLength={3}
              autoComplete="off"
            />
          </Field>
        </div>
        <Field label="Владелец карты" error={touched ? errors.holder : ''}>
          <input value={holder} onChange={(e) => setHolder(e.target.value)} autoComplete="off" />
        </Field>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy !== null}
            onClick={() => pay('fail')}
          >
            {busy === 'fail' ? 'Обработка...' : 'Имитировать отказ банка'}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy !== null}
            onClick={() => pay('success')}
          >
            {busy === 'success' ? 'Обработка...' : 'Оплата успешна'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
