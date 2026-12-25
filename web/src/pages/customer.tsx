import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { leastPayment } from '../../../shared/money.ts';
import { api, useAction, useApi, type PublicInvoice } from '../api.ts';
import { CurrencyOf, day, LangSwitch, useLang, useMoney, useWords } from '../lang.tsx';
import { Field, Loading, Problem, Tag, useTitle } from '../ui.tsx';
import { InvoiceTable } from './invoice.tsx';

/** Seconds to wait for the payment service's notice before asking it directly. */
const PATIENCE = 4;

export default function Customer() {
  const w = useWords().customer;
  const { token } = useParams();
  const session = useApi<{ open: boolean }>('/session');
  const query = useApi<PublicInvoice>(`/public/invoices/${token}`);
  const returned = useReturn(token!, () => query.refetch());
  useTitle(query.data ? w.title(query.data.number!) : w.titleNone);
  if (query.error?.status === 404) return <main className="page lone"><h1>{w.missing}</h1><p>{w.missingText}</p></main>;
  if (!query.data) return <main className="page lone"><Loading query={query} /></main>;
  return (
    <CurrencyOf value={query.data.currency}>
      <div className="demo-bar"><div className="page">
        <p>{session.data?.open && <>{w.strip} <Link to="/app">{w.stripBack}</Link></>}</p>
        <LangSwitch />
      </div></div>
      <Invoice i={query.data} token={token!} returned={returned} />
    </CurrencyOf>
  );
}

function Invoice({ i, token, returned }: { i: PublicInvoice; token: string; returned: Return }) {
  const w = useWords().customer;
  const { money } = useMoney();
  const payable = i.status === 'sent' || i.status === 'part_paid';
  return (
    <main className="page customer">
      <p className="from">{i.business}</p>
      <div className="head"><h1>{i.status === 'paid' ? w.paid : i.status === 'void' ? w.void : w.toPay(money(i.remainingCents))}</h1>{i.status !== 'void' && <Tag status={i.status} overdueDays={i.overdueDays} />}</div>
      <p className="lede">{w.about(i.number!, i.customer)}, {payable ? w.due(day(i.dueOn)) : w.sent(day(i.issuedOn))}.</p>
      <Returned {...returned} />
      {i.status === 'void' && <p>{w.nothing}</p>}
      {/* While a payment is being confirmed there is no button that could start a second one. */}
      {payable && returned.state !== 'waiting' && returned.state !== 'slow' && <PayForm key={i.remainingCents} token={token} remaining={i.remainingCents} />}
      <div className="sheet"><InvoiceTable {...i} />{i.note && <p className="bill-note">{i.note}</p>}</div>
      <p className="soft">{w.made} {w.by} <a href="https://www.linkedin.com/in/mvivaldirasyid/">vivaldi-rasyid</a>. {w.fine}</p>
    </main>
  );
}

function PayForm({ token, remaining }: { token: string; remaining: number }) {
  const words = useWords();
  const w = words.customer;
  const lang = useLang();
  const { currency, money, read, plain, example } = useMoney();
  const [part, setPart] = useState(false);
  const [text, setText] = useState(plain(Math.round(remaining / 2)));
  const typed = read(text);
  const amountCents = part ? typed : remaining;
  const least = Math.min(leastPayment[currency], remaining);
  const wrong = part && (typed === null ? words.badAmount(example) : typed > remaining ? w.only(money(remaining)) : typed < least ? w.least(money(least)) : undefined);
  const pay = useAction(() => api<{ url: string }>(`/public/invoices/${token}/checkouts`, 'POST', { amountCents }), ({ url }) => location.assign(`${url}?lang=${lang}`));
  return (
    <form className="payform" onSubmit={(e) => { e.preventDefault(); pay.mutate(); }}>
      <fieldset><legend className="sr">{w.how}</legend>
        <label className="tick"><input type="radio" name="how" checked={!part} onChange={() => setPart(false)} /><span>{w.all(money(remaining))}</span></label>
        <label className="tick"><input type="radio" name="how" checked={part} onChange={() => setPart(true)} /><span>{w.part}</span></label>
      </fieldset>
      {part && <Field label={w.amount} error={wrong || undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />}</Field>}
      <Problem error={pay.error} />
      <button className="btn" disabled={Boolean(wrong) || pay.isPending || pay.isSuccess}>{pay.isPending || pay.isSuccess ? w.opening : w.pay(money(amountCents ?? 0))}</button>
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
  const w = useWords().customer;
  const { money } = useMoney();
  const button = <button className="link" onClick={close}>{w.close}</button>;
  if (state === 'none') return null;
  if (state === 'closed') return <div className="problem" role="alert"><p>{w.failed}</p>{button}</div>;
  if (state === 'paid') return <div className="good" role="status"><p>{w.received(money(amount))}</p>{button}</div>;
  return <div className="notice" role="status"><p>{state === 'waiting' ? w.confirming : w.slow}</p></div>;
}
