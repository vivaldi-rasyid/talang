import { z } from 'zod';
import { dayIn } from '../shared/dates.ts';
import { taxWithin } from '../shared/money.ts';
import { note, type Actor } from './actor.ts';
import type { Config } from './config.ts';
import { inTransaction, type Db } from './db.ts';
import { AppError, conflict, isDuplicateKey } from './errors.ts';
import { openStatuses } from './invoices.ts';
import { pingKran } from './kran-client.ts';
import { balances, book, checkBooks, isTank, post } from './ledger.ts';
import { unpaidHours } from './payroll.ts';

export async function describeMe(db: Db, { business, businessId, memberId, name, role }: Actor) {
  const members = await db.members.find({ businessId }).toArray();
  return {
    memberId, name, role,
    business: {
      name: business.name, currency: business.currency, taxRateBp: business.taxRateBp, wagesShareBp: business.wagesShareBp,
      remindersOn: business.remindersOn, expiresAt: business.expiresAt,
    },
    members: members.map((m) => ({ _id: m._id, name: m.name, role: m.role, job: m.job })),
  };
}

export async function overview(db: Db, actor: Actor) {
  const { businessId, business } = actor;
  const today = dayIn(business.timeZone);
  const [b, unpaid, waiting, openInvoices, drafts, activity, recent] = await Promise.all([
    balances(db, businessId),
    unpaidHours(db, businessId),
    db.payRuns.find({ businessId, status: { $in: ['draft', 'approved'] } }).toArray(),
    db.invoices.find({ businessId, status: { $in: [...openStatuses] } }).sort({ dueOn: 1 }).toArray(),
    db.invoices.find({ businessId, status: 'draft' }).sort({ createdAt: 1 }).limit(20).toArray(),
    db.activity.find({ businessId }).sort({ at: -1 }).limit(8).toArray(),
    db.payments.find({ businessId, at: { $gte: new Date(Date.now() - 30 * 86_400_000) } }).toArray(),
  ]);
  const wagesDue = unpaid.grossCents + waiting.reduce((n, r) => n + r.grossCents, 0);
  // Tax is owed from the day an invoice is sent, but its money only comes with the payment.
  // The same goes for tax held back from pay: until the crew is paid it still sits in the wages tank, inside `wagesDue`.
  const taxDue = b.tax_owed
    - openInvoices.reduce((n, i) => n + i.taxCents - taxWithin(i, i.paidCents), 0)
    - waiting.filter((r) => r.status === 'approved').reduce((n, r) => n + r.withheldCents, 0);
  const wagesShort = Math.max(0, wagesDue - b.tank_wages);
  const taxShort = Math.max(0, taxDue - b.tank_tax);
  const sum = (k: 'tax' | 'wages' | 'free') => recent.reduce((n, p) => n + p.split[k], 0);
  return {
    tanks: { tax: b.tank_tax, wages: b.tank_wages, free: b.tank_free, held: b.held },
    taxDueCents: taxDue, wagesDueCents: wagesDue, wagesShortCents: wagesShort, taxShortCents: taxShort,
    /** What is left of the third tank after making up for the other two. */
    safeCents: Math.max(0, b.tank_free - wagesShort - taxShort), receivableCents: b.receivable,
    last30: { paidCents: recent.reduce((n, p) => n + p.appliedCents, 0), tax: sum('tax'), wages: sum('wages'), free: sum('free') },
    openInvoices: openInvoices.map((i) => ({
      _id: i._id, number: i.number, customer: i.customer.name, remainingCents: i.totalCents - i.paidCents, dueOn: i.dueOn!, overdue: i.dueOn! < today, payToken: i.payToken,
    })),
    /** What is still to be done, besides chasing late invoices. */
    drafts: drafts.map((i) => ({ _id: i._id, customer: i.customer.name, totalCents: i.totalCents })),
    payRuns: waiting.map((r) => ({ _id: r._id, number: r.number, status: r.status, grossCents: r.grossCents })),
    unpaidCents: unpaid.grossCents,
    activity: activity.map(({ _id, who, did, at }) => ({ _id, who, did, at })),
  };
}

export const moveInput = z.strictObject({
  /** Made by the browser. Sending the same request twice moves the money once. */
  key: z.string().min(8).max(60),
  from: z.string().refine(isTank), to: z.string().refine(isTank), amountCents: z.int().min(1).max(1_000_000_000),
});

export async function moveMoney(db: Db, actor: Actor, input: z.infer<typeof moveInput>) {
  if (input.from === input.to) throw new AppError(400, 'same_tank', 'Choose two different tanks.');
  const key = `move:${input.key}`;
  const from = input.from as 'tank_tax', to = input.to as 'tank_tax';
  try {
    await inTransaction(db, async (session) => {
      if (await db.entries.findOne({ businessId: actor.businessId, key }, { session })) return;
      await post(db, session, { businessId: actor.businessId, key, kind: 'move', ref: '', by: actor.name, at: new Date(), memo: '' }, book.move(from, to, input.amountCents));
      await note(db, session, actor.businessId, actor.name, '', { what: 'money_moved', cents: input.amountCents, from, to });
    });
  } catch (e) {
    if (!isDuplicateKey(e)) throw e;
  }
  return { ok: true };
}

export const settingsInput = z.strictObject({
  taxRateBp: z.int().min(0).max(5000), wagesShareBp: z.int().min(0).max(10_000), remindersOn: z.boolean(),
});

export async function saveSettings(db: Db, actor: Actor, input: z.infer<typeof settingsInput>) {
  const { matchedCount } = await db.businesses.updateOne({ _id: actor.businessId }, { $set: input });
  if (!matchedCount) throw conflict('gone', 'This demo has expired.');
  return input;
}

const timed = async (work: () => Promise<unknown>) => {
  const start = performance.now();
  const ok = await work().then((r) => r !== false, () => false);
  return { ok, ms: Math.round(performance.now() - start) };
};

export async function status(db: Db, config: Config, actor: Actor) {
  const { businessId } = actor;
  const [database, payments, books, jobs, notices] = await Promise.all([
    timed(() => db.db.command({ ping: 1 })),
    timed(() => pingKran(config)),
    checkBooks(db, businessId),
    db.jobs.find({ businessId }).sort({ createdAt: -1 }).limit(30).toArray(),
    db.notices.find({ businessId }).sort({ lastAt: -1 }).limit(30).toArray(),
  ]);
  return {
    database, payments, books, aiReader: config.ai ? 'model' as const : 'rules' as const,
    jobs: jobs.map(({ _id, kind, status, attempts, runAt, finishedAt, lastError }) => ({ _id, kind, status, attempts, runAt, finishedAt, lastError })),
    notices: notices.map(({ _id, paymentId, amountCents, outcome, deliveries, lastAt }) => ({ _id, paymentId, amountCents, outcome, deliveries, lastAt })),
  };
}
