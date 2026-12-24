import { formatMoney, splitPayment } from '../shared/money.ts';
import { dayIn } from '../shared/dates.ts';
import { note } from './actor.ts';
import type { Config } from './config.ts';
import { inTransaction, newId, type Db } from './db.ts';
import { AppError, conflict, isDuplicateKey, notFound } from './errors.ts';
import { invoiceView, isOpen } from './invoices.ts';
import { addJob } from './jobs.ts';
import { createCheckout, getCheckout } from './kran-client.ts';
import { book, post } from './ledger.ts';
import type { Invoice, NoticeOutcome } from './types.ts';

async function byToken(db: Db, token: string): Promise<Invoice> {
  const invoice = await db.invoices.findOne({ payToken: token });
  if (!invoice) throw notFound('Invoice');
  return invoice;
}

/** What the customer sees. Built field by field, so nothing internal can slip into a page without a login. */
export async function publicInvoice(db: Db, token: string) {
  const i = await byToken(db, token);
  const business = await db.businesses.findOne({ _id: i.businessId });
  if (!business) throw notFound('Invoice');
  const v = invoiceView(i, dayIn(business.timeZone));
  const payments = await db.payments.find({ invoiceId: i._id }).sort({ at: 1 }).toArray();
  return {
    business: business.name, currency: business.currency,
    number: v.number, status: v.status, customer: v.customer.name, lines: v.lines, note: v.note, issuedOn: v.issuedOn, dueOn: v.dueOn,
    taxRateBp: v.taxRateBp, subtotalCents: v.subtotalCents, taxCents: v.taxCents, totalCents: v.totalCents,
    paidCents: v.paidCents, remainingCents: v.remainingCents, overdueDays: v.overdueDays,
    payments: payments.map((p) => ({ at: p.at, amountCents: p.amountCents })),
  };
}

export async function startCheckout(db: Db, config: Config, token: string, amountCents: number) {
  const invoice = await byToken(db, token);
  if (!isOpen(invoice)) throw conflict('not_payable', invoice.status === 'paid' ? 'This invoice is already paid.' : 'This invoice was cancelled.');
  const remaining = invoice.totalCents - invoice.paidCents;
  if (amountCents > remaining) throw conflict('too_much', `Only ${formatMoney(remaining)} is left to pay.`, { remainingCents: remaining });
  if (amountCents < Math.min(100, remaining)) throw new AppError(400, 'too_little', 'The smallest payment is $1.00.');
  const business = (await db.businesses.findOne({ _id: invoice.businessId }))!;

  // Saved before calling the payment service, so an answer that gets lost still leaves a trace here.
  const id = newId('chk');
  await db.checkouts.insertOne({
    _id: id, businessId: invoice.businessId, invoiceId: invoice._id, amountCents, currency: business.currency,
    status: 'open', providerId: null, url: null, createdAt: new Date(),
  });
  try {
    const made = await createCheckout(config, {
      reference: id, amountCents, currency: business.currency,
      description: `${business.name}, invoice ${invoice.number}`, returnUrl: `${config.publicUrl}/pay/${token}?checkout=${id}`,
    });
    await db.checkouts.updateOne({ _id: id }, { $set: { providerId: made.id, url: made.url } });
    // If the notice about this payment never arrives, this job asks for the result instead.
    await addJob(db, { key: `check:${id}`, kind: 'checkout.check', businessId: invoice.businessId, ref: id, runAt: new Date(Date.now() + 20_000) });
    return { url: made.url };
  } catch (cause) {
    await db.checkouts.updateOne({ _id: id }, { $set: { status: 'closed' } });
    throw new AppError(502, 'payment_service_down', 'The payment service isn’t answering. Nothing was charged. Try again in a minute.', { cause: String(cause) });
  }
}

export type PaidCheckout = { paymentId: string; reference: string; amountCents: number; currency: string };

/**
 * The only place a customer payment enters the books. It is called by notices (which can arrive twice, late or at the
 * same moment) and by the job that asks for results, so calling it again with the same payment must change nothing.
 */
export async function recordPayment(db: Db, paid: PaidCheckout): Promise<{ outcome: NoticeOutcome; businessId: string | null }> {
  try {
    return await inTransaction(db, async (session) => {
      const checkout = await db.checkouts.findOne({ _id: paid.reference }, { session });
      if (!checkout) return { outcome: 'unknown_checkout' as const, businessId: null };
      const { businessId } = checkout;
      if (await db.payments.findOne({ _id: paid.paymentId }, { session })) return { outcome: 'already_recorded' as const, businessId };
      if (paid.amountCents !== checkout.amountCents || paid.currency !== checkout.currency) return { outcome: 'mismatch' as const, businessId };

      const invoice = (await db.invoices.findOne({ _id: checkout.invoiceId }, { session }))!;
      const business = (await db.businesses.findOne({ _id: businessId }, { session }))!;
      // The money has already arrived, so it is always booked. Whatever the invoice can't take is held to give back.
      const applied = isOpen(invoice) ? Math.min(paid.amountCents, invoice.totalCents - invoice.paidCents) : 0;
      const excess = paid.amountCents - applied;
      const split = applied
        ? splitPayment({ totalCents: invoice.totalCents, taxCents: invoice.taxCents, paidBeforeCents: invoice.paidCents, amountCents: applied, wagesShareBp: business.wagesShareBp })
        : { tax: 0, wages: 0, free: 0 };
      const at = new Date();

      await db.payments.insertOne({
        _id: paid.paymentId, businessId, invoiceId: invoice._id, checkoutId: checkout._id,
        amountCents: paid.amountCents, appliedCents: applied, excessCents: excess, split, at,
      }, { session });
      if (applied) {
        const paidCents = invoice.paidCents + applied;
        await db.invoices.updateOne({ _id: invoice._id }, {
          $set: { paidCents, status: paidCents === invoice.totalCents ? 'paid' : 'part_paid' }, $inc: { version: 1 },
        }, { session });
      }
      await db.checkouts.updateOne({ _id: checkout._id }, { $set: { status: 'paid' } }, { session });
      await post(db, session, {
        businessId, key: `payment:${paid.paymentId}`, kind: 'payment', ref: invoice._id, by: invoice.customer.name, at,
        memo: `Payment for invoice ${invoice.number}`,
      }, book.payment(split, applied, excess));
      await note(db, session, businessId, invoice.customer.name, invoice._id,
        `Paid ${formatMoney(paid.amountCents, business.currency)} on invoice ${invoice.number}` + (excess ? `. ${formatMoney(excess, business.currency)} too much is held to give back` : ''));
      return { outcome: 'recorded' as const, businessId };
    });
  } catch (e) {
    // Two copies raced and the other one won.
    if (isDuplicateKey(e)) return { outcome: 'already_recorded', businessId: (await db.checkouts.findOne({ _id: paid.reference }))?.businessId ?? null };
    throw e;
  }
}

/** Asks the payment service how a checkout ended. Returns true when there is nothing left to wait for. */
export async function checkCheckout(db: Db, config: Config, id: string): Promise<boolean> {
  const checkout = await db.checkouts.findOne({ _id: id });
  if (!checkout || checkout.status !== 'open' || !checkout.providerId) return true;
  const remote = await getCheckout(config, checkout.providerId);
  if (remote.status === 'open') return false;
  if (remote.status === 'paid' && remote.paymentId) {
    await recordPayment(db, { paymentId: remote.paymentId, reference: id, amountCents: remote.amountCents, currency: remote.currency });
  } else {
    await db.checkouts.updateOne({ _id: id, status: 'open' }, { $set: { status: 'closed' } });
  }
  return true;
}

/** Lets the customer's page find out whether its payment has landed. `ask` skips the wait for the notice. */
export async function checkoutStatus(db: Db, config: Config, token: string, checkoutId: string, ask: boolean) {
  const invoice = await byToken(db, token);
  const find = () => db.checkouts.findOne({ _id: checkoutId, invoiceId: invoice._id });
  let checkout = await find();
  if (!checkout) throw notFound('Payment');
  if (ask && checkout.status === 'open') {
    await checkCheckout(db, config, checkoutId).catch(() => {}); // the background job keeps trying
    checkout = (await find())!;
  }
  return { status: checkout.status, amountCents: checkout.amountCents };
}
