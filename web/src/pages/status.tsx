import { can } from '../../../shared/roles.ts';
import { api, useAction, useApi, useMe, type Status as Data } from '../api.ts';
import { useMoney, useWords, when } from '../lang.tsx';
import { Loading, Money, Problem, useTitle } from '../ui.tsx';

export default function Status() {
  const words = useWords();
  const w = words.statusPage;
  const { money } = useMoney();
  useTitle(w.title);
  const query = useApi<Data>('/status', { refetchInterval: 5000 });
  const me = useMe().data!;
  const retry = useAction((id: string) => api(`/jobs/${id}/retry`, 'POST', {}));
  if (!query.data) return <Loading query={query} />;
  const { database, payments, books, jobs, notices, aiReader } = query.data;
  const allGood = database.ok && payments.ok && books.ok && !jobs.some((j) => j.status === 'dead');
  return (
    <>
      <h1>{allGood ? w.good : w.bad}</h1>
      <p className="lede">{w.lede}</p>
      <ul className="checks">
        <li className={books.ok ? 'ok' : 'off'}><b>{books.ok ? w.booksOk : w.booksBad}</b><span>{books.ok ? w.booksText(books.entries, money(books.debitCents)) : w.booksWrong(books.wrong.map((c) => words.books.accounts[c]).join(', '))}</span></li>
        <li className={database.ok ? 'ok' : 'off'}><b>{database.ok ? w.dbOk : w.dbBad}</b><span>{database.ms} ms</span></li>
        <li className={payments.ok ? 'ok' : 'off'}><b>{payments.ok ? w.kranOk : w.kranBad}</b><span>{payments.ok ? `${payments.ms} ms` : w.kranText}</span></li>
        <li className="ok"><b>{aiReader === 'model' ? w.readerModel : w.readerRules}</b><span>{aiReader === 'model' ? w.readerModelText : w.readerRulesText}</span></li>
      </ul>
      <section>
        <h2>{w.notices}</h2>
        {notices.length ? <ul className="rows plain">{notices.map((n) => (
          <li key={n._id}><span className="main">{w.outcomes[n.outcome]}<small>{when(n.lastAt)}</small></span><span className={n.deliveries > 1 ? '' : 'soft'}>{w.arrived(n.deliveries)}</span><Money cents={n.amountCents} /></li>
        ))}</ul> : <p className="empty">{w.noticesNone}</p>}
      </section>
      <section>
        <h2>{w.jobs}</h2>
        <Problem error={retry.error} />
        <ul className="rows plain">{jobs.map((j) => (
          <li key={j._id}><span className="main">{w.kinds[j.kind]}<small>{j.status === 'waiting' ? w.next(when(j.runAt)) : j.finishedAt ? when(j.finishedAt) : ''}{j.lastError ? w.last(j.lastError) : ''}</small></span>
            <span className={j.status === 'dead' ? 'bad' : 'soft'}>{w.states[j.status]}{j.lastError && j.status === 'waiting' ? w.attempt(j.attempts + 1) : ''}</span>
            {j.status === 'dead' && can(me.role, 'jobs.retry') && <button className="btn quiet" disabled={retry.isPending} onClick={() => retry.mutate(j._id)}>{words.retry}</button>}</li>
        ))}</ul>
      </section>
    </>
  );
}
