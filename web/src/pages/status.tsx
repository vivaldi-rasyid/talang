import { can } from '../../../shared/roles.ts';
import { api, useAction, useApi, useMe, type Status as Data } from '../api.ts';
import { Loading, Money, Problem, useTitle, when } from '../ui.tsx';

const kinds = { 'checkout.check': 'Check how a payment ended', 'reminders.scan': 'Look for late invoices', 'demo.cleanup': 'Clean up' };
const states = { waiting: 'Waiting', running: 'Running', done: 'Done', dead: 'Gave up' };
const outcomes = { recorded: 'Booked', already_recorded: 'Already booked', mismatch: 'Wrong amount, not booked', unknown_checkout: 'Unknown, not booked' };

export default function Status() {
  useTitle('Status');
  const query = useApi<Data>('/status', { refetchInterval: 5000 });
  const me = useMe().data!;
  const retry = useAction((id: string) => api(`/jobs/${id}/retry`, 'POST', {}));
  if (!query.data) return <Loading query={query} />;
  const { database, payments, books, jobs, notices, aiReader } = query.data;
  const allGood = database.ok && payments.ok && books.ok && !jobs.some((j) => j.status === 'dead');
  return (
    <>
      <h1>{allGood ? 'Everything is working' : 'Something needs attention'}</h1>
      <p className="lede">Checked again every five seconds.</p>
      <ul className="checks">
        <li className={books.ok ? 'ok' : 'off'}><b>The books {books.ok ? 'add up' : 'don’t add up'}</b><span>{books.ok ? <>{books.entries} entries added up from scratch: <Money cents={books.debitCents} /> on both sides, and every balance matches.</> : `These balances don’t match their entries: ${books.wrong.join(', ')}.`}</span></li>
        <li className={database.ok ? 'ok' : 'off'}><b>Database {database.ok ? 'answers' : 'isn’t answering'}</b><span>{database.ms} ms</span></li>
        <li className={payments.ok ? 'ok' : 'off'}><b>Payment service {payments.ok ? 'answers' : 'isn’t answering'}</b><span>{payments.ok ? `${payments.ms} ms` : 'Customers can’t pay right now. Payments already made are found once it’s back.'}</span></li>
        <li className="ok"><b>Messages are read by {aiReader === 'model' ? 'a language model' : 'simple rules'}</b><span>{aiReader === 'model' ? 'If it fails, simple rules take over.' : 'No language model is connected.'}</span></li>
      </ul>
      <section>
        <h2>Notices from the payment service</h2>
        {notices.length ? <ul className="rows plain">{notices.map((n) => (
          <li key={n._id}><span className="main">{outcomes[n.outcome]}<small>{when(n.lastAt)}</small></span><span className={n.deliveries > 1 ? '' : 'soft'}>{n.deliveries === 1 ? 'Arrived once' : `Arrived ${n.deliveries} times, counted once`}</span><Money cents={n.amountCents} /></li>
        ))}</ul> : <p className="empty">None yet. Pay an invoice as the customer and its notice shows up here.</p>}
      </section>
      <section>
        <h2>Background tasks</h2>
        <Problem error={retry.error} />
        <ul className="rows plain">{jobs.map((j) => (
          <li key={j._id}><span className="main">{kinds[j.kind]}<small>{j.status === 'waiting' ? `Next at ${when(j.runAt)}` : j.finishedAt ? when(j.finishedAt) : ''}{j.lastError ? `. Last problem: ${j.lastError}` : ''}</small></span>
            <span className={j.status === 'dead' ? 'bad' : 'soft'}>{states[j.status]}{j.lastError && j.status === 'waiting' ? `, try ${j.attempts + 1} of 5` : ''}</span>
            {j.status === 'dead' && can(me.role, 'jobs.retry') && <button className="btn quiet" disabled={retry.isPending} onClick={() => retry.mutate(j._id)}>Try again</button>}</li>
        ))}</ul>
      </section>
    </>
  );
}
