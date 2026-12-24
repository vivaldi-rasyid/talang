import { Link, useNavigate, useParams } from 'react-router';
import { can } from '../../../shared/roles.ts';
import { api, useAction, useApi, useMe, type Overview, type RunDetail } from '../api.ts';
import { day, Loading, Money, Problem, Tag, useTitle, when } from '../ui.tsx';
import { PayTable } from './pay.tsx';

export default function PayRun() {
  const { id } = useParams();
  const query = useApi<RunDetail>(`/pay-runs/${id}`);
  const overview = useApi<Overview>('/overview');
  const me = useMe().data!;
  const navigate = useNavigate();
  const approve = useAction(() => api(`/pay-runs/${id}/approve`, 'POST', {}));
  const pay = useAction(() => api(`/pay-runs/${id}/pay`, 'POST', {}));
  const discard = useAction(() => api(`/pay-runs/${id}`, 'DELETE'), () => navigate('/app/pay', { replace: true }));
  useTitle(query.data ? `Pay run ${query.data.run.number}` : 'Pay run');
  if (!query.data) return <Loading query={query} />;
  const { run } = query.data;
  const boss = can(me.role, 'payroll.approve');
  const busy = approve.isPending || pay.isPending || discard.isPending;
  return (
    <>
      <p><Link to="/app/pay">All crew pay</Link></p>
      <div className="head"><h1>Pay run {run.number}</h1><Tag status={run.status} /></div>
      <p className="lede">Hours up to {day(run.through)}, prepared by {run.createdBy}{run.approvedBy ? `, approved by ${run.approvedBy}` : ''}{run.paidAt ? `, paid ${when(run.paidAt)}` : ''}.</p>
      <PayTable {...run} />
      {run.status !== 'paid' && overview.data && <p>Paying this takes <Money cents={run.grossCents} /> out of the wages tank, which holds <Money cents={overview.data.tanks.wages} />. <Money cents={run.netCents} /> goes to the crew and <Money cents={run.withheldCents} /> to the tax tank.</p>}
      <Problem error={pay.error ?? approve.error ?? discard.error}>
        {pay.error?.code === 'tank_short' && <p>Get an invoice paid, or <Link to="/app">move money into the wages tank</Link>. The pay run stays approved.</p>}
      </Problem>
      <div className="acts">
        {run.status === 'draft' && boss && <button className="btn" disabled={busy} onClick={() => approve.mutate()}>Approve pay run</button>}
        {run.status === 'approved' && boss && <button className="btn" disabled={busy} onClick={() => pay.mutate()}>Pay the crew</button>}
        {run.status === 'draft' && <button className="btn quiet" disabled={busy} onClick={() => discard.mutate()}>Discard pay run</button>}
        {!boss && run.status !== 'paid' && <p className="soft">Only the owner can {run.status === 'draft' ? 'approve' : 'pay'} this.</p>}
      </div>
    </>
  );
}
