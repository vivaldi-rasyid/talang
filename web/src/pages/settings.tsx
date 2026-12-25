import { useState } from 'react';
import { invoiceTotals, parseHundredths, splitPayment } from '../../../shared/money.ts';
import { api, useAction, useMe } from '../api.ts';
import { hundredths, useMoney, useWords } from '../lang.tsx';
import { SplitBar } from '../tanks.tsx';
import { Field, Problem, useTitle } from '../ui.tsx';

/** "12.5" percent is 1250 basis points. */
const readPercent = (text: string, max: number) => { const n = parseHundredths(text); return n !== null && n <= max ? n : null; };

export default function Settings() {
  const w = useWords().settings;
  const { currency, money } = useMoney();
  useTitle(w.title);
  const { business } = useMe().data!;
  const [tax, setTax] = useState(hundredths(business.taxRateBp));
  const [wages, setWages] = useState(hundredths(business.wagesShareBp));
  const [remindersOn, setReminders] = useState(business.remindersOn);
  const taxRateBp = readPercent(tax, 5000), wagesShareBp = readPercent(wages, 10_000);
  const save = useAction(() => api('/settings', 'PUT', { taxRateBp, wagesShareBp, remindersOn }));
  const example = currency === 'IDR' ? 1_000_000 : 100_000;
  const totals = invoiceTotals([{ qty: 100, unitCents: example }], taxRateBp ?? 0);
  return (
    <>
      <h1>{w.title}</h1>
      <form className="narrow" onSubmit={(e) => { e.preventDefault(); save.mutate(); }} onChange={() => save.reset()}>
        <Field label={w.tax} hint={w.taxHint[currency]} error={taxRateBp === null ? w.range(50) : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />}</Field>
        <Field label={w.wages} hint={w.wagesHint} error={wagesShareBp === null ? w.range(100) : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={wages} onChange={(e) => setWages(e.target.value)} />}</Field>
        <SplitBar label={w.preview(money(example))} split={splitPayment({ ...totals, paidBeforeCents: 0, amountCents: totals.totalCents, wagesShareBp: wagesShareBp ?? 0 })} />
        <label className="tick"><input type="checkbox" checked={remindersOn} onChange={(e) => setReminders(e.target.checked)} /><span>{w.reminders}<small>{w.remindersHint}</small></span></label>
        <Problem error={save.error} />
        <div className="acts"><button className="btn" disabled={taxRateBp === null || wagesShareBp === null || save.isPending}>{w.save}</button><span role="status">{save.isSuccess && w.saved}</span></div>
      </form>
    </>
  );
}
