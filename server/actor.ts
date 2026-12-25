import type { ClientSession } from 'mongodb';
import type { Role } from '../shared/roles.ts';
import { newId, type Db } from './db.ts';
import type { Business, Happening } from './types.ts';

/** Who is asking, taken from the session cookie. Services only ever see data through `businessId`. */
export type Actor = { businessId: string; memberId: string; name: string; role: Role; business: Business };

export const note = (db: Db, session: ClientSession | undefined, businessId: string, who: string, ref: string, did: Happening) =>
  db.activity.insertOne({ _id: newId('act'), businessId, ref, who, did, at: new Date() }, { session });
