import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orderStatusBadge} from '../public/order-status.js';
const paid=(ticket_count,checked_in,extra={})=>({status:'paid',ticket_count,checked_in,...extra});
test('paid order badge tracks single, multiple and free admissions',()=>{
 assert.deepEqual(orderStatusBadge(paid(1,0)),{label:'paid',className:'paid'});
 assert.deepEqual(orderStatusBadge(paid(1,1)),{label:'scanned',className:'scanned'});
 for(const total of [2,3,4,10])for(let n=1;n<=total;n++){
  assert.deepEqual(orderStatusBadge(paid(total,n)),{label:n===total?'scanned':`${n} of ${total}`,className:'scanned'});
 }
 assert.deepEqual(orderStatusBadge(paid(4,3,{purchased_count:3,free_count:1})),{label:'3 of 4',className:'scanned'});
});
test('no successful scanned badge for invalid counts, held or nonpaid orders',()=>{
 for(const row of [paid(0,0),paid(3,4),paid(3,-1),paid(3,undefined),paid(1,1,{admissions_hold:true})])assert.equal(orderStatusBadge(row).label,'paid');
 for(const status of ['pending','refunded','refund_review','failed','expired'])assert.equal(orderStatusBadge({...paid(3,3),status}).label,status.replace('_',' '));
});
