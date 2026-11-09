import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api/client';
import type { Setting } from '../api/types';
import { SETTING_LABEL } from '../api/format';
import { useAuth } from '../auth/AuthContext';
import { errorText, QueryState } from '../components/States';
import { PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';

function SettingRow({ s, readOnly }: { s: Setting; readOnly: boolean }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [value, setValue] = useState(s.value);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => api.patch<Setting>('/settings/' + s.key, { value }),
    onSuccess: () => {
      toast.success('Настройка сохранена');
      setError(null);
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => setError(errorText(e)),
  });
  const submit = () => {
    if (!/^\d+$/.test(value.trim())) return setError('Введите целое число не меньше 0');
    setError(null);
    save.mutate();
  };
  return (
    <li className="setting-row">
      <div>
        <strong>{SETTING_LABEL[s.key] ?? s.key}</strong>
        {s.description && <p className="muted small">{s.description}</p>}
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
      </div>
      {readOnly ? (
        <span className="setting-value">{s.value}</span>
      ) : (
        <div className="inline-form">
          <input
            aria-label={SETTING_LABEL[s.key] ?? s.key}
            type="number"
            min={0}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={save.isPending || value === s.value}
            onClick={submit}
          >
            Сохранить
          </button>
        </div>
      )}
    </li>
  );
}

export default function SettingsPage() {
  const { user } = useAuth();
  const readOnly = user?.role !== 'ADMIN';
  const q = useQuery({ queryKey: ['settings'], queryFn: () => api.get<Setting[]>('/settings') });
  return (
    <>
      <PageHeader
        title="Настройки"
        subtitle={
          readOnly
            ? 'Пороговые значения бизнес-правил клуба (только просмотр).'
            : 'Пороговые значения бизнес-правил: заморозка, отмена записи, отток.'
        }
      />
      <QueryState q={q}>
        {(list) => (
          <ul className="card setting-list">
            {list.map((s) => (
              <SettingRow key={s.key + s.value} s={s} readOnly={readOnly} />
            ))}
          </ul>
        )}
      </QueryState>
    </>
  );
}
