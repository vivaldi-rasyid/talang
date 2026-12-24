import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatMoney, splitPayment } from '../../../shared/money.ts';
import { api, useAction, useApi } from '../api.ts';
import { Logo } from '../shell.tsx';
import { Tanks } from '../tanks.tsx';
import { Problem, useTitle } from '../ui.tsx';

const TAX = 1000, WAGES = 4000, MOST = 550_000;
const share = (total: number) => {
  const taxCents = Math.round(total / 11);
  return splitPayment({ totalCents: total, taxCents, paidBeforeCents: 0, amountCents: total, wagesShareBp: WAGES });
};

export function Home() {
  useTitle('Know what’s really yours');
  const navigate = useNavigate();
  const queries = useQueryClient();
  const session = useApi<{ open: boolean }>('/session');
  const open = useAction(() => api('/demo', 'POST', {}), () => { queries.clear(); navigate('/app'); });
  const [amount, setAmount] = useState(0);
  // The one arranged moment on this page: a first payment runs into the tanks.
  useEffect(() => { const t = setTimeout(() => setAmount((a) => a || 330_000), 350); return () => clearTimeout(t); }, []);
  const split = share(amount);

  const button = <button className="btn" disabled={open.isPending} onClick={() => open.mutate()}>{open.isPending ? 'Setting up your copy' : 'Open the demo'}</button>;
  return (
    <>
      <header className="roof"><div className="page roof-in"><Logo /><nav className="wide-nav always" aria-label="Main"><Link to="/api-reference">API</Link>{session.data?.open && <Link to="/app">Back to your demo</Link>}</nav></div></header>
      <div className="tiles" aria-hidden="true" />
      <main>
        <section className="page hero">
          <div className="hero-words">
            <h1>Your customer paid. How much of it is yours?</h1>
            <p className="lede">Talang does the invoices and crew pay for small trade businesses. The moment money lands, it runs into three tanks: tax, wages, and what’s safe to spend.</p>
            <div className="acts">{button}<span className="soft">No account. You get your own copy with invented data.</span></div>
            <Problem error={open.error} />
          </div>
          <div className="hero-tanks">
            <Tanks big levels={split} full={MOST * 0.62} inflow={`${formatMoney(amount)} comes in`} />
            <label className="rain">Try another payment
              <input type="range" min={11_000} max={MOST} step={11_000} value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-valuetext={formatMoney(amount)} />
            </label>
            <p className="soft">With {TAX / 100}% sales tax inside the price and {WAGES / 100}% of the rest kept for wages. Both are settings.</p>
          </div>
        </section>

        <section className="page points">
          <h2>What you can try</h2>
          <dl>
            <div><dt>Get an invoice paid</dt><dd>Open the customer’s page, pay all or part of it with a pretend payment service, and watch the tanks fill.</dd></div>
            <div><dt>Pay the crew</dt><dd>Pay comes out of the wages tank. If the tank is short, nobody is half paid: Talang refuses and says how much is missing.</dd></div>
            <div><dt>Turn a message into an invoice</dt><dd>Paste what you’d text a customer. Talang suggests the lines, marks prices it isn’t sure about, and leaves the last word to you.</dd></div>
            <div><dt>Change who you are</dt><dd>The bookkeeper can prepare pay but not approve it. The crew see their own hours and payslips, and nobody else’s.</dd></div>
            <div><dt>Break something</dt><dd>Have the payment service send its notice twice, or lose it. The status page shows what happened and checks the books.</dd></div>
          </dl>
        </section>
      </main>
      <footer className="page foot"><p>A portfolio project. The business, the people and the money are invented, and nothing here is tax advice.</p><p><Link to="/api-reference">API reference</Link></p></footer>
    </>
  );
}
