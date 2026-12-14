import { useState } from 'react';
import { groupByBudgetTag, useData } from '../data';
import { useNav } from '../nav';
import { addMonths, lastMonths, monthLabel, monthOf, monthShort, today } from '../dates';
import { balancesAtMonthEnd, kindTotal, monthFlows } from '../ledger';
import { formatMoney } from '../money';
import { Line, Mosaic } from '../components/charts';
import { count } from '../ui';
import type { Envelope, Id } from '../types';

type Report = 'month' | 'spending' | 'ivs' | 'share' | 'inv' | 'accounts';
/** Two rows of report buttons, so each row keeps its reports together at any width. */
const REPORT_ROWS: [Report, string][][] = [
  [['month', 'Envelope activity'], ['spending', 'Expenses'], ['share', 'Income']],
  [['accounts', 'Accounts'], ['ivs', 'Income vs spending'], ['inv', 'Investments']],
];
/** Reports that cover a calendar year instead of a month. */
const YEARLY: Report[] = ['spending', 'share'];

// The screen unmounts when you switch tabs; these keep its choices until the app closes, like the month.
let lastReport: Report = 'month';
let lastAcct: Id | 'all' = 'all';

export function ReportsScreen() {
  const d = useData();
  const nav = useNav();
  const [report, setReportState] = useState<Report>(lastReport);
  const [chosenAcct, setAcctState] = useState<Id | 'all'>(lastAcct);
  const setReport = (r: Report) => { lastReport = r; setReportState(r); };
  const setAcct = (a: Id | 'all') => { lastAcct = a; setAcctState(a); };
  // A remembered account tag that was deleted since falls back to all accounts.
  const acct = chosenAcct === 'all' || d.accountTags.some((a) => a.id === chosenAcct) ? chosenAcct : 'all';
  const yearly = YEARLY.includes(report);
  const inAcct = (e: Envelope | undefined) => !!e && (acct === 'all' || e.accountTagId === acct);
  const [excluded, setExcluded] = useState<Set<Id>>(() => new Set());
  const include = (id: Id) => inAcct(d.env(id)) && !excluded.has(id);
  const months = lastMonths(nav.month, 6);
  const year = nav.month.slice(0, 4);
  const pool = d.envelopes.filter((e) => inAcct(e) && e.type !== 'income');

  let body;
  if (report === 'month') {
    const flows = monthFlows(d.txs, nav.month);
    const bal = balancesAtMonthEnd(d.txs, nav.month);
    const shown = [...d.envelopes.filter((e) => e.type === 'income' && inAcct(e)), ...groupByBudgetTag(d, pool).flatMap((g) => g.items)]
      .filter((e) => !e.archived || flows.has(e.id));
    body = (
      <>
        <div className="rows">
          <div className="row table-head table-row"><div className="main">Envelope</div><span className="c">In</span><span className="c">Out</span><span className="c wide">Balance</span></div>
          {shown.map((e) => {
            const f = flows.get(e.id) ?? { in: 0, out: 0 };
            const b = bal.get(e.id) ?? 0;
            return (
              <div className="row table-row" key={e.id}>
                <div className="main name sub" style={{ color: 'var(--text)', fontSize: 13 }}>{e.name}</div>
                <span className="c num">{formatMoney(f.in)}</span>
                <span className="c num">{formatMoney(f.out)}</span>
                <span className={`c wide num ${b < 0 ? 'neg' : ''}`}>{formatMoney(b)}</span>
              </div>
            );
          })}
        </div>
        <div className="note" style={{ marginTop: 10 }}>In: transfers in, income, value increases. Out: expenses, transfers out, value decreases.</div>
      </>
    );
  } else if (report === 'ivs') {
    const inc = months.map((m) => kindTotal(d.txs, m, 'income', include));
    const spend = months.map((m) => -kindTotal(d.txs, m, 'expense', include) || 0);
    // Only envelopes with income or spending in the window can change the chart.
    const used = new Set<Id>();
    for (const t of d.txs) {
      if ((t.kind === 'income' || t.kind === 'expense') && months.some((m) => t.date.startsWith(m))) for (const l of t.lines) used.add(l.envelopeId);
    }
    const candidates = d.envelopes.filter((e) => used.has(e.id) && inAcct(e));
    const groups = [
      { gid: 'income', name: 'Income', items: candidates.filter((e) => e.type === 'income') },
      ...groupByBudgetTag(d, candidates.filter((e) => e.type !== 'income')).map((grp) => ({ gid: grp.tag.id, name: grp.tag.name, items: grp.items })),
    ].filter((grp) => grp.items.length);
    const toggle = (ids: Id[], on: boolean) => {
      const next = new Set(excluded);
      for (const id of ids) if (on) next.delete(id); else next.add(id);
      setExcluded(next);
    };
    body = (
      <div className="card"><b>Income and spending each month</b>
        <Line labels={months.map(monthShort)} height={200} series={[
          { name: 'Income', values: inc, color: 'var(--chart-1)' },
          { name: 'Spending', values: spend, color: 'var(--chart-2)', dashed: true },
        ]} />
        <div className="legend"><span><i className="ln" style={{ borderColor: 'var(--chart-1)' }} />Income</span><span><i className="ln dashed" style={{ borderColor: 'var(--chart-2)' }} />Spending</span></div>
        <div className="picker">
          <div className="note">{candidates.filter((e) => !excluded.has(e.id)).length} of {candidates.length} envelopes included</div>
          {groups.map((grp) => {
            const onCount = grp.items.filter((e) => !excluded.has(e.id)).length;
            const allOn = onCount === grp.items.length;
            const state = allOn ? 'All' : onCount === 0 ? 'None' : `${onCount} of ${grp.items.length}`;
            return (
              <div key={grp.gid} className="pickgroup">
                <div className="ghead">
                  <span>{grp.name}</span>
                  <button className="btn text" aria-label={`${grp.name}: ${state} included. ${allOn ? 'Exclude' : 'Include'} all`} onClick={() => toggle(grp.items.map((e) => e.id), !allOn)}>{state}</button>
                </div>
                <div className="chips wrap">
                  {grp.items.map((e) => {
                    const on = !excluded.has(e.id);
                    return <button key={e.id} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => toggle([e.id], !on)}>{e.name}</button>;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  } else if (report === 'share' || report === 'spending') {
    // Income and Expenses break down the same year of expenses; only the whole they are a share of differs.
    let income = 0;
    const spent = new Map<Id, number>();
    for (const t of d.txs) {
      if (!t.date.startsWith(year) || (t.kind !== 'income' && t.kind !== 'expense')) continue;
      for (const l of t.lines) {
        if (!inAcct(d.env(l.envelopeId))) continue;
        if (t.kind === 'income') income += l.amount;
        else spent.set(l.envelopeId, (spent.get(l.envelopeId) ?? 0) - l.amount);
      }
    }
    const groups = groupByBudgetTag(d, d.envelopes.filter((e) => (spent.get(e.id) ?? 0) !== 0));
    const totalSpent = groups.reduce((s, g) => s + g.items.reduce((t, e) => t + (spent.get(e.id) ?? 0), 0), 0);
    const ofIncome = report === 'share';
    const whole = ofIncome ? income : totalSpent;
    const share = (v: number) => (whole > 0 ? `${((v / whole) * 100).toFixed(1)}%` : '—');
    const line = (key: string, label: string, v: number, strong = false) => (
      <div className="row table-row" key={key} style={strong ? { fontWeight: 600 } : undefined}>
        <div className="main name sub" style={{ color: 'var(--text)', fontSize: 13 }}>{label}</div>
        <span className={`c wide num ${v < 0 ? 'neg' : ''}`}>{formatMoney(v)}</span>
        <span className="c num">{share(v)}</span>
      </div>
    );
    body = (
      <>
        {groups.length > 0 && whole > 0 && (
          <div className="card">
            <b>{ofIncome ? `How ${year}'s income was spent, by budget tag and envelope` : `${year} expenses by budget tag and envelope`}</b>
            <Mosaic
              groups={groups.map((g) => ({ id: g.tag.id, name: g.tag.name, items: g.items.map((e) => ({ id: e.id, name: e.name, value: spent.get(e.id) ?? 0 })) }))}
              rest={ofIncome ? { name: 'Not spent', value: income - totalSpent } : undefined} total={whole} of={ofIncome ? 'income' : 'expenses'}
            />
            <div className="note">Each band is a budget tag, and its height is the tag's share of {ofIncome ? 'income' : 'expenses'}. Each block's width is its envelope's part of that tag. Tap a block to see its tag.</div>
          </div>
        )}
        {ofIncome && (
          <div className="rows" style={{ marginBottom: 12 }}>
            {line('income', 'Income', income, true)}
          </div>
        )}
        {groups.length === 0 && <div className="empty">No spending in {year}.</div>}
        {groups.map((g) => {
          const sub = g.items.reduce((t, e) => t + (spent.get(e.id) ?? 0), 0);
          return (
            <div className="group" key={g.tag.id}>
              <div className="ghead"><span>{g.tag.name}</span><span>{share(sub)}</span></div>
              <div className="rows">{g.items.map((e) => line(e.id, e.name, spent.get(e.id) ?? 0))}</div>
            </div>
          );
        })}
        {groups.length > 0 && (
          <div className="rows" style={{ marginTop: 12 }}>
            {line('total', ofIncome ? 'Total spent' : 'Total expenses', totalSpent, true)}
            {ofIncome && line('left', 'Not spent', income - totalSpent, true)}
          </div>
        )}
        <div className="note" style={{ marginTop: 10 }}>
          {ofIncome ? 'Spent counts expenses only.' : 'Only expenses count.'} Transfers between envelopes and value updates are not spending. Share is {ofIncome ? 'spent divided by income' : 'each amount divided by total expenses'} in {year}.
        </div>
      </>
    );
  } else if (report === 'inv') {
    const inv = groupByBudgetTag(d, pool.filter((e) => e.type === 'investment')).flatMap((g) => g.items);
    body = inv.length ? inv.map((e) => (
      <div className="card" key={e.id}><b>{e.name} value at the end of each month</b>
        <Line labels={months.map(monthShort)} height={200} series={[{ values: months.map((m) => balancesAtMonthEnd(d.txs, m).get(e.id) ?? 0), color: 'var(--chart-1)' }]} />
      </div>
    )) : <div className="empty">No investment envelopes.</div>;
  } else {
    const bal = balancesAtMonthEnd(d.txs, nav.month);
    const accts = d.accountTags.filter((a) => acct === 'all' || a.id === acct);
    body = (
      <>
        <div className="note">An account balance is the sum of the envelopes tagged with it. Compare it with your bank.</div>
        <div className="rows">
          {accts.map((a) => {
            const es = d.envelopes.filter((e) => e.accountTagId === a.id);
            const total = es.reduce((s, e) => s + (bal.get(e.id) ?? 0), 0);
            return (
              <div className="row" key={a.id}>
                <div className="main"><div className="name">{a.name}</div><div className="sub">{count(es.filter((e) => !e.archived).length, 'envelope')}</div></div>
                <span className={`bal ${total < 0 ? 'neg' : ''}`}>{formatMoney(total)}</span>
              </div>
            );
          })}
        </div>
      </>
    );
  }

  return (
    <>
      <div className="appbar">
        <h1>Reports</h1>
        <select className="inp" style={{ width: 'auto', padding: '6px 8px' }} value={acct} onChange={(e) => setAcct(e.target.value)} aria-label="Account tag">
          <option value="all">All accounts</option>
          {d.accountTags.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>
      <div className="content">
        {REPORT_ROWS.map((row, i) => (
          <div className="reportrow" key={i} style={i === REPORT_ROWS.length - 1 ? { marginBottom: 12 } : undefined}>
            {row.map(([k, l]) => <button key={k} className={`chip ${report === k ? 'on' : ''}`} onClick={() => setReport(k)}>{l}</button>)}
          </div>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
          <button className="iconbtn" aria-label={yearly ? 'Previous year' : 'Previous month'} onClick={() => nav.setMonth(addMonths(nav.month, yearly ? -12 : -1))}>‹</button>
          <div style={{ flex: 1, textAlign: 'center', fontWeight: 600 }}>
            {yearly ? (year === monthOf(today()).slice(0, 4) ? `${year} to date` : year)
              : report === 'ivs' || report === 'inv' ? `6 months to ${monthLabel(nav.month)}` : monthLabel(nav.month)}
          </div>
          <button className="iconbtn" aria-label={yearly ? 'Next year' : 'Next month'} onClick={() => nav.setMonth(addMonths(nav.month, yearly ? 12 : 1))}>›</button>
        </div>
        {body}
      </div>
    </>
  );
}
