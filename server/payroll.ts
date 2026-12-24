import { z } from 'zod';
import { addDays, dayIn, isDay } from '../shared/dates.ts';
import { formatMoney, payFor } from '../shared/money.ts';
import { note, type Actor } from './actor.ts';
import { inTransaction, newId, type Db } from './db.ts';
import { AppError, conflict, notFound } from './errors.ts';
import { book, post } from './ledger.ts';
import type { Member, PayItem, PayRun, TimeEntry } from './types.ts';

const day = z.string().refine(isDay, 'Use a real date.');

export const hoursInput = z.strictObject({
  day, minutes: z.int().min(15, 'Log at least 15 minutes.').max(960, 'A day can hold at most 16 hours.'), note: z.string().trim().max(200).default(''),
});

export async function logHours(db: Db, actor: Actor, input: z.infer<typeof hoursInput>) {
  const today = dayIn(actor.business.timeZone);
  if (input.day > today) throw new AppError(400, 'future', 'You can only log hours you’ve already worked.');
  if (input.day < addDays(today, -60)) throw new AppError(400, 'too_old', 'Hours older than 60 days need to go through the owner.');
  const _id = newId('hrs');
  await db.timeEntries.insertOne({ _id, businessId: actor.businessId, memberId: actor.memberId, ...input, payRunId: null, createdAt: new Date() });
  return { id: _id };
}

export async function removeHours(db: Db, actor: Actor, id: string) {
  const mine = { _id: id, businessId: actor.businessId, memberId: actor.memberId };
  if ((await db.timeEntries.deleteOne({ ...mine, payRunId: null })).deletedCount) return { id };
  if (await db.timeEntries.findOne(mine)) throw conflict('locked', 'These hours are already in a pay run.');
  throw notFound('Entry');
}

export async function myHours(db: Db, actor: Actor) {
  const [member, rows, runs] = await Promise.all([
    db.members.findOne({ _id: actor.memberId, businessId: actor.businessId }),
    db.timeEntries.find({ businessId: actor.businessId, memberId: actor.memberId }).sort({ day: -1, createdAt: -1 }).limit(60).toArray(),
    db.payRuns.find({ businessId: actor.businessId, status: 'paid', 'items.memberId': actor.memberId }).sort({ number: -1 }).limit(24).toArray(),
  ]);
  if (!member) throw notFound('Member');
  const unpaid = rows.filter((r) => !r.payRunId).reduce((n, r) => n + r.minutes, 0);
  return {
    rateCents: member.rateCents, today: dayIn(actor.business.timeZone),
    unpaidMinutes: unpaid, estimate: payFor(unpaid, member.rateCents, member.withholdingBp),
    entries: rows.map(({ _id, day, minutes, note, payRunId }) => ({ _id, day, minutes, note, locked: payRunId !== null })),
    // Only this person's own line leaves the server, never a colleague's.
    payslips: runs.map((r) => ({ _id: r._id, through: r.through, paidAt: r.paidAt, ...r.items.find((i) => i.memberId === actor.memberId)! })),
  };
}

function payItems(entries: TimeEntry[], members: Member[]): PayItem[] {
  return members.flatMap((m) => {
    const minutes = entries.filter((e) => e.memberId === m._id).reduce((n, e) => n + e.minutes, 0);
    return minutes ? [{ memberId: m._id, name: m.name, minutes, rateCents: m.rateCents, ...payFor(minutes, m.rateCents, m.withholdingBp) }] : [];
  });
}
const sumItems = (items: PayItem[]) => ({
  grossCents: items.reduce((n, i) => n + i.grossCents, 0),
  withheldCents: items.reduce((n, i) => n + i.withheldCents, 0),
  netCents: items.reduce((n, i) => n + i.netCents, 0),
});

const crewOf = (db: Db, businessId: string) => db.members.find({ businessId, role: 'crew' }).sort({ name: 1 }).toArray();

/** What it would cost to pay every hour that isn't in a pay run yet. */
export async function unpaidHours(db: Db, businessId: string) {
  const [entries, members] = await Promise.all([db.timeEntries.find({ businessId, payRunId: null }).toArray(), crewOf(db, businessId)]);
  const items = payItems(entries, members);
  return { items, ...sumItems(items) };
}

export const runInput = z.strictObject({ through: day });

/** Collects unpaid hours up to a day. The hours are claimed in the same transaction, so they can't end up in two pay runs. */
export async function prepareRun(db: Db, actor: Actor, through: string) {
  if (through > dayIn(actor.business.timeZone)) throw new AppError(400, 'future', 'Choose today or an earlier day.');
  const members = await crewOf(db, actor.businessId);
  return inTransaction(db, async (session) => {
    const mine = { businessId: actor.businessId, payRunId: null, day: { $lte: through } };
    const entries = await db.timeEntries.find(mine, { session }).toArray();
    const items = payItems(entries, members);
    if (!items.length) throw conflict('nothing_to_pay', 'There are no unpaid hours up to that day.');
    const business = await db.businesses.findOneAndUpdate({ _id: actor.businessId }, { $inc: { nextPayRunNo: 1 } }, { session, returnDocument: 'before' });
    const run: PayRun = {
      _id: newId('run'), businessId: actor.businessId, number: business!.nextPayRunNo, through, status: 'draft',
      items, ...sumItems(items), createdAt: new Date(), createdBy: actor.name, approvedBy: null, paidAt: null,
    };
    await db.payRuns.insertOne(run, { session });
    const claimed = await db.timeEntries.updateMany({ _id: { $in: entries.map((e) => e._id) }, payRunId: null }, { $set: { payRunId: run._id } }, { session });
    if (claimed.modifiedCount !== entries.length) throw conflict('hours_changed', 'Someone changed the hours just now. Try again.');
    await note(db, session, actor.businessId, actor.name, run._id, `Prepared pay run ${run.number}`);
    return { id: run._id };
  });
}

const findRun = async (db: Db, actor: Actor, id: string) => {
  const run = await db.payRuns.findOne({ _id: id, businessId: actor.businessId });
  if (!run) throw notFound('Pay run');
  return run;
};

export async function discardRun(db: Db, actor: Actor, id: string) {
  await findRun(db, actor, id);
  return inTransaction(db, async (session) => {
    const { deletedCount } = await db.payRuns.deleteOne({ _id: id, businessId: actor.businessId, status: 'draft' }, { session });
    if (!deletedCount) throw conflict('not_draft', 'This pay run is already approved, so it can’t be discarded.');
    await db.timeEntries.updateMany({ businessId: actor.businessId, payRunId: id }, { $set: { payRunId: null } }, { session });
    return { id };
  });
}

export async function approveRun(db: Db, actor: Actor, id: string) {
  await findRun(db, actor, id);
  return inTransaction(db, async (session) => {
    const run = await db.payRuns.findOneAndUpdate(
      { _id: id, businessId: actor.businessId, status: 'draft' }, { $set: { status: 'approved', approvedBy: actor.name } }, { session, returnDocument: 'after' });
    if (!run) throw conflict('not_draft', 'This pay run was already approved.');
    await post(db, session, {
      businessId: actor.businessId, key: `approved:${id}`, kind: 'payrun_approved', ref: id, by: actor.name, at: new Date(), memo: `Pay run ${run.number} approved`,
    }, book.payRunApproved(run));
    await note(db, session, actor.businessId, actor.name, id, `Approved pay run ${run.number}`);
    return { id };
  });
}

/** Pays the crew out of the wages tank. If the tank is short, the whole thing is undone, including the status. */
export async function payRun(db: Db, actor: Actor, id: string) {
  await findRun(db, actor, id);
  return inTransaction(db, async (session) => {
    const at = new Date();
    const run = await db.payRuns.findOneAndUpdate(
      { _id: id, businessId: actor.businessId, status: 'approved' }, { $set: { status: 'paid', paidAt: at } }, { session, returnDocument: 'after' });
    if (!run) throw conflict('not_approved', 'This pay run isn’t waiting to be paid.');
    await post(db, session, {
      businessId: actor.businessId, key: `paid:${id}`, kind: 'payrun_paid', ref: id, by: actor.name, at, memo: `Pay run ${run.number} paid to ${run.items.length} people`,
    }, book.payRunPaid(run));
    await note(db, session, actor.businessId, actor.name, id, `Paid the crew ${formatMoney(run.netCents, actor.business.currency)}`);
    return { id };
  });
}

const runView = ({ businessId: _b, ...run }: PayRun) => run;

export async function listRuns(db: Db, actor: Actor) {
  const [runs, unpaid] = await Promise.all([
    db.payRuns.find({ businessId: actor.businessId }).sort({ number: -1 }).limit(100).toArray(),
    unpaidHours(db, actor.businessId),
  ]);
  return { runs: runs.map(runView), unpaid, today: dayIn(actor.business.timeZone) };
}

export const runDetail = async (db: Db, actor: Actor, id: string) => ({ run: runView(await findRun(db, actor, id)) });
