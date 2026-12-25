import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayIn, daysBetween, isDay } from '../shared/dates.ts';
import { divRound, formatMoney, invoiceTotals, parseHundredths, parseMoney, payFor, splitPayment } from '../shared/money.ts';

const rnd = (max: number) => Math.floor(Math.random() * max);

test('any set of part payments adds up to exactly the tax and the total', () => {
  for (let round = 0; round < 3000; round++) {
    const { taxCents, totalCents } = invoiceTotals([{ qty: 1 + rnd(5000), unitCents: 1 + rnd(200_000) }], rnd(2500));
    if (!totalCents) continue;
    const got = { tax: 0, wages: 0, free: 0 };
    let paid = 0;
    while (paid < totalCents) {
      const amountCents = Math.min(totalCents - paid, 1 + rnd(Math.ceil(totalCents / 2)));
      const split = splitPayment({ totalCents, taxCents, paidBeforeCents: paid, amountCents, wagesShareBp: rnd(10_001) });
      assert.equal(split.tax + split.wages + split.free, amountCents);
      assert.ok(split.tax >= 0 && split.wages >= 0 && split.free >= 0);
      got.tax += split.tax; got.wages += split.wages; got.free += split.free;
      paid += amountCents;
    }
    assert.equal(got.tax, taxCents);
    assert.equal(got.tax + got.wages + got.free, totalCents);
  }
});

test('a three-way split of an awkward amount', () => {
  // $100.00 plus 10% tax, paid in three: tax must total $10.00 even though a third of it isn't whole cents.
  const parts = [3667, 3667, 3666];
  let paid = 0;
  const taxes = parts.map((amountCents) => { const s = splitPayment({ totalCents: 11_000, taxCents: 1000, paidBeforeCents: paid, amountCents, wagesShareBp: 4000 }); paid += amountCents; return s.tax; });
  assert.deepEqual(taxes, [333, 334, 333]);
});

test('rounding, totals and pay', () => {
  assert.equal(divRound(5, 10), 1);
  assert.equal(divRound(-5, 10), -1);
  assert.equal(divRound(4, 10), 0);
  assert.deepEqual(invoiceTotals([{ qty: 250, unitCents: 8500 }, { qty: 100, unitCents: 1999 }], 1000), { subtotalCents: 23_249, taxCents: 2325, totalCents: 25_574 });
  assert.deepEqual(payFor(435, 4600, 2000), { grossCents: 33_350, withheldCents: 6670, netCents: 26_680 });
});

test('reading amounts people type', () => {
  assert.equal(parseMoney('1,234.5'), 123_450);
  assert.equal(parseMoney('$ 80'), 8000);
  assert.equal(parseMoney('0.29'), 29);
  for (const bad of ['', '-5', '1.234', '1e5', '12,34', 'ten', '99999999999']) assert.equal(parseMoney(bad), null, bad);
});

test('dates follow the business, not the server', () => {
  const lateUtc = new Date('2026-06-30T20:00:00Z');
  assert.equal(dayIn('Australia/Sydney', lateUtc), '2026-07-01');
  assert.equal(dayIn('America/New_York', lateUtc), '2026-06-30');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(daysBetween('2026-03-30', '2026-04-10'), 11);
  assert.equal(isDay('2026-02-30'), false);
});

test('rupiah has no smaller coin, and its thousands are marked with dots', () => {
  assert.equal(formatMoney(1_250_000, 'IDR').replace(/\s/g, ' '), 'Rp 1.250.000');
  assert.equal(parseMoney('Rp 1.250.000', 'IDR'), 1_250_000);
  assert.equal(parseMoney('85000', 'IDR'), 85_000);
  for (const bad of ['', '1,5', '85rb', '12.34', '-5']) assert.equal(parseMoney(bad, 'IDR'), null, bad);
});

test('quantities and percentages take a comma or a dot', () => {
  for (const [text, n] of [['2.5', 250], ['2,5', 250], ['11', 1100], ['1.000', 100_000], ['1,000', 100_000]] as const) assert.equal(parseHundredths(text), n, text);
  for (const bad of ['', 'x', '1,2,3', '-1']) assert.equal(parseHundredths(bad), null, bad);
});
