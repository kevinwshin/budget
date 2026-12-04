import { CURRENCY, LOCALE } from './config';

const fmt = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: CURRENCY });

/** Decimal places of the currency, for example 2 for USD and 0 for JPY. */
export const DIGITS = fmt.resolvedOptions().maximumFractionDigits ?? 2;
const SCALE = 10 ** DIGITS;

export const CURRENCY_SYMBOL =
  fmt.formatToParts(0).find((p) => p.type === 'currency')?.value ?? CURRENCY;

export function formatMoney(minor: number): string {
  return fmt.format(minor / SCALE);
}

export function formatSigned(minor: number): string {
  return (minor > 0 ? '+' : '') + formatMoney(minor);
}

/** Parses typed text to minor units. Returns null for empty or invalid input. */
export function parseMoney(text: string): number | null {
  const t = text.replace(/[^0-9.-]/g, '');
  if (t === '' || t === '-' || t === '.') return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * SCALE);
}

/**
 * Parses an amount typed on the keypad. Without a decimal point the last DIGITS digits are the
 * minor units, so '2234' is 22.34; with one, the text is read as written, so '12.' is 12.00.
 */
export function parseEntry(text: string): number | null {
  if (text.includes('.')) return parseMoney(text);
  const t = text.replace(/[^0-9-]/g, '');
  if (t === '' || t === '-') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** What a dollar field shows for its typed text: digits alone get the decimal point, so '2234' shows 22.34. */
export function entryDisplay(typed: string): string {
  if (typed.includes('.') || !/\d/.test(typed)) return typed;
  const n = parseEntry(typed);
  return n === null ? typed : (n / SCALE).toFixed(DIGITS);
}

/**
 * The typed text after the user edits what the field shows. Adding or deleting one character at
 * the end edits the typed text; any other edit, such as a paste, replaces it with the new text.
 */
export function nextEntry(typed: string, edited: string): string {
  const shown = entryDisplay(typed);
  if (edited === shown.slice(0, -1)) return typed.slice(0, -1);
  if (edited.length === shown.length + 1 && edited.startsWith(shown)) {
    const ch = edited.slice(-1);
    const decimals = typed.split('.')[1];
    if (ch === '.') return typed.includes('.') ? typed : typed + '.';
    if (/\d/.test(ch)) return decimals !== undefined && decimals.length >= DIGITS ? typed : typed + ch;
    if (ch === '-' && typed === '') return '-';
    return typed;
  }
  return edited.replace(/[^0-9.-]/g, '');
}

/** The decimal places not typed yet after a decimal point, drawn as gray zeros: '8.' gives '00'. */
export function entryGhost(typed: string): string {
  const decimals = typed.split('.')[1];
  return decimals === undefined ? '' : '0'.repeat(Math.max(0, DIGITS - decimals.length));
}

/** A gray zero drawn before typed text that starts with a decimal point: '.12' shows as 0.12. */
export function entryLead(typed: string): string {
  return typed.startsWith('.') ? '0' : '';
}

/** The typed text after an edit to a dollar field whose text is entryLead, entryDisplay, then entryGhost. */
export function editEntry(typed: string, edited: string): string {
  const lead = entryLead(typed);
  const shown = entryDisplay(typed);
  const ghost = entryGhost(typed);
  // Only an exact keystroke at the caret, one character added after the shown text or its last
  // character deleted, with the gray parts unchanged, is typing. Anything else, such as a paste
  // over a selection, replaces the field and may end in zeros that are not the gray ones.
  const added = edited.length === lead.length + shown.length + 1 + ghost.length && edited.startsWith(lead + shown) && edited.endsWith(ghost);
  if (added) return nextEntry(typed, edited.slice(lead.length, edited.length - ghost.length));
  if (edited === lead + shown.slice(0, -1) + ghost) return nextEntry(typed, shown.slice(0, -1));
  return nextEntry(typed, edited);
}

export function toInput(minor: number): string {
  return minor === 0 ? '' : (minor / SCALE).toFixed(DIGITS);
}

export function moneyClass(minor: number): string {
  return minor < 0 ? 'neg' : minor > 0 ? 'pos' : '';
}
