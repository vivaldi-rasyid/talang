export type Role = 'owner' | 'bookkeeper' | 'crew';

/** Who may do what. The server checks this table on every request; the web app only uses it to hide buttons. */
export const permissions = {
  'overview.read': ['owner', 'bookkeeper'],
  'invoices.read': ['owner', 'bookkeeper'],
  'invoices.write': ['owner', 'bookkeeper'],
  'invoices.void': ['owner'],
  'ledger.read': ['owner', 'bookkeeper'],
  'money.move': ['owner'],
  'payroll.read': ['owner', 'bookkeeper'],
  'payroll.prepare': ['owner', 'bookkeeper'],
  'payroll.approve': ['owner'],
  'hours.own': ['crew'],
  'status.read': ['owner', 'bookkeeper'],
  'jobs.retry': ['owner'],
  'settings.write': ['owner'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof permissions;

export const can = (role: Role, permission: Permission) => (permissions[permission] as readonly Role[]).includes(role);
