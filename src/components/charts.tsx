import { useState } from 'react';
import { formatMoney } from '../money';

const W = 340;

export interface LineSeries {
  /** Shown in the readout; a lone series may leave it out. */
  name?: string;
  values: number[];
  color: string;
  dashed?: boolean;
}

/**
 * Line chart on one shared y-scale that starts at 0. A readout above the chart shows the
 * selected point's values; tapping a column selects it, and the newest point starts selected.
 */
export function Line({ labels, series, height = 120 }: { labels: string[]; series: LineSeries[]; height?: number }) {
  const [sel, setSel] = useState(labels.length - 1);
  const H = height;
  const all = series.flatMap((s) => s.values);
  const lo = Math.min(0, ...all);
  const hi = Math.max(0, ...all);
  const span = hi - lo || 1;
  const top = 16;
  const bottom = H - 5;
  const step = (W - 30) / Math.max(labels.length - 1, 1);
  const x = (i: number) => 15 + i * step;
  const y = (v: number) => bottom - ((v - lo) / span) * (bottom - top);
  const readout = series.length === 1 && !series[0].name
    ? formatMoney(series[0].values[sel])
    : series.map((s) => `${s.name} ${formatMoney(s.values[sel])}`).join(' · ');
  return (
    <>
      <div className="readout">{labels[sel]}: {readout}</div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%">
        <line x1={0} x2={W} y1={top} y2={top} stroke="var(--line)" />
        <line x1={0} x2={W} y1={y(0)} y2={y(0)} stroke="var(--line)" />
        <text x={0} y={top - 5}>{formatMoney(hi)}</text>
        <line x1={x(sel)} x2={x(sel)} y1={top} y2={bottom} stroke="var(--line)" strokeWidth={2} />
        {series.map((s, k) => (
          <g key={k}>
            <polyline points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={2.5} strokeDasharray={s.dashed ? '6 4' : undefined} />
            {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill={s.color} />)}
          </g>
        ))}
        {labels.map((l, i) => <text key={l + i} x={5 + i * step} y={H + 14}>{l}</text>)}
        {labels.map((_, i) => (
          <rect key={'hit' + i} x={x(i) - step / 2} y={0} width={step} height={H + 18} fill="transparent"
            onPointerEnter={() => setSel(i)} onClick={() => setSel(i)} />
        ))}
      </svg>
    </>
  );
}

export interface MosaicGroup {
  id: string;
  name: string;
  items: { id: string; name: string; value: number }[];
}

/**
 * Marimekko chart: one bar, top to bottom, split into a band per group whose height is the group's
 * share of `total`, and each band split left to right into its items, so an item's area is its
 * share of `total`. `rest` is a gray band for the part of the total no group uses.
 */
export function Mosaic({ groups, rest, total, of = 'income', height = 360 }: {
  groups: MosaicGroup[]; rest?: { name: string; value: number }; total: number;
  /** What `total` is, for the readout: a share shows as "12.0% of income". */
  of?: string; height?: number;
}) {
  const [sel, setSel] = useState<string | null>(null);
  const bands = groups
    .map((g) => ({ ...g, value: g.items.reduce((s, i) => s + i.value, 0), muted: false }))
    .filter((b) => b.value > 0);
  if (rest && rest.value > 0) bands.push({ id: 'rest', name: rest.name, items: [{ id: 'rest', name: rest.name, value: rest.value }], value: rest.value, muted: true });
  const denom = Math.max(total, bands.reduce((s, b) => s + b.value, 0));
  if (denom <= 0) return null;
  const pct = (v: number) => `${((v / total) * 100).toFixed(1)}%`;
  const fit = (s: string, w: number) => {
    const max = Math.floor((w - 8) / 5.6);
    return max < 3 ? '' : s.length > max ? s.slice(0, max - 1) + '…' : s;
  };
  const largest = bands.flatMap((b) => b.items.filter((i) => !b.muted && i.value > 0)).sort((a, b) => b.value - a.value)[0];
  const chosenId = sel ?? largest?.id;
  let readout = '';
  let y = 0;
  const parts = bands.map((b) => {
    const h = (b.value / denom) * height;
    const top = y;
    y += h;
    let x = 0;
    const cells = b.items.filter((i) => i.value > 0).map((i) => {
      const w = (i.value / b.value) * W;
      const cell = { ...i, x, w };
      x += w;
      if (i.id === chosenId) {
        readout = b.muted ? `${i.name}: ${formatMoney(i.value)} · ${pct(i.value)} of ${of}`
          : `${b.name} › ${i.name}: ${formatMoney(i.value)} · ${pct(i.value)} of ${of}`
            + (b.items.length > 1 ? ` · ${Math.round((i.value / b.value) * 100)}% of ${b.name}` : '');
      }
      return cell;
    });
    return { b, top, h, cells };
  });
  return (
    <>
      <div className="readout">{readout || 'Tap a block to see its amount and share.'}</div>
      <svg viewBox={`0 0 ${W} ${height}`} width="100%">
        {parts.map(({ b, top, h, cells }) => (
          <g key={b.id}>
            {cells.map((c) => {
              const on = c.id === chosenId;
              const box = { x: c.x + 1, y: top + 1, w: Math.max(c.w - 2, 0), h: Math.max(h - 2, 0) };
              const name = box.h >= 13 ? fit(c.name, box.w) : '';
              return (
                <g key={c.id} onClick={() => setSel(c.id)} style={{ cursor: 'pointer' }}>
                  <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={2}
                    fill={b.muted ? 'var(--surface-2)' : on ? 'var(--chart-1)' : 'var(--primary-soft)'} />
                  {name && <text x={box.x + 4} y={box.y + Math.min(box.h, 22) / 2 + 3.5} style={{ fill: b.muted ? 'var(--muted)' : 'var(--text)' }}>{name}</text>}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </>
  );
}
