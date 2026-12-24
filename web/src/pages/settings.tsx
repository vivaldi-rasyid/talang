import { useState } from 'react';
import { invoiceTotals, parseMoney, splitPayment } from '../../../shared/money.ts';
import { api, useAction, useMe } from '../api.ts';
import { SplitBar } from '../tanks.tsx';
import { Field, Problem, useTitle } from '../ui.tsx';

/** "12.5" percent is 1250 basis points, the same arithmetic as dollars and cents. */
const readPercent = (text: string, max: number) => { const n = parseMoney(text); return n !== null && n <= max ? n : null; };

export default function Settings() {
  useTitle('Settings');
  const { business } = useMe().data!;
  const [tax, setTax] = useState(String(business.taxRateBp / 100));
  const [wages, setWages] = useState(String(business.wagesShareBp / 100));
  const [remindersOn, setReminders] = useState(business.remindersOn);
  const taxRateBp = readPercent(tax, 5000), wagesShareBp = readPercent(wages, 10_000);
  const save = useAction(() => api('/settings', 'PUT', { taxRateBp, wagesShareBp, remindersOn }));
  const totals = invoiceTotals([{ qty: 100, unitCents: 100_000 }], taxRateBp ?? 0);
  return (
    <>
      <h1>Settings</h1>
      <form className="narrow" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} onChange={() => save.reset()}>
        <Field label="Sales tax, percent" hint="Added on top of new invoices. Sent invoices keep the rate they were sent with." error={taxRateBp === null ? 'Use a number from 0 to 50.' : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />}</Field>
        <Field label="Kept for wages, percent" hint="Taken from each payment after the tax part." error={wagesShareBp === null ? 'Use a number from 0 to 100.' : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={wages} onChange={(e) => setWages(e.target.value)} />}</Field>
        <SplitBar label="An invoice for $1,000 of work would run into" split={splitPayment({ ...totals, paidBeforeCents: 0, amountCents: totals.totalCents, wagesShareBp: wagesShareBp ?? 0 })} />
        <label className="tick"><input type="checkbox" checked={remindersOn} onChange={(e) => setReminders(e.target.checked)} /><span>Write reminders for late invoices<small>After 1, 7 and 14 days. You copy and send them yourself.</small></span></label>
        <Problem error={save.error} />
        <div className="acts"><button className="btn" disabled={taxRateBp === null || wagesShareBp === null || save.isPending}>Save settings</button><span role="status">{save.isSuccess && 'Saved'}</span></div>
      </form>
    </>
  );
}
