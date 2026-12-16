import {customer} from './reporting.mjs';
import {httpError} from './security.mjs';

// One statement gives the totals, activity and closing report the same snapshot.
// Attendance is cumulative, including guests admitted before a subsequent refund.
export async function scannerStats(db, principal) {
  const row = (await db.query(`
    WITH event AS (SELECT id FROM events WHERE slug='nye-2026'),
    advance AS (
      SELECT o.id, CASE WHEN o.paid_at IS NOT NULL THEN o.total_minor-o.refunded_minor ELSE 0 END AS amount
      FROM ticket_orders o JOIN event e ON e.id=o.event_id WHERE ${customer}
    ), scans AS (
      SELECT t.checked_in_at AS at, t.ticket_number FROM tickets t JOIN advance a ON a.id=t.order_id
      WHERE t.checked_in_at IS NOT NULL
    ), door AS (
      SELECT verified_at AS at, tier, quantity, amount_minor FROM admin_door_payments WHERE event_slug='nye-2026'
    ), recent AS (
      SELECT at, ticket_number AS label, 1 AS people, NULL::int AS amount FROM scans
      UNION ALL SELECT at, tier, quantity, amount_minor FROM door
      ORDER BY at DESC LIMIT 20
    )
    SELECT now() AS updated,
      (SELECT count(*)::int FROM scans) AS scanned,
      (SELECT coalesce(sum(quantity),0)::int FROM door) AS sold,
      (SELECT coalesce(sum(amount),0)::bigint FROM advance) AS online,
      (SELECT coalesce(sum(amount_minor),0)::bigint FROM door) AS takings,
      (SELECT count(*)::int FROM door) AS payments,
      (SELECT json_agg(r ORDER BY r.at DESC) FROM recent r) AS recent,
      (SELECT json_agg(d) FROM (SELECT tier,sum(quantity)::int AS people,sum(amount_minor)::int AS amount
        FROM door GROUP BY tier) d) AS breakdown
    FROM event`)).rows[0];
  if (!row) throw httpError(404,'NYE event unavailable.');
  const {updated,scanned,sold} = row;
  const admin = !!principal.userId;
  const labels={early:'Early',standard:'Main',late:'Late'};
  const recent = (row.recent || []).map(({at,label,people,amount}) => ({
    at,people,label:amount == null ? label : 'Door · ' + labels[label],
    ...(admin && amount != null ? {amount} : {})
  }));
  const tiers=Object.keys(labels).map(tier => row.breakdown?.find(r=>r.tier===tier) || {tier,people:0,amount:0});
  const stats = {updated,scanned,sold,total:scanned+sold,recent,counts:tiers.map(({tier,people})=>({tier,people}))};
  if (admin) {
    stats.report = {advance:Number(row.online),door:Number(row.takings),payments:row.payments,
      tiers};
  }
  return stats;
}
