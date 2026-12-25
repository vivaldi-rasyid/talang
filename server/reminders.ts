import { dayIn, daysBetween } from '../shared/dates.ts';
import { formatMoney } from '../shared/money.ts';
import { note } from './actor.ts';
import type { Config } from './config.ts';
import type { Db } from './db.ts';
import { openStatuses } from './invoices.ts';
import type { Business } from './types.ts';

/** Days late at which a reminder is written. */
export const stages = [1, 7, 14] as const;

type Facts = { customer: string; number: string; business: string; amount: string; days: number; link: string };
const wording: Record<Business['lang'], (stage: (typeof stages)[number], f: Facts) => string> = {
  en: (stage, { customer, number, business, amount, days, link }) => `Hi ${customer}, this is about invoice ${number} from ${business}. ${{
    1: `Just a quick note that ${amount} is now due.`,
    7: `${amount} is ${days} days late. Could you let me know when to expect it?`,
    14: `${amount} is now ${days} days late. Please pay it this week, or call me so we can agree on a plan.`,
  }[stage]} You can see it and pay here: ${link}`,
  id: (stage, { customer, number, business, amount, days, link }) => `Halo ${customer}, ini soal tagihan ${number} dari ${business}. ${{
    1: `Tagihan ${amount} sudah jatuh tempo.`,
    7: `Tagihan ${amount} sudah lewat ${days} hari. Kira-kira kapan bisa dibayar?`,
    14: `Tagihan ${amount} sudah lewat ${days} hari. Mohon dibayar minggu ini, atau telepon saya supaya bisa diatur bersama.`,
  }[stage]} Tagihan bisa dilihat dan dibayar di sini: ${link}`,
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
    // Demos made before there were two languages have none.
    const text = wording[business.lang ?? 'en'](stage, {
      customer: invoice.customer.name, number: invoice.number!, business: business.name, amount, days, link: `${config.publicUrl}/pay/${invoice.payToken}`,
    });
    const done = await db.invoices.updateOne(
      { _id: invoice._id, status: { $in: [...openStatuses] }, 'reminders.stage': { $ne: stage } },
      { $push: { reminders: { stage, at: new Date(), text } } });
    if (!done.modifiedCount) continue;
    await note(db, undefined, businessId, 'Talang', invoice._id, { what: 'reminder_written', number: invoice.number!, days });
    written++;
  }
  return written;
}
