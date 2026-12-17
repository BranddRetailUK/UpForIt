import test from 'node:test';
import assert from 'node:assert/strict';
import {orders,workerHealth} from '../reporting.mjs';

async function queries(params,download=false){
 const calls=[];
 const db={query:async(sql,values)=>{
  calls.push({sql,values});
  return {rows:sql.startsWith('SELECT count(*)')?[{n:0}]:[]};
 }};
 await orders(db,new URLSearchParams(params),download);
 return calls;
}

test('ticket orders exclude open and expired attempts but keep refunds',async()=>{
 for(const {sql} of await queries({view:'sales'})){
  assert.match(sql,/o\.status IN \('paid','refunded','refund_review'\)/);
  assert.doesNotMatch(sql,/o\.status IN \('pending','expired','failed'\)/);
 }
});

test('attempts keep only unpaid pending, expired and failed orders; CSV uses the same filters',async()=>{
 const params={view:'attempts',status:'expired',q:'example',page:'1'};
 const list=await queries(params),csv=await queries(params,true);
 for(const {sql,values} of [...list,...csv]){
  assert.match(sql,/o\.paid_at IS NULL AND o\.status IN \('pending','expired','failed'\)/);
  assert.match(sql,/o\.created_at >= TIMESTAMPTZ '2026-12-03 00:00:00\+00'/);
  assert.match(sql,/o\.status=\$4/);
  assert.deepEqual(values,[null,'example','','expired']);
 }
 assert.match(list[1].sql,/LIMIT 25 OFFSET 25/);
 assert.match(csv[1].sql,/LIMIT 50000 OFFSET 0/);
});

test('needs attention still spans checkout and paid-order issues',async()=>{
 for(const {sql} of await queries({view:'attention',status:'attention'})){
  assert.match(sql,/o\.admissions_hold OR o\.status='refund_review'/);
  assert.match(sql,/o\.status='pending' AND o\.reserved_until<now\(\)/);
  assert.doesNotMatch(sql,/o\.status IN \('paid','refunded','refund_review'\)/);
 }
});

test('old scope links cannot include test orders in lists or exports',async()=>{
 for(const scope of ['test','all'])for(const csv of [false,true]){
  for(const {sql} of await queries({view:'sales',scope},csv)){
   assert.match(sql,/AND NOT \(EXISTS .*admin_simulated_purchase.* OR EXISTS .*ticket_admin_live_tests/);
   assert.doesNotMatch(sql,/2026-12-03/);
  }
 }
});

test('worker health uses database time and reports overdue email separately',async()=>{
 const health=await workerHealth({query:async sql=>{
  if(sql.includes('ticket_worker_health')){
   assert.match(sql,/heartbeat_at < now\(\) - interval '2 minutes' AS stale/);
   return {rows:[{worker:'email',stale:false}]};
  }
  assert.match(sql,/interval '5 minutes'/);
  return {rows:[{overdue:2}]};
 }});
 assert.equal(health.workers[0].stale,false);
 assert.equal(health.emailQueue.overdue,2);
});
