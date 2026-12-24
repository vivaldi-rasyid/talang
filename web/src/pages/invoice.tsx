import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { splitPayment } from '../../../shared/money.ts';
import { can } from '../../../shared/roles.ts';
import { api, useAction, useApi, useMe, type InvoiceDetail } from '../api.ts';
import { SplitBar } from '../tanks.tsx';
import { Copy, day, did, Dialog, Loading, Money, percent, Problem, quantity, Tag, useTitle, when } from '../ui.tsx';

export function InvoiceTable({ lines, taxRateBp, subtotalCents, taxCents, totalCents, paidCents }: Pick<InvoiceDetail['invoice'], 'lines' | 'taxRateBp' | 'subtotalCents' | 'taxCents' | 'totalCents' | 'paidCents'>) {
  return (
    <table className="bill">
      <thead><tr><th>Description</th><th className="r">Qty</th><th className="r">Each</th><th className="r">Amount</th></tr></thead>
      <tbody>{lines.map((l, n) => <tr key={n}><td>{l.description}</td><td className="r num">{quantity(l.qty)}</td><td className="r"><Money cents={l.unitCents} /></td><td className="r"><Money cents={l.totalCents} /></td></tr>)}</tbody>
      <tfoot>
        <tr><th colSpan={3}>Subtotal</th><td className="r"><Money cents={subtotalCents} /></td></tr>
        <tr><th colSpan={3}>Sales tax, {percent(taxRateBp)}</th><td className="r"><Money cents={taxCents} /></td></tr>
        <tr className="total"><th colSpan={3}>Total</th><td className="r"><Money cents={totalCents} /></td></tr>
        {paidCents > 0 && <><tr><th colSpan={3}>Paid so far</th><td className="r"><Money cents={paidCents} /></td></tr>
          <tr className="total"><th colSpan={3}>Left to pay</th><td className="r"><Money cents={totalCents - paidCents} /></td></tr></>}
      </tfoot>
    </table>
  );
}

export default function Invoice() {
  const { id } = useParams();
  const query = useApi<InvoiceDetail>(`/invoices/${id}`);
  const me = useMe().data!;
  const navigate = useNavigate();
  const [asking, setAsking] = useState<'void' | 'delete' | null>(null);
  const send = useAction(() => api(`/invoices/${id}/send`, 'POST', {}));
  const voidIt = useAction(() => api(`/invoices/${id}/void`, 'POST', {}), () => setAsking(null));
  const remove = useAction(() => api(`/invoices/${id}`, 'DELETE'), () => navigate('/app/invoices', { replace: true }));
  const title = query.data?.invoice.number ? `Invoice ${query.data.invoice.number}` : 'Draft invoice';
  useTitle(title);
  if (!query.data) return <Loading query={query} />;
  const { invoice: i, payments, activity } = query.data;
  const link = `${location.origin}/pay/${i.payToken}`;
  const isOpen = i.status === 'sent' || i.status === 'part_paid';
  const reminder = isOpen ? i.reminders.at(-1) : undefined;
  const paidSplit = payments.reduce((s, p) => ({ tax: s.tax + p.split.tax, wages: s.wages + p.split.wages, free: s.free + p.split.free }), { tax: 0, wages: 0, free: 0 });

  return (
    <>
      <p><Link to="/app/invoices">All invoices</Link></p>
      <div className="head"><h1>{title}</h1><Tag status={i.status} overdueDays={i.overdueDays} /></div>
      <div className="editor detail">
        <div>
          <div className="sheet">
            <dl className="facts">
              <div><dt>For</dt><dd>{i.customer.name}{i.customer.email && <small>{i.customer.email}</small>}</dd></div>
              {i.issuedOn ? <><div><dt>Sent</dt><dd>{day(i.issuedOn)}</dd></div><div><dt>Due</dt><dd>{day(i.dueOn)}</dd></div></> : <div><dt>Time to pay</dt><dd>{i.dueInDays} days after sending</dd></div>}
            </dl>
            <InvoiceTable {...i} />
            {i.note && <p className="bill-note">{i.note}</p>}
          </div>
          {reminder && <section className="reminder">
            <h2>A reminder is ready</h2>
            <p>{reminder.text}</p>
            <div className="acts"><Copy text={reminder.text} label="Copy message" /><span className="soft">Talang writes it, you send it.</span></div>
          </section>}
          <section>
            <h2>History</h2>
            <ul className="log">{activity.map((a) => <li key={a._id}><span><b>{a.who}</b> {did(a.text)}</span><time dateTime={a.at}>{when(a.at)}</time></li>)}</ul>
          </section>
        </div>
        <aside>
          <div className="acts column">
            {i.status === 'draft' && <>
              <button className="btn" disabled={send.isPending} onClick={() => send.mutate()}>Send invoice</button>
              <Link className="btn quiet" to={`/app/invoices/${i._id}/edit`}>Edit draft</Link>
              <button className="link" onClick={() => setAsking('delete')}>Delete draft</button>
            </>}
            {isOpen && <><a className="btn" href={link} target="_blank" rel="noreferrer">Open the customer’s page</a><Copy text={link} label="Copy customer link" /></>}
            {i.status === 'sent' && can(me.role, 'invoices.void') && <button className="link" onClick={() => setAsking('void')}>Void invoice</button>}
          </div>
          <Problem error={send.error} />
          {i.paidCents > 0
            ? <SplitBar label="Where the money went" split={paidSplit} />
            : i.status !== 'void' && <SplitBar label="When it’s paid, it goes to" split={splitPayment({ ...i, paidBeforeCents: 0, amountCents: i.totalCents, wagesShareBp: me.business.wagesShareBp })} />}
          {payments.length > 0 && <section><h2>Payments</h2><ul className="log">{payments.map((p) => <li key={p._id}><Money cents={p.amountCents} /><time dateTime={p.at}>{when(p.at)}</time></li>)}</ul></section>}
        </aside>
      </div>
      {asking === 'void' && <Dialog title={`Void invoice ${i.number}?`} onClose={() => setAsking(null)}>
        <p>The customer’s link will say it was cancelled, and the sale is taken back out of the books. The number stays used.</p><Problem error={voidIt.error} />
        <div className="acts"><button className="btn" disabled={voidIt.isPending} onClick={() => voidIt.mutate()}>Void invoice</button><button className="btn quiet" onClick={() => setAsking(null)}>Keep it</button></div>
      </Dialog>}
      {asking === 'delete' && <Dialog title="Delete this draft?" onClose={() => setAsking(null)}>
        <p>It hasn’t been sent, so nothing else changes. It can’t be brought back.</p><Problem error={remove.error} />
        <div className="acts"><button className="btn" disabled={remove.isPending} onClick={() => remove.mutate()}>Delete draft</button><button className="btn quiet" onClick={() => setAsking(null)}>Keep it</button></div>
      </Dialog>}
    </>
  );
}
