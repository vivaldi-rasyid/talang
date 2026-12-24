import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, useAction, useApi, type Overview, type Runs } from '../api.ts';
import { day, Field, hours, Loading, Money, people, Problem, Tag, useTitle } from '../ui.tsx';

export type Items = Runs['unpaid']['items'];
export const PayTable = ({ items, grossCents, withheldCents, netCents }: { items: Items; grossCents: number; withheldCents: number; netCents: number }) => (
  <div className="scroll">
    <table className="bill pay">
      <thead><tr><th>Name</th><th className="r">Hours</th><th className="r">Rate</th><th className="r">Earned</th><th className="r">Tax held back</th><th className="r">Take-home</th></tr></thead>
      <tbody>{items.map((i) => <tr key={i.memberId}><td>{i.name}</td><td className="r num">{hours(i.minutes)}</td><td className="r"><Money cents={i.rateCents} /></td><td className="r"><Money cents={i.grossCents} /></td><td className="r"><Money cents={i.withheldCents} /></td><td className="r"><Money cents={i.netCents} /></td></tr>)}</tbody>
      <tfoot><tr className="total"><th colSpan={3}>Total</th><td className="r"><Money cents={grossCents} /></td><td className="r"><Money cents={withheldCents} /></td><td className="r"><Money cents={netCents} /></td></tr></tfoot>
    </table>
  </div>
);

export default function Pay() {
  useTitle('Crew pay');
  const query = useApi<Runs>('/pay-runs');
  const overview = useApi<Overview>('/overview');
  const [through, setThrough] = useState('');
  const navigate = useNavigate();
  const prepare = useAction((day: string) => api<{ id: string }>('/pay-runs', 'POST', { through: day }), ({ id }) => navigate(`/app/pay/${id}`));
  if (!query.data) return <Loading query={query} />;
  const { runs, unpaid, today } = query.data;
  return (
    <>
      <h1>Crew pay</h1>
      {overview.data && <p className="lede">The wages tank holds <Money cents={overview.data.tanks.wages} />.</p>}
      <section>
        <h2>Hours that aren’t in a pay run yet</h2>
        {unpaid.items.length ? <>
          <PayTable {...unpaid} />
          <form className="inline" onSubmit={(e) => { e.preventDefault(); prepare.mutate(through || today); }}>
            <Field label="Include hours up to">{(id) => <input id={id} type="date" max={today} value={through || today} onChange={(e) => setThrough(e.target.value)} />}</Field>
            <button className="btn" disabled={prepare.isPending}>Prepare pay run</button>
          </form>
          <Problem error={prepare.error} />
        </> : <p className="empty">All hours are in a pay run. New hours show up here when the crew logs them.</p>}
      </section>
      <section>
        <h2>Pay runs</h2>
        {runs.length ? <ul className="rows">{runs.map((r) => (
          <li key={r._id}><Link to={`/app/pay/${r._id}`}><span className="main">Pay run {r.number}<small>Hours up to {day(r.through)}, {people(r.items.length)}</small></span><Tag status={r.status} /><Money cents={r.grossCents} /></Link></li>
        ))}</ul> : <p className="empty">No pay runs yet.</p>}
      </section>
    </>
  );
}
