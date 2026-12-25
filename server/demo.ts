import { randomBytes } from 'node:crypto';
import { addDays, dayIn } from '../shared/dates.ts';
import { coins, invoiceTotals, payFor, splitPayment } from '../shared/money.ts';
import type { Role } from '../shared/roles.ts';
import type { Config } from './config.ts';
import { newId, type Db } from './db.ts';
import { addJob } from './jobs.ts';
import { accountCodes, accountId, book, buildEntry, effect } from './ledger.ts';
import { scanReminders } from './reminders.ts';
import type { Activity, Business, Customer, Entry, Happening, Invoice, InvoiceLine, Member, Payment, PayRun, TimeEntry } from './types.ts';

const DAY = 86_400_000;
const LIFETIME = DAY;

// The same story twice, once in Australia and once in Indonesia. Everything in it is invented: the businesses, the people,
// the customers and the numbers. Prices are written once, in dollars; the Indonesian ones are a thousand times that in rupiah.
const places = {
  en: {
    name: 'Corella & Daughters Plumbing', currency: 'AUD', timeZone: 'Australia/Sydney', price: 1,
    // GST is 10%. The crew's tax is held back at rates made up for the demo.
    taxRateBp: 1000, withholding: [2000, 1500, 2000],
    owner: ['Noor Corella', 'Owner'], keeper: ['Tamsin Ode', 'Bookkeeper'],
    crew: [['Billy Marchetti', 'Plumber'], ['Priya Lund', 'Apprentice'], ['Sione Tran', 'Plumber']],
    customers: {
      strata: ['Harbour Lane Strata', 'office@harbourlane.example'], cafe: ['Bellbird Cafe', 'hello@bellbird.example'],
      childcare: ['Quokka Street Childcare', 'admin@quokkastreet.example'], home: ['Ama Osei', 'ama.osei@mail.example'],
      builders: ['Wattle & Co Builders', 'accounts@wattleco.example'], dental: ['Marlow Dental', 'reception@marlowdental.example'],
    },
    work: {
      heater: 'Replace shared hot water system', pair: 'Labour, two plumbers', labour: 'Labour', kitchen: 'Kitchen rough-in', grease: 'Grease trap, supplied and fitted',
      wrong: 'Gutter repair, wrong address', basin: 'Child-height basin tap', chair: 'Move water line for new chair', drain: 'Clear blocked drain', camera: 'Camera inspection',
      bathroom: 'Bathroom rough-in, per townhouse', dishwasher: 'Fix dishwasher supply line', gutter: 'Reseal box gutter, 12 metres',
    },
    thanks: 'Thanks for having us back.',
    jobs: ['Townhouses, Wattle & Co', 'Basin taps, childcare', 'Water line, dental clinic', 'Call-outs', 'Dishwasher line, cafe'],
  },
  id: {
    name: 'Jasa Pipa Wiryawan', currency: 'IDR', timeZone: 'Asia/Jakarta', price: 1000,
    // PPN works out at 11% for ordinary work. No income tax is held back from pay at these wages.
    taxRateBp: 1100, withholding: [0, 0, 0],
    owner: ['Ratna Wiryawan', 'Pemilik'], keeper: ['Dewi Anggraeni', 'Admin'],
    crew: [['Asep Kurniadi', 'Tukang pipa'], ['Bagus Prakoso', 'Asisten tukang'], ['Yudi Firmansyah', 'Tukang pipa']],
    customers: {
      strata: ['Rusun Teratai Biru', 'pengelola@terataibiru.example'], cafe: ['Kafe Kenanga', 'halo@kafekenanga.example'],
      childcare: ['Daycare Kancil', 'admin@daycarekancil.example'], home: ['Lestari Hutapea', 'lestari.hutapea@mail.example'],
      builders: ['Kontraktor Jati Muda', 'keuangan@jatimuda.example'], dental: ['Klinik Gigi Melati', 'resepsionis@gigimelati.example'],
    },
    work: {
      heater: 'Ganti pemanas air bersama', pair: 'Ongkos dua tukang', labour: 'Ongkos tukang', kitchen: 'Pipa dapur baru', grease: 'Bak lemak dan pemasangannya',
      wrong: 'Perbaikan talang, salah alamat', basin: 'Keran wastafel anak', chair: 'Pindah jalur air kursi periksa', drain: 'Buka saluran mampet', camera: 'Cek saluran dengan kamera',
      bathroom: 'Pipa kamar mandi, per rumah', dishwasher: 'Perbaikan selang mesin cuci piring', gutter: 'Tambal talang beton, 12 meter',
    },
    thanks: 'Terima kasih sudah memanggil kami lagi.',
    jobs: ['Perumahan, Jati Muda', 'Keran wastafel, daycare', 'Jalur air, klinik gigi', 'Panggilan servis', 'Selang cuci piring, kafe'],
  },
} as const;

export function buildDemo(now = new Date(), lang: Business['lang'] = 'en') {
  const place = places[lang];
  const { work } = place;
  const money = (dollars: number) => Math.round(dollars * place.price * coins[place.currency]);
  const businessId = newId('biz');
  const business: Business = {
    _id: businessId, name: place.name, currency: place.currency, lang, timeZone: place.timeZone,
    taxRateBp: place.taxRateBp, wagesShareBp: 4000, remindersOn: true, nextInvoiceNo: 1031, nextPayRunNo: 1,
    createdAt: now, expiresAt: new Date(now.getTime() + LIFETIME),
  };
  const today = dayIn(business.timeZone, now);
  const ago = (days: number, minutes = 0) => new Date(now.getTime() - days * DAY + minutes * 60_000);

  const person = ([name, job]: readonly [string, string], role: Role, rateCents = 0, withholdingBp = 0): Member => ({ _id: newId('mem'), businessId, name, role, job, rateCents, withholdingBp });
  const owner = person(place.owner, 'owner');
  const keeper = person(place.keeper, 'bookkeeper');
  const crew = place.crew.map((who, k) => person(who, 'crew', money([46, 29, 44.5][k]!), place.withholding[k]));

  const customer = ([name, email]: readonly [string, string]): Customer => ({ _id: newId('cus'), businessId, name, email, createdAt: ago(50) });
  const c = {
    strata: customer(place.customers.strata), cafe: customer(place.customers.cafe), childcare: customer(place.customers.childcare),
    home: customer(place.customers.home), builders: customer(place.customers.builders), dental: customer(place.customers.dental),
  };

  const invoices: Invoice[] = [], payments: Payment[] = [], entries: Entry[] = [], activity: Activity[] = [];
  const act = (who: string, ref: string, did: Happening, at: Date) => activity.push({ _id: newId('act'), businessId, who, ref, did, at });
  const line = (description: string, qty: number, dollars: number): InvoiceLine => ({ description, qty: Math.round(qty * 100), unitCents: money(dollars) });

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
    act(keeper.name, i._id, { what: 'draft_written' }, at);
    if (!sent) return;
    const number = i.number!;
    entries.push(buildEntry({ businessId, key: `sent:${i._id}`, kind: 'invoice_sent', ref: i._id, by: keeper.name, at: ago(o.daysAgo, 5), memo: `${number}, ${o.to.name}` }, book.invoiceSent(i)));
    act(keeper.name, i._id, { what: 'invoice_sent', number, cents: i.totalCents }, ago(o.daysAgo, 5));
    if (o.end === 'void') {
      i.status = 'void';
      entries.push(buildEntry({ businessId, key: `void:${i._id}`, kind: 'invoice_void', ref: i._id, by: owner.name, at: ago(o.daysAgo, 60), memo: number }, book.invoiceVoid(i)));
      act(owner.name, i._id, { what: 'invoice_voided', number }, ago(o.daysAgo, 60));
    }
    for (const p of o.paid ?? []) {
      const amountCents = Math.min(i.totalCents - i.paidCents, Math.round(i.totalCents * (p.share ?? 1)));
      const split = splitPayment({ totalCents: i.totalCents, taxCents: i.taxCents, paidBeforeCents: i.paidCents, amountCents, wagesShareBp: business.wagesShareBp });
      const paidAt = ago(p.daysAgo, 90);
      const _id = newId('pay_demo');
      payments.push({ _id, businessId, invoiceId: i._id, checkoutId: null, amountCents, appliedCents: amountCents, excessCents: 0, split, at: paidAt });
      entries.push(buildEntry({ businessId, key: `payment:${_id}`, kind: 'payment', ref: i._id, by: o.to.name, at: paidAt, memo: number }, book.payment(split, amountCents, 0)));
      act(o.to.name, i._id, { what: 'payment', number, cents: amountCents }, paidAt);
      i.paidCents += amountCents;
      i.status = i.paidCents === i.totalCents ? 'paid' : 'part_paid';
    }
  }

  invoice({ to: c.strata, daysAgo: 44, dueInDays: 14, paid: [{ daysAgo: 35 }], lines: [line(work.heater, 1, 3850), line(work.pair, 10, 85)] });
  invoice({ to: c.cafe, daysAgo: 40, dueInDays: 14, paid: [{ daysAgo: 28 }], lines: [line(work.kitchen, 1, 3400), line(work.grease, 1, 1800)] });
  invoice({ to: c.strata, daysAgo: 33, dueInDays: 14, end: 'void', lines: [line(work.wrong, 1, 380)] });
  invoice({ to: c.childcare, daysAgo: 30, dueInDays: 14, paid: [{ daysAgo: 20 }], lines: [line(work.basin, 6, 245), line(work.labour, 6, 85)] });
  invoice({ to: c.dental, daysAgo: 23, dueInDays: 14, note: place.thanks, lines: [line(work.chair, 1, 1450), line(work.labour, 10, 85)] });
  invoice({ to: c.home, daysAgo: 16, dueInDays: 7, paid: [{ daysAgo: 12 }], lines: [line(work.drain, 1, 290), line(work.camera, 1, 130)] });
  invoice({ to: c.builders, daysAgo: 17, dueInDays: 14, paid: [{ daysAgo: 9, share: 0.5 }], lines: [line(work.bathroom, 2, 3200)] });
  invoice({ to: c.cafe, daysAgo: 6, dueInDays: 14, lines: [line(work.dishwasher, 1, 215), line(work.labour, 5, 85)] });
  invoice({ to: c.strata, daysAgo: 1, dueInDays: 14, end: 'draft', lines: [line(work.gutter, 1, 810), line(work.labour, 4, 85)] });

  // Three weeks of hours: two weeks are paid, the last one isn't yet.
  const timeEntries: TimeEntry[] = [], payRuns: PayRun[] = [];
  const weekday = (d: string) => ![0, 6].includes(new Date(d).getUTCDay());
  for (const [from, to, paidDaysAgo] of [[21, 15, 14], [14, 8, 7], [7, 1, null]] as const) {
    const week: TimeEntry[] = [];
    for (let n = from; n >= to; n--) {
      const day = addDays(today, -n);
      if (!weekday(day)) continue;
      crew.forEach((m, k) => week.push({
        _id: newId('hrs'), businessId, memberId: m._id, day, minutes: 210 + ((n * 3 + k * 5) % 4) * 15, note: place.jobs[(n + k) % place.jobs.length]!, payRunId: null, createdAt: ago(n, 480),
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
      buildEntry({ businessId, key: `approved:${run._id}`, kind: 'payrun_approved', ref: run._id, by: owner.name, at: ago(paidDaysAgo, 20), memo: String(run.number) }, book.payRunApproved(run)),
      buildEntry({ businessId, key: `paid:${run._id}`, kind: 'payrun_paid', ref: run._id, by: owner.name, at, memo: String(run.number) }, book.payRunPaid(run)));
    act(keeper.name, run._id, { what: 'run_prepared', number: String(run.number) }, ago(paidDaysAgo));
    act(owner.name, run._id, { what: 'run_paid', number: String(run.number), cents: run.netCents }, at);
  }

  const accounts = accountCodes.map((code) => ({
    _id: accountId(businessId, code), businessId, code,
    balanceCents: entries.flatMap((e) => e.lines).filter((l) => l.account === code).reduce((n, l) => n + effect(l), 0),
  }));
  return { business, members: [owner, keeper, ...crew], owner, customers: Object.values(c), invoices, payments, entries, accounts, timeEntries, payRuns, activity };
}

/** Every visitor gets a private copy, so nobody sees or breaks anyone else's. */
export async function createDemo(db: Db, config: Config, lang: Business['lang'] = 'en') {
  const d = buildDemo(new Date(), lang);
  const { business } = d;
  await Promise.all([
    db.members.insertMany(d.members), db.customers.insertMany(d.customers), db.invoices.insertMany(d.invoices), db.payments.insertMany(d.payments),
    db.entries.insertMany(d.entries), db.accounts.insertMany(d.accounts), db.timeEntries.insertMany(d.timeEntries), db.payRuns.insertMany(d.payRuns), db.activity.insertMany(d.activity),
    db.businesses.insertOne(business),
  ]);
  await scanReminders(db, config, business._id);
  await addJob(db, { key: `reminders:${business._id}`, kind: 'reminders.scan', businessId: business._id, ref: business._id, runAt: new Date(Date.now() + 3_600_000) });
  return { businessId: business._id, members: d.members, expiresAt: business.expiresAt };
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
