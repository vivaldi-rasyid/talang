import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { formatMoney } from '../shared/money.ts';
import { en } from '../web/src/words/en.ts';
import { id } from '../web/src/words/id.ts';

const paths = (o: object, at = ''): string[] => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? paths(v, `${at}${k}.`) : [`${at}${k}`]));

test('both languages say the same things', () => {
  const { errors: _, ...mine } = id, { errors: __, ...theirs } = en;
  assert.deepEqual(paths(theirs).toSorted(), paths(mine).toSorted());
});

test('every refusal the server can give has an Indonesian sentence', () => {
  const codes = new Set(readdirSync('server').filter((f) => f.endsWith('.ts')).flatMap((f) => [...readFileSync(`server/${f}`, 'utf8').matchAll(/(?:AppError\(\d{3}, |conflict\()'(\w+)'/g)].map((m) => m[1]!)));
  codes.delete('bad_signature'); // only the payment service ever sees this one
  assert.ok(codes.size > 15);
  assert.deepEqual([...codes].filter((c) => !id.errors[c]), []);
});

test('a refusal over money names the amount in the currency of the business', () => {
  const rupiah = (n: number) => formatMoney(n, 'IDR').replace(/\s/g, ' ');
  assert.equal(id.errors.tank_short!({ account: 'tank_wages', shortCents: 761_250 }, rupiah), 'Tidak cukup: uang gaji kurang Rp 761.250. Tidak ada uang yang berpindah.');
});
