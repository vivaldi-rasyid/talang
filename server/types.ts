import type { Split } from '../shared/money.ts';
import type { Role } from '../shared/roles.ts';

export type Business = {
  _id: string; name: string; currency: string; timeZone: string;
  taxRateBp: number; wagesShareBp: number; remindersOn: boolean;
  nextInvoiceNo: number; nextPayRunNo: number;
  createdAt: Date; expiresAt: Date;
};
export type Member = {
  _id: string; businessId: string; name: string; role: Role; job: string;
  /** Only crew are paid by the hour. */
  rateCents: number; withholdingBp: number;
};
export type Session = { _id: string; businessId: string; memberId: string; expiresAt: Date };
export type Customer = { _id: string; businessId: string; name: string; email: string; createdAt: Date };

export type InvoiceLine = { description: string; qty: number; unitCents: number };
export type InvoiceStatus = 'draft' | 'sent' | 'part_paid' | 'paid' | 'void';
export type Reminder = { stage: number; at: Date; text: string };
export type Invoice = {
  _id: string; businessId: string; version: number;
  number: string | null; status: InvoiceStatus;
  customerId: string; customer: { name: string; email: string };
  lines: InvoiceLine[]; note: string; dueInDays: number;
  taxRateBp: number; subtotalCents: number; taxCents: number; totalCents: number; paidCents: number;
  issuedOn: string | null; dueOn: string | null;
  /** The secret part of the customer's link. Null until the invoice is sent. */
  payToken: string | null;
  reminders: Reminder[];
  createdAt: Date; createdBy: string;
};

export type Checkout = {
  _id: string; businessId: string; invoiceId: string; amountCents: number; currency: string;
  status: 'open' | 'paid' | 'closed'; providerId: string | null; url: string | null; createdAt: Date;
};
export type Payment = {
  /** The payment service's own id. Being the primary key is what makes a payment impossible to record twice. */
  _id: string; businessId: string; invoiceId: string; checkoutId: string | null;
  amountCents: number; appliedCents: number; excessCents: number; split: Split; at: Date;
};

export type AccountCode =
  | 'tank_tax' | 'tank_wages' | 'tank_free' | 'held' | 'receivable'
  | 'tax_owed' | 'wages_owed' | 'customer_credit' | 'sales' | 'wages_expense';
export type Account = { _id: string; businessId: string; code: AccountCode; balanceCents: number };
export type EntryLine = { account: AccountCode; debit: number; credit: number };
export type EntryKind = 'invoice_sent' | 'invoice_void' | 'payment' | 'payrun_approved' | 'payrun_paid' | 'move';
export type Entry = {
  _id: string; businessId: string; key: string; kind: EntryKind; memo: string; ref: string;
  lines: EntryLine[]; by: string; at: Date;
};

export type TimeEntry = {
  _id: string; businessId: string; memberId: string; day: string; minutes: number; note: string;
  payRunId: string | null; createdAt: Date;
};
export type PayItem = {
  memberId: string; name: string; minutes: number; rateCents: number;
  grossCents: number; withheldCents: number; netCents: number;
};
export type PayRun = {
  _id: string; businessId: string; number: number; through: string; status: 'draft' | 'approved' | 'paid';
  items: PayItem[]; grossCents: number; withheldCents: number; netCents: number;
  createdAt: Date; createdBy: string; approvedBy: string | null; paidAt: Date | null;
};

export type JobKind = 'checkout.check' | 'reminders.scan' | 'demo.cleanup';
export type Job = {
  _id: string; key: string; kind: JobKind; businessId: string | null; ref: string;
  status: 'waiting' | 'running' | 'done' | 'dead'; runAt: Date; attempts: number;
  lease: string | null; leaseUntil: Date | null; lastError: string | null;
  createdAt: Date; finishedAt: Date | null; expiresAt: Date | null;
};
export type NoticeOutcome = 'recorded' | 'already_recorded' | 'mismatch' | 'unknown_checkout';
export type Notice = {
  _id: string; businessId: string | null; paymentId: string; amountCents: number;
  outcome: NoticeOutcome; deliveries: number; firstAt: Date; lastAt: Date;
};
export type Activity = { _id: string; businessId: string; ref: string; who: string; text: string; at: Date };
export type Limit = { _id: string; n: number; expiresAt: Date };
