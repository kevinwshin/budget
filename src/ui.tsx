import { useLayoutEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type PointerEvent, type ReactNode } from 'react';
import { useNav, type Dialog } from './nav';
import { groupByBudgetTag, useData } from './data';
import { CURRENCY_SYMBOL, editEntry, entryDisplay, entryGhost, entryLead, formatMoney } from './money';
import type { Envelope, Id } from './types';

/** Drag distance, as a share of the sheet's height, past which a release closes the sheet. */
const DISMISS_SHARE = 0.25;
/** Downward speed in px/ms that closes the sheet on release even after a short drag. */
const FLICK_SPEED = 0.5;

export function SheetFrame({ title, children }: { title?: string; children: ReactNode }) {
  const nav = useNav();
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ startY: number; lastY: number; lastT: number; speed: number } | null>(null);
  const closing = useRef(false);

  const place = (dy: number, animate: boolean) => {
    const el = sheet.current;
    if (!el) return;
    el.style.transition = animate ? 'transform .18s ease-out' : 'none';
    el.style.transform = dy > 0 ? `translateY(${dy}px)` : '';
  };
  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (closing.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startY: e.clientY, lastY: e.clientY, lastT: e.timeStamp, speed: 0 };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dt = Math.max(1, e.timeStamp - d.lastT);
    d.speed = (e.clientY - d.lastY) / dt;
    d.lastY = e.clientY;
    d.lastT = e.timeStamp;
    place(Math.max(0, e.clientY - d.startY), false);
  };
  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const dy = Math.max(0, e.clientY - d.startY);
    const height = sheet.current?.offsetHeight ?? 1;
    if (dy > height * DISMISS_SHARE || (dy > 24 && d.speed > FLICK_SPEED)) {
      closing.current = true;
      place(height, true);
      setTimeout(() => nav.pop(), 180);
    } else place(0, true);
  };

  return (
    <>
      <div className="scrim" onClick={() => nav.pop()} />
      <div className="sheet" role="dialog" ref={sheet}>
        <div className="grabzone" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; place(0, true); }}>
          <div className="grab" />
          {title && <h2>{title}</h2>}
        </div>
        {children}
      </div>
    </>
  );
}

export function DialogView({ d }: { d: Dialog }) {
  const nav = useNav();
  return (
    <>
      <div className="scrim" onClick={() => nav.pop()} />
      <div className="dialog" role="alertdialog">
        <h3>{d.title}</h3>
        <p>{d.body}</p>
        <div className="acts">
          {d.cancel !== null && <button className="btn text" onClick={() => nav.pop()}>{d.cancel ?? 'Cancel'}</button>}
          <button className={`btn ${d.danger ? 'danger' : ''}`} onClick={() => void d.onConfirm()}>{d.confirm}</button>
        </div>
      </div>
    </>
  );
}

/**
 * A dollar field that shows the decimal point as you type (see parseEntry): typing 2234 shows 22.34,
 * and after a decimal point the cents not typed yet show as gray zeros. `value` is the text as
 * typed, which callers parse with parseEntry.
 */
export function MoneyInput({ value, onChange, style, ...rest }: { value: string; onChange: (typed: string) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const ref = useRef<HTMLInputElement>(null);
  const lead = entryLead(value);
  const shown = entryDisplay(value);
  const ghost = entryGhost(value);
  const gray = !!(lead || ghost);
  const end = lead.length + shown.length;
  const [layer, setLayer] = useState<CSSProperties>({});
  // The gray zeros are part of the field's text, drawn transparent, so they line up with what was
  // typed; the layer above repaints that text in two colors and must copy the field's box and font.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !gray) return;
    const cs = getComputedStyle(el);
    setLayer({
      fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, letterSpacing: cs.letterSpacing,
      paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, paddingTop: cs.paddingTop, paddingBottom: cs.paddingBottom,
      borderLeftWidth: cs.borderLeftWidth, borderRightWidth: cs.borderRightWidth, borderTopWidth: cs.borderTopWidth, borderBottomWidth: cs.borderBottomWidth,
      justifyContent: cs.textAlign === 'center' ? 'center' : cs.textAlign === 'right' || cs.textAlign === 'end' ? 'flex-end' : 'flex-start',
    });
    if (document.activeElement === el) el.setSelectionRange(end, end);
  }, [value]);
  // While gray zeros show, a resting caret stays at the end of the typed text, so a typed digit
  // always takes the first trailing zero's place, even after a tap on a gray zero.
  const clampCaret = () => {
    const el = ref.current;
    if (el && gray && el.selectionStart === el.selectionEnd && el.selectionStart !== end) el.setSelectionRange(end, end);
  };
  return (
    <div className="moneyfield">
      <input ref={ref} inputMode="decimal" {...rest} style={gray ? { ...style, color: 'transparent', caretColor: 'var(--text)' } : style}
        value={lead + shown + ghost} onSelect={clampCaret} onChange={(e) => onChange(editEntry(value, e.target.value))} />
      {gray && (
        <div className="moneyghost" style={layer} aria-hidden="true">
          <span className="z">{lead}</span><span>{shown}</span><span className="z">{ghost}</span>
        </div>
      )}
    </div>
  );
}

export function BigAmount({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <div className="bigamt">
      <span className="cur">{CURRENCY_SYMBOL}</span>
      <MoneyInput placeholder="0.00" value={value} autoFocus={autoFocus} onChange={onChange} />
    </div>
  );
}

/** Envelope picker grouped by budget tag. Shows each envelope's current balance. */
export function EnvelopeSelect({
  value, onChange, filter, className, placeholder = 'Choose envelope',
}: {
  value: Id; onChange: (id: Id) => void; filter?: (e: Envelope) => boolean; className?: string; placeholder?: string;
}) {
  const d = useData();
  const active = d.envelopes.filter((e) => !e.archived && (!filter || filter(e)));
  const label = (e: Envelope) => `${e.name} (${formatMoney(d.balance.get(e.id) ?? 0)})`;
  const income = active.filter((e) => e.type === 'income');
  return (
    <select className={className ?? 'inp'} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{placeholder}</option>
      {income.map((e) => <option key={e.id} value={e.id}>{label(e)}</option>)}
      {groupByBudgetTag(d, active).map((g) => (
        <optgroup key={g.tag.id} label={g.tag.name}>
          {g.items.map((e) => <option key={e.id} value={e.id}>{label(e)}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

export function count(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
