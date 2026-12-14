// Writes sample-backup.json: a backup file with made-up data from January 2025 through June 2026,
// for trying the app and its reports. Import it in Settings; the import replaces all data.
// A fixed seed makes every run write the same file.
import { writeFileSync } from 'node:fs';

const OUT = process.argv[2] ?? 'sample-backup.json';
const START = '2025-01-01';
const END = '2026-06-30';

let seed = 20250101;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const between = (lo, hi) => Math.round((lo + rand() * (hi - lo)) * 100);
const pick = (xs) => xs[Math.floor(rand() * xs.length)];

const accountTags = [
  { id: 'acct-checking', name: 'Checking', order: 1 },
  { id: 'acct-savings', name: 'Savings', order: 2 },
  { id: 'acct-brokerage', name: 'Brokerage', order: 3 },
];
const budgetTags = ['Housing', 'Food', 'Transportation', 'Utilities', 'Personal', 'Savings goals', 'Investments']
  .map((name, i) => ({ id: `tag-${i + 1}`, name, order: i + 1 }));
const tag = (name) => budgetTags.find((t) => t.name === name).id;

const envelopes = [];
const env = (name, tagName, acct = 'acct-checking', type = 'standard') => {
  const id = `env-${envelopes.length + 1}`;
  const order = envelopes.filter((e) => e.budgetTagId === (tagName && tag(tagName))).length + 1;
  envelopes.push({ id, name, type, budgetTagId: tagName ? tag(tagName) : null, accountTagId: acct, archived: false, order });
  return id;
};
const E = {
  income: env('Income', null, 'acct-checking', 'income'),
  rent: env('Rent', 'Housing'),
  renters: env("Renter's insurance", 'Housing'),
  groceries: env('Groceries', 'Food'),
  dining: env('Dining out', 'Food'),
  gas: env('Gas', 'Transportation'),
  carIns: env('Car insurance', 'Transportation'),
  carFix: env('Car maintenance', 'Transportation'),
  electric: env('Electric', 'Utilities'),
  internet: env('Internet', 'Utilities'),
  phone: env('Phone', 'Utilities'),
  clothing: env('Clothing', 'Personal'),
  fun: env('Entertainment', 'Personal'),
  gifts: env('Gifts', 'Personal'),
  emergency: env('Emergency fund', 'Savings goals', 'acct-savings'),
  vacation: env('Vacation', 'Savings goals', 'acct-savings'),
  roth: env('Roth IRA', 'Investments', 'acct-brokerage', 'investment'),
  brokerage: env('Index fund', 'Investments', 'acct-brokerage', 'investment'),
};

const transactions = [];
const tx = (kind, date, lines, payee, note) => {
  const id = `tx-${transactions.length + 1}`;
  transactions.push({ id, kind, date, payee, note, lines, envelopeIds: lines.map((l) => l.envelopeId), createdAt: `${date}T12:00:00.000Z` });
};
const expense = (date, envelopeId, amount, payee) => tx('expense', date, [{ envelopeId, amount: -amount }], payee);

const iso = (d) => d.toISOString().slice(0, 10);
const days = [];
for (let d = new Date(`${START}T00:00:00Z`); iso(d) <= END; d.setUTCDate(d.getUTCDate() + 1)) days.push(new Date(d));

// Monthly amounts moved from Income to each envelope on the first of the month, in cents.
const budget = (year) => ({
  [E.rent]: year === 2025 ? 165000 : 170000, [E.renters]: 1500, [E.groceries]: 56000, [E.dining]: 15000,
  [E.gas]: 16000, [E.carIns]: 12800, [E.carFix]: 5000, [E.electric]: 11000, [E.internet]: 6500, [E.phone]: 4500,
  [E.clothing]: 8000, [E.fun]: 10000, [E.gifts]: 6000, [E.emergency]: 60000, [E.vacation]: 15000,
  [E.roth]: 58000, [E.brokerage]: 50000,
});

// Opening balances are adjustments, so they do not count as 2025 income in the reports.
const value = { [E.roth]: 1250000, [E.brokerage]: 480000 };
tx('adjustment', START, [{ envelopeId: E.income, amount: 250000 }], undefined, 'Opening balance');
tx('adjustment', START, [{ envelopeId: E.roth, amount: value[E.roth] }], undefined, 'Opening balance');
tx('adjustment', START, [{ envelopeId: E.brokerage, amount: value[E.brokerage] }], undefined, 'Opening balance');

for (const d of days) {
  const date = iso(d);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const dom = d.getUTCDate();
  const dow = d.getUTCDay();
  const weekIndex = Math.floor((d - new Date(`${START}T00:00:00Z`)) / 86400000 / 7);

  if (dom === 1) {
    const b = budget(year);
    const total = Object.values(b).reduce((s, v) => s + v, 0);
    tx('transfer', date, [{ envelopeId: E.income, amount: -total }, ...Object.entries(b).map(([envelopeId, amount]) => ({ envelopeId, amount }))], undefined, 'Monthly budget');
    expense(date, E.rent, b[E.rent], 'Maple Court Apartments');
  }
  // Paycheck every other Friday, with a raise in 2026.
  if (dow === 5 && weekIndex % 2 === 0) tx('income', date, [{ envelopeId: E.income, amount: year === 2025 ? 245000 : 258000 }], 'Northwind Logistics');
  if (dom === 28) tx('income', date, [{ envelopeId: E.emergency, amount: between(8, 14) }], 'Ally Bank', 'Interest');
  if (dow === 6) expense(date, E.groceries, between(85, 150), pick(['Kroger', 'Trader Joe’s', 'Aldi']));
  if (dow === 3 && rand() < 0.4) expense(date, E.groceries, between(15, 40), 'Kroger');
  if ((dow === 5 || dow === 6) && rand() < 0.35) expense(date, E.dining, between(18, 65), pick(['Chipotle', 'Thai Basil', 'Corner Pizza', 'Blue Door Cafe']));
  if (dom % 9 === 0) expense(date, E.gas, between(38, 56), pick(['Shell', 'BP', 'Costco Gas']));
  if (dom === 5) expense(date, E.carIns, 12800, 'Geico');
  if (dom === 12) expense(date, E.internet, 6500, 'Spectrum');
  if (dom === 15) expense(date, E.phone, 4500, 'Mint Mobile');
  if (dom === 18) expense(date, E.renters, 1500, 'Lemonade');
  if (dom === 20) {
    const summer = month >= 6 && month <= 8;
    const winter = month === 12 || month <= 2;
    expense(date, E.electric, between(summer ? 120 : winter ? 95 : 60, summer ? 160 : winter ? 130 : 85), 'Duke Energy');
  }
  if ((month === 3 || month === 9) && dom === 14) expense(date, E.carFix, between(55, 90), 'Jiffy Lube');
  if (date === '2025-10-22') expense(date, E.carFix, 64000, 'Midas', 'Brakes and rotors');
  if (dom === 16 && rand() < 0.5) expense(date, E.clothing, between(30, 120), pick(['Target', 'Old Navy', 'REI']));
  if (dow === 0 && rand() < 0.3) expense(date, E.fun, between(12, 60), pick(['AMC Theatres', 'Steam', 'Bowlero', 'Spotify']));
  if (month === 12 && dom >= 5 && dom <= 20 && dom % 3 === 0) expense(date, E.gifts, between(25, 90), pick(['Amazon', 'Target', 'Etsy']));
  if ((date.endsWith('-03-10') || date.endsWith('-06-02') || date.endsWith('-09-18'))) expense(date, E.gifts, between(30, 70), 'Etsy', 'Birthday gift');
  if (date === '2025-07-11') {
    expense(date, E.vacation, 68000, 'Delta', 'Flights');
    expense('2025-07-14', E.vacation, 92000, 'Hilton', 'Hotel');
  }
  if (date === '2026-05-08') expense(date, E.vacation, 45000, 'Airbnb', 'Long weekend');
  // Month-end investment value updates: market moves around the contributions.
  const last = new Date(d); last.setUTCDate(dom + 1);
  if (last.getUTCDate() === 1) {
    for (const id of [E.roth, E.brokerage]) {
      value[id] += budget(year)[id];
      const move = Math.round(value[id] * (rand() * 0.07 - 0.025));
      value[id] += move;
      if (move !== 0) tx('revaluation', date, [{ envelopeId: id, amount: move }], undefined, 'Statement value');
    }
  }
}

const balance = new Map();
for (const t of transactions) for (const l of t.lines) balance.set(l.envelopeId, (balance.get(l.envelopeId) ?? 0) + l.amount);
for (const t of transactions) {
  if (t.payee === undefined) delete t.payee;
  if (t.note === undefined) delete t.note;
}

const backup = {
  formatVersion: 2,
  exportedAt: `${END}T23:59:00.000Z`,
  currency: 'USD',
  settings: { theme: 'system', envelopeLayout: 'tiles', lastBackupAt: `${END}T23:59:00.000Z` },
  accountTags,
  budgetTags,
  envelopes: envelopes.map((e) => ({ ...e, balance: balance.get(e.id) ?? 0 })),
  transactions,
};
writeFileSync(OUT, JSON.stringify(backup, null, 2) + '\n');
console.log(`Wrote ${OUT}: ${envelopes.length} envelopes, ${transactions.length} transactions, ${START} to ${END}.`);
