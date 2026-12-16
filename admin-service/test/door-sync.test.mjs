import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {paymentApp,verifyDoor} from '../door-payments.mjs';
import {opens,closes,directTier,syncDirect,startDoorSync} from '../door-sync.mjs';

const direct = {id:'ch_mock',application:paymentApp,created:opens,livemode:true,status:'succeeded',paid:true,
  captured:true,amount:2000,amount_captured:2000,amount_refunded:0,currency:'gbp',payment_method_details:{type:'card_present'}};
test('exact direct price selects a single tier throughout the agreed UK window',()=>{
  assert.equal(new Date(opens*1000).toISOString(),'2026-12-31T17:00:00.000Z');
  assert.equal(new Date(closes*1000).toISOString(),'2027-01-01T02:00:00.000Z');
  for(const created of [opens,closes-1]) for(const [amount,tier] of [[1000,'early'],[1500,'standard'],[2000,'late'],[30,null],[3000,null]])
    assert.equal(directTier({...direct,created,amount,amount_captured:amount}),tier);
  for(const change of [{created:opens-1},{created:closes},{currency:'usd'},{application:'other'},{status:'failed'},
    {captured:false},{disputed:true},{amount_refunded:10},{livemode:false},{metadata:{ufi_sale:randomUUID()}},
    {payment_method_details:{type:'card'}}]) assert.equal(directTier({...direct,...change}),null);
});
test('phone handoff missing metadata is matched by exact description and never imported as one late entry',async()=>{
  const saleId=randomUUID(), description=`UPFORIT NYE 2026 Door - early x 2 [${saleId}]`;
  assert.equal(directTier({...direct,description}),null);
  const verify=id=>verifyDoor({query:async()=>({rowCount:1})},{userId:'admin'},{tier:'early',quantity:2,saleId:id},
    async()=>[{...direct,description,created:Math.floor(Date.now()/1000)}]);
  assert.deepEqual(await verify(saleId),{verified:true,quantity:2,amount:2000});
  assert.equal((await verify(randomUUID())).verified,false);
});
test('direct sync paginates, clamps the window and stores no customer information',async()=>{
  const saved=[];
  await syncDirect({query:async(sql,[values])=>saved.push(...JSON.parse(values))},opens-900,
    async(start,end,cursor)=>{
      assert.deepEqual([start,end],[opens,closes]);
      return cursor?{data:[{...direct,id:'ch_next'}]}:{has_more:true,data:[{...direct,email:'private'}]};
    });
  assert.deepEqual(saved.map(s=>s.charge),['ch_mock','ch_next']);
  assert.ok(!JSON.stringify(saved).includes('private'));
});
test('worker stays idle before doors, catches up on restart and reports readiness',async()=>{
  for(const [when,state,calls] of [[opens-1,'scheduled',0],[opens+3600,'active',1],[closes+300,'closed',1],[closes+86400,'closed',0]]){
    let count=0;
    const job=startDoorSync({},true,()=>when,async(start,end)=>{count++;assert.equal(start,opens);assert.equal(end,closes);return {data:[]};});
    try{await job.ready;assert.equal(job.status(),state);assert.equal(count,calls);}finally{job.stop();}
  }
});
