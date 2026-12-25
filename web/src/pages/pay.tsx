import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, useAction, useApi, type Overview, type Runs } from '../api.ts';
import { day, hours, useMoney, useWords } from '../lang.tsx';
import { Field, Loading, Money, Problem, Tag, useTitle } from '../ui.tsx';

export type Items = Runs['unpaid']['items'];
/** Nothing held back means the last two columns would only repeat what is already there, so they are left out. */
export function PayTable({ items, grossCents, withheldCents, netCents }: { items: Items; grossCents: number; withheldCents: number; netCents: number }) {
  const w = useWords().pay;
  const held = withheldCents > 0;
  return (
  <div className="scroll">
    <table className="bill pay">
      <thead><tr><th>{w.name}</th><th className="r">{w.hours}</th><th className="r">{w.rate}</th><th className="r">{w.gross}</th>{held && <><th className="r">{w.withheld}</th><th className="r">{w.net}</th></>}</tr></thead>
      <tbody>{items.map((i) => <tr key={i.memberId}><td>{i.name}</td><td className="r num">{hours(i.minutes)}</td><td className="r"><Money cents={i.rateCents} /></td><td className="r"><Money cents={i.grossCents} /></td>{held && <><td className="r"><Money cents={i.withheldCents} /></td><td className="r"><Money cents={i.netCents} /></td></>}</tr>)}</tbody>
      <tfoot><tr className="total"><th colSpan={3}>{w.total}</th><td className="r"><Money cents={grossCents} /></td>{held && <><td className="r"><Money cents={withheldCents} /></td><td className="r"><Money cents={netCents} /></td></>}</tr></tfoot>
    </table>
  </div>
  );
}

export default function Pay() {
  const w = useWords().pay;
  const { money } = useMoney();
  useTitle(w.title);
  const query = useApi<Runs>('/pay-runs');
  const overview = useApi<Overview>('/overview');
  const [through, setThrough] = useState('');
  const navigate = useNavigate();
  const prepare = useAction((day: string) => api<{ id: string }>('/pay-runs', 'POST', { through: day }), ({ id }) => navigate(`/app/pay/${id}`));
  if (!query.data) return <Loading query={query} />;
  const { runs, unpaid, today } = query.data;
  return (
    <>
      <h1>{w.title}</h1>
      {overview.data && <p className="lede">{w.holds(money(overview.data.tanks.wages))}</p>}
      <section>
        <h2>{w.unpaid}</h2>
        {unpaid.items.length ? <>
          <PayTable {...unpaid} />
          <form className="inline" onSubmit={(e) => { e.preventDefault(); prepare.mutate(through || today); }}>
            <Field label={w.upTo}>{(id) => <input id={id} type="date" max={today} value={through || today} onChange={(e) => setThrough(e.target.value)} />}</Field>
            <button className="btn" disabled={prepare.isPending}>{w.prepare}</button>
          </form>
          <Problem error={prepare.error} />
        </> : <p className="empty">{w.unpaidNone}</p>}
      </section>
      <section>
        <h2>{w.runs}</h2>
        {runs.length ? <ul className="rows">{runs.map((r) => (
          <li key={r._id}><Link to={`/app/pay/${r._id}`}><span className="main">{w.run(r.number)}<small>{w.runInfo(day(r.through), r.items.length)}</small></span><Tag status={r.status === 'paid' ? 'run_paid' : r.status} /><Money cents={r.grossCents} /></Link></li>
        ))}</ul> : <p className="empty">{w.runsNone}</p>}
      </section>
    </>
  );
}
