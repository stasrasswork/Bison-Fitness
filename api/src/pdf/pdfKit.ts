import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import { fmtDateTime, tr, type Lang } from '../i18n/server.js';

type Doc = PDFKit.PDFDocument;

const require = createRequire(import.meta.url);
const FONT_REGULAR = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const FONT_BOLD = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');

export const C = {
  ink: '#111827',
  muted: '#6b7280',
  line: '#e5e7eb',
  zebra: '#f9fafb',
  brand: '#e4572e',
  dark: '#1f2937',
  // Categorical palette (colour-blind friendly order).
  series: ['#2563eb', '#e4572e', '#059669', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#65a30d'],
};

export const PAGE = { width: 595.28, height: 841.89, margin: 40 };
export const CONTENT_W = PAGE.width - PAGE.margin * 2;

export function createDoc(title: string, lang: Lang): Doc {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: PAGE.margin, bottom: PAGE.margin + 16, left: PAGE.margin, right: PAGE.margin },
    bufferPages: true,
    info: { Title: title, Author: 'Bison Fitness', Creator: 'Bison Fitness API' },
    lang,
  });
  doc.registerFont('R', FONT_REGULAR);
  doc.registerFont('B', FONT_BOLD);
  doc.font('R').fontSize(10).fillColor(C.ink);
  return doc;
}

export function toBuffer(doc: Doc): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

/** Adds "page N of M" and generation time to every page. Call before toBuffer. */
export function addFooters(doc: Doc, lang: Lang): void {
  const range = doc.bufferedPageRange();
  const generated = tr(lang, 'Документ сформирован автоматически: {when}', {
    when: fmtDateTime(lang, new Date()),
  });
  for (let i = range.start; i < range.start + range.count; i += 1) {
    doc.switchToPage(i);
    const y = PAGE.height - PAGE.margin + 4;
    const bottom = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    doc
      .moveTo(PAGE.margin, y - 6)
      .lineTo(PAGE.width - PAGE.margin, y - 6)
      .lineWidth(0.5)
      .strokeColor(C.line)
      .stroke();
    doc.font('R').fontSize(7.5).fillColor(C.muted);
    doc.text(`Bison Fitness · ${generated}`, PAGE.margin, y, {
      width: CONTENT_W,
      lineBreak: false,
    });
    doc.text(tr(lang, 'Стр. {n} из {total}', { n: i + 1, total: range.count }), PAGE.margin, y, {
      width: CONTENT_W,
      align: 'right',
      lineBreak: false,
    });
    doc.page.margins.bottom = bottom;
  }
}

export function ensureSpace(doc: Doc, height: number): void {
  if (doc.y + height > PAGE.height - doc.page.margins.bottom) doc.addPage();
}

export function banner(doc: Doc, title: string, subtitle: string[]): void {
  // The subtitle may wrap (long names): the band grows so that the text stays inside it.
  const subtitleText = subtitle.join('   ·   ');
  doc.font('R').fontSize(8.5);
  const subtitleH = doc.heightOfString(subtitleText, { width: CONTENT_W });
  const h = Math.max(70, Math.ceil(56 + subtitleH + 10));
  doc.rect(0, 0, PAGE.width, h).fill(C.dark);
  doc.rect(0, h, PAGE.width, 4).fill(C.brand);
  doc
    .font('B')
    .fontSize(9)
    .fillColor('#f9fafb')
    .text('BISON FITNESS', PAGE.margin, 18, { characterSpacing: 2 });
  doc.font('B').fontSize(18).fillColor('#ffffff').text(title, PAGE.margin, 32);
  doc.font('R').fontSize(8.5).fillColor('#d1d5db');
  doc.text(subtitleText, PAGE.margin, 56, { width: CONTENT_W });
  doc.fillColor(C.ink);
  doc.y = h + 20;
  doc.x = PAGE.margin;
}

export function h2(doc: Doc, text: string): void {
  ensureSpace(doc, 60);
  doc.moveDown(0.4);
  const y = doc.y;
  doc.rect(PAGE.margin, y + 2, 3, 13).fill(C.brand);
  doc
    .font('B')
    .fontSize(13)
    .fillColor(C.ink)
    .text(text, PAGE.margin + 10, y, { width: CONTENT_W - 10 });
  doc.moveDown(0.5);
  doc.x = PAGE.margin;
}

export function h3(doc: Doc, text: string): void {
  ensureSpace(doc, 80);
  doc.font('B').fontSize(10).fillColor(C.dark).text(text, PAGE.margin, doc.y, { width: CONTENT_W });
  doc.moveDown(0.3);
}

export function paragraph(
  doc: Doc,
  text: string,
  opts: { muted?: boolean; size?: number } = {},
): void {
  doc
    .font('R')
    .fontSize(opts.size ?? 9.5)
    .fillColor(opts.muted ? C.muted : C.ink)
    .text(text, PAGE.margin, doc.y, { width: CONTENT_W, lineGap: 2 });
  doc.fillColor(C.ink);
}

export function bullets(doc: Doc, items: string[]): void {
  for (const item of items) {
    ensureSpace(doc, 20);
    const y = doc.y;
    doc.circle(PAGE.margin + 4, y + 5, 2).fill(C.brand);
    doc
      .font('R')
      .fontSize(9.5)
      .fillColor(C.ink)
      .text(item, PAGE.margin + 14, y, { width: CONTENT_W - 14, lineGap: 2 });
    doc.moveDown(0.25);
  }
  doc.x = PAGE.margin;
}

export interface Kpi {
  label: string;
  value: string;
  hint?: string;
}

export function kpiGrid(doc: Doc, items: Kpi[], perRow = 4): void {
  const gap = 8;
  const w = (CONTENT_W - gap * (perRow - 1)) / perRow;
  const h = 52;
  for (let i = 0; i < items.length; i += perRow) {
    ensureSpace(doc, h + gap);
    const y = doc.y;
    items.slice(i, i + perRow).forEach((k, j) => {
      const x = PAGE.margin + j * (w + gap);
      doc.roundedRect(x, y, w, h, 6).fillAndStroke('#ffffff', C.line);
      doc.rect(x, y + 8, 2.5, h - 16).fill(C.series[(i + j) % C.series.length]);
      const one = { width: w - 16, height: 10, ellipsis: true };
      doc
        .font('R')
        .fontSize(7.5)
        .fillColor(C.muted)
        .text(k.label, x + 10, y + 8, one);
      doc
        .font('B')
        .fontSize(15)
        .fillColor(C.ink)
        .text(k.value, x + 10, y + 20, { ...one, height: 18 });
      if (k.hint)
        doc
          .font('R')
          .fontSize(7)
          .fillColor(C.muted)
          .text(k.hint, x + 10, y + 39, one);
    });
    doc.y = y + h + gap;
  }
  doc.x = PAGE.margin;
  doc.fillColor(C.ink);
}

export interface Column {
  header: string;
  width: number; // fraction of the content width
  align?: 'left' | 'right' | 'center';
}

export function table(
  doc: Doc,
  columns: Column[],
  rows: string[][],
  opts: { total?: string[]; emptyText?: string } = {},
): void {
  const widths = columns.map((c) => c.width * CONTENT_W);
  const pad = 5;
  const drawHeader = () => {
    const y = doc.y;
    doc.font('B').fontSize(8);
    const hh = Math.max(
      18,
      ...columns.map((c, i) => doc.heightOfString(c.header, { width: widths[i] - pad * 2 }) + 9),
    );
    doc.rect(PAGE.margin, y, CONTENT_W, hh).fill(C.dark);
    let x = PAGE.margin;
    doc.fillColor('#ffffff');
    columns.forEach((c, i) => {
      doc.text(c.header, x + pad, y + 5, { width: widths[i] - pad * 2, align: c.align ?? 'left' });
      x += widths[i];
    });
    doc.y = y + hh;
  };
  const rowHeight = (cells: string[], font: string) => {
    doc.font(font).fontSize(8.5);
    return Math.max(
      16,
      ...cells.map((cell, i) => doc.heightOfString(cell, { width: widths[i] - pad * 2 }) + 7),
    );
  };
  const drawRow = (cells: string[], index: number, bold = false) => {
    const h = rowHeight(cells, bold ? 'B' : 'R');
    if (doc.y + h > PAGE.height - doc.page.margins.bottom) {
      doc.addPage();
      drawHeader();
    }
    const y = doc.y;
    if (bold) doc.rect(PAGE.margin, y, CONTENT_W, h).fill('#fef3ee');
    else if (index % 2 === 1) doc.rect(PAGE.margin, y, CONTENT_W, h).fill(C.zebra);
    let x = PAGE.margin;
    doc
      .font(bold ? 'B' : 'R')
      .fontSize(8.5)
      .fillColor(C.ink);
    cells.forEach((cell, i) => {
      doc.text(cell, x + pad, y + 4, {
        width: widths[i] - pad * 2,
        align: columns[i].align ?? 'left',
      });
      x += widths[i];
    });
    doc
      .moveTo(PAGE.margin, y + h)
      .lineTo(PAGE.margin + CONTENT_W, y + h)
      .lineWidth(0.4)
      .strokeColor(C.line)
      .stroke();
    doc.y = y + h;
  };
  ensureSpace(doc, 50);
  drawHeader();
  if (rows.length === 0) {
    drawRow([opts.emptyText ?? '—', ...columns.slice(1).map(() => '')], 0);
  }
  rows.forEach((r, i) => drawRow(r, i));
  if (opts.total) drawRow(opts.total, 0, true);
  doc.moveDown(0.8);
  doc.x = PAGE.margin;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * p;
}

function shortNum(v: number): string {
  if (Math.abs(v) >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (Math.abs(v) >= 10_000) return `${Math.round(v / 1000)}k`;
  if (Math.abs(v) >= 1000) return `${(v / 1000).toFixed(1)}k`;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

interface Series {
  name: string;
  values: number[];
}

function axes(doc: Doc, x: number, y: number, w: number, h: number, max: number, ticks = 4) {
  // Count charts with a small maximum: whole-number ticks only (no 0.25 steps).
  if (Number.isInteger(max) && max < ticks) ticks = Math.max(1, max);
  doc.font('R').fontSize(7).fillColor(C.muted);
  for (let i = 0; i <= ticks; i += 1) {
    const ty = y + h - (h * i) / ticks;
    doc
      .moveTo(x, ty)
      .lineTo(x + w, ty)
      .lineWidth(0.4)
      .strokeColor(i === 0 ? '#9ca3af' : C.line)
      .stroke();
    doc.text(shortNum((max * i) / ticks), x - 34, ty - 4, {
      width: 30,
      align: 'right',
      lineBreak: false,
    });
  }
}

function xLabels(doc: Doc, labels: string[], x: number, y: number, slot: number) {
  const every = Math.max(
    1,
    Math.ceil(labels.length / Math.max(1, Math.floor((slot * labels.length) / 42))),
  );
  doc.font('R').fontSize(6.5).fillColor(C.muted);
  labels.forEach((l, i) => {
    if (i % every !== 0) return;
    doc.text(l, x + i * slot - 10, y + 4, { width: slot + 20, align: 'center', lineBreak: false });
  });
}

function legend(doc: Doc, names: string[], x: number, y: number) {
  let cx = x;
  doc.font('R').fontSize(7.5);
  names.forEach((n, i) => {
    doc.rect(cx, y + 1, 8, 8).fill(C.series[i % C.series.length]);
    doc.fillColor(C.ink).text(n, cx + 11, y, { lineBreak: false });
    cx += 11 + doc.widthOfString(n) + 14;
  });
}

export function barChart(
  doc: Doc,
  labels: string[],
  series: Series[],
  opts: { height?: number; title?: string } = {},
): void {
  const height = opts.height ?? 150;
  ensureSpace(doc, height + 50);
  if (opts.title) h3(doc, opts.title);
  const x = PAGE.margin + 38;
  const y = doc.y + (series.length > 1 ? 16 : 4);
  const w = CONTENT_W - 40;
  if (series.length > 1)
    legend(
      doc,
      series.map((s) => s.name),
      x,
      doc.y,
    );
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  axes(doc, x, y, w, height, max);
  const slot = w / Math.max(labels.length, 1);
  const groupW = slot * 0.72;
  const barW = groupW / series.length;
  labels.forEach((_, i) => {
    series.forEach((s, j) => {
      const v = s.values[i] ?? 0;
      const bh = (v / max) * height;
      doc
        .rect(
          x + i * slot + (slot - groupW) / 2 + j * barW,
          y + height - bh,
          Math.max(barW - 1, 1),
          bh,
        )
        .fill(C.series[j % C.series.length]);
    });
  });
  xLabels(doc, labels, x, y + height, slot);
  doc.y = y + height + 22;
  doc.x = PAGE.margin;
  doc.fillColor(C.ink);
}

export function lineChart(
  doc: Doc,
  labels: string[],
  series: Series[],
  opts: { height?: number; title?: string; suffix?: string } = {},
): void {
  const height = opts.height ?? 150;
  ensureSpace(doc, height + 50);
  if (opts.title) h3(doc, opts.title);
  const x = PAGE.margin + 38;
  const y = doc.y + 16;
  const w = CONTENT_W - 40;
  legend(
    doc,
    series.map((s) => s.name),
    x,
    doc.y,
  );
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  axes(doc, x, y, w, height, max);
  const step = labels.length > 1 ? w / (labels.length - 1) : 0;
  series.forEach((s, j) => {
    const color = C.series[j % C.series.length];
    s.values.forEach((v, i) => {
      const px = x + i * step;
      const py = y + height - (v / max) * height;
      if (i === 0) doc.moveTo(px, py);
      else doc.lineTo(px, py);
    });
    doc.lineWidth(1.6).strokeColor(color).stroke();
    if (s.values.length <= 40)
      s.values.forEach((v, i) =>
        doc.circle(x + i * step, y + height - (v / max) * height, 1.8).fill(color),
      );
  });
  xLabels(doc, labels, x - step / 2, y + height, step || w);
  doc.y = y + height + 22;
  doc.x = PAGE.margin;
  doc.fillColor(C.ink);
}

export function hBarChart(
  doc: Doc,
  items: Array<{ label: string; value: number; text?: string }>,
  opts: { max?: number; title?: string } = {},
): void {
  if (opts.title) h3(doc, opts.title);
  const labelW = 150;
  const barMaxW = CONTENT_W - labelW - 60;
  const max = opts.max ?? niceMax(Math.max(0, ...items.map((i) => i.value)));
  items.forEach((it, i) => {
    ensureSpace(doc, 18);
    const y = doc.y;
    doc
      .font('R')
      .fontSize(8)
      .fillColor(C.ink)
      .text(it.label, PAGE.margin, y + 2, { width: labelW - 8, height: 10, ellipsis: true });
    doc.rect(PAGE.margin + labelW, y, barMaxW, 11).fill('#f3f4f6');
    doc
      .rect(PAGE.margin + labelW, y, Math.max((it.value / max) * barMaxW, 0.5), 11)
      .fill(C.series[i % C.series.length]);
    doc
      .font('B')
      .fontSize(8)
      .fillColor(C.ink)
      .text(it.text ?? shortNum(it.value), PAGE.margin + labelW + barMaxW + 6, y + 2, {
        width: 54,
        lineBreak: false,
      });
    doc.y = y + 16;
  });
  doc.moveDown(0.6);
  doc.x = PAGE.margin;
}

export function donut(
  doc: Doc,
  items: Array<{ label: string; value: number; text?: string }>,
  opts: { title?: string; pct?: (v: number) => string } = {},
): void {
  const total = items.reduce((a, b) => a + b.value, 0);
  // Nothing to show: no title and no empty ring (the tables around it say "no data").
  if (total <= 0) return;
  const r = 52;
  ensureSpace(doc, r * 2 + 30);
  if (opts.title) h3(doc, opts.title);
  const cx = PAGE.margin + r + 10;
  const cy = doc.y + r + 4;
  let start = -Math.PI / 2;
  items.forEach((it, i) => {
    const angle = (it.value / total) * Math.PI * 2;
    const end = start + angle;
    const steps = Math.max(2, Math.ceil(angle / 0.05));
    doc.moveTo(cx, cy);
    for (let s = 0; s <= steps; s += 1) {
      const a = start + (angle * s) / steps;
      doc.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
    }
    doc.closePath().fill(C.series[i % C.series.length]);
    start = end;
  });
  doc.circle(cx, cy, r * 0.58).fill('#ffffff');
  let ly = cy - r + 4;
  items.forEach((it, i) => {
    const raw = total > 0 ? Math.round((1000 * it.value) / total) / 10 : 0;
    const share = opts.pct ? opts.pct(raw) : `${raw}%`;
    doc.rect(cx + r + 24, ly + 1, 9, 9).fill(C.series[i % C.series.length]);
    doc
      .font('R')
      .fontSize(8.5)
      .fillColor(C.ink)
      .text(`${it.label} — ${it.text ?? shortNum(it.value)} (${share})`, cx + r + 38, ly, {
        width: CONTENT_W - 2 * r - 60,
      });
    ly += 15;
  });
  doc.y = Math.max(cy + r + 14, ly + 6);
  doc.x = PAGE.margin;
}

export function heatmap(
  doc: Doc,
  rowLabels: string[],
  colLabels: string[],
  value: (row: number, col: number) => number | null,
  opts: { title?: string } = {},
): void {
  const cellH = 15;
  ensureSpace(doc, cellH * (rowLabels.length + 2) + 30);
  if (opts.title) h3(doc, opts.title);
  const labelW = 26;
  const cellW = (CONTENT_W - labelW) / colLabels.length;
  const y0 = doc.y;
  // Colour scale is relative to the busiest cell (at least 30%) so low loads stay readable.
  let maxV = 30;
  rowLabels.forEach((_, i) =>
    colLabels.forEach((__, j) => (maxV = Math.max(maxV, value(i, j) ?? 0))),
  );
  doc.font('R').fontSize(6.5).fillColor(C.muted);
  colLabels.forEach((c, j) =>
    doc.text(c, PAGE.margin + labelW + j * cellW, y0, {
      width: cellW,
      align: 'center',
      lineBreak: false,
    }),
  );
  rowLabels.forEach((r, i) => {
    const y = y0 + 10 + i * cellH;
    doc
      .font('R')
      .fontSize(7)
      .fillColor(C.ink)
      .text(r, PAGE.margin, y + 4, { width: labelW - 4, lineBreak: false });
    colLabels.forEach((_, j) => {
      const v = value(i, j);
      const x = PAGE.margin + labelW + j * cellW;
      if (v === null) {
        doc.rect(x + 0.5, y + 0.5, cellW - 1, cellH - 1).fill('#f3f4f6');
        return;
      }
      const t = Math.min(Math.max(v / maxV, 0), 1);
      // From light blue to brand orange as the load grows.
      const mix = (a: number, b: number) =>
        Math.round(a + (b - a) * t)
          .toString(16)
          .padStart(2, '0');
      const color = `#${mix(219, 228)}${mix(234, 87)}${mix(254, 46)}`;
      doc.rect(x + 0.5, y + 0.5, cellW - 1, cellH - 1).fill(color);
      doc
        .font('R')
        .fontSize(6)
        .fillColor(t > 0.55 ? '#ffffff' : C.ink)
        .text(String(Math.round(v)), x, y + 4.5, {
          width: cellW,
          align: 'center',
          lineBreak: false,
        });
    });
  });
  doc.y = y0 + 10 + rowLabels.length * cellH + 12;
  doc.x = PAGE.margin;
  doc.fillColor(C.ink);
}
