import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, test } from 'node:test';
import { readByRules, readIndonesian, suggestDraft } from '../server/drafts.ts';
import { addJob, MAX_ATTEMPTS, retryJob, runDueJobs, type Handlers } from '../server/jobs.ts';
import { scanReminders } from '../server/reminders.ts';
import { addDays, dayIn } from '../shared/dates.ts';
import { demoActors, testConfig, testDb } from './helpers.ts';

const db = await testDb();
const config = testConfig();
const quiet = () => {};
const base: Handlers = { 'checkout.check': async () => ({ done: true }), 'reminders.scan': async () => ({ done: true }), 'demo.cleanup': async () => ({ done: true }) };

test('five workers, one job: it runs once', async () => {
  await db.jobs.deleteMany({});
  let runs = 0;
  const handlers = { ...base, 'checkout.check': async () => { runs++; await new Promise((r) => setTimeout(r, 50)); return { done: true as const }; } };
  await Promise.all([1, 2, 3].map(() => addJob(db, { key: 'one', kind: 'checkout.check', businessId: 'b', ref: '' })));
  await Promise.all(Array.from({ length: 5 }, () => runDueJobs(db, handlers, quiet)));
  assert.equal(runs, 1);
});

test('a failing job waits longer each time, gives up, and can be restarted', async () => {
  await db.jobs.deleteMany({});
  let broken = true;
  const handlers = { ...base, 'checkout.check': async () => { if (broken) throw new Error('service down'); return { done: true as const }; } };
  await addJob(db, { key: 'flaky', kind: 'checkout.check', businessId: 'b', ref: '' });
  const job = () => db.jobs.findOne({ key: 'flaky' }).then((j) => j!);
  let clock = Date.now() + 1000;
  const waits: number[] = [];
  for (let i = 1; i < MAX_ATTEMPTS; i++) {
    await runDueJobs(db, handlers, quiet, () => new Date(clock));
    const j = await job();
    waits.push(+j.runAt - clock);
    assert.equal(await runDueJobs(db, handlers, quiet, () => new Date(clock)), 0, 'not before its time');
    clock = +j.runAt;
  }
  assert.deepEqual(waits, waits.toSorted((a, b) => a - b));
  await runDueJobs(db, handlers, quiet, () => new Date(clock));
  assert.equal((await job()).status, 'dead');
  assert.equal((await job()).lastError, 'service down');

  const { _id } = await job();
  await assert.rejects(retryJob(db, 'someone-else', _id), { status: 404 });
  broken = false;
  await retryJob(db, 'b', _id);
  await runDueJobs(db, handlers, quiet);
  assert.equal((await job()).status, 'done');
});

test('a job whose worker died is taken over', async () => {
  await db.jobs.deleteMany({});
  await addJob(db, { key: 'orphan', kind: 'demo.cleanup', businessId: null, ref: '' });
  await db.jobs.updateOne({ key: 'orphan' }, { $set: { status: 'running', lease: 'gone', leaseUntil: new Date(Date.now() + 1000), attempts: 1 } });
  assert.equal(await runDueJobs(db, base, quiet), 0);
  assert.equal(await runDueJobs(db, base, quiet, () => new Date(Date.now() + 2000)), 1);
});

test('reminders: one per stage, none for paid invoices, none when switched off', async () => {
  const a = await demoActors(db); // creating a demo already writes the reminders that are due
  const today = dayIn('Australia/Sydney');
  const late = await db.invoices.find({ businessId: a.businessId, status: { $in: ['sent', 'part_paid'] }, dueOn: { $lt: today } }).toArray();
  assert.equal(late.length, 2);
  assert.ok(late.every((i) => i.reminders.length === 1));
  assert.equal(await scanReminders(db, config, a.businessId), 0);
  assert.equal(await db.invoices.countDocuments({ businessId: a.businessId, status: 'paid', 'reminders.0': { $exists: true } }), 0);
  const twice = await Promise.all([1, 2].map(() => scanReminders(db, config, a.businessId, addDays(today, 40))));
  assert.equal(twice[0]! + twice[1]!, 3);
  await db.businesses.updateOne({ _id: a.businessId }, { $set: { remindersOn: false } });
  await db.invoices.updateMany({ businessId: a.businessId }, { $set: { reminders: [] } });
  assert.equal(await scanReminders(db, config, a.businessId, addDays(today, 40)), 0);
});

const customers = [{ _id: 'c1', name: 'Marlow Dental' }, { _id: 'c2', name: 'Bellbird Cafe' }];
const message = 'Hi! At Bellbird cafe we did 2.5 hours labour at $85/hr, 3 x tap washer $4.50 each and new mixer tap for $1,120. Pay within 10 days please';

test('the rules read an ordinary message', async () => {
  const d = await suggestDraft(config, quiet, message, customers);
  assert.equal(d.readBy, 'rules');
  assert.equal(d.customerId, 'c2');
  assert.equal(d.dueInDays, 10);
  assert.deepEqual(d.lines.map((l) => [l.qty, l.unitCents, l.check]), [[250, 8500, false], [300, 450, false], [100, 112_000, false]]);
  assert.match(d.lines[1]!.description, /tap washer/i);
  assert.deepEqual(readByRules('see you tomorrow at 9').lines, []);
});

test('a model’s answer is checked, and rules take over when it fails', async () => {
  let reply: () => { status: number; body: string } = () => ({ status: 200, body: '{}' });
  const model = createServer((_q, r) => { const { status, body } = reply(); r.writeHead(status, { 'content-type': 'application/json' }).end(body); });
  await new Promise<void>((r) => model.listen(0, '127.0.0.1', r));
  after(() => { model.closeAllConnections(); model.close(); });
  const ai = testConfig({ AI_BASE_URL: `http://127.0.0.1:${(model.address() as AddressInfo).port}`, AI_API_KEY: 'k', AI_MODEL: 'm' });
  const says = (content: string) => () => ({ status: 200, body: JSON.stringify({ choices: [{ message: { content } }] }) });

  reply = says('Here you go: {"customerName":"Bellbird","lines":[{"description":"Mixer tap","qty":1,"unitPrice":1120},{"description":"Call-out","qty":1,"unitPrice":95},{"description":"Sealant","qty":1,"unitPrice":null}],"dueInDays":10}');
  const d = await suggestDraft(ai, quiet, message, customers);
  assert.equal(d.readBy, 'model');
  assert.equal(d.customerId, 'c2');
  assert.deepEqual(d.lines.map((l) => l.check), [false, true, true], 'a price that isn’t in the message is flagged');

  for (const bad of [says('no idea'), says('{"lines":[{"description":"x","qty":-1,"unitPrice":5}]}'), () => ({ status: 500, body: '' })]) {
    reply = bad;
    assert.equal((await suggestDraft(ai, quiet, message, customers)).readBy, 'rules');
  }
});

test('the rules read an Indonesian message, with prices in rupiah', async () => {
  const text = 'Halo Kafe Kenanga, pekerjaan sudah selesai. 2,5 jam ongkos tukang @85.000/jam, 2 stop kran 24.500 per buah, pipa 1,2 jt dan kran wastafel baru Rp310rb. Mohon dibayar dalam 7 hari.';
  const d = await suggestDraft(config, quiet, text, [{ _id: 'c1', name: 'Klinik Gigi Melati' }, { _id: 'c2', name: 'Kafe Kenanga' }], 'IDR');
  assert.equal(d.customerId, 'c2');
  assert.equal(d.dueInDays, 7);
  assert.deepEqual(d.lines.map((l) => [l.description, l.qty, l.unitCents, l.check]), [
    ['Ongkos tukang', 250, 85_000, false], ['Stop kran', 200, 24_500, false], ['Pipa', 100, 1_200_000, false], ['Kran wastafel baru', 100, 310_000, false],
  ]);
  assert.deepEqual(readIndonesian('Besok jam 9 saya ke sana, 2 orang').lines, []);
});
