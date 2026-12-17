import test from 'node:test';
import assert from 'node:assert/strict';
import {orders} from '../reporting.mjs';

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
