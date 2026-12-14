import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { fmtNumber, WEEKDAYS_SHORT } from '../api/format';
import { useI18n } from '../i18n';

function useWidth<T extends HTMLElement>(): [RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(Math.max(280, Math.floor(el.clientWidth)));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

interface TipState {
  x: number;
  y: number;
  content: ReactNode;
}

function Tooltip({ tip, width }: { tip: TipState | null; width: number }) {
  if (!tip) return null;
  const flip = tip.x > width * 0.6;
  return (
    <div
      className="viz-tip"
      role="status"
      style={{
        left: tip.x,
        top: tip.y,
        transform: flip ? 'translate(calc(-100% - 12px), -50%)' : 'translate(12px, -50%)',
      }}
    >
      {tip.content}
    </div>
  );
}

export function ChartFrame({
  title,
  description,
  legend,
  children,
  table,
}: {
  title: string;
  description?: string;
  legend?: { label: string; color: string }[];
  children: ReactNode;
  table: ReactNode;
}) {
  const { t } = useI18n();
  const [view, setView] = useState<'chart' | 'table'>('chart');
  return (
    <figure className="viz card">
      <div className="viz-head">
        <div>
          <figcaption className="viz-title">{t(title)}</figcaption>
          {description && <p className="muted small">{t(description)}</p>}
        </div>
        <div className="seg" role="group" aria-label={t('Вид данных')}>
          <button
            type="button"
            className={view === 'chart' ? 'on' : ''}
            aria-pressed={view === 'chart'}
            onClick={() => setView('chart')}
          >
            {t('График')}
          </button>
          <button
            type="button"
            className={view === 'table' ? 'on' : ''}
            aria-pressed={view === 'table'}
            onClick={() => setView('table')}
          >
            {t('Таблица')}
          </button>
        </div>
      </div>
      {legend && legend.length > 1 && view === 'chart' && (
        <ul className="viz-legend">
          {legend.map((l) => (
            <li key={l.label}>
              <span className="swatch" style={{ background: l.color }} />
              {t(l.label)}
            </li>
          ))}
        </ul>
      )}
      {view === 'chart' ? (
        children
      ) : (
        <div className="table-wrap" tabIndex={0}>
          {table}
        </div>
      )}
    </figure>
  );
}

const SEQ = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b'];

function seqColor(pct: number): string {
  const t = Math.max(0, Math.min(100, pct)) / 100;
  return SEQ[Math.min(SEQ.length - 1, Math.floor(t * SEQ.length))];
}

export interface HeatCell {
  weekday: number;
  hour: number;
  bookedSeats: number;
  totalCapacity: number;
  loadPct: number;
}

export function Heatmap({ cells }: { cells: HeatCell[] }) {
  const { t } = useI18n();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TipState | null>(null);
  const hours = cells.map((c) => c.hour);
  const minH = hours.length ? Math.min(...hours) : 7;
  const maxH = hours.length ? Math.max(...hours) : 22;
  const cols = maxH - minH + 1;
  const left = 34;
  const top = 22;
  const gap = 2;
  const cw = Math.max(10, (width - left) / cols);
  const ch = width < 520 ? 26 : 34;
  const map = new Map(cells.map((c) => [c.weekday + ':' + c.hour, c]));
  const scaleMax = Math.max(5, Math.ceil(Math.max(0, ...cells.map((c) => c.loadPct)) / 5) * 5);
  const height = top + 7 * ch + 4;

  return (
    <div className="viz-body" ref={ref} onMouseLeave={() => setTip(null)}>
      <svg
        width={width}
        height={height}
        role="img"
        aria-label={t('Тепловая карта загрузки залов по дням недели и часам')}
      >
        {Array.from(
          { length: cols },
          (_, i) =>
            (cols <= 12 || i % 2 === 0) && (
              <text
                key={i}
                x={left + i * cw + cw / 2}
                y={14}
                textAnchor="middle"
                className="viz-axis"
              >
                {minH + i}
              </text>
            ),
        )}
        {WEEKDAYS_SHORT.map((d, r) => (
          <text
            key={d}
            x={left - 8}
            y={top + r * ch + ch / 2 + 4}
            textAnchor="end"
            className="viz-axis"
          >
            {t(d)}
          </text>
        ))}
        {WEEKDAYS_SHORT.flatMap((d, r) =>
          Array.from({ length: cols }, (_, i) => {
            const h = minH + i;
            const c = map.get(r + 1 + ':' + h);
            return (
              <rect
                key={r + ':' + i}
                x={left + i * cw}
                y={top + r * ch}
                width={cw - gap}
                height={ch - gap}
                rx={3}
                fill={
                  c && c.totalCapacity > 0
                    ? seqColor((c.loadPct / scaleMax) * 100)
                    : 'var(--surface-2)'
                }
                onMouseMove={(e) => {
                  const box = ref.current!.getBoundingClientRect();
                  setTip({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    content:
                      c && c.totalCapacity > 0 ? (
                        <>
                          <strong>
                            {t('{day}, {from}:00-{to}:00', { day: t(d), from: h, to: h + 1 })}
                          </strong>
                          <br />
                          {t('Загрузка {pct}%', { pct: fmtNumber(c.loadPct, 1) })}
                          <br />
                          {t('{booked} из {total} мест', {
                            booked: c.bookedSeats,
                            total: c.totalCapacity,
                          })}
                        </>
                      ) : (
                        <>
                          <strong>
                            {t('{day}, {from}:00-{to}:00', { day: t(d), from: h, to: h + 1 })}
                          </strong>
                          <br />
                          {t('Занятий нет')}
                        </>
                      ),
                  });
                }}
              />
            );
          }),
        )}
      </svg>
      <div className="heat-legend" aria-label={t('Шкала загрузки')}>
        <span>0%</span>
        <span className="heat-scale">
          {SEQ.map((c) => (
            <span key={c} style={{ background: c }} />
          ))}
        </span>
        <span>{scaleMax}%</span>
      </div>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}

export interface BarItem {
  label: string;
  value: number;
  display: string;
  tip?: ReactNode;
}

export function HBarChart({ items, max }: { items: BarItem[]; max?: number }) {
  const { t } = useI18n();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TipState | null>(null);
  const stack = width < 480;
  const rowH = stack ? 48 : 30;
  const longest = Math.max(...items.map((i) => i.label.length), 8);
  const labelW = stack ? 0 : Math.min(width * 0.45, Math.max(110, longest * 7 + 12));
  const valueW = 64;
  const top = Math.max(max ?? 0, ...items.map((i) => i.value)) || 1;
  const barMax = Math.max(40, width - labelW - valueW);
  return (
    <div className="viz-body" ref={ref} onMouseLeave={() => setTip(null)}>
      <svg
        width={width}
        height={items.length * rowH + 4}
        role="img"
        aria-label={t('Столбчатая диаграмма')}
      >
        {items.map((it, i) => {
          const w = Math.max(2, (it.value / top) * barMax);
          const y = i * rowH + 3;
          const barY = stack ? y + 22 : y + 2;
          return (
            <g
              key={it.label}
              onMouseMove={(e) => {
                const box = ref.current!.getBoundingClientRect();
                setTip({
                  x: e.clientX - box.left,
                  y: e.clientY - box.top,
                  content: it.tip ?? (
                    <>
                      <strong>{it.label}</strong>
                      <br />
                      {it.display}
                    </>
                  ),
                });
              }}
            >
              <rect x={0} y={y - 2} width={width} height={rowH - 2} fill="transparent" />
              <text x={0} y={y + 14} className="viz-label">
                {!stack && it.label.length * 7 > labelW - 8
                  ? it.label.slice(0, Math.max(4, Math.floor((labelW - 16) / 7))) + '…'
                  : it.label}
              </text>
              <rect
                x={labelW}
                y={barY}
                width={w}
                height={rowH - (stack ? 28 : 12)}
                rx={4}
                fill="var(--viz-1)"
              />
              <text x={labelW + w + 8} y={barY + (stack ? 11 : 13)} className="viz-value">
                {it.display}
              </text>
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}

export interface Series {
  name: string;
  color: string;
  values: number[];
}

function niceMax(v: number): number {
  if (v <= 0) return 4;
  const raw = v / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * p * 4;
}

export function ColumnChart({
  categories,
  series,
  stacked,
  unit = '',
}: {
  categories: string[];
  series: Series[];
  stacked?: boolean;
  unit?: string;
}) {
  const { t } = useI18n();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TipState | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const height = width < 520 ? 230 : 290;
  const left = 46;
  const bottom = 28;
  const top = 10;
  const plotW = width - left - 8;
  const plotH = height - top - bottom;
  const totals = categories.map((_, i) =>
    stacked
      ? series.reduce((s, x) => s + (x.values[i] ?? 0), 0)
      : Math.max(...series.map((x) => x.values[i] ?? 0)),
  );
  const yMax = niceMax(Math.max(...totals, 0));
  const band = plotW / Math.max(1, categories.length);
  const barW = Math.max(3, Math.min(36, (band * 0.7) / (stacked ? 1 : series.length)));
  const every = Math.ceil(categories.length / Math.max(1, Math.floor(plotW / 56)));
  const y = (v: number) => top + plotH - (v / yMax) * plotH;

  return (
    <div
      className="viz-body"
      ref={ref}
      onMouseLeave={() => {
        setTip(null);
        setHover(null);
      }}
    >
      <svg width={width} height={height} role="img" aria-label={t('Столбчатая диаграмма по периодам')}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={left} x2={width - 8} y1={y(yMax * t)} y2={y(yMax * t)} className="viz-grid" />
            <text x={left - 8} y={y(yMax * t) + 4} textAnchor="end" className="viz-axis">
              {fmtNumber(yMax * t)}
            </text>
          </g>
        ))}
        {categories.map((c, i) => {
          const cx = left + band * i + band / 2;
          let acc = 0;
          return (
            <g key={c}>
              {series.map((s, si) => {
                const v = s.values[i] ?? 0;
                const h = Math.max(v > 0 ? 2 : 0, (v / yMax) * plotH);
                const x = stacked ? cx - barW / 2 : cx - (barW * series.length) / 2 + si * barW;
                const yy = stacked ? top + plotH - ((acc + v) / yMax) * plotH : top + plotH - h;
                if (stacked) acc += v;
                if (h === 0) return null;
                return (
                  <rect
                    key={s.name}
                    x={x}
                    y={yy}
                    width={Math.max(2, barW - (stacked ? 0 : 2))}
                    height={Math.max(0, h - (stacked ? 2 : 0))}
                    rx={3}
                    fill={s.color}
                    opacity={hover === null || hover === i ? 1 : 0.55}
                  />
                );
              })}
              {i % every === 0 && (
                <text x={cx} y={height - 8} textAnchor="middle" className="viz-axis">
                  {c}
                </text>
              )}
              <rect
                x={left + band * i}
                y={top}
                width={band}
                height={plotH}
                fill="transparent"
                onMouseMove={(e) => {
                  const box = ref.current!.getBoundingClientRect();
                  setHover(i);
                  setTip({
                    x: e.clientX - box.left,
                    y: e.clientY - box.top,
                    content: (
                      <>
                        <strong>{c}</strong>
                        {series.map((s) => (
                          <div key={s.name}>
                            <span className="swatch" style={{ background: s.color }} />
                            {t(s.name)}: {fmtNumber(s.values[i] ?? 0)}
                            {unit}
                          </div>
                        ))}
                      </>
                    ),
                  });
                }}
              />
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} width={width} />
    </div>
  );
}

export function LineChart({
  categories,
  values,
  name,
}: {
  categories: string[];
  values: number[];
  name: string;
}) {
  const { t } = useI18n();
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const height = width < 520 ? 230 : 280;
  const left = 46;
  const right = 16;
  const top = 12;
  const bottom = 28;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const yMax = niceMax(Math.max(...values, 0));
  const n = categories.length;
  const x = (i: number) => left + (n === 1 ? plotW / 2 : (plotW * i) / (n - 1));
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  const path = values
    .map((v, i) => (i === 0 ? 'M' : 'L') + x(i).toFixed(1) + ' ' + y(v).toFixed(1))
    .join(' ');
  const every = Math.ceil(n / Math.max(1, Math.floor(plotW / 64)));

  return (
    <div className="viz-body" ref={ref} onMouseLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label={t(name)}>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line
              x1={left}
              x2={width - right}
              y1={y(yMax * t)}
              y2={y(yMax * t)}
              className="viz-grid"
            />
            <text x={left - 8} y={y(yMax * t) + 4} textAnchor="end" className="viz-axis">
              {fmtNumber(yMax * t, 0)}%
            </text>
          </g>
        ))}
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1={top} y2={top + plotH} className="viz-cross" />
        )}
        <path
          d={path}
          fill="none"
          stroke="var(--viz-1)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {values.map((v, i) => (
          <circle
            key={categories[i]}
            cx={x(i)}
            cy={y(v)}
            r={hover === i ? 6 : 4}
            fill="var(--viz-1)"
            stroke="var(--surface-1)"
            strokeWidth={2}
          />
        ))}
        {categories.map(
          (c, i) =>
            i % every === 0 && (
              <text key={c} x={x(i)} y={height - 8} textAnchor="middle" className="viz-axis">
                {c}
              </text>
            ),
        )}
        {categories.map((c, i) => (
          <rect
            key={'h' + c}
            x={x(i) - (n === 1 ? plotW / 2 : plotW / (n - 1) / 2)}
            y={top}
            width={n === 1 ? plotW : plotW / (n - 1)}
            height={plotH}
            fill="transparent"
            onMouseMove={() => setHover(i)}
          />
        ))}
      </svg>
      {hover !== null && (
        <Tooltip
          tip={{
            x: x(hover),
            y: y(values[hover]),
            content: (
              <>
                <strong>{categories[hover]}</strong>
                <div>
                  <span className="swatch" style={{ background: 'var(--viz-1)' }} />
                  {t(name)}: {fmtNumber(values[hover], 1)}%
                </div>
              </>
            ),
          }}
          width={width}
        />
      )}
    </div>
  );
}

export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const { t } = useI18n();
  return (
    <div className="stat">
      <span className="stat-label">{t(label)}</span>
      <strong className="stat-value">{value}</strong>
      {hint && <span className="stat-hint">{t(hint)}</span>}
    </div>
  );
}
