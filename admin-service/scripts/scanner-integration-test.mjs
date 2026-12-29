import {syncDirect,opens} from '../door-sync.mjs';
import {paymentApp} from '../door-payments.mjs';
// Isolated localhost database, no provider calls and no real emails.
import pg from 'pg';
import {randomUUID,randomBytes,createHmac} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {hash} from '../security.mjs';
const connection=new URL(process.env.DATABASE_URL);
if(!['localhost','127.0.0.1'].includes(connection.hostname))throw Error('Scanner tests require local PostgreSQL.');
const root=new pg.Client({connectionString:connection.href});await root.connect();
const name='upforit_scanner_test_'+Date.now(),key='isolated-scanner-test-key',origin='http://localhost:4312';
let db,server;
const code=id=>`v1.${id}.${createHmac('sha256',key).update(`v1.${id}`).digest('base64url')}`;
try{
 await root.query(`CREATE DATABASE ${name}`);connection.pathname='/'+name;db=new pg.Client({connectionString:connection.href});await db.connect();
 for(const file of (await readdir(new URL('../../frontend-next/migrations/',import.meta.url))).filter(n=>n.endsWith('.sql')).sort())await db.query(await readFile(new URL('../../frontend-next/migrations/'+file,import.meta.url),'utf8'));
 await db.query('CREATE TABLE signups(id serial PRIMARY KEY,email text UNIQUE NOT NULL,created_at timestamptz DEFAULT now())');
 const user=randomUUID(),token=randomBytes(32).toString('base64url'),cookie=`upforit_admin_session=${token}`;
 await db.query("INSERT INTO users(id,email,display_name,password_hash,role,email_verified_at) VALUES($1,'audit@example.invalid','Audit','unused','admin',now())",[user]);
 await db.query("INSERT INTO user_sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')",[randomUUID(),user,hash(token)]);
 server=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,DATABASE_URL:connection.href,AUTH_RATE_LIMIT_SECRET:'audit-only',TICKET_QR_SIGNING_SECRET:key,PORT:'4312',ADMIN_ORIGIN:origin,NODE_ENV:'test',APP_ENV:'testing',SENDGRID_API_KEY:''},stdio:['ignore','pipe','pipe']});
 let errors='';server.stderr.on('data',v=>{errors+=v.toString();});
 for(let i=0;i<60;i++){try{if((await fetch(origin+'/health')).ok)break;}catch{}await new Promise(r=>setTimeout(r,100));if(i===59)throw Error('Server failed: '+errors);}
 const request=(path,body,auth=cookie,sentOrigin=origin)=>fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{cookie:auth,...(body===undefined?{}:{'content-type':'application/json',origin:sentOrigin})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const scan=(ticket,requestId=randomUUID(),auth=cookie)=>request('/api/scanner/check-in',{code:code(ticket.publicId),requestId},auth);
 let counter=0;
 async function fixture(){
  const event=randomUUID(),tier=randomUUID(),order=randomUUID(),item=randomUUID(),ticket=randomUUID(),publicId=randomUUID();counter++;
  await db.query("INSERT INTO events(id,slug,title,venue_name,starts_at,ends_at,status) VALUES($1,$2,'Scanner test','Local',now()-interval '1 hour',now()+interval '2 hours','published')",[event,`scan-${event}`]);
  await db.query("INSERT INTO ticket_types(id,event_id,name,price_minor) VALUES($1,$2,'Admission',1000)",[tier,event]);
  await db.query("INSERT INTO ticket_orders(id,user_id,event_id,status,subtotal_minor,total_minor,idempotency_key,request_hash,reserved_until,paid_at,fulfilled_at,order_number) VALUES($1::uuid,$2,$3,'paid',1000,1000,$1::text,'test',now()+interval '1 day',now(),now(),$4)",[order,user,event,`TEST-${order}`]);
  await db.query("INSERT INTO ticket_order_items(id,order_id,ticket_type_id,ticket_type_name,unit_price_minor,quantity,line_total_minor) VALUES($1,$2,$3,'Admission',1000,1,1000)",[item,order,tier]);
  await db.query("INSERT INTO tickets(id,public_id,ticket_number,order_id,order_item_id,user_id,event_id,ticket_type_name,admission_index) VALUES($1,$2,$3,$4,$5,$6,$7,'Admission',1)",[ticket,publicId,`UFI-T-${String(counter).padStart(6,'0')}`,order,item,user,event]);
  return{event,order,ticket,publicId};
 }
 const first=await fixture(),second=await fixture();
 assert.equal((await request('/api/scanner/session',undefined,'')).status,401);
 assert.equal((await request('/api/scanner/check-in',{code:code(first.publicId),requestId:randomUUID()},cookie,'https://wrong.invalid')).status,403);
 assert.equal((await request('/api/scanner/check-in',{code:code(first.publicId)+'x',requestId:randomUUID()})).status,400);
 const id=randomUUID();assert.equal((await scan(first,id)).status,200);
 const replay=await scan(first,id);assert.equal(replay.status,200);assert.equal((await replay.json()).replayed,true);
 assert.equal((await scan(first)).status,409);
 assert.equal((await scan(second)).status,200); // A different event, no event selection or eventId in either request.
 const concurrent=await fixture();assert.deepEqual((await Promise.all([scan(concurrent),scan(concurrent)])).map(r=>r.status).sort(),[200,409]);
 const held=await fixture();await db.query('UPDATE ticket_orders SET admissions_hold=true WHERE id=$1',[held.order]);assert.equal((await scan(held)).status,404);
 const refunded=await fixture();await db.query("UPDATE ticket_orders SET status='refunded' WHERE id=$1",[refunded.order]);assert.equal((await scan(refunded)).status,404);
 const voided=await fixture();await db.query("UPDATE tickets SET status='void' WHERE id=$1",[voided.ticket]);assert.equal((await scan(voided)).status,409);
 const ended=await fixture();await db.query("UPDATE events SET starts_at=now()-interval '5 hours',ends_at=now()-interval '3 hours' WHERE id=$1",[ended.event]);assert.equal((await scan(ended)).status,404);
 const cancelled=await fixture();await db.query("UPDATE events SET status='cancelled' WHERE id=$1",[cancelled.event]);assert.equal((await scan(cancelled)).status,404);
 const rehearsal=await fixture();await db.query("UPDATE events SET starts_at=now()+interval '1 day',ends_at=now()+interval '2 days' WHERE id=$1",[rehearsal.event]);assert.equal((await(await scan(rehearsal)).json()).validationOnly,true);assert.equal((await db.query('SELECT status FROM tickets WHERE id=$1',[rehearsal.ticket])).rows[0].status,'valid');
 const manual=await fixture();const number=(await db.query('SELECT ticket_number FROM tickets WHERE id=$1',[manual.ticket])).rows[0].ticket_number;
 assert.equal((await request('/api/scanner/check-in',{code:number,requestId:randomUUID()})).status,200);
 assert.equal((await request('/api/scanner/enrol',{})).status,200);
 // Use a known enrolment token in the isolated database to exercise the real activation endpoint.
 const enrolId=randomUUID(),enrolToken=randomBytes(32).toString('base64url');
 await db.query("INSERT INTO scanner_enrolments(id,event_id,created_by,token_hash,expires_at,max_devices) VALUES($1,$2,$3,$4,now()+interval '10 minutes',1)",[enrolId,first.event,user,hash(enrolToken)]);
 const activation=await request('/api/scanner/activate',{token:enrolToken,label:'Door test'},'');assert.equal(activation.status,200);
 const deviceCookie=activation.headers.get('set-cookie').split(';')[0];assert.ok(deviceCookie.startsWith('upforit_scanner='));
 assert.equal((await request('/api/scanner/activate',{token:enrolToken},'')).status,409);
 const otherEvent=await fixture();assert.equal((await scan(otherEvent,randomUUID(),deviceCookie)).status,200);
 assert.equal((await request('/api/scanner/devices',undefined,deviceCookie)).status,401);
 const device=(await db.query('SELECT id FROM scanner_sessions WHERE enrolment_id=$1',[enrolId])).rows[0];
 await db.query("UPDATE events SET slug='nye-2026' WHERE id=$1",[first.event]);
 await db.query("INSERT INTO admin_door_payments(sale_id,charge_id,operator_key,event_slug,tier,quantity,amount_minor) VALUES($1,'ch_local','local','nye-2026','standard',3,4500)",[randomUUID()]);
 assert.equal((await request('/api/scanner/stats',undefined,'')).status,401);
 const stats=await(await request('/api/scanner/stats')).json();
 assert.deepEqual([stats.total,stats.scanned,stats.sold,stats.report.advance,stats.report.door,stats.report.payments],[4,1,3,1000,4500,1]);
 assert.equal(stats.recent.length,2);
 const staff=await(await request('/api/scanner/stats',undefined,deviceCookie)).json();
 assert.equal(staff.total,4);assert.equal(staff.report,undefined);assert.ok(staff.recent.every(x=>!('amount' in x)));
 const list=async()=>({data:[1000,1500,2000,30].map(amount=>({
   id:'ch_mock_'+amount,application:paymentApp,created:opens,livemode:true,paid:true,captured:true,status:'succeeded',
   amount,amount_captured:amount,amount_refunded:0,currency:'gbp',payment_method_details:{type:'card_present'}
 }))});
 await Promise.all([syncDirect(db,opens,list,async()=>new Map()),syncDirect(db,opens,list,async()=>new Map())]);
 const synced=await(await request('/api/scanner/stats')).json();
 assert.deepEqual([synced.total,synced.sold,synced.report.door,synced.report.payments],[7,6,9000,4]);
 assert.deepEqual(synced.counts.map(t=>t.people),[1,4,1]);
 assert.ok(synced.recent.some(r=>r.label==='Door · Main'));
 assert.equal(synced.doorSync,'disabled');
 const groups=async()=>({data:(await list()).data.slice(0,3).map((charge,i)=>({
   ...charge,id:'ch_group_'+i,description:String(i+2),amount:[2000,4500,8000][i],amount_captured:[2000,4500,8000][i]
 }))});
 await syncDirect(db,opens,groups,async()=>new Map());await syncDirect(db,opens,groups,async()=>new Map());
 const grouped=await(await request('/api/scanner/stats')).json();
 assert.deepEqual([grouped.total,grouped.sold,grouped.report.door,grouped.report.payments],[16,15,23500,7]);
 assert.deepEqual(grouped.counts.map(t=>t.people),[3,7,5]);
 assert.ok(grouped.recent.some(r=>r.label==='Door · Early' && r.people===2 && r.amount===2000));
 // A delayed itemised invoice corrects the initially bare £20 without duplicating revenue.
 const earlyInvoice={livemode:true,status:'paid',currency:'gbp',total:2000,amount_paid:2000,
   lines:{data:[{quantity:2,amount:2000,pricing:{price_details:{product:'prod_Vp4iT5Of48ri37'}}}]}};
 await syncDirect(db,opens,list,async()=>new Map([['ch_mock_2000',earlyInvoice]]));
 const corrected=await(await request('/api/scanner/stats')).json();
 assert.deepEqual([corrected.total,corrected.report.door,corrected.report.payments],[17,23500,7]);
 assert.deepEqual(corrected.counts.map(t=>t.people),[5,7,4]);
 const cash={saleId:randomUUID(),tier:'standard',quantity:3,received:true,amount:1};
 const logCash=(entry=cash,auth=deviceCookie,from=origin)=>request('/api/scanner/cash',entry,auth,from);
 assert.equal((await logCash(cash,'')).status,401);
 assert.equal((await logCash(cash,deviceCookie,'https://wrong.invalid')).status,403);
 for(const invalid of [{quantity:0},{quantity:11},{quantity:1.5},{tier:'unknown'},{received:false},{saleId:'invalid'}])
   assert.equal((await logCash({...cash,...invalid})).status,400);
 const receipts=await Promise.all([logCash(),logCash()].map(async result=>(await result).json()));
 assert.deepEqual(receipts.map(r=>r.replayed).sort(),[false,true]);
 assert.ok(receipts.every(r=>r.amount===4500 && r.recorded));
 assert.equal((await logCash({...cash,quantity:2})).status,409);
 assert.equal((await logCash(cash,cookie)).status,409);
 const adminCash=await logCash({...cash,saleId:randomUUID(),tier:'late',quantity:1},cookie);
 assert.equal((await adminCash.json()).amount,2000);
 const withCash=await(await request('/api/scanner/stats')).json();
 assert.deepEqual([withCash.total,withCash.sold,withCash.cashPeople,withCash.report.cash,withCash.report.cashPayments,withCash.report.door,withCash.report.payments],[21,20,4,6500,2,30000,9]);
 assert.deepEqual(withCash.counts.map(t=>t.people),[5,10,5]);
 for(const auth of ['',deviceCookie])assert.equal((await request('/api/door-report.csv',undefined,auth)).status,401);
 const download=await request('/api/door-report.csv');
 assert.equal(download.status,200);
 assert.match(download.headers.get('content-disposition'),/UPFORIT-NYE-2026-door-report.csv/);
 const csv=await download.text();
 for(const line of ['"Total admitted","21"','"Cash (2 payments)","65.00"','"Door card (7 payments)","235.00"','"Door total","300.00"','"Combined sales","310.00"'])
   assert.ok(csv.includes(line),line);
 const staffCash=await(await request('/api/scanner/stats',undefined,deviceCookie)).json();
 assert.equal(staffCash.report,undefined);
 assert.ok(staffCash.recent.some(r=>r.label==='Cash · Main' && r.people===3 && !('amount' in r)));
 // Cash and advance scanner live admission share the two-hour pre-doors gate.
 const preDoorsTicket=await fixture();
 await db.query("UPDATE events SET starts_at=now()+interval '2 hours 1 minute',ends_at=now()+interval '4 hours' WHERE id=$1",[preDoorsTicket.event]);
 assert.equal((await(await scan(preDoorsTicket)).json()).validationOnly,true);
 await db.query("UPDATE events SET starts_at=now()+interval '2 hours' WHERE id=$1",[preDoorsTicket.event]);
 assert.equal((await(await scan(preDoorsTicket)).json()).ticket.status,'checked_in');
 await db.query("UPDATE events SET starts_at=now()+interval '2 hours 1 minute',ends_at=now()+interval '4 hours' WHERE id=$1",[first.event]);
 assert.equal((await(await request('/api/scanner/stats',undefined,deviceCookie)).json()).cashOpen,false);
 assert.equal((await logCash({...cash,saleId:randomUUID()})).status,403);
 assert.equal((await(await logCash()).json()).replayed,true);
 await db.query("UPDATE events SET starts_at=now()+interval '2 hours' WHERE id=$1",[first.event]);
 assert.equal((await(await request('/api/scanner/stats',undefined,deviceCookie)).json()).cashOpen,true);
 const preDoorsCash=await logCash({...cash,saleId:randomUUID(),tier:'early',quantity:2});
 assert.equal(preDoorsCash.status,200);
 assert.equal((await preDoorsCash.json()).amount,2000);
 const preDoorsStats=await(await request('/api/scanner/stats')).json();
 assert.equal(preDoorsStats.cashPeople-withCash.cashPeople,2);
 assert.equal(preDoorsStats.report.cash-withCash.report.cash,2000);
 await db.query("UPDATE events SET starts_at=now()-interval '3 hours',ends_at=now()-interval '1 minute' WHERE id=$1",[first.event]);
 assert.equal((await(await request('/api/scanner/stats',undefined,deviceCookie)).json()).cashOpen,false);
 assert.equal((await logCash({...cash,saleId:randomUUID()})).status,403);
 assert.equal((await(await logCash()).json()).replayed,true);
 await db.query("UPDATE events SET starts_at=now()-interval '1 hour',ends_at=now()+interval '2 hours' WHERE id=$1",[first.event]);
 assert.equal((await request('/api/scanner/revoke',{id:device.id})).status,200);
 assert.equal((await logCash()).status,401);
 assert.equal((await scan(await fixture(),randomUUID(),deviceCookie)).status,401);
 assert.equal((await request('/api/scanner/stats',undefined,deviceCookie)).status,401);
 assert.equal((await request('/api/scanner/enrol',{sessionId:device.id})).status,200);
 const html=await(await fetch(origin+'/scan')).text();assert.ok(!html.includes('<select'));assert.ok(html.includes('Scan QR code'));assert.ok(!html.includes('end-of-night CSV'));
 assert.equal((await fetch(origin+'/vendor/zxing-browser.min.js')).status,200);
 await db.query("UPDATE users SET role='customer' WHERE id=$1",[user]);assert.equal((await scan(await fixture())).status,401);
 console.log('PASS: cash recording, replay, authorisation, time gates and reporting, event-free admin/delegated scans, signed QR, manual fallback, replay recovery, simultaneous scans, held/refunded/void/expired/cancelled rejection, rehearsal, same-origin/auth checks, enrolment, device limit, revocation, relink creation, role revocation, scanner HTML and camera bundle.');
}finally{
 if(server&&server.exitCode===null&&server.signalCode===null){const exit=new Promise(r=>server.once('exit',r));server.kill('SIGTERM');await exit;}
 if(db)await db.end();await root.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);await root.end();
}
