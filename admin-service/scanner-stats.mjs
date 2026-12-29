import {customer} from './reporting.mjs';
import {csvCell,httpError} from './security.mjs';

const labels={early:'Early',standard:'Main',late:'Late'};

export function doorReportCsv(stats,sync) {
  const {report:r,scanned,sold,cashPeople,total,updated}=stats;
  const gbp=minor=>(minor/100).toFixed(2);
  const rows=[
    ['NYE 2026','As of UTC',updated.toISOString()],['Payment app sync',sync],
    ['Admissions','People'],['Advance scans',scanned],['Cash entries',cashPeople],
    ['Door card entries',sold-cashPeople],['Total door entries',sold],['Total admitted',total],
    ['Sales','GBP'],['Advance sales',gbp(r.advance)],['Cash ('+r.cashPayments+' payments)',gbp(r.cash)],
    ['Door card ('+(r.payments-r.cashPayments)+' payments)',gbp(r.door-r.cash)],['Door total',gbp(r.door)],
    ...r.tiers.map(t=>[labels[t.tier]+' × '+t.people,gbp(t.amount)]),
    ['Combined sales',gbp(r.advance+r.door)],
    ['Advance after recorded refunds. Door gross. Fees and later door refunds excluded.']
  ];
  return rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
}

// One statement gives the totals, activity and closing report the same snapshot.
// Attendance is cumulative, including guests admitted before a subsequent refund.
export async function scannerStats(db, principal) {
  const row = (await db.query(`
    WITH event AS (SELECT id,status='published' AND now()>=starts_at-interval '2 hours' AND now()<ends_at AS cash_open FROM events WHERE slug='nye-2026'),
    advance AS (
      SELECT o.id, CASE WHEN o.paid_at IS NOT NULL THEN o.total_minor-o.refunded_minor ELSE 0 END AS amount
      FROM ticket_orders o JOIN event e ON e.id=o.event_id WHERE ${customer}
    ), scans AS (
      SELECT t.checked_in_at AS at, t.ticket_number FROM tickets t JOIN advance a ON a.id=t.order_id
      WHERE t.checked_in_at IS NOT NULL
    ), door AS (
      SELECT verified_at AS at, tier, quantity, amount_minor, false AS cash FROM admin_door_payments WHERE event_slug='nye-2026'
      UNION ALL
      SELECT recorded_at, tier, quantity, amount_minor, true FROM admin_door_cash WHERE event_slug='nye-2026'
    ), recent AS (
      SELECT at, ticket_number AS label, 1 AS people, NULL::int AS amount, false AS cash FROM scans
      UNION ALL SELECT at, tier, quantity, amount_minor, cash FROM door
      ORDER BY at DESC LIMIT 20
    )
    SELECT now() AS updated, cash_open,
      (SELECT count(*)::int FROM door WHERE cash) AS cash_payments,
      (SELECT coalesce(sum(quantity),0)::int FROM door WHERE cash) AS cash_people,
      (SELECT coalesce(sum(amount_minor),0)::bigint FROM door WHERE cash) AS cash_minor,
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
  const recent = (row.recent || []).map(({at,label,people,amount,cash}) => ({
    at,people,label:amount == null ? label : (cash ? 'Cash · ' : 'Door · ') + labels[label],
    ...(admin && amount != null ? {amount} : {})
  }));
  const tiers=Object.keys(labels).map(tier => row.breakdown?.find(r=>r.tier===tier) || {tier,people:0,amount:0});
  const stats = {updated,scanned,sold,cashOpen:row.cash_open,cashPeople:row.cash_people,total:scanned+sold,recent,counts:tiers.map(({tier,people})=>({tier,people}))};
  if (admin) {
    stats.report = {advance:Number(row.online),door:Number(row.takings),payments:row.payments,cash:Number(row.cash_minor),cashPayments:row.cash_payments,
      tiers};
  }
  return stats;
}
