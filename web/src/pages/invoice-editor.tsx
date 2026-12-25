import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { invoiceTotals, lineTotal, parseHundredths, splitPayment } from '../../../shared/money.ts';
import { api, useAction, useApi, useMe, type Customers, type Draft, type InvoiceDetail } from '../api.ts';
import { hundredths, percent, useMoney, useWords } from '../lang.tsx';
import { SplitBar } from '../tanks.tsx';
import { Field, Loading, Money, Problem, useTitle } from '../ui.tsx';

type Line = { key: string; description: string; qty: string; price: string; check: boolean };
type Form = { customerId: string; name: string; email: string; lines: Line[]; dueInDays: string; note: string };
const newLine = (l: Partial<Line> = {}): Line => ({ key: crypto.randomUUID(), description: '', qty: '1', price: '', check: false, ...l });
const NEW = 'new';

export default function InvoiceEditor() {
  const w = useWords().editor;
  const { plain } = useMoney();
  const { id } = useParams();
  useTitle(id ? w.editTitle : w.newTitle);
  const customers = useApi<Customers>('/customers');
  const existing = useApi<InvoiceDetail>(`/invoices/${id}`, { enabled: Boolean(id) });
  if (!customers.data) return <Loading query={customers} />;
  if (id && !existing.data) return <Loading query={existing} />;
  const i = existing.data?.invoice;
  if (i && i.status !== 'draft') return <><h1>{w.sentTitle}</h1><p className="lede">{w.sentText}</p><p><Link to={`/app/invoices/${i._id}`}>{w.back}</Link></p></>;
  const start: Form = i
    ? { customerId: i.customerId, name: '', email: '', dueInDays: String(i.dueInDays), note: i.note, lines: i.lines.map((l) => newLine({ description: l.description, qty: hundredths(l.qty), price: plain(l.unitCents) })) }
    : { customerId: '', name: '', email: '', dueInDays: '14', note: '', lines: [newLine()] };
  // The version is kept from when the form opened, so a colleague's save in the meantime is noticed.
  return <Editor key={id ?? NEW} start={start} customers={customers.data.customers} {...(i && { editing: { id: i._id, version: i.version } })} />;
}

function Editor({ start, customers, editing: opened }: { start: Form; customers: Customers['customers']; editing?: { id: string; version: number } }) {
  const w = useWords().editor;
  const bill = useWords().invoice;
  const { read: readMoney, plain } = useMoney();
  const [editing] = useState(opened);
  const [form, setForm] = useState(start);
  const [tried, setTried] = useState(false);
  const me = useMe().data!;
  const navigate = useNavigate();
  const set = (change: Partial<Form>) => setForm((f) => ({ ...f, ...change }));
  const setLine = (key: string, change: Partial<Line>) => setForm((f) => ({ ...f, lines: f.lines.map((l) => (l.key === key ? { ...l, ...change } : l)) }));

  const read = form.lines.map((l) => ({ description: l.description.trim(), qty: parseHundredths(l.qty), unitCents: readMoney(l.price) }));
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
      <h1>{editing ? w.editTitle : w.newTitle}</h1>
      <div className="editor">
        <div>
          {!editing && <Paste onDraft={(d) => set({
            ...(d.customerId ? { customerId: d.customerId } : d.customerName ? { customerId: NEW, name: d.customerName } : {}),
            dueInDays: String(d.dueInDays),
            ...(d.lines.length && { lines: d.lines.map((l) => newLine({ description: l.description, qty: hundredths(l.qty), price: l.unitCents ? plain(l.unitCents) : '', check: l.check })) }),
          })} />}
          <form id="invoice" onSubmit={(e) => { e.preventDefault(); submit(false); }}>
            <Field label={w.customer} error={tried && !form.customerId ? w.chooseError : undefined}>{(id, d) => (
              <select id={id} aria-describedby={d} value={form.customerId} onChange={(e) => set({ customerId: e.target.value })}>
                <option value="" disabled>{w.choose}</option>
                {customers.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                <option value={NEW}>{w.someoneNew}</option>
              </select>
            )}</Field>
            {isNew && <div className="pair">
              <Field label={w.name} error={tried && !form.name.trim() ? w.nameError : undefined}>{(id, d) => <input id={id} aria-describedby={d} value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />}</Field>
              <Field label={w.email}>{(id) => <input id={id} type="email" value={form.email} onChange={(e) => set({ email: e.target.value })} />}</Field>
            </div>}
            <fieldset className="lines">
              <legend>{w.lines}</legend>
              {form.lines.map((l, n) => {
                const r = read[n]!;
                return (
                  <div key={l.key} className={l.check ? 'line check' : 'line'}>
                    <label className="desc"><span>{w.description}</span><input value={l.description} maxLength={200} aria-invalid={tried && !r.description} onChange={(e) => setLine(l.key, { description: e.target.value })} /></label>
                    <label><span>{w.qty}</span><input inputMode="decimal" value={l.qty} aria-invalid={tried && !r.qty} onChange={(e) => setLine(l.key, { qty: e.target.value })} /></label>
                    <label><span>{w.price}</span><input inputMode="decimal" value={l.price} aria-invalid={tried && r.unitCents === null} onChange={(e) => setLine(l.key, { price: e.target.value, check: false })} /></label>
                    <output>{r.qty && r.unitCents !== null ? <Money cents={lineTotal({ qty: r.qty, unitCents: r.unitCents })} /> : ''}</output>
                    <button type="button" className="link" disabled={form.lines.length === 1} aria-label={w.removeLine(n + 1)} onClick={() => set({ lines: form.lines.filter((x) => x.key !== l.key) })}>{w.remove}</button>
                    {l.check && <p className="hint">{w.check}</p>}
                  </div>
                );
              })}
              {tried && !read.every((l) => l.description && l.qty && l.unitCents !== null) && <p className="hint bad">{w.linesError}</p>}
              <button type="button" className="btn quiet" disabled={form.lines.length >= 50} onClick={() => set({ lines: [...form.lines, newLine()] })}>{w.addLine}</button>
            </fieldset>
            <div className="pair">
              <Field label={w.days} error={days === null ? w.daysError : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="numeric" value={form.dueInDays} onChange={(e) => set({ dueInDays: e.target.value.trim() })} />}</Field>
              <Field label={w.note}>{(id) => <input id={id} value={form.note} maxLength={500} onChange={(e) => set({ note: e.target.value })} />}</Field>
            </div>
          </form>
        </div>
        <aside>
          <dl className="sums">
            <div><dt>{bill.subtotal}</dt><dd><Money cents={totals.subtotalCents} /></dd></div>
            <div><dt>{bill.tax(percent(me.business.taxRateBp))}</dt><dd><Money cents={totals.taxCents} /></dd></div>
            <div className="total"><dt>{bill.total}</dt><dd><Money cents={totals.totalCents} /></dd></div>
          </dl>
          <SplitBar label={bill.willGo} split={splitPayment({ ...totals, paidBeforeCents: 0, amountCents: totals.totalCents, wagesShareBp: me.business.wagesShareBp })} />
          <Problem error={save.error} />
          <div className="acts column">
            <button className="btn" disabled={save.isPending} onClick={() => submit(true)}>{w.saveSend}</button>
            <button className="btn quiet" form="invoice" disabled={save.isPending}>{w.save}</button>
          </div>
          <p className="soft">{w.noEmail}</p>
        </aside>
      </div>
    </>
  );
}

function Paste({ onDraft }: { onDraft: (d: Draft) => void }) {
  const w = useWords();
  const { currency } = useMoney();
  const [text, setText] = useState('');
  const read = useAction(() => api<Draft>('/invoices/suggest', 'POST', { text }), onDraft);
  return (
    <details className="paste">
      <summary>{w.editor.paste}</summary>
      <form onSubmit={(e) => { e.preventDefault(); read.mutate(); }}>
        <Field label={w.editor.pasteLabel} hint={<button type="button" className="link" onClick={() => setText(w.examples[currency])}>{w.editor.example}</button>}>
          {(id) => <textarea id={id} rows={4} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        <button className="btn quiet" disabled={text.trim().length < 5 || read.isPending}>{read.isPending ? w.editor.reading : w.editor.fill}</button>
        <Problem error={read.error} />
        <p role="status" className="soft">{read.data && (read.data.lines.length ? w.editor.found(read.data.lines.length, read.data.readBy === 'model') : w.editor.foundNone)}</p>
      </form>
    </details>
  );
}
