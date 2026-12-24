import { randomBytes } from 'node:crypto';
import { addDays, dayIn } from '../shared/dates.ts';
import { invoiceTotals, payFor, splitPayment } from '../shared/money.ts';
import type { Role } from '../shared/roles.ts';
import type { Config } from './config.ts';
import { newId, type Db } from './db.ts';
import { addJob } from './jobs.ts';
import { accountCodes, accountId, book, buildEntry, effect } from './ledger.ts';
import { scanReminders } from './reminders.ts';
import type { Activity, Business, Customer, Entry, Invoice, InvoiceLine, Member, Payment, PayRun, TimeEntry } from './types.ts';

const DAY = 86_400_000;
const LIFETIME = DAY;

/** Everything here is invented: the business, the people, the customers and the numbers. */
export function buildDemo(now = new Date()) {
  const businessId = newId('biz');
  const business: Business = {
    _id: businessId, name: 'Corella & Daughters Plumbing', currency: 'AUD', timeZone: 'Australia/Sydney',
    taxRateBp: 1000, wagesShareBp: 4000, remindersOn: true, nextInvoiceNo: 1031, nextPayRunNo: 1,
    createdAt: now, expiresAt: new Date(now.getTime() + LIFETIME),
  };
  const today = dayIn(business.timeZone, now);
  const ago = (days: number, minutes = 0) => new Date(now.getTime() - days * DAY + minutes * 60_000);

  const person = (name: string, role: Role, job: string, rateCents = 0, withholdingBp = 0): Member => ({ _id: newId('mem'), businessId, name, role, job, rateCents, withholdingBp });
  const owner = person('Noor Corella', 'owner', 'Owner');
  const keeper = person('Tamsin Ode', 'bookkeeper', 'Bookkeeper');
  const crew = [person('Billy Marchetti', 'crew', 'Plumber', 4600, 2000), person('Priya Lund', 'crew', 'Apprentice', 2900, 1500), person('Sione Tran', 'crew', 'Plumber', 4450, 2000)];

  const customer = (name: string, email: string): Customer => ({ _id: newId('cus'), businessId, name, email, createdAt: ago(50) });
  const c = {
    strata: customer('Harbour Lane Strata', 'office@harbourlane.example'),
    cafe: customer('Bellbird Cafe', 'hello@bellbird.example'),
    childcare: customer('Quokka Street Childcare', 'admin@quokkastreet.example'),
    osei: customer('Ama Osei', 'ama.osei@mail.example'),
    builders: customer('Wattle & Co Builders', 'accounts@wattleco.example'),
    dental: customer('Marlow Dental', 'reception@marlowdental.example'),
  };

  const invoices: Invoice[] = [], payments: Payment[] = [], entries: Entry[] = [], activity: Activity[] = [];
  const act = (who: string, ref: string, text: string, at: Date) => activity.push({ _id: newId('act'), businessId, who, ref, text, at });
  const line = (description: string, qty: number, dollars: number): InvoiceLine => ({ description, qty: Math.round(qty * 100), unitCents: Math.round(dollars * 100) });

  function invoice(o: { to: Customer; lines: InvoiceLine[]; daysAgo: number; dueInDays: number; note?: string; end?: 'draft' | 'void'; paid?: { daysAgo: number; share?: number }[] }) {
    const totals = invoiceTotals(o.lines, business.taxRateBp);
    const sent = o.end !== 'draft';
    const at = ago(o.daysAgo);
    const i: Invoice = {
      _id: newId('inv'), businessId, version: 1, number: sent ? `T-${business.nextInvoiceNo++}` : null, status: sent ? 'sent' : 'draft',
      customerId: o.to._id, customer: { name: o.to.name, email: o.to.email }, lines: o.lines, note: o.note ?? '', dueInDays: o.dueInDays,
      taxRateBp: business.taxRateBp, ...totals, paidCents: 0,
      issuedOn: sent ? addDays(today, -o.daysAgo) : null, dueOn: sent ? addDays(today, o.dueInDays - o.daysAgo) : null,
      payToken: sent ? randomBytes(18).toString('base64url') : null, reminders: [], createdAt: at, createdBy: keeper._id,
    };
    invoices.push(i);
    act(keeper.name, i._id, 'Wrote the draft', at);
    if (!sent) return;
    entries.push(buildEntry({ businessId, key: `sent:${i._id}`, kind: 'invoice_sent', ref: i._id, by: keeper.name, at: ago(o.daysAgo, 5), memo: `Invoice ${i.number} to ${o.to.name}` }, book.invoiceSent(i)));
    act(keeper.name, i._id, `Sent invoice ${i.number}`, ago(o.daysAgo, 5));
    if (o.end === 'void') {
      i.status = 'void';
      entries.push(buildEntry({ businessId, key: `void:${i._id}`, kind: 'invoice_void', ref: i._id, by: owner.name, at: ago(o.daysAgo, 60), memo: `Voided invoice ${i.number}` }, book.invoiceVoid(i)));
      act(owner.name, i._id, `Voided invoice ${i.number}`, ago(o.daysAgo, 60));
    }
    for (const p of o.paid ?? []) {
      const amountCents = Math.min(i.totalCents - i.paidCents, Math.round(i.totalCents * (p.share ?? 1)));
      const split = splitPayment({ totalCents: i.totalCents, taxCents: i.taxCents, paidBeforeCents: i.paidCents, amountCents, wagesShareBp: business.wagesShareBp });
      const paidAt = ago(p.daysAgo, 90);
      const _id = newId('pay_demo');
      payments.push({ _id, businessId, invoiceId: i._id, checkoutId: null, amountCents, appliedCents: amountCents, excessCents: 0, split, at: paidAt });
      entries.push(buildEntry({ businessId, key: `payment:${_id}`, kind: 'payment', ref: i._id, by: o.to.name, at: paidAt, memo: `Payment for invoice ${i.number}` }, book.payment(split, amountCents, 0)));
      act(o.to.name, i._id, `Paid part of invoice ${i.number}`.replace('part of ', amountCents === i.totalCents ? '' : 'part of '), paidAt);
      i.paidCents += amountCents;
      i.status = i.paidCents === i.totalCents ? 'paid' : 'part_paid';
    }
  }

  invoice({ to: c.strata, daysAgo: 44, dueInDays: 14, paid: [{ daysAgo: 35 }], lines: [line('Replace shared hot water system', 1, 3850), line('Labour, two plumbers', 10, 85)] });
  invoice({ to: c.cafe, daysAgo: 40, dueInDays: 14, paid: [{ daysAgo: 28 }], lines: [line('Kitchen rough-in', 1, 3400), line('Grease trap, supplied and fitted', 1, 1800)] });
  invoice({ to: c.strata, daysAgo: 33, dueInDays: 14, end: 'void', lines: [line('Gutter repair, wrong address', 1, 380)] });
  invoice({ to: c.childcare, daysAgo: 30, dueInDays: 14, paid: [{ daysAgo: 20 }], lines: [line('Child-height basin tap', 6, 245), line('Labour', 6, 85)] });
  invoice({ to: c.dental, daysAgo: 23, dueInDays: 14, note: 'Thanks for having us back.', lines: [line('Move water line for new chair', 1, 1450), line('Labour', 10, 85)] });
  invoice({ to: c.osei, daysAgo: 16, dueInDays: 7, paid: [{ daysAgo: 12 }], lines: [line('Clear blocked drain', 1, 290), line('Camera inspection', 1, 130)] });
  invoice({ to: c.builders, daysAgo: 17, dueInDays: 14, paid: [{ daysAgo: 9, share: 0.5 }], lines: [line('Bathroom rough-in, per townhouse', 2, 3200)] });
  invoice({ to: c.cafe, daysAgo: 6, dueInDays: 14, lines: [line('Fix dishwasher supply line', 1, 215), line('Labour', 5, 85)] });
  invoice({ to: c.strata, daysAgo: 1, dueInDays: 14, end: 'draft', lines: [line('Reseal box gutter, 12 metres', 1, 810), line('Labour', 4, 85)] });

  // Three weeks of hours: two weeks are paid, the last one isn't yet.
  const timeEntries: TimeEntry[] = [], payRuns: PayRun[] = [];
  const jobs = ['Townhouses, Wattle & Co', 'Basin taps, childcare', 'Water line, dental clinic', 'Call-outs', 'Dishwasher line, cafe'];
  const weekday = (d: string) => ![0, 6].includes(new Date(d).getUTCDay());
  for (const [from, to, paidDaysAgo] of [[21, 15, 14], [14, 8, 7], [7, 1, null]] as const) {
    const week: TimeEntry[] = [];
    for (let n = from; n >= to; n--) {
      const day = addDays(today, -n);
      if (!weekday(day)) continue;
      crew.forEach((m, k) => week.push({
        _id: newId('hrs'), businessId, memberId: m._id, day, minutes: 210 + ((n * 3 + k * 5) % 4) * 15, note: jobs[(n + k) % jobs.length]!, payRunId: null, createdAt: ago(n, 480),
      }));
    }
    timeEntries.push(...week);
    if (paidDaysAgo === null) continue;
    const items = crew.map((m) => {
      const minutes = week.filter((e) => e.memberId === m._id).reduce((s, e) => s + e.minutes, 0);
      return { memberId: m._id, name: m.name, minutes, rateCents: m.rateCents, ...payFor(minutes, m.rateCents, m.withholdingBp) };
    });
    const sum = (k: 'grossCents' | 'withheldCents' | 'netCents') => items.reduce((s, i) => s + i[k], 0);
    const at = ago(paidDaysAgo, 30);
    const run: PayRun = {
      _id: newId('run'), businessId, number: business.nextPayRunNo++, through: addDays(today, -to), status: 'paid', items,
      grossCents: sum('grossCents'), withheldCents: sum('withheldCents'), netCents: sum('netCents'),
      createdAt: ago(paidDaysAgo), createdBy: keeper.name, approvedBy: owner.name, paidAt: at,
    };
    for (const e of week) e.payRunId = run._id;
    payRuns.push(run);
    entries.push(
      buildEntry({ businessId, key: `approved:${run._id}`, kind: 'payrun_approved', ref: run._id, by: owner.name, at: ago(paidDaysAgo, 20), memo: `Pay run ${run.number} approved` }, book.payRunApproved(run)),
      buildEntry({ businessId, key: `paid:${run._id}`, kind: 'payrun_paid', ref: run._id, by: owner.name, at, memo: `Pay run ${run.number} paid to ${items.length} people` }, book.payRunPaid(run)));
    act(keeper.name, run._id, `Prepared pay run ${run.number}`, ago(paidDaysAgo));
    act(owner.name, run._id, `Paid pay run ${run.number}`, at);
  }

  const accounts = accountCodes.map((code) => ({
    _id: accountId(businessId, code), businessId, code,
    balanceCents: entries.flatMap((e) => e.lines).filter((l) => l.account === code).reduce((n, l) => n + effect(l), 0),
  }));
  return { business, members: [owner, keeper, ...crew], owner, customers: Object.values(c), invoices, payments, entries, accounts, timeEntries, payRuns, activity };
}

/** Every visitor gets a private copy, so nobody sees or breaks anyone else's. */
export async function createDemo(db: Db, config: Config) {
  const d = buildDemo();
  const { business } = d;
  await Promise.all([
    db.members.insertMany(d.members), db.customers.insertMany(d.customers), db.invoices.insertMany(d.invoices), db.payments.insertMany(d.payments),
    db.entries.insertMany(d.entries), db.accounts.insertMany(d.accounts), db.timeEntries.insertMany(d.timeEntries), db.payRuns.insertMany(d.payRuns), db.activity.insertMany(d.activity),
    db.businesses.insertOne(business),
  ]);
  await scanReminders(db, config, business._id);
  await addJob(db, { key: `reminders:${business._id}`, kind: 'reminders.scan', businessId: business._id, ref: business._id, runAt: new Date(Date.now() + 3_600_000) });
  return { businessId: business._id, memberId: d.owner._id, expiresAt: business.expiresAt };
}

export async function removeExpiredDemos(db: Db, now = new Date()): Promise<number> {
  const gone = (await db.businesses.find({ expiresAt: { $lte: now } }, { projection: { _id: 1 } }).limit(50).toArray()).map((b) => b._id);
  if (!gone.length) return 0;
  const theirs = { businessId: { $in: gone } };
  await Promise.all([
    db.members.deleteMany(theirs), db.sessions.deleteMany(theirs), db.customers.deleteMany(theirs), db.invoices.deleteMany(theirs), db.checkouts.deleteMany(theirs),
    db.payments.deleteMany(theirs), db.accounts.deleteMany(theirs), db.entries.deleteMany(theirs), db.timeEntries.deleteMany(theirs), db.payRuns.deleteMany(theirs),
    db.jobs.deleteMany(theirs), db.notices.deleteMany(theirs), db.activity.deleteMany(theirs),
  ]);
  // Last, so an interrupted clean-up is picked up again next time.
  await db.businesses.deleteMany({ _id: { $in: gone } });
  return gone.length;
}
