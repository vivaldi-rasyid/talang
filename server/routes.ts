import { z } from 'zod';
import { permissions } from '../shared/roles.ts';
import { createDemo } from './demo.ts';
import { draftInput, suggestDraft } from './drafts.ts';
import { notFound } from './errors.ts';
import { endSession, limit, route, startSession, type Route } from './http.ts';
import * as invoices from './invoices.ts';
import { retryJob } from './jobs.ts';
import { ledgerPage } from './ledger.ts';
import { describeMe, moveInput, moveMoney, overview, saveSettings, settingsInput, status } from './overview.ts';
import * as payments from './payments.ts';
import * as payroll from './payroll.ts';

const visitor = (req: { ip?: string | undefined }) => req.ip ?? 'unknown';

export const routes: Route[] = [
  // Session
  route({
    method: 'post', path: '/demo', access: 'public', summary: 'Create a private demo business and open it, as the owner unless another role is named',
    body: z.strictObject({ lang: z.enum(['id', 'en']).default('en'), role: z.enum(['owner', 'bookkeeper', 'crew']).default('owner') }),
    handle: async (c) => {
      await limit(c, 'demo', visitor(c.req), 20, 3600);
      await endSession(c, c.req, c.res);
      const demo = await createDemo(c.db, c.config, c.body.lang);
      await startSession(c, c.res, { businessId: demo.businessId, memberId: demo.members.find((m) => m.role === c.body.role)!._id, expiresAt: demo.expiresAt });
    },
  }),
  route({ method: 'get', path: '/session', access: 'public', summary: 'Is a demo open in this browser?', handle: async ({ actor }) => ({ open: actor !== null }) }),
  route({
    method: 'get', path: '/me', access: 'member', summary: 'Who you are, and who else is in this demo',
    handle: ({ db, actor }) => describeMe(db, actor),
  }),
  route({
    method: 'post', path: '/me/view-as', access: 'member', summary: 'Demo only: continue as another person in the same business', body: z.strictObject({ memberId: z.string().max(60) }),
    handle: async (c) => {
      const member = await c.db.members.findOne({ _id: c.body.memberId, businessId: c.actor.businessId });
      if (!member) throw notFound('Person');
      await endSession(c, c.req, c.res);
      await startSession(c, c.res, { businessId: c.actor.businessId, memberId: member._id, expiresAt: c.actor.business.expiresAt });
    },
  }),
  route({ method: 'delete', path: '/me', access: 'member', summary: 'Leave the demo', handle: (c) => endSession(c, c.req, c.res) }),

  // Money
  route({ method: 'get', path: '/overview', access: 'overview.read', summary: 'Tanks, open invoices and recent activity', handle: ({ db, actor }) => overview(db, actor) }),
  route({ method: 'post', path: '/moves', access: 'money.move', summary: 'Move money between tanks', body: moveInput, handle: ({ db, actor, body }) => moveMoney(db, actor, body) }),
  route({
    method: 'get', path: '/ledger', access: 'ledger.read', summary: 'Entries, newest first, with every balance. Page with ?before=',
    handle: ({ db, actor, req }) => ledgerPage(db, actor.businessId, typeof req.query.before === 'string' ? req.query.before : undefined),
  }),
  route({ method: 'put', path: '/settings', access: 'settings.write', summary: 'Tax rate, wages share and reminders', body: settingsInput, handle: ({ db, actor, body }) => saveSettings(db, actor, body) }),

  // Invoices
  route({ method: 'get', path: '/customers', access: 'invoices.read', summary: 'All customers', handle: ({ db, actor }) => invoices.listCustomers(db, actor) }),
  route({ method: 'get', path: '/invoices', access: 'invoices.read', summary: 'All invoices, newest first', handle: ({ db, actor }) => invoices.listInvoices(db, actor) }),
  route({ method: 'post', path: '/invoices', access: 'invoices.write', summary: 'Save a new draft', body: invoices.invoiceInput, handle: ({ db, actor, body }) => invoices.createInvoice(db, actor, body) }),
  route({
    method: 'post', path: '/invoices/suggest', access: 'invoices.write', summary: 'Read a pasted message and suggest a draft. Saves nothing', body: draftInput,
    handle: async (c) => {
      await limit(c, 'suggest', c.actor.businessId, 30, 3600);
      return suggestDraft(c.config, c.log, c.body.text, (await invoices.listCustomers(c.db, c.actor)).customers, c.actor.business.currency);
    },
  }),
  route({ method: 'get', path: '/invoices/:id', access: 'invoices.read', summary: 'One invoice with its payments and history', handle: ({ db, actor, params }) => invoices.invoiceDetail(db, actor, params.id!) }),
  route({
    method: 'put', path: '/invoices/:id', access: 'invoices.write', summary: 'Change a draft. Fails if someone else saved it first', body: invoices.invoiceInput.extend({ version: z.int() }),
    handle: ({ db, actor, params, body: { version, ...input } }) => invoices.updateInvoice(db, actor, params.id!, input, version),
  }),
  route({ method: 'delete', path: '/invoices/:id', access: 'invoices.write', summary: 'Delete a draft', handle: ({ db, actor, params }) => invoices.deleteDraft(db, actor, params.id!) }),
  route({ method: 'post', path: '/invoices/:id/send', access: 'invoices.write', summary: 'Number the invoice, book the sale and make the customer’s link', handle: ({ db, actor, params }) => invoices.sendInvoice(db, actor, params.id!) }),
  route({ method: 'post', path: '/invoices/:id/void', access: 'invoices.void', summary: 'Cancel an unpaid invoice', handle: ({ db, actor, params }) => invoices.voidInvoice(db, actor, params.id!) }),

  // Pay
  route({ method: 'get', path: '/pay-runs', access: 'payroll.read', summary: 'Pay runs, and hours that aren’t in one yet', handle: ({ db, actor }) => payroll.listRuns(db, actor) }),
  route({ method: 'post', path: '/pay-runs', access: 'payroll.prepare', summary: 'Collect unpaid hours into a pay run', body: payroll.runInput, handle: ({ db, actor, body }) => payroll.prepareRun(db, actor, body.through) }),
  route({ method: 'get', path: '/pay-runs/:id', access: 'payroll.read', summary: 'One pay run', handle: ({ db, actor, params }) => payroll.runDetail(db, actor, params.id!) }),
  route({ method: 'delete', path: '/pay-runs/:id', access: 'payroll.prepare', summary: 'Discard a pay run that isn’t approved and free its hours', handle: ({ db, actor, params }) => payroll.discardRun(db, actor, params.id!) }),
  route({ method: 'post', path: '/pay-runs/:id/approve', access: 'payroll.approve', summary: 'Approve a pay run', handle: ({ db, actor, params }) => payroll.approveRun(db, actor, params.id!) }),
  route({ method: 'post', path: '/pay-runs/:id/pay', access: 'payroll.approve', summary: 'Pay the crew from the wages tank. Refused if the tank is short', handle: ({ db, actor, params }) => payroll.payRun(db, actor, params.id!) }),
  route({ method: 'get', path: '/hours', access: 'hours.own', summary: 'Your own hours and payslips', handle: ({ db, actor }) => payroll.myHours(db, actor) }),
  route({ method: 'post', path: '/hours', access: 'hours.own', summary: 'Log your hours', body: payroll.hoursInput, handle: ({ db, actor, body }) => payroll.logHours(db, actor, body) }),
  route({ method: 'delete', path: '/hours/:id', access: 'hours.own', summary: 'Remove hours that aren’t in a pay run', handle: ({ db, actor, params }) => payroll.removeHours(db, actor, params.id!) }),

  // Status
  route({ method: 'get', path: '/status', access: 'status.read', summary: 'Health, background tasks, payment notices and a full check of the books', handle: ({ db, config, actor }) => status(db, config, actor) }),
  route({ method: 'post', path: '/jobs/:id/retry', access: 'jobs.retry', summary: 'Restart a task that gave up', handle: ({ db, actor, params }) => retryJob(db, actor.businessId, params.id!) }),

  // For the customer, who has a link and no login
  route({ method: 'get', path: '/public/invoices/:token', access: 'public', summary: 'The invoice behind a customer’s link', handle: ({ db, params }) => payments.publicInvoice(db, params.token!) }),
  route({
    method: 'post', path: '/public/invoices/:token/checkouts', access: 'public', summary: 'Start paying all or part of it', body: z.strictObject({ amountCents: z.int().positive() }),
    handle: async (c) => {
      await limit(c, 'checkout', c.params.token!, 30, 3600);
      return payments.startCheckout(c.db, c.config, c.params.token!, c.body.amountCents);
    },
  }),
  route({
    method: 'get', path: '/public/invoices/:token/checkouts/:id', access: 'public', summary: 'Has the payment landed? ?ask=1 asks the payment service directly',
    handle: ({ db, config, params, req }) => payments.checkoutStatus(db, config, params.token!, params.id!, req.query.ask === '1'),
  }),

  route({ method: 'get', path: '/openapi.json', access: 'public', summary: 'This list in OpenAPI format', handle: async () => openApi() }),
];

export function openApi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const r of routes) {
    const path = `/api${r.path.replace(/:(\w+)/g, '{$1}')}`;
    (paths[path] ??= {})[r.method] = {
      summary: r.summary,
      'x-access': r.access === 'public' ? 'anyone' : r.access === 'member' ? 'anyone in the business' : permissions[r.access].join(', '),
      security: r.access === 'public' ? [] : [{ session: [] }],
      parameters: [...r.path.matchAll(/:(\w+)/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } })),
      ...(r.body && { requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(r.body, { io: 'input', unrepresentable: 'any' }) } } } }),
      responses: { 200: { description: 'Done' }, default: { description: 'An error with a code and a message', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } } },
    };
  }
  return {
    openapi: '3.1.0', info: { title: 'Talang API', version: '0.1.0', description: 'Money is in whole cents, quantities in hundredths, rates in basis points.' }, paths,
    components: {
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'talang_session' } },
      schemas: { Error: { type: 'object', properties: { error: { type: 'object', properties: { code: { type: 'string' }, message: { type: 'string' }, details: { type: 'object' } } } } } },
    },
  };
}
