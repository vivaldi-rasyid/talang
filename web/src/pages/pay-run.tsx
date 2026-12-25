import { Link, useNavigate, useParams } from 'react-router';
import { can } from '../../../shared/roles.ts';
import { api, useAction, useApi, useMe, type Overview, type RunDetail } from '../api.ts';
import { day, useMoney, useWords, when } from '../lang.tsx';
import { Loading, Problem, Tag, useTitle } from '../ui.tsx';
import { PayTable } from './pay.tsx';

export default function PayRun() {
  const words = useWords();
  const w = words.run;
  const { money } = useMoney();
  const { id } = useParams();
  const query = useApi<RunDetail>(`/pay-runs/${id}`);
  const overview = useApi<Overview>('/overview');
  const me = useMe().data!;
  const navigate = useNavigate();
  const approve = useAction(() => api(`/pay-runs/${id}/approve`, 'POST', {}));
  const pay = useAction(() => api(`/pay-runs/${id}/pay`, 'POST', {}));
  const discard = useAction(() => api(`/pay-runs/${id}`, 'DELETE'), () => navigate('/app/pay', { replace: true }));
  useTitle(query.data ? words.pay.run(query.data.run.number) : words.pay.title);
  if (!query.data) return <Loading query={query} />;
  const { run } = query.data;
  const boss = can(me.role, 'payroll.approve');
  const busy = approve.isPending || pay.isPending || discard.isPending;
  return (
    <>
      <p><Link className="back" to="/app/pay">{w.all}</Link></p>
      <div className="head"><h1>{words.pay.run(run.number)}</h1><Tag status={run.status === 'paid' ? 'run_paid' : run.status} /></div>
      <p className="lede">{w.by(day(run.through), run.createdBy)}{run.approvedBy && w.approvedBy(run.approvedBy)}{run.paidAt && w.paidAt(when(run.paidAt))}.</p>
      <PayTable {...run} />
      {run.status !== 'paid' && overview.data && <p>{w.takes(money(run.grossCents), money(overview.data.tanks.wages))}{run.withheldCents > 0 && ` ${w.parts(money(run.netCents), money(run.withheldCents))}`}</p>}
      <Problem error={pay.error ?? approve.error ?? discard.error}>
        {pay.error?.code === 'tank_short' && <p>{w.short} <Link to="/app">{w.shortLink}</Link>. {w.shortEnd}</p>}
      </Problem>
      <div className="acts">
        {run.status === 'draft' && boss && <button className="btn" disabled={busy} onClick={() => approve.mutate()}>{w.approve}</button>}
        {run.status === 'approved' && boss && <button className="btn" disabled={busy} onClick={() => pay.mutate()}>{w.pay}</button>}
        {run.status === 'draft' && <button className="btn quiet" disabled={busy} onClick={() => discard.mutate()}>{w.discard}</button>}
        {!boss && run.status !== 'paid' && <p className="soft">{w.ownerOnly[run.status]}</p>}
      </div>
    </>
  );
}
