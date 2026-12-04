import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editEntry, entryDisplay, entryGhost, entryLead, parseEntry, parseMoney } from '../src/money.ts';

test('typed amounts are stored as the cents the user meant', () => {
  const cases: [string, number | null][] = [
    ['12.34', 1234],
    ['$1,234.56', 123456],
    ['19.99', 1999], // 19.99 * 100 is 1998.999… in floating point
    ['0.29', 29], // 0.29 * 100 is 28.999… in floating point
    ['.5', 50],
    ['7', 700],
    ['', null],
    ['-', null],
    ['abc', null],
  ];
  for (const [text, cents] of cases) assert.equal(parseMoney(text), cents, JSON.stringify(text));
});

test('keypad amounts without a decimal point end in cents, and amounts with one are read as written', () => {
  const cases: [string, number | null][] = [
    ['2234', 2234],
    ['1200', 1200],
    ['1200.00', 120000],
    ['12.', 1200],
    ['-2234', -2234], // Adjust balance accepts a negative correct balance
    ['', null],
  ];
  for (const [text, cents] of cases) assert.equal(parseEntry(text), cents, JSON.stringify(text));
});

test('a dollar field shows the decimal point and gray zeros while typing and keeps the amount the keys mean', () => {
  // The field's text is the gray leading zero, the shown text, then the gray trailing zeros, and
  // the caret sits after the shown text: each key goes in there, and ⌫ deletes the character before it.
  const type = (keys: string) => {
    let typed = '';
    for (const k of keys) {
      const shown = entryDisplay(typed);
      typed = editEntry(typed, entryLead(typed) + (k === '⌫' ? shown.slice(0, -1) : shown + k) + entryGhost(typed));
    }
    return typed;
  };
  // [keys, gray before, shown, gray after, stored cents]
  const cases: [string, string, string, string, number | null][] = [
    ['2234', '', '22.34', '', 2234],
    ['1200', '', '12.00', '', 1200],
    ['1200.00', '', '1200.00', '', 120000],
    ['12.', '', '12.', '00', 1200],
    ['8.5', '', '8.5', '0', 850],
    ['8.⌫', '', '0.08', '', 8],
    ['2234⌫', '', '2.23', '', 223],
    ['12.345', '', '12.34', '', 1234],
    ['.', '0', '.', '00', null],
    ['.1', '0', '.1', '0', 10],
    ['.12', '0', '.12', '', 12],
    ['.⌫', '', '', '', null],
  ];
  for (const [keys, lead, shown, gray, cents] of cases) {
    const typed = type(keys);
    assert.equal(entryDisplay(typed), shown, keys);
    assert.equal(entryLead(typed), lead, keys);
    assert.equal(entryGhost(typed), gray, keys);
    assert.equal(parseEntry(typed), cents, keys);
  }
});

test('pasting an amount over gray zeros reads the pasted amount, not the amount without its last zeros', () => {
  // [typed before, pasted over the whole field, stored cents]. After '8.' the field holds 8.00 and
  // after '8.5' it holds 8.50, where the trailing zeros are gray.
  const cases: [string, string, number][] = [
    ['8.', '1200', 1200],
    ['8.5', '100', 100], // one character shorter than the field, as a keystroke would be
  ];
  for (const [typed, pasted, cents] of cases) assert.equal(parseEntry(editEntry(typed, pasted)), cents, `${typed} ← ${pasted}`);
});
