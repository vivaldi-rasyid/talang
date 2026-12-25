import { useState } from 'react';
import { api, useAction, useApi, type MyHours } from '../api.ts';
import { day, hours, useLang, useMoney, useWords } from '../lang.tsx';
import { Field, Loading, Money, Problem, useTitle } from '../ui.tsx';

export default function Hours() {
  const w = useWords().hoursPage;
  const { money } = useMoney();
  const half = useLang() === 'id' ? '7,5' : '7.5';
  useTitle(w.title);
  const query = useApi<MyHours>('/hours');
  const [form, setForm] = useState({ day: '', hours: half, note: '' });
  const minutes = /^\d{1,2}([.,]\d{1,2})?$/.test(form.hours) ? Math.round(Number(form.hours.replace(',', '.')) * 60) : null;
  const today = query.data?.today ?? '';
  const add = useAction(() => api('/hours', 'POST', { day: form.day || today, minutes, note: form.note }), () => setForm((f) => ({ ...f, note: '' })));
  const remove = useAction((id: string) => api(`/hours/${id}`, 'DELETE'));
  if (!query.data) return <Loading query={query} />;
  const { entries, payslips, unpaidMinutes, estimate, rateCents } = query.data;
  return (
    <>
      <h1>{unpaidMinutes ? w.earned(money(estimate.netCents)) : w.none}</h1>
      <p className="lede">{unpaidMinutes ? w.earnedText(hours(unpaidMinutes), money(rateCents)) : w.noneText}</p>
      <div className="two">
        <section>
          <h2>{w.log}</h2>
          <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            <div className="pair">
              <Field label={w.day}>{(id) => <input id={id} type="date" max={today} value={form.day || today} onChange={(e) => setForm({ ...form, day: e.target.value })} />}</Field>
              <Field label={w.hours} error={minutes === null ? w.hoursError(half) : undefined}>{(id, d) => <input id={id} aria-describedby={d} inputMode="decimal" value={form.hours} onChange={(e) => setForm({ ...form, hours: e.target.value.trim() })} />}</Field>
            </div>
            <Field label={w.note}>{(id) => <input id={id} maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />}</Field>
            <Problem error={add.error} />
            <button className="btn" disabled={minutes === null || add.isPending}>{w.save}</button>
          </form>
        </section>
        <section>
          <h2>{w.payslips}</h2>
          {payslips.length ? <ul className="slips">{payslips.map((p) => (
            <li key={p._id}><details><summary><span>{w.upTo(day(p.through))}</span><Money cents={p.netCents} /></summary>
              <dl className="sums"><div><dt>{w.line(hours(p.minutes), money(p.rateCents))}</dt><dd><Money cents={p.grossCents} /></dd></div>{p.withheldCents > 0 && <div><dt>{w.withheld}</dt><dd><Money cents={-p.withheldCents} /></dd></div>}<div className="total"><dt>{w.net}</dt><dd><Money cents={p.netCents} /></dd></div></dl>
            </details></li>
          ))}</ul> : <p className="empty">{w.slipsNone}</p>}
        </section>
      </div>
      <section>
        <h2>{w.list}</h2>
        <Problem error={remove.error} />
        {!entries.length && <p className="empty">{w.listNone}</p>}
        <ul className="rows plain">{entries.map((e) => (
          <li key={e._id}><span className="main">{day(e.day)}<small>{e.note}</small></span><span className="num">{hours(e.minutes)}</span>
            {e.locked ? <span className="soft">{w.locked}</span> : <button className="link" disabled={remove.isPending} aria-label={w.removeLabel(hours(e.minutes), day(e.day))} onClick={() => remove.mutate(e._id)}>{w.remove}</button>}</li>
        ))}</ul>
      </section>
    </>
  );
}
