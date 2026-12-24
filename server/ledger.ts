import type { ClientSession } from 'mongodb';
import type { Split } from '../shared/money.ts';
import { formatMoney } from '../shared/money.ts';
import { newId, type Db } from './db.ts';
import { AppError, conflict } from './errors.ts';
import type { AccountCode, Entry, EntryLine } from './types.ts';

/** `debit` accounts grow with debits (what the business has), `credit` accounts with credits (what it owes or earned). */
export const chart: Record<AccountCode, { name: string; side: 'debit' | 'credit' }> = {
  tank_tax: { name: 'Tax tank', side: 'debit' },
  tank_wages: { name: 'Wages tank', side: 'debit' },
  tank_free: { name: 'Yours tank', side: 'debit' },
  held: { name: 'Held for refund', side: 'debit' },
  receivable: { name: 'Owed by customers', side: 'debit' },
  tax_owed: { name: 'Tax owed', side: 'credit' },
  wages_owed: { name: 'Wages owed', side: 'credit' },
  customer_credit: { name: 'Owed back to customers', side: 'credit' },
  sales: { name: 'Sales', side: 'credit' },
  wages_expense: { name: 'Wages cost', side: 'debit' },
};
export const accountCodes = Object.keys(chart) as AccountCode[];
export const accountId = (businessId: string, code: AccountCode) => `${businessId}:${code}`;

const debit = (account: AccountCode, n: number): EntryLine => ({ account, debit: n, credit: 0 });
const credit = (account: AccountCode, n: number): EntryLine => ({ account, debit: 0, credit: n });

/** How far a line moves the balance of its account. */
export const effect = (line: EntryLine) => (chart[line.account].side === 'debit' ? line.debit - line.credit : line.credit - line.debit);

// Every way money can move in Talang is one of these.
export const book = {
  invoiceSent: (i: { subtotalCents: number; taxCents: number; totalCents: number }) =>
    [debit('receivable', i.totalCents), credit('sales', i.subtotalCents), credit('tax_owed', i.taxCents)],
  invoiceVoid: (i: { subtotalCents: number; taxCents: number; totalCents: number }) =>
    [debit('sales', i.subtotalCents), debit('tax_owed', i.taxCents), credit('receivable', i.totalCents)],
  payment: (split: Split, appliedCents: number, excessCents: number) => [
    debit('tank_tax', split.tax), debit('tank_wages', split.wages), debit('tank_free', split.free), debit('held', excessCents),
    credit('receivable', appliedCents), credit('customer_credit', excessCents),
  ],
  payRunApproved: (r: { grossCents: number; withheldCents: number; netCents: number }) =>
    [debit('wages_expense', r.grossCents), credit('wages_owed', r.netCents), credit('tax_owed', r.withheldCents)],
  /** Take-home pay leaves the business. The tax held back from it moves to the tax tank. */
  payRunPaid: (r: { grossCents: number; withheldCents: number; netCents: number }) =>
    [debit('wages_owed', r.netCents), debit('tank_tax', r.withheldCents), credit('tank_wages', r.grossCents)],
  move: (from: AccountCode, to: AccountCode, n: number) => [debit(to, n), credit(from, n)],
};

export function buildEntry(meta: Omit<Entry, '_id' | 'lines'>, allLines: EntryLine[]): Entry {
  const lines = allLines.filter((l) => l.debit !== 0 || l.credit !== 0);
  const sum = (side: 'debit' | 'credit') => lines.reduce((n, l) => n + l[side], 0);
  if (lines.length < 2 || sum('debit') !== sum('credit') || lines.some((l) => !Number.isSafeInteger(l.debit + l.credit) || l.debit < 0 || l.credit < 0)) {
    throw new Error(`Unbalanced entry ${meta.key}`);
  }
  return { _id: newId('ent'), ...meta, lines };
}

/** Writes an entry and moves the balances with it. Only makes sense inside a transaction, so it asks for the session. */
export async function post(db: Db, session: ClientSession, meta: Omit<Entry, '_id' | 'lines'>, lines: EntryLine[]) {
  const entry = buildEntry(meta, lines);
  await db.entries.insertOne(entry, { session });
  for (const line of entry.lines) {
    const change = effect(line);
    const drains = change < 0 && (line.account.startsWith('tank_') || line.account === 'held');
    const _id = accountId(meta.businessId, line.account);
    const done = await db.accounts.updateOne(
      drains ? { _id, balanceCents: { $gte: -change } } : { _id },
      { $inc: { balanceCents: change } },
      { session },
    );
    if (done.matchedCount) continue;
    const account = await db.accounts.findOne({ _id }, { session });
    if (!account) throw new Error(`Account ${_id} is missing`);
    const short = -change - account.balanceCents;
    throw conflict('tank_short', `The ${chart[line.account].name.toLowerCase()} is short by ${formatMoney(short)}. Nothing was moved.`, {
      account: line.account, needCents: -change, haveCents: account.balanceCents, shortCents: short,
    });
  }
  return entry;
}

export async function balances(db: Db, businessId: string): Promise<Record<AccountCode, number>> {
  const rows = await db.accounts.find({ businessId }).toArray();
  const found = Object.fromEntries(rows.map((r) => [r.code, r.balanceCents]));
  return Object.fromEntries(accountCodes.map((code) => [code, found[code] ?? 0])) as Record<AccountCode, number>;
}

/** Adds up every entry from scratch and compares it with the stored balances. */
export async function checkBooks(db: Db, businessId: string) {
  const session = db.client.startSession({ snapshot: true });
  try {
    const [sums, stored, entries] = [
      await db.entries.aggregate<{ _id: AccountCode; debit: number; credit: number }>([
        { $match: { businessId } }, { $unwind: '$lines' },
        { $group: { _id: '$lines.account', debit: { $sum: '$lines.debit' }, credit: { $sum: '$lines.credit' } } },
      ], { session }).toArray(),
      await db.accounts.find({ businessId }, { session }).toArray(),
      (await db.entries.aggregate<{ n: number }>([{ $match: { businessId } }, { $count: 'n' }], { session }).toArray())[0]?.n ?? 0,
    ];
    const debits = sums.reduce((n, s) => n + s.debit, 0);
    const credits = sums.reduce((n, s) => n + s.credit, 0);
    const wrong = accountCodes.filter((code) => {
      const s = sums.find((x) => x._id === code);
      const expected = s ? effect({ account: code, debit: s.debit, credit: s.credit }) : 0;
      return expected !== (stored.find((a) => a.code === code)?.balanceCents ?? 0);
    });
    return { ok: debits === credits && wrong.length === 0, entries, debitCents: debits, creditCents: credits, wrong };
  } finally {
    await session.endSession();
  }
}

const tanks = ['tank_tax', 'tank_wages', 'tank_free'] as const;
export type Tank = (typeof tanks)[number];
export const isTank = (s: string): s is Tank => (tanks as readonly string[]).includes(s);

export async function ledgerPage(db: Db, businessId: string, before: string | undefined) {
  const size = 25;
  const last = before ? await db.entries.findOne({ _id: before, businessId }) : null;
  if (before && !last) throw new AppError(400, 'bad_cursor', 'That page no longer exists.');
  const [rows, b] = await Promise.all([
    db.entries.find(last ? { businessId, $or: [{ at: { $lt: last.at } }, { at: last.at, _id: { $lt: last._id } }] } : { businessId })
      .sort({ at: -1, _id: -1 }).limit(size + 1).toArray(),
    balances(db, businessId),
  ]);
  return {
    entries: rows.slice(0, size).map(({ _id, kind, memo, by, at, lines }) => ({ _id, kind, memo, by, at, lines: lines.map((l) => ({ ...l, name: chart[l.account].name })) })),
    next: rows.length > size ? rows[size - 1]!._id : null,
    accounts: accountCodes.map((code) => ({ code, ...chart[code], balanceCents: b[code] })),
  };
}
