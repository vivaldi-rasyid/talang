import { randomBytes } from 'node:crypto';
import type { ClientSession } from 'mongodb';
import { z } from 'zod';
import { addDays, dayIn, daysBetween } from '../shared/dates.ts';
import { formatMoney, invoiceTotals, lineTotal, MAX_CENTS } from '../shared/money.ts';
import { note, type Actor } from './actor.ts';
import { inTransaction, newId, type Db } from './db.ts';
import { AppError, conflict, notFound } from './errors.ts';
import { book, post } from './ledger.ts';
import type { Invoice } from './types.ts';

export const invoiceInput = z.strictObject({
  customer: z.union([
    z.strictObject({ id: z.string().max(60) }),
    z.strictObject({ name: z.string().trim().min(1, 'Add the customer’s name.').max(120), email: z.union([z.literal(''), z.email()]) }),
  ]),
  lines: z.array(z.strictObject({
    description: z.string().trim().min(1, 'Say what each line is for.').max(200),
    qty: z.int().min(1).max(1_000_000),
    unitCents: z.int().min(0).max(100_000_000),
  })).min(1, 'Add at least one line.').max(50),
  dueInDays: z.int().min(0).max(120),
  note: z.string().trim().max(500).default(''),
});
export type InvoiceInput = z.infer<typeof invoiceInput>;

const open = ['sent', 'part_paid'] as const;
export const isOpen = (i: Pick<Invoice, 'status'>) => i.status === 'sent' || i.status === 'part_paid';

export function invoiceView(i: Invoice, today: string) {
  const { businessId: _b, createdBy: _c, ...rest } = i;
  return {
    ...rest,
    lines: i.lines.map((l) => ({ ...l, totalCents: lineTotal(l) })),
    remainingCents: i.status === 'void' ? 0 : i.totalCents - i.paidCents,
    overdueDays: isOpen(i) && i.dueOn ? Math.max(0, daysBetween(i.dueOn, today)) : 0,
  };
}

async function resolveCustomer(db: Db, session: ClientSession, businessId: string, input: InvoiceInput['customer']) {
  if ('id' in input) {
    const found = await db.customers.findOne({ _id: input.id, businessId }, { session });
    if (!found) throw notFound('Customer');
    return found;
  }
  const made = { _id: newId('cus'), businessId, name: input.name, email: input.email, createdAt: new Date() };
  await db.customers.insertOne(made, { session });
  return made;
}

function priced(input: InvoiceInput, taxRateBp: number) {
  const totals = invoiceTotals(input.lines, taxRateBp);
  if (totals.totalCents > MAX_CENTS) throw new AppError(400, 'too_large', `An invoice can be at most ${formatMoney(MAX_CENTS)}.`);
  return { lines: input.lines, note: input.note, dueInDays: input.dueInDays, taxRateBp, ...totals };
}

export async function createInvoice(db: Db, actor: Actor, input: InvoiceInput) {
  return inTransaction(db, async (session) => {
    const customer = await resolveCustomer(db, session, actor.businessId, input.customer);
    const invoice: Invoice = {
      _id: newId('inv'), businessId: actor.businessId, version: 1, number: null, status: 'draft',
      customerId: customer._id, customer: { name: customer.name, email: customer.email },
      ...priced(input, actor.business.taxRateBp), paidCents: 0,
      issuedOn: null, dueOn: null, payToken: null, reminders: [], createdAt: new Date(), createdBy: actor.memberId,
    };
    await db.invoices.insertOne(invoice, { session });
    await note(db, session, actor.businessId, actor.name, invoice._id, 'Wrote the draft');
    return { id: invoice._id };
  });
}

async function getInvoice(db: Db, session: ClientSession | undefined, actor: Actor, id: string) {
  const invoice = await db.invoices.findOne({ _id: id, businessId: actor.businessId }, { session });
  if (!invoice) throw notFound('Invoice');
  return invoice;
}

/** `version` is the one the person was looking at. If somebody saved in between, they get told instead of overwriting it. */
export async function updateInvoice(db: Db, actor: Actor, id: string, input: InvoiceInput, version: number) {
  return inTransaction(db, async (session) => {
    const invoice = await getInvoice(db, session, actor, id);
    if (invoice.status !== 'draft') throw conflict('not_draft', 'A sent invoice can’t be changed. Void it and send a new one.');
    if (invoice.version !== version) throw conflict('stale', 'Someone else saved this draft while you were editing. Reload to see their version.');
    const customer = await resolveCustomer(db, session, actor.businessId, input.customer);
    await db.invoices.updateOne({ _id: id, version }, {
      $set: { customerId: customer._id, customer: { name: customer.name, email: customer.email }, ...priced(input, actor.business.taxRateBp) },
      $inc: { version: 1 },
    }, { session });
    return { id };
  });
}

export async function deleteDraft(db: Db, actor: Actor, id: string) {
  const { deletedCount } = await db.invoices.deleteOne({ _id: id, businessId: actor.businessId, status: 'draft' });
  if (deletedCount) return { id };
  await getInvoice(db, undefined, actor, id);
  throw conflict('not_draft', 'Only drafts can be deleted. A sent invoice can be voided.');
}

/** Gives the invoice its number and link, and books the sale. The number comes from the same transaction, so there are no gaps. */
export async function sendInvoice(db: Db, actor: Actor, id: string) {
  return inTransaction(db, async (session) => {
    const invoice = await getInvoice(db, session, actor, id);
    if (invoice.status !== 'draft') throw conflict('not_draft', 'This invoice was already sent.');
    if (invoice.totalCents <= 0) throw new AppError(400, 'empty', 'The total is zero. Add a price before sending.');
    const business = await db.businesses.findOneAndUpdate(
      { _id: actor.businessId }, { $inc: { nextInvoiceNo: 1 } }, { session, returnDocument: 'before' });
    if (!business) throw notFound('Business');
    const number = `T-${business.nextInvoiceNo}`;
    const issuedOn = dayIn(business.timeZone);
    await db.invoices.updateOne({ _id: id, status: 'draft' }, {
      $set: { status: 'sent', number, issuedOn, dueOn: addDays(issuedOn, invoice.dueInDays), payToken: randomBytes(18).toString('base64url') },
      $inc: { version: 1 },
    }, { session });
    await post(db, session, {
      businessId: actor.businessId, key: `sent:${id}`, kind: 'invoice_sent', ref: id, by: actor.name, at: new Date(),
      memo: `Invoice ${number} to ${invoice.customer.name}`,
    }, book.invoiceSent(invoice));
    await note(db, session, actor.businessId, actor.name, id, `Sent invoice ${number} for ${formatMoney(invoice.totalCents, business.currency)}`);
    return { id, number };
  });
}

export async function voidInvoice(db: Db, actor: Actor, id: string) {
  return inTransaction(db, async (session) => {
    const invoice = await getInvoice(db, session, actor, id);
    if (invoice.status === 'part_paid' || invoice.status === 'paid') throw conflict('has_payments', 'This invoice already has a payment, so it can’t be voided.');
    if (invoice.status !== 'sent') throw conflict('not_sent', 'Only a sent invoice can be voided.');
    await db.invoices.updateOne({ _id: id, status: 'sent' }, { $set: { status: 'void' }, $inc: { version: 1 } }, { session });
    await post(db, session, {
      businessId: actor.businessId, key: `void:${id}`, kind: 'invoice_void', ref: id, by: actor.name, at: new Date(),
      memo: `Voided invoice ${invoice.number}`,
    }, book.invoiceVoid(invoice));
    await note(db, session, actor.businessId, actor.name, id, `Voided invoice ${invoice.number}`);
    return { id };
  });
}

export async function listInvoices(db: Db, actor: Actor) {
  const today = dayIn(actor.business.timeZone);
  const rows = await db.invoices.find({ businessId: actor.businessId }).sort({ createdAt: -1, _id: -1 }).limit(300).toArray();
  return { invoices: rows.map((i) => {
    const { lines, reminders, note: _n, payToken: _p, ...rest } = invoiceView(i, today);
    return { ...rest, summary: lines[0]?.description ?? '', reminderCount: reminders.length };
  }) };
}

export async function invoiceDetail(db: Db, actor: Actor, id: string) {
  const invoice = await getInvoice(db, undefined, actor, id);
  const [payments, activity] = await Promise.all([
    db.payments.find({ invoiceId: id, businessId: actor.businessId }).sort({ at: 1 }).toArray(),
    db.activity.find({ ref: id, businessId: actor.businessId }).sort({ at: -1 }).limit(50).toArray(),
  ]);
  return {
    invoice: invoiceView(invoice, dayIn(actor.business.timeZone)),
    payments: payments.map(({ _id, amountCents, excessCents, split, at }) => ({ _id, amountCents, excessCents, split, at })),
    activity: activity.map(({ _id, who, text, at }) => ({ _id, who, text, at })),
  };
}

export const listCustomers = async (db: Db, actor: Actor) => ({
  customers: (await db.customers.find({ businessId: actor.businessId }).sort({ name: 1 }).limit(500).toArray()).map(({ _id, name, email }) => ({ _id, name, email })),
});

export const openStatuses = open;
