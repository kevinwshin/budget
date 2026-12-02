import { useState } from 'react';
import { groupByBudgetTag, useData } from '../data';
import { useNav } from '../nav';
import { addMonths, lastMonths, monthLabel, monthOf, monthShort, today } from '../dates';
import { balancesAtMonthEnd, kindTotal, monthFlows } from '../ledger';
import { formatMoney } from '../money';
import { HBars, Line, Mosaic } from '../components/charts';
import { count } from '../ui';
import type { Envelope, Id } from '../types';

type Report = 'month' | 'spending' | 'ivs' | 'share' | 'inv' | 'accounts';
const REPORTS: [Report, string][] = [
  ['month', 'Month'], ['spending', 'Spending'],['ivs', 'Income vs spending'], ['share', 'Share of income'], ['inv', 'Investments'], ['accounts', 'Accounts'],
];

export function ReportsScreen() {
  const d = useData();
  const nav = useNav();
  const [report, setReport] = useState<Report>('month');
  const [acct, setAcct] = useState<Id | 'all'>('all');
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
  } else if (report === 'spending') {
    const byTag = new Map<string, number>();
    for (const t of d.txs) {
      if (t.kind !== 'expense' || !t.date.startsWith(nav.month)) continue;
      for (const l of t.lines) {
        const e = d.env(l.envelopeId);
        if (!inAcct(e)) continue;
        const name = d.budgetTag(e!.budgetTagId)?.name ?? 'Other';
        byTag.set(name, (byTag.get(name) ?? 0) - l.amount);
      }
    }
    body = <div className="card"><b>Spending by budget tag</b><HBars rows={[...byTag].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).map(([label, v]) => ({ label, values: [v] }))} colors={['var(--chart-1)']} /></div>;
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
      <div className="card"><b>Income vs spending</b>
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
  } else if (report === 'share') {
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
    const share = (v: number) => (income > 0 ? `${((v / income) * 100).toFixed(1)}%` : '—');
    const groups = groupByBudgetTag(d, d.envelopes.filter((e) => (spent.get(e.id) ?? 0) !== 0));
    const totalSpent = groups.reduce((s, g) => s + g.items.reduce((t, e) => t + (spent.get(e.id) ?? 0), 0), 0);
    const line = (key: string, label: string, v: number, strong = false) => (
      <div className="row table-row" key={key} style={strong ? { fontWeight: 600 } : undefined}>
        <div className="main name sub" style={{ color: 'var(--text)', fontSize: 13 }}>{label}</div>
        <span className={`c wide num ${v < 0 ? 'neg' : ''}`}>{formatMoney(v)}</span>
        <span className="c num">{share(v)}</span>
      </div>
    );
    body = (
      <>
        {groups.length > 0 && income > 0 && (
          <div className="card">
            <b>Where {year}'s income went</b>
            <Mosaic
              groups={groups.map((g) => ({ id: g.tag.id, name: g.tag.name, items: g.items.map((e) => ({ id: e.id, name: e.name, value: spent.get(e.id) ?? 0 })) }))}
              rest={{ name: 'Not spent', value: income - totalSpent }} total={income}
            />
            <div className="note">Band height is a budget tag's share of income; each block's width is its envelope's part of that tag.</div>
          </div>
        )}
        <div className="rows" style={{ marginBottom: 12 }}>
          {line('income', 'Income', income, true)}
        </div>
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
            {line('total', 'Total spent', totalSpent, true)}
            {line('left', 'Not spent', income - totalSpent, true)}
          </div>
        )}
        <div className="note" style={{ marginTop: 10 }}>Spent counts expenses only. Transfers between envelopes and value updates are not spending. Share is spent divided by income in {year}.</div>
      </>
    );
  } else if (report === 'inv') {
    const inv = groupByBudgetTag(d, pool.filter((e) => e.type === 'investment')).flatMap((g) => g.items);
    body = inv.length ? inv.map((e) => (
      <div className="card" key={e.id}><b>{e.name}</b>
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
        <div className="chips wrap">
          {REPORTS.map(([k, l]) => <button key={k} className={`chip ${report === k ? 'on' : ''}`} onClick={() => setReport(k)}>{l}</button>)}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
          <button className="iconbtn" aria-label={report === 'share' ? 'Previous year' : 'Previous month'} onClick={() => nav.setMonth(addMonths(nav.month, report === 'share' ? -12 : -1))}>‹</button>
          <div style={{ flex: 1, textAlign: 'center', fontWeight: 600 }}>
            {report === 'share' ? (year === monthOf(today()).slice(0, 4) ? `${year} to date` : year)
              : report === 'ivs' || report === 'inv' ? `6 months to ${monthLabel(nav.month)}` : monthLabel(nav.month)}
          </div>
          <button className="iconbtn" aria-label={report === 'share' ? 'Next year' : 'Next month'} onClick={() => nav.setMonth(addMonths(nav.month, report === 'share' ? 12 : 1))}>›</button>
        </div>
        {body}
      </div>
    </>
  );
}
