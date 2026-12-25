import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { can } from '../../../shared/roles.ts';
import { api, useAction, useApi, useMe, type Overview as Data } from '../api.ts';
import { day, useMoney, useWords, when } from '../lang.tsx';
import { Tanks } from '../tanks.tsx';
import { Dialog, Field, Loading, Money, Problem, useTitle } from '../ui.tsx';

export default function Overview() {
  const w = useWords();
  const o = w.overview;
  useTitle(w.shell.nav.overview);
  const { money } = useMoney();
  const query = useApi<Data>('/overview');
  const me = useMe().data!;
  const [moving, setMoving] = useState(false);
  const [guide, setGuide] = useState(() => localStorage.getItem('talang-guide') !== 'closed');
  const showGuide = (show: boolean) => { localStorage.setItem('talang-guide', show ? 'open' : 'closed'); setGuide(show); };
  if (!query.data) return <Loading query={query} />;
  const { tanks, taxDueCents, wagesDueCents, wagesShortCents: short, taxShortCents, safeCents, receivableCents, last30, openInvoices, drafts, payRuns, unpaidCents, activity } = query.data;
  const late = openInvoices.filter((i) => i.overdue).toSorted((a, b) => b.remainingCents - a.remainingCents);
  const toPay = late[0] ?? openInvoices[0];
  const mayMove = can(me.role, 'money.move');
  const who = can(me.role, 'payroll.approve') ? 'owner' : 'other';

  const todo: { key: string; text: string; cents: number; action: string; to: string }[] = [
    ...(late[0] ? [{ key: 'late', text: o.todo.late(late.length), cents: late.reduce((n, i) => n + i.remainingCents, 0), action: o.todo.lateAction, to: `/app/invoices/${late[0]._id}` }] : []),
    ...payRuns.map((r) => (r.status === 'draft'
      ? { key: r._id, text: o.todo.runDraft(r.number), cents: r.grossCents, action: o.todo.runDraftAction[who], to: `/app/pay/${r._id}` }
      : { key: r._id, text: o.todo.runApproved(r.number), cents: r.grossCents, action: o.todo.runApprovedAction[who], to: `/app/pay/${r._id}` })),
    ...(unpaidCents ? [{ key: 'hours', text: o.todo.hours, cents: unpaidCents, action: o.todo.hoursAction, to: '/app/pay' }] : []),
    ...drafts.map((i) => ({ key: i._id, text: o.todo.draft(i.customer), cents: i.totalCents, action: o.todo.draftAction, to: `/app/invoices/${i._id}` })),
  ];

  return (
    <>
      <div className="feed">
        <div className="head">
          <h1>{o.safe(money(safeCents))}</h1>
          {mayMove && <button className="btn quiet" onClick={() => setMoving(true)}>{o.move}</button>}
        </div>
        <p className="lede">{o.lede(money(last30.paidCents), receivableCents > 0 ? money(receivableCents) : null)}</p>
      </div>
      <Tanks levels={{ tax: tanks.tax, wages: tanks.wages, free: tanks.free }} marks={{ tax: taxDueCents, wages: wagesDueCents }} />
      {short > 0 && <p className="notice">{o.wagesShort(money(short))}</p>}
      {taxShortCents > 0 && <p className="notice">{o.taxShort(money(taxShortCents))}</p>}
      {tanks.held > 0 && <p className="notice">{o.held(money(tanks.held))}</p>}

      {guide ? (
        <section className="guide">
          <h2>{o.guideTitle}</h2>
          <ol>
            <Step action={toPay ? <a className="btn" href={`/pay/${toPay.payToken}`} target="_blank" rel="noreferrer">{o.guide.payAction}</a> : <Link className="btn" to="/app/invoices/new">{o.waitingNew}</Link>}>{toPay ? o.guide.pay(toPay.customer) : o.guide.payNone}</Step>
            <Step>{o.guide.back}</Step>
            <Step action={<Link className="btn quiet" to="/app/pay">{o.guide.crewAction}</Link>}>{o.guide.crew}</Step>
            <Step>{o.guide.role}</Step>
          </ol>
          <button className="link" onClick={() => showGuide(false)}>{o.guide.hide}</button>
        </section>
      ) : <p className="reopen"><button className="link" onClick={() => showGuide(true)}>{o.guide.show}</button></p>}

      <section>
        <h2>{o.todoTitle}</h2>
        {todo.length ? <ul className="rows todo">{todo.map((t) => (
          <li key={t.key}><span className="main">{t.text}</span><Money cents={t.cents} /><Link className="btn quiet" to={t.to}>{t.action}</Link></li>
        ))}</ul> : <p className="empty">{o.todoNone}</p>}
      </section>

      <div className="two">
        <section>
          <h2>{o.waiting}</h2>
          {openInvoices.length ? (
            <ul className="rows">{openInvoices.map((i) => (
              <li key={i._id}><Link to={`/app/invoices/${i._id}`}><span className="main">{i.customer}<small>{i.number}</small></span><span className={i.overdue ? 'bad' : 'soft'}>{i.overdue ? o.wasDue(day(i.dueOn)) : o.due(day(i.dueOn))}</span><Money cents={i.remainingCents} /></Link></li>
            ))}</ul>
          ) : <p className="empty">{o.waitingNone} <Link to="/app/invoices/new">{o.waitingNew}</Link></p>}
        </section>
        <section>
          <h2>{o.lately}</h2>
          <Log activity={activity} />
        </section>
      </div>
      {moving && <MoveDialog tanks={tanks} short={short} onClose={() => setMoving(false)} />}
    </>
  );
}

const Step = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <li><span>{children}</span>{action}</li>;

/** Who did what, newest first. The number of an invoice never breaks over two lines. */
export function Log({ activity }: { activity: Data['activity'] }) {
  const w = useWords();
  const { money } = useMoney();
  return <ul className="log">{activity.map((a) => <li key={a._id}><span><b>{a.who}</b> {a.did && w.did(a.did, money)?.replace(/T-(?=\d)/g, 'T\u2011')}</span><time dateTime={a.at}>{when(a.at)}</time></li>)}</ul>;
}

const names = { tank_free: 'free', tank_wages: 'wages', tank_tax: 'tax' } as const;
type Tank = keyof typeof names;

function MoveDialog({ tanks, short, onClose }: { tanks: Data['tanks']; short: number; onClose: () => void }) {
  const w = useWords();
  const o = w.overview;
  const { money, read, plain, example } = useMoney();
  const [from, setFrom] = useState<Tank>('tank_free');
  const [to, setTo] = useState<Tank>('tank_wages');
  const [text, setText] = useState(short > 0 ? plain(short) : '');
  // One key per opened dialog: pressing the button again after a lost answer can't move the money twice.
  const [key] = useState(() => crypto.randomUUID());
  const amountCents = read(text);
  const move = useAction(() => api('/moves', 'POST', { key, from, to, amountCents }), onClose);
  const pick = (value: Tank, set: (t: Tank) => void) => (id: string) => (
    <select id={id} value={value} onChange={(e) => set(e.target.value as Tank)}>{(Object.keys(names) as Tank[]).map((t) => <option key={t} value={t}>{o.holds(w.tanks[names[t]].name, money(tanks[names[t]]))}</option>)}</select>
  );
  return (
    <Dialog title={o.move} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); move.mutate(); }}>
        <Field label={o.from}>{pick(from, setFrom)}</Field>
        <Field label={o.to} error={from === to ? o.sameTank : undefined}>{pick(to, setTo)}</Field>
        <Field label={o.amount} error={text && amountCents === null ? w.badAmount(example) : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} />}</Field>
        <Problem error={move.error} />
        <div className="acts"><button className="btn" disabled={!amountCents || from === to || move.isPending}>{o.move}</button><button type="button" className="btn quiet" onClick={onClose}>{w.cancel}</button></div>
      </form>
    </Dialog>
  );
}
