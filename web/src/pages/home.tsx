import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatMoney, splitPayment } from '../../../shared/money.ts';
import { api, useAction, useApi } from '../api.ts';
import { TopBar } from '../shell.tsx';
import { Tanks } from '../tanks.tsx';
import { Money, Problem, useTitle } from '../ui.tsx';

const TAX = 1000, WAGES = 4000, MOST = 550_000;
const share = (total: number) => {
  const taxCents = Math.round(total / 11);
  return splitPayment({ totalCents: total, taxCents, paidBeforeCents: 0, amountCents: total, wagesShareBp: WAGES });
};
/** The invoice Talang makes from the message beside it. */
const lines = [['Labour', 3, 8500], ['Isolation valve', 2, 2450], ['New mixer tap', 1, 31_000]] as const;
const subtotal = lines.reduce((n, [, count, each]) => n + count * each, 0);

export function Home() {
  useTitle('Know what’s really yours');
  const navigate = useNavigate();
  const queries = useQueryClient();
  const session = useApi<{ open: boolean }>('/session');
  const open = useAction(() => api('/demo', 'POST', {}), () => { queries.clear(); navigate('/app'); });
  const [amount, setAmount] = useState(0);
  // The one arranged moment on this page: a first payment runs into the branches.
  useEffect(() => { const t = setTimeout(() => setAmount((a) => a || 330_000), 350); return () => clearTimeout(t); }, []);

  return (
    <>
      <TopBar><Link to="/api-reference">API</Link>{session.data?.open && <Link to="/app">Your demo</Link>}</TopBar>
      <main>
        <div className="page">
          <div className="feed hero">
            <h1><span>Your customer paid.</span> <span>How much of it is yours?</span></h1>
            <div>
              <p className="lede">Talang does the invoices and crew pay for small trade businesses. Every payment is split the moment it lands, so tax and wages are never mistaken for profit.</p>
              <div className="acts"><button className="btn" disabled={open.isPending} onClick={() => open.mutate()}>{open.isPending ? 'Setting up your copy' : 'Open the demo'}</button><span className="soft">No account needed. The business in it is invented.</span></div>
              <Problem error={open.error} />
            </div>
            <label className="rain"><span>A customer pays <output><Money cents={amount} /></output></span>
              <input type="range" min={11_000} max={MOST} step={11_000} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-valuetext={formatMoney(amount)} />
            </label>
          </div>
          <Tanks levels={share(amount)} full={share(MOST).free} />
          <p className="soft under">With {TAX / 100}% sales tax inside the price and {WAGES / 100}% of the rest kept for wages. You set both.</p>
        </div>

        <section className="page from-text">
          <div>
            <h2>Write the invoice the way you’d text it</h2>
            <blockquote>Hi Bellbird cafe, all done today. 3 hours labour at $85/hr, 2 x isolation valve $24.50 each and a new mixer tap for $310. Please pay within 7 days.</blockquote>
            <p className="soft">Talang picks out the lines and marks any price it isn’t sure of. Nothing is sent until you say so.</p>
          </div>
          <div className="sheet">
            <p className="sheet-to">Bellbird Cafe</p>
            <table className="bill">
              <thead><tr><th>Description</th><th className="r">Qty</th><th className="r">Amount</th></tr></thead>
              <tbody>{lines.map(([name, count, each]) => <tr key={name}><td>{name}</td><td className="r num">{count}</td><td className="r"><Money cents={count * each} /></td></tr>)}</tbody>
              <tfoot><tr><th colSpan={2}>Sales tax, {TAX / 100}%</th><td className="r"><Money cents={subtotal / 10} /></td></tr><tr className="total"><th colSpan={2}>Total</th><td className="r"><Money cents={subtotal * 1.1} /></td></tr></tfoot>
            </table>
          </div>
        </section>

        <section className="breaks">
          <div className="page">
            <h2>Go on, try to break it</h2>
            <dl>
              <div><dt>Pay the crew before the money is there</dt><dd>The wages tank is short by $747.51. Nothing was moved.</dd></div>
              <div><dt>Send the same payment twice</dt><dd>Arrived 2 times, counted once.</dd></div>
              <div><dt>Lose the notice that a customer paid</dt><dd>Talang asks the payment service itself, and books it.</dd></div>
              <div><dt>Approve pay as the bookkeeper</dt><dd>Only the owner can. The bookkeeper prepares it.</dd></div>
            </dl>
          </div>
        </section>
      </main>
      <footer className="page foot"><p>A portfolio project. The business, the people and the money are invented, and nothing here is tax advice.</p><p><Link to="/api-reference">API reference</Link></p></footer>
    </>
  );
}
