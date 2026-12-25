import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { splitPayment } from '../../../shared/money.ts';
import { can } from '../../../shared/roles.ts';
import { api, useAction, useApi, useMe, type InvoiceDetail } from '../api.ts';
import { day, hundredths, percent, useWords, when } from '../lang.tsx';
import { SplitBar } from '../tanks.tsx';
import { Copy, Dialog, Loading, Money, Problem, Tag, useTitle } from '../ui.tsx';
import { Log } from './overview.tsx';

export function InvoiceTable({ lines, taxRateBp, subtotalCents, taxCents, totalCents, paidCents }: Pick<InvoiceDetail['invoice'], 'lines' | 'taxRateBp' | 'subtotalCents' | 'taxCents' | 'totalCents' | 'paidCents'>) {
  const w = useWords().invoice;
  return (
    <table className="bill items">
      <thead><tr><th>{w.description}</th><th className="r">{w.qty}</th><th className="r">{w.each}</th><th className="r">{w.amount}</th></tr></thead>
      <tbody>{lines.map((l, n) => <tr key={n}><td>{l.description}<small>{hundredths(l.qty)} × <Money cents={l.unitCents} /></small></td><td className="r num">{hundredths(l.qty)}</td><td className="r"><Money cents={l.unitCents} /></td><td className="r"><Money cents={l.totalCents} /></td></tr>)}</tbody>
      <tfoot>
        <tr><th colSpan={3}>{w.subtotal}</th><td className="r"><Money cents={subtotalCents} /></td></tr>
        <tr><th colSpan={3}>{w.tax(percent(taxRateBp))}</th><td className="r"><Money cents={taxCents} /></td></tr>
        <tr className="total"><th colSpan={3}>{w.total}</th><td className="r"><Money cents={totalCents} /></td></tr>
        {paidCents > 0 && <><tr><th colSpan={3}>{w.paidSoFar}</th><td className="r"><Money cents={paidCents} /></td></tr>
          <tr className="total"><th colSpan={3}>{w.left}</th><td className="r"><Money cents={totalCents - paidCents} /></td></tr></>}
      </tfoot>
    </table>
  );
}

export default function Invoice() {
  const w = useWords().invoice;
  const { id } = useParams();
  const query = useApi<InvoiceDetail>(`/invoices/${id}`);
  const me = useMe().data!;
  const navigate = useNavigate();
  const [asking, setAsking] = useState<'void' | 'delete' | null>(null);
  const send = useAction(() => api(`/invoices/${id}/send`, 'POST', {}));
  const voidIt = useAction(() => api(`/invoices/${id}/void`, 'POST', {}), () => setAsking(null));
  const remove = useAction(() => api(`/invoices/${id}`, 'DELETE'), () => navigate('/app/invoices', { replace: true }));
  const title = query.data?.invoice.number ? w.title(query.data.invoice.number) : w.draftTitle;
  useTitle(title);
  if (!query.data) return <Loading query={query} />;
  const { invoice: i, payments, activity } = query.data;
  const link = `${location.origin}/pay/${i.payToken}`;
  const isOpen = i.status === 'sent' || i.status === 'part_paid';
  const reminder = isOpen ? i.reminders.at(-1) : undefined;
  const paidSplit = payments.reduce((s, p) => ({ tax: s.tax + p.split.tax, wages: s.wages + p.split.wages, free: s.free + p.split.free }), { tax: 0, wages: 0, free: 0 });

  return (
    <>
      <p><Link className="back" to="/app/invoices">{w.all}</Link></p>
      <div className="head"><h1>{title}</h1><Tag status={i.status} overdueDays={i.overdueDays} /></div>
      <div className="editor detail">
        <div>
          {reminder && <section className="reminder">
            <h2>{w.reminder}</h2>
            <p>{reminder.text}</p>
            <div className="acts"><Copy text={reminder.text} label={w.copyMessage} /><span className="soft">{w.youSend}</span></div>
          </section>}
          <div className="sheet">
            <dl className="facts">
              <div><dt>{w.customer}</dt><dd>{i.customer.name}{i.customer.email && <small>{i.customer.email}</small>}</dd></div>
              {i.issuedOn ? <><div><dt>{w.sent}</dt><dd>{day(i.issuedOn)}</dd></div><div><dt>{w.due}</dt><dd>{day(i.dueOn)}</dd></div></> : <div><dt>{w.time}</dt><dd>{w.timeDays(i.dueInDays)}</dd></div>}
            </dl>
            <InvoiceTable {...i} />
            {i.note && <p className="bill-note">{i.note}</p>}
          </div>
          <section>
            <h2>{w.history}</h2>
            <Log activity={activity} />
          </section>
        </div>
        <aside>
          <div className="acts column">
            {i.status === 'draft' && <>
              <button className="btn" disabled={send.isPending} onClick={() => send.mutate()}>{w.send}</button>
              <Link className="btn quiet" to={`/app/invoices/${i._id}/edit`}>{w.edit}</Link>
              <button className="link" onClick={() => setAsking('delete')}>{w.del}</button>
            </>}
            {isOpen && <><Copy text={link} label={w.copyLink} /><a className="btn" href={link} target="_blank" rel="noreferrer">{w.openPage}</a><p className="soft">{w.linkHelp}</p></>}
            {i.status === 'sent' && can(me.role, 'invoices.void') && <button className="link" onClick={() => setAsking('void')}>{w.void}</button>}
          </div>
          <Problem error={send.error} />
          {i.paidCents > 0
            ? <SplitBar label={w.went} split={paidSplit} />
            : i.status !== 'void' && <SplitBar label={w.willGo} split={splitPayment({ ...i, paidBeforeCents: 0, amountCents: i.totalCents, wagesShareBp: me.business.wagesShareBp })} />}
          {payments.length > 0 && <section><h2>{w.payments}</h2><ul className="log">{payments.map((p) => <li key={p._id}><Money cents={p.amountCents} /><time dateTime={p.at}>{when(p.at)}</time></li>)}</ul></section>}
        </aside>
      </div>
      {asking === 'void' && <Dialog title={w.voidTitle(i.number!)} onClose={() => setAsking(null)}>
        <p>{w.voidText}</p><Problem error={voidIt.error} />
        <div className="acts"><button className="btn" disabled={voidIt.isPending} onClick={() => voidIt.mutate()}>{w.void}</button><button className="btn quiet" onClick={() => setAsking(null)}>{w.keep}</button></div>
      </Dialog>}
      {asking === 'delete' && <Dialog title={w.delTitle} onClose={() => setAsking(null)}>
        <p>{w.delText}</p><Problem error={remove.error} />
        <div className="acts"><button className="btn" disabled={remove.isPending} onClick={() => remove.mutate()}>{w.del}</button><button className="btn quiet" onClick={() => setAsking(null)}>{w.keep}</button></div>
      </Dialog>}
    </>
  );
}
