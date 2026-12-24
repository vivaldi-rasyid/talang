import { dayIn, daysBetween } from '../shared/dates.ts';
import { formatMoney } from '../shared/money.ts';
import { note } from './actor.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { openStatuses } from './invoices.ts';

/** Days late at which a reminder is written. */
export const stages = [1, 7, 14] as const;

const wording: Record<(typeof stages)[number], (o: { amount: string; days: number }) => string> = {
  1: ({ amount }) => `Just a quick note that ${amount} is now due.`,
  7: ({ amount, days }) => `${amount} is ${days} days late. Could you let me know when to expect it?`,
  14: ({ amount, days }) => `${amount} is now ${days} days late. Please pay it this week, or call me so we can agree on a plan.`,
};

/** Writes the reminder an overdue invoice has reached. A very late invoice gets one reminder, not three at once. */
export async function scanReminders(db: Db, config: Config, businessId: string, today?: string): Promise<number> {
  const business = await db.businesses.findOne({ _id: businessId });
  if (!business?.remindersOn) return 0;
  const now = today ?? dayIn(business.timeZone);
  let written = 0;
  for await (const invoice of db.invoices.find({ businessId, status: { $in: [...openStatuses] }, dueOn: { $lt: now } })) {
    const days = daysBetween(invoice.dueOn!, now);
    const stage = stages.findLast((s) => days >= s);
    if (!stage || invoice.reminders.some((r) => r.stage >= stage)) continue;
    const amount = formatMoney(invoice.totalCents - invoice.paidCents, business.currency);
    const text = `Hi ${invoice.customer.name}, this is about invoice ${invoice.number} from ${business.name}. ${wording[stage]({ amount, days })} You can see it and pay here: ${config.publicUrl}/pay/${invoice.payToken}`;
    const done = await db.invoices.updateOne(
      { _id: invoice._id, status: { $in: [...openStatuses] }, 'reminders.stage': { $ne: stage } },
      { $push: { reminders: { stage, at: new Date(), text } } });
    if (!done.modifiedCount) continue;
    await note(db, undefined, businessId, 'Talang', invoice._id, `Wrote a reminder for invoice ${invoice.number}, ${days} ${days === 1 ? 'day' : 'days'} late`);
    written++;
  }
  return written;
}
