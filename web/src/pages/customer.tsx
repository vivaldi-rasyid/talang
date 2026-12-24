import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { formatMoney, parseMoney } from '../../../shared/money.ts';
import { api, useAction, useApi, type PublicInvoice } from '../api.ts';
import { day, Field, Loading, Money, Problem, Tag, useTitle } from '../ui.tsx';
import { InvoiceTable } from './invoice.tsx';

/** Seconds to wait for the payment service's notice before asking it directly. */
const PATIENCE = 4;

export default function Customer() {
  const { token } = useParams();
  const query = useApi<PublicInvoice>(`/public/invoices/${token}`);
  const returned = useReturn(token!, () => query.refetch());
  useTitle(query.data ? `Invoice ${query.data.number}` : 'Invoice');
  if (query.error?.status === 404) return <main className="page lone"><h1>This invoice isn’t here</h1><p>Check that you have the whole link, or ask the business to send it again.</p></main>;
  if (!query.data) return <main className="page lone"><Loading query={query} /></main>;
  const i = query.data;
  const payable = i.status === 'sent' || i.status === 'part_paid';
  return (
    <main className="page customer">
      <p className="from">{i.business}</p>
      <div className="head"><h1>{i.status === 'paid' ? 'Paid, thank you' : i.status === 'void' ? 'This invoice was cancelled' : <><Money cents={i.remainingCents} /> to pay</>}</h1>{i.status !== 'void' && <Tag status={i.status} overdueDays={i.overdueDays} />}</div>
      <p className="lede">Invoice {i.number} for {i.customer}, {payable ? `due ${day(i.dueOn)}` : `sent ${day(i.issuedOn)}`}.</p>
      <Returned {...returned} />
      {i.status === 'void' && <p>There’s nothing to pay.</p>}
      {/* While a payment is being confirmed there is no button that could start a second one. */}
      {payable && returned.state !== 'waiting' && returned.state !== 'slow' && <PayForm key={i.remainingCents} token={token!} remaining={i.remainingCents} />}
      <div className="sheet"><InvoiceTable {...i} />{i.note && <p className="bill-note">{i.note}</p>}</div>
      <p className="soft">Made with Talang, a portfolio project by <a href="https://www.linkedin.com/in/mvivaldirasyid/">Vivaldi Rasyid</a>. The business is invented and no real money moves.</p>
    </main>
  );
}

function PayForm({ token, remaining }: { token: string; remaining: number }) {
  const [part, setPart] = useState(false);
  const [text, setText] = useState((Math.round(remaining / 2) / 100).toFixed(2));
  const typed = parseMoney(text);
  const amountCents = part ? typed : remaining;
  const least = Math.min(100, remaining);
  const wrong = part && (typed === null ? 'Write an amount like 120.50.' : typed > remaining ? `Only ${formatMoney(remaining)} is left to pay.` : typed < least ? `The smallest payment is ${formatMoney(least)}.` : undefined);
  const pay = useAction(() => api<{ url: string }>(`/public/invoices/${token}/checkouts`, 'POST', { amountCents }), ({ url }) => location.assign(url));
  return (
    <form className="payform" onSubmit={(e) => { e.preventDefault(); pay.mutate(); }}>
      <fieldset><legend className="sr">How much to pay</legend>
        <label className="tick"><input type="radio" name="how" checked={!part} onChange={() => setPart(false)} /><span>All of it, <Money cents={remaining} /></span></label>
        <label className="tick"><input type="radio" name="how" checked={part} onChange={() => setPart(true)} /><span>Part of it</span></label>
      </fieldset>
      {part && <Field label="Amount" error={wrong || undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />}</Field>}
      <Problem error={pay.error} />
      <button className="btn" disabled={Boolean(wrong) || pay.isPending || pay.isSuccess}>{pay.isPending || pay.isSuccess ? 'Opening the payment page' : `Pay ${formatMoney(amountCents ?? 0)}`}</button>
    </form>
  );
}

type Return = { state: 'none' | 'waiting' | 'slow' | 'paid' | 'closed'; amount: number; close: () => void };

/** Follows a payment after the customer comes back from the payment page. Believes Talang's books, not the address bar. */
function useReturn(token: string, onSettled: () => void): Return {
  const [params, setParams] = useSearchParams();
  const checkout = params.get('checkout');
  const declined = params.get('result') === 'declined';
  const [state, setState] = useState<Return['state']>('waiting');
  const [amount, setAmount] = useState(0);
  useEffect(() => {
    if (!checkout || declined) return;
    let stop = false;
    setState('waiting');
    (async () => {
      for (let second = 0; second < 30 && !stop; second++) {
        const ask = second >= PATIENCE ? '?ask=1' : '';
        const seen = await api<{ status: 'open' | 'paid' | 'closed'; amountCents: number }>(`/public/invoices/${token}/checkouts/${encodeURIComponent(checkout)}${ask}`).catch(() => null);
        if (stop) return;
        if (seen && seen.status !== 'open') { setAmount(seen.amountCents); setState(seen.status); onSettled(); return; }
        await new Promise((r) => setTimeout(r, 1000));
      }
      if (!stop) setState('slow');
    })();
    return () => { stop = true; };
  }, [checkout, declined, token]);
  return { state: !checkout ? 'none' : declined ? 'closed' : state, amount, close: () => setParams({}, { replace: true }) };
}

function Returned({ state, amount, close }: Return) {
  const button = <button className="link" onClick={close}>Close</button>;
  if (state === 'none') return null;
  if (state === 'closed') return <div className="problem" role="alert"><p>The payment didn’t go through. Nothing was charged.</p>{button}</div>;
  if (state === 'paid') return <div className="good" role="status"><p><Money cents={amount} /> received.</p>{button}</div>;
  return <div className="notice" role="status"><p>{state === 'waiting' ? 'Confirming your payment.' : 'This is taking longer than usual. You don’t need to pay again: this page will show your payment once it’s confirmed.'}</p></div>;
}
