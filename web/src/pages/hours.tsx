import { useState } from 'react';
import { api, useAction, useApi, type MyHours } from '../api.ts';
import { day, Field, hours, Loading, Money, Problem, useTitle } from '../ui.tsx';

export default function Hours() {
  useTitle('Hours and pay');
  const query = useApi<MyHours>('/hours');
  const [form, setForm] = useState({ day: '', hours: '7.5', note: '' });
  const minutes = /^\d{1,2}([.,]\d{1,2})?$/.test(form.hours) ? Math.round(Number(form.hours.replace(',', '.')) * 60) : null;
  const today = query.data?.today ?? '';
  const add = useAction(() => api('/hours', 'POST', { day: form.day || today, minutes, note: form.note }), () => setForm((f) => ({ ...f, note: '' })));
  const remove = useAction((id: string) => api(`/hours/${id}`, 'DELETE'));
  if (!query.data) return <Loading query={query} />;
  const { entries, payslips, unpaidMinutes, estimate, rateCents } = query.data;
  return (
    <>
      <h1>{unpaidMinutes ? <>You’ve earned about <Money cents={estimate.netCents} /></> : 'All your hours are paid'}</h1>
      <p className="lede">{unpaidMinutes ? <>That’s take-home pay for {hours(unpaidMinutes)} at <Money cents={rateCents} /> an hour, waiting for the next pay run.</> : 'Log your next day below.'}</p>
      <div className="two">
        <section>
          <h2>Log hours</h2>
          <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            <div className="pair">
              <Field label="Day">{(id) => <input id={id} type="date" max={today} value={form.day || today} onChange={(e) => setForm({ ...form, day: e.target.value })} />}</Field>
              <Field label="Hours" error={minutes === null ? 'Write hours like 7.5.' : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value.trim() })} />}</Field>
            </div>
            <Field label="What you worked on (optional)">{(id) => <input id={id} maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />}</Field>
            <Problem error={add.error} />
            <button className="btn" disabled={minutes === null || add.isPending}>Log hours</button>
          </form>
        </section>
        <section>
          <h2>Payslips</h2>
          {payslips.length ? <ul className="slips">{payslips.map((p) => (
            <li key={p._id}><details><summary><span>Up to {day(p.through)}</span><Money cents={p.netCents} /></summary>
              <dl className="sums"><div><dt>{hours(p.minutes)} at <Money cents={p.rateCents} /></dt><dd><Money cents={p.grossCents} /></dd></div><div><dt>Tax held back</dt><dd><Money cents={-p.withheldCents} /></dd></div><div className="total"><dt>Take-home</dt><dd><Money cents={p.netCents} /></dd></div></dl>
            </details></li>
          ))}</ul> : <p className="empty">Your first payslip shows up after the next pay run.</p>}
        </section>
      </div>
      <section>
        <h2>Your hours</h2>
        <Problem error={remove.error} />
        <ul className="rows plain">{entries.map((e) => (
          <li key={e._id}><span className="main">{day(e.day)}<small>{e.note}</small></span><span className="num">{hours(e.minutes)}</span>
            {e.locked ? <span className="soft">In a pay run</span> : <button className="link" disabled={remove.isPending} aria-label={`Remove ${hours(e.minutes)} on ${day(e.day)}`} onClick={() => remove.mutate(e._id)}>Remove</button>}</li>
        ))}</ul>
      </section>
    </>
  );
}
