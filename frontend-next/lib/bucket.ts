import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { getPool } from "./db";
import { publicTicketSalesOpen } from "./event-visibility";
import type { AuthUser } from "./auth";
import { BUCKET_SLUG, BucketError, type BucketStatus, type BucketEntryDetails } from "./bucket-shared";
import { bucketRegistrationEvent, type BucketTrackingContext } from "./meta-bucket";
import { insertMetaConversionJob } from "./meta-jobs";

type DB = Pick<PoolClient, "query">;
type EventRow = { id: string; status: string; sales_open: boolean; entry_open: boolean; draw_open: boolean };
// Re-evaluate current admission entitlement, including refunds/disputes, for every use.
const validTicket = `t.status IN ('valid','checked_in') AND o.status IN ('paid','refund_review') AND NOT o.admissions_hold
  AND t.event_id=o.event_id AND t.user_id=o.user_id`;
async function eventInfo(db: DB, lock = false) {
  return (await db.query<EventRow>(`SELECT id,status,sales_open,
    (status='published' AND sales_open AND clock_timestamp()<starts_at) AS entry_open,
    (status='published' AND clock_timestamp()>=starts_at AND clock_timestamp()<LEAST(ends_at,starts_at+interval '2 hours')) AS draw_open
    FROM events WHERE slug=$1 ${lock ? 'FOR UPDATE' : ''}`, [BUCKET_SLUG])).rows[0];
}
async function entitlement(db: DB, userId: string, eventId: string) {
  return (await db.query<{ id: string }>(`SELECT t.id FROM tickets t JOIN ticket_orders o ON o.id=t.order_id
    WHERE t.user_id=$1 AND t.event_id=$2 AND ${validTicket} ORDER BY t.created_at,t.id LIMIT 1`, [userId,eventId])).rows[0];
}
export async function bucketStatus(user: AuthUser | null, db: DB = getPool()): Promise<BucketStatus> {
  if (!publicTicketSalesOpen() || process.env.TICKETING_ENABLED !== "true") return {state:"upcoming"};
  const event = await eventInfo(db);
  if (event?.status === 'draft') return { state: 'upcoming' };
  if (!event || event.status !== 'published') return { state: 'closed' };
  if (!user) return { state: event.entry_open ? 'signed-out' : 'closed' };
  if (!user.emailVerified) return { state: event.entry_open ? 'verify-email' : 'closed' };
  const entry = (await db.query<{ dj_name: string; ticket_id: string; status: NonNullable<BucketStatus['entryStatus']> }>(
    'SELECT dj_name,status,ticket_id FROM bucket_entries WHERE event_id=$1 AND user_id=$2', [event.id,user.id])).rows[0];
  const ticket = await entitlement(db,user.id,event.id);
  if (entry) {
    const guestTicket = !ticket && (await db.query(`SELECT 1 FROM tickets t JOIN ticket_orders o ON o.id=t.order_id
      WHERE t.id=$1 AND t.event_id=$2 AND t.event_id=o.event_id AND t.user_id IS NULL AND o.user_id IS NULL
        AND t.status IN ('valid','checked_in') AND o.status IN ('paid','refund_review') AND NOT o.admissions_hold
        AND lower(trim(o.guest_email))=lower(trim($3))`,[entry.ticket_id,event.id,user.email])).rowCount;
    return {state:ticket || guestTicket ? 'entered' : 'ticket-inactive',djName:entry.dj_name,entryStatus:entry.status};
  }
  if (!event.entry_open) return { state:'closed' };
  return { state: ticket ? 'eligible' : 'no-ticket' };
}
async function audit(db: DB, entryId: string, actorId: string, action: string) {
  await db.query('INSERT INTO bucket_audit(id,entry_id,actor_id,action) VALUES($1,$2,$3,$4)', [randomUUID(),entryId,actorId,action]);
}
export async function enterBucket(user: AuthUser, details: BucketEntryDetails, tracking?: BucketTrackingContext) {
  if (!user.emailVerified) throw new BucketError('Verify your email before entering.',403);
  const db = await getPool().connect();
  try {
    await db.query('BEGIN');
    // The event lock serializes submissions and draws, including duplicate POSTs.
    const event = await eventInfo(db,true);
    if (!event) throw new BucketError('Entries are closed.',409);
    const status = await bucketStatus(user,db);
    if (status.state === 'entered') { await db.query('COMMIT'); return status; }
    if (status.state === 'closed') throw new BucketError('Entries are closed. The draw starts at doors.',409);
    if (status.state !== 'eligible') throw new BucketError('A valid NYE ticket on your account is required.',403);
    const ticket = await entitlement(db,user.id,event.id);
    if (!ticket) throw new BucketError('Your ticket is no longer eligible.',403);
    const id = randomUUID();
    await db.query('INSERT INTO bucket_entries(id,event_id,user_id,ticket_id,dj_name,full_name,email,phone,attendance_confirmed_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now())',[id,event.id,user.id,ticket.id,details.djName,details.fullName,user.email,details.phone]);
    await audit(db,id,user.id,'entered');
    const conversion = bucketRegistrationEvent(id, user, tracking);
    if (conversion) await insertMetaConversionJob(db, conversion);
    await db.query('COMMIT');
    return {state:'entered',djName:details.djName,entryStatus:'entered',...(conversion ? {meta:{eventId:conversion.eventId}} : {})} satisfies BucketStatus;
  } catch(e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
}
