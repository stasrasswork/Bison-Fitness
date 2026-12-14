import { useState } from 'react';
import { Link } from 'react-router-dom';
import { downloadFile } from '../api/client';
import { addDaysIso, todayIso } from '../api/format';
import { errorText } from '../components/States';
import { useToast } from '../components/Toast';
import { PageHeader } from '../components/ui';
import { useI18n } from '../i18n';

type Range = { from: string; to: string };
type Query = Record<string, string | number | undefined>;

interface ReportDef {
  key: string;
  title: string;
  description: string;
  page: string;
  exportPath: string;
  fileName: string;
  query: (range: Range, groupBy: string) => Query;
}

const REPORTS: ReportDef[] = [
  {
    key: 'hall-load',
    title: 'Загрузка залов',
    description: 'Занятия, занятые места и процент загрузки каждого зала за период.',
    page: '/analytics/hall-load',
    exportPath: '/analytics/hall-load/export.csv',
    fileName: 'hall-load.csv',
    query: (r) => ({ ...r }),
  },
  {
    key: 'trainer-load',
    title: 'Загрузка тренеров',
    description: 'Количество занятий, часы, средняя заполняемость и уникальные клиенты по тренерам.',
    page: '/analytics/trainer-load',
    exportPath: '/analytics/trainer-load/export.csv',
    fileName: 'trainer-load.csv',
    query: (r) => ({ ...r, sort: 'workoutsCount', order: 'desc' }),
  },
  {
    key: 'churn',
    title: 'Отчёт по оттоку',
    description:
      'Клиенты в оттоке на конец периода: последнее посещение, дней без посещений, последний абонемент.',
    page: '/analytics/churn',
    exportPath: '/analytics/churn/export.csv',
    fileName: 'churn.csv',
    query: (r) => ({ asOf: r.to, sort: 'daysSinceVisit', order: 'desc' }),
  },
  {
    key: 'sales',
    title: 'Продажи абонементов',
    description: 'Количество продаж и выручка по периодам, абонементам и способам оплаты.',
    page: '/analytics/sales',
    exportPath: '/analytics/sales/export.csv',
    fileName: 'sales.csv',
    query: (r, groupBy) => ({ ...r, groupBy }),
  },
  {
    key: 'attendance',
    title: 'Посещаемость',
    description: 'Записи, посещения и неявки по периодам.',
    page: '/analytics/attendance',
    exportPath: '/analytics/attendance/export.csv',
    fileName: 'attendance.csv',
    query: (r, groupBy) => ({ ...r, groupBy }),
  },
];

export default function ReportsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const [range, setRange] = useState<Range>({
    from: addDaysIso(todayIso(), -30),
    to: todayIso(),
  });
  const [groupBy, setGroupBy] = useState('day');
  const [busy, setBusy] = useState<string | null>(null);

  const download = async (r: ReportDef) => {
    setBusy(r.key);
    try {
      await downloadFile(r.exportPath, r.query(range, groupBy), r.fileName);
      toast.success(t('Файл CSV сохранён'));
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title={t('Отчёты')}
        subtitle={t('Выберите период и скачайте нужный отчёт в CSV или откройте его на дашборде.')}
      />
      <section className="filters" aria-label={t('Параметры отчёта')}>
        <label>
          <span className="field-label">{t('С даты')}</span>
          <input
            type="date"
            value={range.from}
            max={range.to}
            onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })}
          />
        </label>
        <label>
          <span className="field-label">{t('По дату')}</span>
          <input
            type="date"
            value={range.to}
            min={range.from}
            onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })}
          />
        </label>
        <label>
          <span className="field-label">{t('Группировка')}</span>
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
            <option value="day">{t('По дням')}</option>
            <option value="week">{t('По неделям')}</option>
            <option value="month">{t('По месяцам')}</option>
          </select>
        </label>
      </section>

      <div className="grid grid-2 report-grid">
        {REPORTS.map((r) => (
          <article key={r.key} className="card report-card">
            <h2 className="report-title">{t(r.title)}</h2>
            <p className="muted">{t(r.description)}</p>
            <div className="card-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy !== null}
                onClick={() => download(r)}
              >
                {busy === r.key ? t('Формируем файл...') : t('Скачать CSV')}
              </button>
              <Link className="btn btn-secondary btn-sm" to={r.page}>
                {t('Открыть')}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
