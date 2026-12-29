import {prices} from './door-payments.mjs';
import {httpError} from './security.mjs';

export async function recordCash(db, principal, {saleId,tier,quantity,received}) {
  if (received !== true || typeof saleId !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(saleId) ||
      !prices.has(tier) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10)
    throw httpError(400,'Confirm the cash amount and number of people.');
  const operator = principal.userId ? 'admin:'+principal.userId : 'scanner:'+principal.scannerSessionId;
  const amount = prices.get(tier)*quantity;
  const saved = await db.query(`INSERT INTO admin_door_cash
      (sale_id,event_slug,operator_key,tier,quantity,amount_minor)
    SELECT $1,e.slug,$2,$3,$4,$5 FROM events e
    WHERE e.slug='nye-2026' AND e.status='published' AND now()>=e.starts_at-interval '2 hours' AND now()<e.ends_at
      AND ($6::uuid IS NULL OR EXISTS(SELECT 1 FROM scanner_sessions s
        WHERE s.id=$6 AND s.event_id=e.id AND s.revoked_at IS NULL AND s.expires_at>now()))
    ON CONFLICT (sale_id) DO NOTHING`,[saleId,operator,tier,quantity,amount,principal.scannerSessionId]);
  if (!saved.rowCount) {
    // A second statement sees a concurrent winner after ON CONFLICT waits.
    const existing = (await db.query('SELECT * FROM admin_door_cash WHERE sale_id=$1',[saleId])).rows[0];
    if (!existing) throw httpError(403,'Cash logging opens at 3pm on NYE and closes at 2am. Check your scanner access.');
    if (existing.operator_key!==operator || existing.tier!==tier || existing.quantity!==quantity || existing.amount_minor!==amount)
      throw httpError(409,'Cash reference already used. Check recent activity.');
  }
  return {recorded:true,replayed:!saved.rowCount,saleId,amount,quantity};
}
