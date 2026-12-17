import {httpError} from './security.mjs';
import {reportingBucket} from './reporting-range.mjs';

export const simulation="EXISTS (SELECT 1 FROM ticket_audit_log a WHERE a.order_id=o.id AND a.action='admin_simulated_purchase')";
export const liveTest='EXISTS (SELECT 1 FROM ticket_admin_live_tests l WHERE l.order_id=o.id)';
export const customer=`NOT (${simulation} OR ${liveTest})`;
const emailStatus="(SELECT j.status FROM email_jobs j WHERE j.order_id=o.id AND j.job_type='ticket_confirmation' ORDER BY j.created_at DESC LIMIT 1)";
const attention=`(o.admissions_hold OR o.status='refund_review' OR (o.status='paid' AND ${emailStatus} IN ('bounced','unknown','failed')) OR (o.status='pending' AND o.reserved_until<now()))`;
export function eventId(value){
 if(!value)return null;
 if(!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))throw httpError(400,'Choose a valid event.');
 return value;
}
export async function orders(db,p,download=false,recent=false){
 const page=Math.max(0,Math.min(100000,parseInt(p.get('page'),10)||0));
 const values=[eventId(p.get('event')),(p.get('q')||'').trim().slice(0,200),p.get('source')||''];
 const status=p.get('status')||'';
 const where=['($1::uuid IS NULL OR o.event_id=$1)',"($2='' OR concat_ws(' ',o.order_number,o.id,COALESCE(o.guest_email,u.email),COALESCE(o.guest_name,u.display_name),o.source_attribution->>'campaign') ILIKE '%'||$2||'%')",
 "($3='' OR COALESCE(o.source_attribution->>'source','Unrecorded')=$3)"];
 const view=p.get('view');
 if(view==='sales')where.push("o.status IN ('paid','refunded','refund_review')");
 if(view==='attempts')where.push("o.paid_at IS NULL AND o.status IN ('pending','expired','failed') AND o.created_at >= TIMESTAMPTZ '2026-12-03 00:00:00+00'");
 if(recent)where.push('o.total_minor>0');
 where.push(customer);
 if(status==='attention')where.push(attention);
 else if(status){values.push(status);where.push('o.status=$4');}
 const from=`FROM ticket_orders o LEFT JOIN users u ON u.id=o.user_id JOIN events e ON e.id=o.event_id WHERE ${where.join(' AND ')}`;
 const sort=({amount:'o.total_minor-o.refunded_minor',oldest:'o.created_at ASC,o.id',paid:'o.paid_at'})[p.get('sort')];
 const order=typeof sort==='string'?sort:'o.created_at';
 const total=recent?0:(await db.query('SELECT count(*)::int AS n '+from,values)).rows[0].n;
 if(download&&total>50000)throw httpError(400,'Narrow your selection to 50,000 orders.');
 const rows=(await db.query(`SELECT o.id,o.order_number,o.status,o.source_attribution,o.meta_consent_granted,o.total_minor,o.refunded_minor,o.admissions_hold,o.currency,o.created_at,o.paid_at,
 COALESCE(o.guest_name,u.display_name) display_name,COALESCE(o.guest_email,u.email) email,e.title event_title,
 (SELECT count(*)::int FROM tickets t WHERE t.order_id=o.id AND t.status<>'void') ticket_count,
 (SELECT count(*)::int FROM tickets t WHERE t.order_id=o.id AND t.status='checked_in') checked_in,
 (SELECT COALESCE(sum(quantity),0)::int FROM ticket_order_items WHERE order_id=o.id AND unit_price_minor>0) purchased_count,
 (SELECT COALESCE(sum(quantity),0)::int FROM ticket_order_items WHERE order_id=o.id AND unit_price_minor=0) free_count,
 ${download?'':`(SELECT json_agg(json_build_object('number',t.ticket_number,'type',t.ticket_type_name,'status',t.status,'checked',t.checked_in_at) ORDER BY t.ticket_number) FROM tickets t WHERE t.order_id=o.id) admissions,`}
 ${emailStatus} email_status,${simulation} simulated,${liveTest} live_test
 ${from} ORDER BY ${order} DESC NULLS LAST,o.id DESC LIMIT ${download?50000:recent?5:25} OFFSET ${download?0:page*25}`,values)).rows;
 return {rows,total,page};
}

export async function workerHealth(db){
 const [workers,queue]=await Promise.all([
 db.query("SELECT worker,heartbeat_at,heartbeat_at < now() - interval '2 minutes' AS stale,last_error IS NOT NULL AS last_error FROM ticket_worker_health"),
 db.query("SELECT count(*)::int overdue FROM email_jobs WHERE status IN ('pending','failed') AND attempts<5 AND available_at<now()-interval '5 minutes'")]);
 return {workers:workers.rows,emailQueue:queue.rows[0]};
}

export async function briefing(db,event){
 const events=(await db.query(`SELECT e.id,e.slug,e.title,e.starts_at,e.ends_at,e.sales_open,e.status,g.target,
 (e.starts_at AT TIME ZONE 'Europe/London')::date-(now() AT TIME ZONE 'Europe/London')::date AS days
 FROM events e LEFT JOIN admin_sales_targets g ON g.event_id=e.id
 ORDER BY (e.status='published' AND e.ends_at>now()) DESC,CASE WHEN e.ends_at>now() THEN e.starts_at END,e.starts_at DESC`)).rows;
 const selected=events.find(e=>e.id===eventId(event))||events[0];
 const id=selected?.id||null;
 const query=async sql=>(await db.query(sql,[id])).rows;
 const [summary,tiers,recent,health]=await Promise.all([
 query(`WITH sales AS (SELECT o.*,${customer} normal,${attention} attention FROM ticket_orders o WHERE o.event_id=$1)
 SELECT count(*) FILTER(WHERE normal AND status='paid' AND total_minor>0)::int paid_orders,
 COALESCE(sum(total_minor-refunded_minor) FILTER(WHERE normal AND paid_at IS NOT NULL),0) revenue_minor,
 count(*) FILTER(WHERE NOT normal AND status='paid')::int tests,
 COALESCE(sum(total_minor-refunded_minor) FILTER(WHERE NOT normal AND paid_at IS NOT NULL),0) test_minor,
 count(*) FILTER(WHERE normal AND attention)::int attention,
 array_agg(DISTINCT COALESCE(source_attribution->>'source','Unrecorded')) FILTER(WHERE normal) sources,
 (SELECT count(*) FROM users WHERE role='customer' AND created_at>=now()-interval '7 days') accounts,
 (SELECT count(*) FROM tickets t JOIN sales s ON s.id=t.order_id WHERE s.normal AND t.status<>'void')::int issued_tickets,
 (SELECT count(*) FROM tickets t JOIN sales s ON s.id=t.order_id WHERE s.normal AND t.status='checked_in')::int checked_in,
 (SELECT count(*) FROM tickets t JOIN sales s ON s.id=t.order_id WHERE s.normal AND t.status<>'void' AND s.paid_at>=now()-interval '7 days')::int pace
 FROM sales`),
 query(`SELECT tt.name,tt.is_active,tt.price_minor,tt.capacity,
 COALESCE(sum((SELECT count(*) FROM tickets t WHERE t.order_item_id=i.id AND t.status<>'void')) FILTER(WHERE ${customer}),0)::int sold,
 COALESCE(sum(i.quantity) FILTER(WHERE o.status IN ('pending','paid','refund_review')),0)::int allocated
 FROM ticket_types tt LEFT JOIN ticket_order_items i ON i.ticket_type_id=tt.id LEFT JOIN ticket_orders o ON o.id=i.order_id
 WHERE tt.event_id=$1 AND tt.archived_at IS NULL GROUP BY tt.id ORDER BY tt.sort_order`),
 orders(db,new URLSearchParams({event:id||'',status:'paid',sort:'paid'}),false,true),
 workerHealth(db)]);
 return {events,event:selected,tiers,metrics:summary[0],orders:recent.rows.slice(0,5),...health,updatedAt:new Date()};
}

export async function salesReport(db,range,id){
 const unit=reportingBucket(range),daily=unit==='day',zone=daily?'Europe/London':'UTC';
 const {rows}=await db.query(`WITH sales AS MATERIALIZED (
 SELECT o.status,o.paid_at,o.created_at,o.total_minor,o.refunded_minor,o.source_attribution,o.stripe_checkout_session_id IS NOT NULL AS session_created,
 (SELECT count(*) FROM tickets t WHERE t.order_id=o.id AND t.status<>'void') tickets
 FROM ticket_orders o WHERE ($3::uuid IS NULL OR o.event_id=$3) AND ${customer}
 AND (o.created_at >= $1 OR o.paid_at >= $1) AND o.created_at<$2
 ), paid AS (SELECT *,date_trunc($4,paid_at AT TIME ZONE $5) bucket FROM sales WHERE paid_at >= $1 AND paid_at<$2),
 series AS (SELECT stamp, count(*) FILTER(WHERE status='paid' AND total_minor>0) conversions,
 COALESCE(sum(tickets),0) tickets,COALESCE(sum(total_minor-refunded_minor),0)/100.0 revenue,
 COALESCE(sum(total_minor-refunded_minor) FILTER(WHERE status='paid' AND total_minor>0),0)/100.0 paid_net
 FROM generate_series(date_trunc($4,$1::timestamptz AT TIME ZONE $5),date_trunc($4,($2::timestamptz-interval '1 millisecond') AT TIME ZONE $5),('1 '||$4)::interval) stamp
 LEFT JOIN paid ON bucket=stamp GROUP BY stamp),
 engagement AS (
 SELECT date_trunc($4,created_at AT TIME ZONE $5) bucket, count(*) FILTER(WHERE kind='signup') signups,count(*) FILTER(WHERE kind='mix') mixes
 FROM (SELECT created_at,'signup' kind FROM signups WHERE created_at>=$1 AND created_at<$2
 UNION ALL SELECT created_at,'mix' FROM mix_entries WHERE competition_id='nye-2026' AND created_at>=$1 AND created_at<$2) activity GROUP BY 1
 ),
 sources AS (SELECT source_attribution->>'source' source,source_attribution->>'campaign' campaign,source_attribution->>'campaignId' campaign_id,
 count(*) orders,sum(tickets) tickets,sum(total_minor-refunded_minor)/100.0 revenue FROM paid WHERE status='paid' AND total_minor>0 GROUP BY 1,2,3)
 SELECT (SELECT json_agg(json_build_object('day',to_char(stamp,$6),'tickets',tickets,'revenue',revenue,'paid_net',paid_net,'conversions',conversions,'signups',COALESCE(signups,0),'mixes',COALESCE(mixes,0)) ORDER BY stamp) FROM series LEFT JOIN engagement ON bucket=stamp) AS rows,
 (SELECT json_agg(sources ORDER BY revenue DESC) FROM sources) AS sources,
 count(*)::int started,count(*) FILTER(WHERE session_created)::int sessions,
 count(*) FILTER(WHERE paid_at IS NOT NULL)::int completed,count(*) FILTER(WHERE status='expired')::int expired,
 count(*) FILTER(WHERE status='pending')::int pending,count(*) FILTER(WHERE status='failed')::int failed
 FROM sales WHERE created_at >= $1 AND total_minor>0`,[range.since,range.until,eventId(id),unit,zone,daily?'YYYY-MM-DD':'YYYY-MM-DD"T"HH24:00:00"Z"']);
 return rows[0];
}
