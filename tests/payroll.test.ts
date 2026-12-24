import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balances, checkBooks } from '../server/ledger.ts';
import { approveRun, discardRun, logHours, myHours, payRun, prepareRun, removeHours } from '../server/payroll.ts';
import { moveMoney } from '../server/overview.ts';
import { dayIn } from '../shared/dates.ts';
import { demoActors, testDb } from './helpers.ts';

const db = await testDb();
const today = dayIn('Australia/Sydney');

test('pay is refused while the wages tank is short, and nothing changes', async () => {
  const a = await demoActors(db);
  const { id } = await prepareRun(db, a.bookkeeper, today);
  await approveRun(db, a.owner, id);
  const before = await balances(db, a.businessId);
  await assert.rejects(payRun(db, a.owner, id), (e: any) => e.code === 'tank_short' && e.details.shortCents > 0);
  assert.deepEqual(await balances(db, a.businessId), before);
  assert.equal((await db.payRuns.findOne({ _id: id }))!.status, 'approved');

  await moveMoney(db, a.owner, { key: 'top-up-wages', from: 'tank_free', to: 'tank_wages', amountCents: 200_000 });
  const run = (await db.payRuns.findOne({ _id: id }))!;
  const full = await balances(db, a.businessId);
  // Five clicks at once must pay the crew once.
  const tries = await Promise.allSettled(Array.from({ length: 5 }, () => payRun(db, a.owner, id)));
  assert.equal(tries.filter((t) => t.status === 'fulfilled').length, 1);
  const after = await balances(db, a.businessId);
  assert.equal(full.tank_wages - after.tank_wages, run.grossCents);
  assert.equal(after.tank_tax - full.tank_tax, run.withheldCents);
  assert.equal(after.wages_owed, 0);
  assert.equal((await checkBooks(db, a.businessId)).ok, true);
});

test('the same hours can’t end up in two pay runs', async () => {
  const a = await demoActors(db);
  const tries = await Promise.allSettled([1, 2, 3].map(() => prepareRun(db, a.bookkeeper, today)));
  assert.equal(tries.filter((t) => t.status === 'fulfilled').length, 1);
  const id = (tries.find((t) => t.status === 'fulfilled') as PromiseFulfilledResult<{ id: string }>).value.id;
  const run = (await db.payRuns.findOne({ _id: id }))!;
  const hours = await db.timeEntries.find({ payRunId: id }).toArray();
  assert.equal(hours.reduce((n, h) => n + h.minutes, 0), run.items.reduce((n, i) => n + i.minutes, 0));
  await assert.rejects(removeHours(db, { ...a.crew, memberId: hours[0]!.memberId }, hours[0]!._id), { code: 'locked' });

  await discardRun(db, a.bookkeeper, id);
  assert.equal(await db.timeEntries.countDocuments({ payRunId: id }), 0);
  const again = await prepareRun(db, a.bookkeeper, today);
  await approveRun(db, a.owner, again.id);
  await assert.rejects(discardRun(db, a.bookkeeper, again.id), { code: 'not_draft' });
  await assert.rejects(approveRun(db, a.owner, again.id), { code: 'not_draft' });
});

test('crew see their own hours and pay, never a colleague’s', async () => {
  const a = await demoActors(db);
  const mine = await myHours(db, a.crew);
  assert.equal(mine.payslips.length, 2);
  const text = JSON.stringify(mine);
  for (const other of a.members.filter((m) => m._id !== a.crew.memberId)) { assert.ok(!text.includes(other._id)); assert.ok(!text.includes(other.name)); }
  const theirs = await db.timeEntries.findOne({ businessId: a.businessId, payRunId: null, memberId: { $ne: a.crew.memberId } });
  await assert.rejects(removeHours(db, a.crew, theirs!._id), { status: 404 });
});

test('hours can’t be logged for the future', async () => {
  const a = await demoActors(db);
  await assert.rejects(logHours(db, a.crew, { day: '2999-01-01', minutes: 60, note: '' }), { code: 'future' });
  const { id } = await logHours(db, a.crew, { day: today, minutes: 60, note: '' });
  await removeHours(db, a.crew, id);
});
