import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { invoiceTotals, lineTotal, parseMoney, splitPayment } from '../../../shared/money.ts';
import { api, useAction, useApi, useMe, type Customers, type Draft, type InvoiceDetail } from '../api.ts';
import { SplitBar } from '../tanks.tsx';
import { Field, Loading, Money, percent, Problem, quantity, useTitle } from '../ui.tsx';

type Line = { key: string; description: string; qty: string; price: string; check: boolean };
type Form = { customerId: string; name: string; email: string; lines: Line[]; dueInDays: string; note: string };
const newLine = (l: Partial<Line> = {}): Line => ({ key: crypto.randomUUID(), description: '', qty: '1', price: '', check: false, ...l });
const NEW = 'new';

export default function InvoiceEditor() {
  const { id } = useParams();
  useTitle(id ? 'Edit draft' : 'New invoice');
  const customers = useApi<Customers>('/customers');
  const existing = useApi<InvoiceDetail>(`/invoices/${id}`, { enabled: Boolean(id) });
  if (!customers.data) return <Loading query={customers} />;
  if (id && !existing.data) return <Loading query={existing} />;
  const i = existing.data?.invoice;
  if (i && i.status !== 'draft') return <><h1>This invoice was already sent</h1><p className="lede">A sent invoice can’t be changed. You can void it and send a new one.</p><p><Link to={`/app/invoices/${i._id}`}>Back to the invoice</Link></p></>;
  const start: Form = i
    ? { customerId: i.customerId, name: '', email: '', dueInDays: String(i.dueInDays), note: i.note, lines: i.lines.map((l) => newLine({ description: l.description, qty: quantity(l.qty), price: (l.unitCents / 100).toFixed(2) })) }
    : { customerId: '', name: '', email: '', dueInDays: '14', note: '', lines: [newLine()] };
  // The version is kept from when the form opened, so a colleague's save in the meantime is noticed.
  return <Editor key={id ?? NEW} start={start} customers={customers.data.customers} {...(i && { editing: { id: i._id, version: i.version } })} />;
}

function Editor({ start, customers, editing: opened }: { start: Form; customers: Customers['customers']; editing?: { id: string; version: number } }) {
  const [editing] = useState(opened);
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const me = useMe().data!;
  const navigate = useNavigate();
  const set = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));
  const setLine = (key: string, change: Partial<Line>) => setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...change } : l)) }));

  const read = form.lines.map((l) => ({ description: l.description.trim(), qty: parseMoney(l.qty), unitCents: parseMoney(l.price) }));
  const good = read.flatMap((l) => (l.qty && l.unitCents !== null ? [{ qty: l.qty, unitCents: l.unitCents }] : []));
  const totals = invoiceTotals(good, me.business.taxRateBp);
  const days = /^\d{1,3}$/.test(form.dueInDays) && Number(form.dueInDays) <= 120 ? Number(form.dueInDays) : null;
  const isNew = form.customerId === NEW;
  const ready = (isNew ? form.name.trim() : form.customerId) && days !== null && read.every((l) => l.description && l.qty && l.unitCents !== null);

  const save = useAction(async (send: boolean) => {
    const body = {
      customer: isNew ? { name: form.name, email: form.email.trim() } : { id: form.customerId },
      lines: read, dueInDays: days, note: form.note,
    };
    const { id } = editing
      ? await api<{ id: string }>(`/invoices/${editing.id}`, 'PUT', { ...body, version: editing.version })
      : await api<{ id: string }>('/invoices', 'POST', body);
    if (send) await api(`/invoices/${id}/send`, 'POST', {});
    return id;
  }, (id) => navigate(`/app/invoices/${id}`));
  const submit = (send: boolean) => { setTried(true); if (ready) save.mutate(send); };

  return (
    <>
      <h1>{editing ? 'Edit draft' : 'New invoice'}</h1>
      <div className="editor">
        <div>
          {!editing && <Paste onDraft={(d) => set({
            ...(d.customerId ? { customerId: d.customerId } : d.customerName ? { customerId: NEW, name: d.customerName } : {}),
            dueInDays: String(d.dueInDays),
            ...(d.lines.length && { lines: d.lines.map((l) => newLine({ description: l.description, qty: quantity(l.qty), price: l.unitCents ? (l.unitCents / 100).toFixed(2) : '', check: l.check })) }),
          })} />}
          <form id="invoice" onSubmit={(e) => { e.preventDefault(); submit(false); }}>
            <Field label="Customer" error={tried && !form.customerId ? 'Choose a customer.' : undefined}>{(id, d) => (
              <select id={id} aria-describedby={d} value={form.customerId} onChange={(e) => set({ customerId: e.target.value })}>
                <option value="" disabled>Choose a customer</option>
                {customers.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                <option value={NEW}>Someone new</option>
              </select>
            )}</Field>
            {isNew && <div className="pair">
              <Field label="Their name" error={tried && !form.name.trim() ? 'Add a name.' : undefined}>{(id, d) => <input id={id} aria-describedby={d} value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />}</Field>
              <Field label="Their email (optional)">{(id) => <input id={id} type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />}</Field>
            </div>}
            <fieldset className="lines">
              <legend>What it’s for</legend>
              {form.lines.map((l, n) => {
                const r = read[n]!;
                return (
                  <div key={l.key} className={l.check ? 'line check' : 'line'}>
                    <label className="desc"><span>Description</span><input value={l.description} maxLength={200} aria-invalid={tried && !r.description} onChange={(e) => setLine(l.key, { description: e.target.value })} /></label>
                    <label><span>Quantity</span><input inputMode="decimal" value={l.qty} aria-invalid={tried && !r.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></label>
                    <label><span>Price each</span><input inputMode="decimal" placeholder="0.00" value={l.price} aria-invalid={tried && r.unitCents === null} onChange={(e) => setLine(l.key, { price: e.target.value, check: false })} /></label>
                    <output>{r.qty && r.unitCents !== null ? <Money cents={lineTotal({ qty: r.qty, unitCents: r.unitCents })} /> : ''}</output>
                    <button type="button" className="link" disabled={form.lines.length === 1} aria-label={`Remove line ${n + 1}`} onClick={() => set({ lines: form.lines.filter((x) => x.key !== l.key) })}>Remove</button>
                    {l.check && <p className="hint">This price isn’t in the message. Check it.</p>}
                  </div>
                );
              })}
              {tried && !read.every((l) => l.description && l.qty && l.unitCents !== null) && <p className="hint bad">Every line needs a description, a quantity and a price.</p>}
              <button type="button" className="btn quiet" disabled={form.lines.length >= 50} onClick={() => set({ lines: [...form.lines, newLine()] })}>Add a line</button>
            </fieldset>
            <div className="pair">
              <Field label="Days to pay" error={days === null ? 'Use a number from 0 to 120.' : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="numeric" value={form.dueInDays} onChange={(e) => set({ dueInDays: e.target.value.trim() })} />}</Field>
              <Field label="Note to the customer (optional)">{(id) => <input id={id} value={form.note} maxLength={500} onChange={(e) => set({ note: e.target.value })} />}</Field>
            </div>
          </form>
        </div>
        <aside>
          <dl className="sums">
            <div><dt>Subtotal</dt><dd><Money cents={totals.subtotalCents} /></dd></div>
            <div><dt>Sales tax, {percent(me.business.taxRateBp)}</dt><dd><Money cents={totals.taxCents} /></dd></div>
            <div className="total"><dt>Total</dt><dd><Money cents={totals.totalCents} /></dd></div>
          </dl>
          <SplitBar label="When it’s paid, it goes to" split={splitPayment({ ...totals, paidBeforeCents: 0, amountCents: totals.totalCents, wagesShareBp: me.business.wagesShareBp })} />
          <Problem error={save.error} />
          <div className="acts column">
            <button className="btn" disabled={save.isPending} onClick={() => submit(true)}>Save and send</button>
            <button className="btn quiet" form="invoice" disabled={save.isPending}>Save draft</button>
          </div>
          <p className="soft">Sending gives it a number and a link to share. Talang doesn’t email anyone.</p>
        </aside>
      </div>
    </>
  );
}

function Paste({ onDraft }: { onDraft: (d: Draft) => void }) {
  const [text, setText] = useState('');
  const read = useAction(() => api<Draft>('/invoices/suggest', 'POST', { text }), onDraft);
  const example = 'Hi Bellbird cafe, all done today. 3 hours labour at $85/hr, 2 x isolation valve $24.50 each and a new mixer tap for $310. Please pay within 7 days.';
  return (
    <details className="paste" open>
      <summary>Start from a message</summary>
      <form onSubmit={(e) => { e.preventDefault(); read.mutate(); }}>
        <Field label="Paste what you wrote to the customer" hint={<button type="button" className="link" onClick={() => setText(example)}>Use an example</button>}>
          {(id) => <textarea id={id} rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        <button className="btn quiet" disabled={text.trim().length < 5 || read.isPending}>{read.isPending ? 'Reading' : 'Fill in the invoice'}</button>
        <Problem error={read.error} />
        <p role="status" className="soft">{read.data && (read.data.lines.length
          ? `Found ${read.data.lines.length} ${read.data.lines.length === 1 ? 'line' : 'lines'}, read by ${read.data.readBy === 'model' ? 'a language model' : 'simple rules, not AI'}. Check them before you send.`
          : 'No prices found in that message. Fill the lines in below.')}</p>
      </form>
    </details>
  );
}
