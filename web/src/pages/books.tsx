import { useInfiniteQuery } from '@tanstack/react-query';
import { api, type ApiError, type Ledger } from '../api.ts';
import { useWords, when } from '../lang.tsx';
import { Loading, Money, Problem, useTitle } from '../ui.tsx';

export default function Books() {
  const words = useWords();
  const w = words.books;
  useTitle(w.title);
  // A move has no invoice or pay run to name, so it says where the money went.
  const about = (e: Ledger['entries'][number]) => (e.kind === 'move' ? e.lines.toSorted((a, b) => b.credit - a.credit).map((l) => w.accounts[l.account]).join(' → ') : e.kind.startsWith('payrun') ? words.pay.run(Number(e.memo)).toLowerCase() : e.memo);
  const query = useInfiniteQuery<Ledger, ApiError, { pages: Ledger[] }, string[], string | null>({
    queryKey: ['/ledger'], initialPageParam: null, getNextPageParam: (last) => last.next,
    queryFn: ({ pageParam }) => api<Ledger>(`/ledger${pageParam ? `?before=${pageParam}` : ''}`),
  });
  if (!query.data) return <Loading query={query} />;
  const accounts = query.data.pages[0]!.accounts;
  const group = (title: string, codes: string[]) => (
    <div><h3>{title}</h3><dl className="sums">{accounts.filter((a) => codes.includes(a.code) && (a.balanceCents || !['held', 'customer_credit'].includes(a.code))).map((a) => <div key={a.code}><dt>{w.accounts[a.code]}</dt><dd><Money cents={a.balanceCents} /></dd></div>)}</dl></div>
  );
  return (
    <>
      <h1>{w.title}</h1>
      <p className="lede">{w.lede}</p>
      <div className="balances">
        {group(w.has, ['tank_tax', 'tank_wages', 'tank_free', 'held', 'receivable'])}
        {group(w.owes, ['tax_owed', 'wages_owed', 'customer_credit'])}
        {group(w.earned, ['sales', 'wages_expense'])}
      </div>
      <h2>{w.entries}</h2>
      <ul className="entries">{query.data.pages.flatMap((p) => p.entries).map((e) => (
        <li key={e._id}><details>
          <summary><span className="main">{w.kinds[e.kind]}: {about(e)}<small>{when(e.at)}, {e.by}</small></span><Money cents={e.lines.reduce((n, l) => n + l.debit, 0)} /></summary>
          <table className="bill"><thead><tr><th>{w.account}</th><th className="r">{w.debit}</th><th className="r">{w.credit}</th></tr></thead>
            <tbody>{e.lines.map((l, n) => <tr key={n}><td>{w.accounts[l.account]}</td><td className="r">{l.debit > 0 && <Money cents={l.debit} />}</td><td className="r">{l.credit > 0 && <Money cents={l.credit} />}</td></tr>)}</tbody></table>
        </details></li>
      ))}</ul>
      <Problem error={query.error} />
      {query.hasNextPage && <button className="btn quiet" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>{w.older}</button>}
    </>
  );
}
