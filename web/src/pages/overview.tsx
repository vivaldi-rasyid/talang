import { useState } from 'react';
import { Link } from 'react-router';
import { can } from '../../../shared/roles.ts';
import { formatMoney, parseMoney } from '../../../shared/money.ts';
import { api, useAction, useApi, useMe, type Overview as Data } from '../api.ts';
import { Tanks } from '../tanks.tsx';
import { day, did, Dialog, Field, Loading, Money, Problem, useTitle, when } from '../ui.tsx';

export default function Overview() {
  useTitle('Overview');
  const query = useApi<Data>('/overview');
  const me = useMe().data!;
  const [moving, setMoving] = useState(false);
  const [guide, setGuide] = useState(() => localStorage.getItem('talang-guide') !== 'closed');
  if (!query.data) return <Loading query={query} />;
  const { tanks, taxDueCents, wagesDueCents, wagesShortCents: short, taxShortCents, safeCents, receivableCents, last30, openInvoices, activity } = query.data;
  const late = openInvoices.filter((i) => i.overdue);
  const biggestLate = late.toSorted((a, b) => b.remainingCents - a.remainingCents)[0] ?? openInvoices[0];
  const mayMove = can(me.role, 'money.move');

  return (
    <>
      <div className="feed">
        <div className="head">
          <h1><Money cents={safeCents} /> is safe to spend</h1>
          {mayMove && <button className="btn quiet" onClick={() => setMoving(true)}>Move money</button>}
        </div>
        <p className="lede"><Money cents={last30.paidCents} /> came in over 30 days. {short + taxShortCents === 0 && 'Tax and wages are already set aside. '}{receivableCents > 0 && <>Customers still owe you <Money cents={receivableCents} />.</>}</p>
      </div>
      <Tanks levels={{ tax: tanks.tax, wages: tanks.wages, free: tanks.free }} marks={{ tax: taxDueCents, wages: wagesDueCents }} />
      {short > 0 && <p className="notice">The crew has earned <Money cents={short} /> more than the wages tank holds, so that much of yours isn’t safe to spend yet. The tank fills when a customer pays{mayMove ? ', or you can move money into it.' : '.'} <Link to="/app/pay">See crew pay</Link></p>}
      {taxShortCents > 0 && <p className="notice">The tax tank is <Money cents={taxShortCents} /> short of the tax you’ve collected.</p>}
      {tanks.held > 0 && <p className="notice"><Money cents={tanks.held} /> came in that no invoice was waiting for. It’s held apart to give back.</p>}

      {guide && (
        <section className="guide">
          <h2>Four things to try</h2>
          <ol>
            <li>{biggestLate ? <><a href={`/pay/${biggestLate.payToken}`} target="_blank" rel="noreferrer">Pay the invoice for {biggestLate.customer}</a>, as if you were them.</> : 'Send an invoice and pay it as the customer.'}</li>
            <li>Come back here and see where the money went.</li>
            <li><Link to="/app/pay">Pay the crew</Link> from the wages tank.</li>
            <li>Switch “View as” to someone on the crew and see what they can’t.</li>
          </ol>
          <button className="link" onClick={() => { localStorage.setItem('talang-guide', 'closed'); setGuide(false); }}>Hide this</button>
        </section>
      )}

      <div className="two">
        <section>
          <h2>Waiting to be paid</h2>
          {openInvoices.length ? (
            <ul className="rows">{openInvoices.map((i) => (
              <li key={i._id}><Link to={`/app/invoices/${i._id}`}><span className="main">{i.customer}<small>{i.number}</small></span><span className={i.overdue ? 'bad' : 'soft'}>{i.overdue ? 'Was due' : 'Due'} {day(i.dueOn)}</span><Money cents={i.remainingCents} /></Link></li>
            ))}</ul>
          ) : <p className="empty">Every invoice is paid. <Link to="/app/invoices/new">Write the next one</Link></p>}
        </section>
        <section>
          <h2>Lately</h2>
          <ul className="log">{activity.map((a) => <li key={a._id}><span><b>{a.who}</b> {did(a.text)}</span><time dateTime={a.at}>{when(a.at)}</time></li>)}</ul>
        </section>
      </div>
      {moving && <MoveDialog tanks={tanks} short={short} onClose={() => setMoving(false)} />}
    </>
  );
}

const names = { tank_free: 'Yours', tank_wages: 'Wages', tank_tax: 'Tax' } as const;
type Tank = keyof typeof names;

function MoveDialog({ tanks, short, onClose }: { tanks: Data['tanks']; short: number; onClose: () => void }) {
  const [from, setFrom] = useState<Tank>('tank_free');
  const [to, setTo] = useState<Tank>('tank_wages');
  const [text, setText] = useState(short > 0 ? (short / 100).toFixed(2) : '');
  // One key per opened dialog: pressing the button again after a lost answer can't move the money twice.
  const [key] = useState(() => crypto.randomUUID());
  const amountCents = parseMoney(text);
  const move = useAction(() => api('/moves', 'POST', { key, from, to, amountCents }), onClose);
  const have = { tank_free: tanks.free, tank_wages: tanks.wages, tank_tax: tanks.tax };
  const pick = (value: Tank, set: (t: Tank) => void) => (id: string) => (
    <select id={id} value={value} onChange={(e) => set(e.target.value as Tank)}>{(Object.keys(names) as Tank[]).map((t) => <option key={t} value={t}>{names[t]}, holds {formatMoney(have[t])}</option>)}</select>
  );
  return (
    <Dialog title="Move money" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); move.mutate(); }}>
        <Field label="From">{pick(from, setFrom)}</Field>
        <Field label="To" error={from === to ? 'Choose a different tank.' : undefined}>{pick(to, setTo)}</Field>
        <Field label="Amount" error={text && amountCents === null ? 'Write an amount like 120.50.' : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />}</Field>
        <Problem error={move.error} />
        <div className="acts"><button className="btn" disabled={!amountCents || from === to || move.isPending}>Move money</button><button type="button" className="btn quiet" onClick={onClose}>Cancel</button></div>
      </form>
    </Dialog>
  );
}
