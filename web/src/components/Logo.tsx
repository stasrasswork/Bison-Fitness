import { useI18n } from '../i18n';

export function LogoMark({ size = 32 }: { size?: number }) {
  const { t } = useI18n();
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={t('Знак Bison Fitness')}>
      <rect width="64" height="64" rx="14" fill="var(--primary)" />
      <path
        d="M10 20c4-6 9-8 15-7 2 1 4 2 7 2s5-1 7-2c6-1 11 1 15 7-3 0-6 1-8 3-1 3-2 6-4 9l-2 12c-1 3-4 5-8 5s-7-2-8-5l-2-12c-2-3-3-6-4-9-2-2-5-3-8-3z"
        fill="#fff7ed"
      />
      <circle cx="26" cy="31" r="2.2" fill="var(--primary)" />
      <circle cx="38" cy="31" r="2.2" fill="var(--primary)" />
    </svg>
  );
}
