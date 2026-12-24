import { useInfiniteQuery } from '@tanstack/react-query';
import { api, type ApiError, type Ledger } from '../api.ts';
import { Loading, Money, Problem, useTitle, when } from '../ui.tsx';

export default function Books() {
  useTitle('Books');
  const query = useInfiniteQuery<Ledger, ApiError, { pages: Ledger[] }, string[], string | null>({
    queryKey: ['/ledger'], initialPageParam: null, getNextPageParam: (last) => last.next,
    queryFn: ({ pageParam }) => api<Ledger>(`/ledger${pageParam ? `?before=${pageParam}` : ''}`),
  });
  if (!query.data) return <Loading query={query} />;
  const accounts = query.data.pages[0]!.accounts;
  const group = (title: string, codes: string[]) => (
    <div><h3>{title}</h3><dl className="sums">{accounts.filter((a) => codes.includes(a.code) && (a.balanceCents || !['held', 'customer_credit'].includes(a.code))).map((a) => <div key={a.code}><dt>{a.name}</dt><dd><Money cents={a.balanceCents} /></dd></div>)}</dl></div>
  );
  return (
    <>
      <h1>Books</h1>
      <p className="lede">Every movement of money, written down twice: where it came from and where it went. Entries are never changed. A mistake is corrected with a new one.</p>
      <div className="balances">
        {group('What the business has', ['tank_tax', 'tank_wages', 'tank_free', 'held', 'receivable'])}
        {group('What it owes', ['tax_owed', 'wages_owed', 'customer_credit'])}
        {group('Earned and spent', ['sales', 'wages_expense'])}
      </div>
      <h2>Entries</h2>
      <ul className="entries">{query.data.pages.flatMap((p) => p.entries).map((e) => (
        <li key={e._id}><details>
          <summary><span className="main">{e.memo}<small>{when(e.at)}, {e.by}</small></span><Money cents={e.lines.reduce((n, l) => n + l.debit, 0)} /></summary>
          <table className="bill"><thead><tr><th>Account</th><th className="r">Debit</th><th className="r">Credit</th></tr></thead>
            <tbody>{e.lines.map((l, n) => <tr key={n}><td>{l.name}</td><td className="r">{l.debit > 0 && <Money cents={l.debit} />}</td><td className="r">{l.credit > 0 && <Money cents={l.credit} />}</td></tr>)}</tbody></table>
        </details></li>
      ))}</ul>
      <Problem error={query.error} />
      {query.hasNextPage && <button className="btn quiet" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>Show older entries</button>}
    </>
  );
}
