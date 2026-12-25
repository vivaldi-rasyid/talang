import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { invoiceTotals, parseHundredths, splitPayment, type Currency } from '../../../shared/money.ts';
import type { Role } from '../../../shared/roles.ts';
import { api, useAction, useApi, type Me, type Overview } from '../api.ts';
import { CurrencyOf, useLang, useMoney, useWords } from '../lang.tsx';
import { Footer, TopBar } from '../shell.tsx';
import { Tanks } from '../tanks.tsx';
import { Money, Problem, useTitle } from '../ui.tsx';

/** What the example starts with. Rupiah amounts are a thousand times the dollar ones, as in the demo. */
const examples: Record<Currency, { tax: string; most: number; step: number; start: number }> = {
  AUD: { tax: '10', most: 500_000, step: 10_000, start: 300_000 },
  IDR: { tax: '11', most: 5_000_000, step: 100_000, start: 3_000_000 },
};
const roles = ['owner', 'bookkeeper', 'crew', 'customer'] as const;
type Enter = (typeof roles)[number];

export function Home() {
  const w = useWords();
  const lang = useLang();
  useTitle(w.home.title);
  const currency: Currency = lang === 'id' ? 'IDR' : 'AUD';
  const navigate = useNavigate();
  const queries = useQueryClient();
  const session = useApi<{ open: boolean }>('/session');
  // Opening another role goes on in the demo that is already open, unless that one is in the other language.
  const enter = useAction(async (as: Enter) => {
    const role: Role = as === 'customer' ? 'owner' : as;
    const me = session.data?.open ? await api<Me>('/me').catch(() => null) : null;
    if (me?.business.currency === currency) await api('/me/view-as', 'POST', { memberId: me.members.find((m) => m.role === role)!._id });
    else await api('/demo', 'POST', { lang, role });
    if (as !== 'customer') return '/app';
    const { openInvoices } = await api<Overview>('/overview');
    return openInvoices[0] ? `/pay/${openInvoices[0].payToken}` : '/app/invoices';
  }, (to) => { queries.clear(); navigate(to); });

  return (
    <CurrencyOf value={currency}>
      <TopBar />
      <main>
        <div className="page">
          <div className="feed hero">
            <h1>{w.home.h1}</h1>
            <p className="lede">{w.home.lede}</p>
            <div className="acts">
              <button className="btn" disabled={enter.isPending} onClick={() => enter.mutate('owner')}>{enter.isPending ? w.home.opening : w.home.open}</button>
              {session.data?.open && <Link className="btn quiet" to="/app">{w.home.resume}</Link>}
              <span className="soft">{w.home.note}</span>
            </div>
            <Problem error={enter.error} />
          </div>
          <Example key={currency} />
        </div>

        <section className="page">
          <h2>{w.home.rolesTitle}</h2>
          <ul className="who">{roles.map((r) => (
            <li key={r}><b>{w.home.roles[r].name}</b><span>{w.home.roles[r].does}</span>
              <button className="btn quiet" disabled={enter.isPending} aria-label={w.home.enterAs(w.home.roles[r].name)} onClick={() => enter.mutate(r)}>{w.home.enter}</button></li>
          ))}</ul>
        </section>

        <div className="page two explain">
          <section>
            <h2>{w.home.stepsTitle}</h2>
            <ol className="steps">{w.home.steps.map(([who, does]) => <li key={who}><b>{who}</b> {does}</li>)}</ol>
          </section>
          <section>
            <h2>{w.home.taxTitle}</h2>
            {w.home.tax.map((p) => <p key={p}>{p}</p>)}
          </section>
        </div>
      </main>
      <Footer />
    </CurrencyOf>
  );
}

/** One payment and where it goes. The two percentages are the ones an owner sets in Settings. */
function Example() {
  const w = useWords();
  const { currency, money } = useMoney();
  const { tax: usual, most, step, start } = examples[currency];
  const [price, setPrice] = useState(0);
  const [tax, setTax] = useState(usual);
  const [wages, setWages] = useState('40');
  // The one arranged moment on this page: a first payment runs into the branches.
  useEffect(() => { const t = setTimeout(() => setPrice((a) => a || start), 350); return () => clearTimeout(t); }, [start]);
  const read = (text: string, limit: number) => { const n = parseHundredths(text); return n !== null && n <= limit ? n : null; };
  const taxBp = read(tax, 5000), wagesBp = read(wages, 10_000);
  const share = (unitCents: number, t: number, s: number) => {
    const totals = invoiceTotals([{ qty: 100, unitCents }], t);
    return { ...totals, split: splitPayment({ ...totals, paidBeforeCents: 0, amountCents: totals.totalCents, wagesShareBp: s }) };
  };
  const now = share(price, taxBp ?? 0, wagesBp ?? 0);
  return (
    <>
      <div className="feed example">
        <label className="rain"><span>{w.home.pays} <output><Money cents={now.totalCents} /></output></span>
          <input type="range" min={step} max={most} step={step} value={price} onChange={(e) => setPrice(Number(e.target.value))} aria-valuetext={money(now.totalCents)} />
        </label>
        <label>{w.home.taxInput}<input inputMode="decimal" value={tax} aria-invalid={taxBp === null} onChange={(e) => setTax(e.target.value)} />{taxBp === null && <small className="bad">{w.home.badPercent(50)}</small>}</label>
        <label>{w.home.wagesInput}<input inputMode="decimal" value={wages} aria-invalid={wagesBp === null} onChange={(e) => setWages(e.target.value)} />{wagesBp === null && <small className="bad">{w.home.badPercent(100)}</small>}</label>
      </div>
      <Tanks levels={now.split} full={share(most, 1000, 4000).split.free} />
    </>
  );
}
