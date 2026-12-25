import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inTransaction, newId } from '../server/db.ts';
import { buildDemo, createDemo, removeExpiredDemos } from '../server/demo.ts';
import { createInvoice, deleteDraft, sendInvoice, updateInvoice, voidInvoice, type InvoiceInput } from '../server/invoices.ts';
import { balances, book, checkBooks, effect, post } from '../server/ledger.ts';
import { moveMoney, overview } from '../server/overview.ts';
import { approveRun, prepareRun, unpaidHours } from '../server/payroll.ts';
import { recordPayment } from '../server/payments.ts';
import { dayIn } from '../shared/dates.ts';
import { demoActors, testConfig, testDb } from './helpers.ts';

const db = await testDb();
const input: InvoiceInput = { customer: { name: 'Test Person', email: '' }, lines: [{ description: 'Work', qty: 100, unitCents: 100_000 }], dueInDays: 7, note: '' };

async function sentInvoice(a: Awaited<ReturnType<typeof demoActors>>) {
  const { id } = await createInvoice(db, a.owner, input);
  await sendInvoice(db, a.owner, id);
  return id;
}
async function checkoutFor(a: { businessId: string }, invoiceId: string, amountCents: number) {
  const _id = newId('chk');
  await db.checkouts.insertOne({ _id, businessId: a.businessId, invoiceId, amountCents, currency: 'AUD', status: 'open', providerId: 'x', url: null, createdAt: new Date() });
  return { paymentId: newId('pay'), reference: _id, amountCents, currency: 'AUD' };
}
const booksAreRight = async (businessId: string) => assert.deepEqual((await checkBooks(db, businessId)).wrong, []);

for (const lang of ['en', 'id'] as const) test(`the demo starts with correct books, and no tank was ever below zero (${lang})`, async () => {
  const d = buildDemo(new Date(), lang);
  const tanks: Record<string, number> = {};
  for (const e of d.entries.toSorted((a, b) => +a.at - +b.at)) for (const l of e.lines) if (l.account.startsWith('tank_')) {
    tanks[l.account] = (tanks[l.account] ?? 0) + effect(l);
    assert.ok(tanks[l.account]! >= 0, `${l.account} fell below zero at ${e.memo}`);
  }
  const { businessId } = await createDemo(db, testConfig(), lang);
  const check = await checkBooks(db, businessId);
  assert.equal(check.ok, true);
  assert.ok(check.entries > 15);
  // The demo is about pay that can't be made until a customer pays, so it has to start short.
  assert.ok((await unpaidHours(db, businessId)).grossCents > (await balances(db, businessId)).tank_wages);
});

test('a full payment fills the tanks and closes the invoice', async () => {
  const a = await demoActors(db);
  const id = await sentInvoice(a);
  const before = await balances(db, a.businessId);
  assert.equal((await recordPayment(db, await checkoutFor(a, id, 110_000))).outcome, 'recorded');
  const now = await balances(db, a.businessId);
  assert.equal(now.tank_tax - before.tank_tax, 10_000);
  assert.equal(now.tank_wages - before.tank_wages, 40_000);
  assert.equal(now.tank_free - before.tank_free, 60_000);
  assert.equal(now.receivable - before.receivable, -110_000);
  assert.equal((await db.invoices.findOne({ _id: id }))!.status, 'paid');
  await booksAreRight(a.businessId);
});

test('the same payment reported ten times at once is booked once', async () => {
  const a = await demoActors(db);
  const id = await sentInvoice(a);
  const paid = await checkoutFor(a, id, 50_000);
  const outcomes = (await Promise.all(Array.from({ length: 10 }, () => recordPayment(db, paid)))).map((r) => r.outcome);
  assert.equal(outcomes.filter((o) => o === 'recorded').length, 1);
  assert.equal(outcomes.filter((o) => o === 'already_recorded').length, 9);
  assert.equal((await db.invoices.findOne({ _id: id }))!.paidCents, 50_000);
  await booksAreRight(a.businessId);
});

test('two people paying the full amount at the same moment: the extra is held, not counted as income', async () => {
  const a = await demoActors(db);
  const id = await sentInvoice(a);
  const both = await Promise.all([checkoutFor(a, id, 110_000), checkoutFor(a, id, 110_000)]);
  await Promise.all(both.map((p) => recordPayment(db, p)));
  const b = await balances(db, a.businessId);
  assert.equal(b.held, 110_000);
  assert.equal(b.customer_credit, 110_000);
  assert.equal((await db.invoices.findOne({ _id: id }))!.paidCents, 110_000);
  await booksAreRight(a.businessId);
});

test('money for a voided invoice is held to give back', async () => {
  const a = await demoActors(db);
  const id = await sentInvoice(a);
  const paid = await checkoutFor(a, id, 110_000);
  await voidInvoice(db, a.owner, id);
  await recordPayment(db, paid);
  assert.equal((await balances(db, a.businessId)).held, 110_000);
  assert.equal((await db.invoices.findOne({ _id: id }))!.status, 'void');
  await booksAreRight(a.businessId);
});

test('a payment with the wrong amount or an unknown reference is never booked', async () => {
  const a = await demoActors(db);
  const paid = await checkoutFor(a, await sentInvoice(a), 50_000);
  assert.equal((await recordPayment(db, { ...paid, amountCents: 49_999 })).outcome, 'mismatch');
  assert.equal((await recordPayment(db, { ...paid, currency: 'USD' })).outcome, 'mismatch');
  assert.equal((await recordPayment(db, { ...paid, reference: 'nope' })).outcome, 'unknown_checkout');
  assert.equal(await db.payments.countDocuments({ checkoutId: paid.reference }), 0);
});

test('sending twice at once gives one number, and numbers have no gaps', async () => {
  const a = await demoActors(db);
  const first = await createInvoice(db, a.owner, input);
  const tries = await Promise.allSettled([1, 2, 3].map(() => sendInvoice(db, a.owner, first.id)));
  assert.equal(tries.filter((t) => t.status === 'fulfilled').length, 1);
  const more = await Promise.all([1, 2, 3, 4].map(() => createInvoice(db, a.owner, input)));
  await Promise.all(more.map((m) => sendInvoice(db, a.owner, m.id)));
  const numbers = (await db.invoices.find({ businessId: a.businessId, number: { $ne: null } }).toArray()).map((i) => Number(i.number!.slice(2))).sort((x, y) => x - y);
  assert.deepEqual(numbers, numbers.map((_, k) => numbers[0]! + k));
  await booksAreRight(a.businessId);
});

test('what can’t be changed any more', async () => {
  const a = await demoActors(db);
  const draft = await createInvoice(db, a.owner, input);
  await updateInvoice(db, a.owner, draft.id, { ...input, dueInDays: 3 }, 1);
  await assert.rejects(updateInvoice(db, a.owner, draft.id, input, 1), { code: 'stale' });
  await sendInvoice(db, a.owner, draft.id);
  await assert.rejects(updateInvoice(db, a.owner, draft.id, input, 3), { code: 'not_draft' });
  await assert.rejects(deleteDraft(db, a.owner, draft.id), { code: 'not_draft' });
  await recordPayment(db, await checkoutFor(a, draft.id, 1000));
  await assert.rejects(voidInvoice(db, a.owner, draft.id), { code: 'has_payments' });
});

test('moving money: the same request counts once, and a tank can’t be overdrawn by racing', async () => {
  const a = await demoActors(db);
  const { tank_free } = await balances(db, a.businessId);
  const one = { key: 'same-request-key', from: 'tank_free', to: 'tank_wages', amountCents: 100 } as const;
  await Promise.all([1, 2, 3].map(() => moveMoney(db, a.owner, one)));
  assert.equal((await balances(db, a.businessId)).tank_free, tank_free - 100);
  // Ten moves of a quarter each: only the ones that fit may go through.
  const amountCents = Math.floor((tank_free - 100) / 4);
  const tries = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => moveMoney(db, a.owner, { key: `race-number-${i}`, from: 'tank_free', to: 'tank_tax', amountCents })));
  assert.equal(tries.filter((t) => t.status === 'fulfilled').length, 4);
  for (const t of tries) if (t.status === 'rejected') assert.equal(t.reason.code, 'tank_short');
  assert.ok((await balances(db, a.businessId)).tank_free >= 0);
  await booksAreRight(a.businessId);
});

test('if anything fails halfway, nothing is left behind', async () => {
  const a = await demoActors(db);
  const before = await balances(db, a.businessId);
  await assert.rejects(inTransaction(db, async (s) => {
    await post(db, s, { businessId: a.businessId, key: 'half', kind: 'move', ref: '', by: 'x', at: new Date(), memo: '' }, book.move('tank_free', 'tank_tax', 100));
    throw new Error('power cut');
  }), /power cut/);
  assert.deepEqual(await balances(db, a.businessId), before);
  assert.equal(await db.entries.countDocuments({ businessId: a.businessId, key: 'half' }), 0);
});

test('MongoDB itself refuses bad books', async () => {
  const a = await demoActors(db);
  const refused = { code: 121 };
  const entry = (lines: object[]) => ({ _id: newId('ent'), businessId: a.businessId, key: newId('k'), at: new Date(), lines }) as never;
  await assert.rejects(db.entries.insertOne(entry([{ account: 'sales', debit: 0, credit: 100 }, { account: 'receivable', debit: 99, credit: 0 }])), refused);
  await assert.rejects(db.entries.insertOne(entry([{ account: 'sales', debit: 0, credit: 0.5 }, { account: 'receivable', debit: 0.5, credit: 0 }])), refused);
  await assert.rejects(db.accounts.updateOne({ businessId: a.businessId, code: 'tank_free' }, { $set: { balanceCents: -1 } }), refused);
  await assert.rejects(db.invoices.updateOne({ businessId: a.businessId, status: 'sent' }, { $set: { paidCents: 900_000_000 } }), refused);
});

test('expired demos disappear completely, others stay', async () => {
  const [gone, stays] = await Promise.all([demoActors(db), demoActors(db)]);
  await db.businesses.updateOne({ _id: gone.businessId }, { $set: { expiresAt: new Date(0) } });
  await removeExpiredDemos(db);
  for (const c of [db.members, db.invoices, db.entries, db.accounts, db.payments, db.timeEntries, db.payRuns, db.jobs, db.activity, db.customers] as const) {
    assert.equal(await (c as typeof db.members).countDocuments({ businessId: gone.businessId }), 0, c.collectionName);
    assert.ok(await (c as typeof db.members).countDocuments({ businessId: stays.businessId }), c.collectionName);
  }
});

test('“safe to spend” leaves out what the other tanks are missing', async () => {
  const a = await demoActors(db);
  const o = await overview(db, a.owner);
  assert.equal(o.taxShortCents, 0);
  assert.equal(o.taxDueCents, o.tanks.tax);
  assert.equal(o.wagesShortCents, o.wagesDueCents - o.tanks.wages);
  assert.ok(o.wagesShortCents > 0);
  assert.equal(o.safeCents, o.tanks.free - o.wagesShortCents);
  // Preparing and approving pay moves no money, so the figure stays the same.
  const { id } = await prepareRun(db, a.owner, dayIn('Australia/Sydney'));
  assert.equal((await overview(db, a.owner)).safeCents, o.safeCents);
  await approveRun(db, a.owner, id);
  assert.equal((await overview(db, a.owner)).safeCents, o.safeCents);
  assert.equal((await overview(db, a.owner)).taxShortCents, 0);
  // Shuffling money between tanks doesn't make more of it safe.
  await moveMoney(db, a.owner, { key: 'taking-tax-money', from: 'tank_tax', to: 'tank_free', amountCents: 50_000 });
  const after = await overview(db, a.owner);
  assert.equal(after.taxShortCents, 50_000);
  assert.equal(after.safeCents, o.safeCents);
});
