import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {verifyDoor} from '../door-payments.mjs';

const request = {saleId:randomUUID(),tier:'standard',quantity:2};
const principal = {scannerSessionId:randomUUID()};
const charge = {id:'ch_test',created:Math.floor(Date.now()/1000),livemode:true,status:'succeeded',paid:true,captured:true,
  amount:3000,amount_captured:3000,amount_refunded:0,currency:'gbp',payment_method_details:{type:'card_present'},
  metadata:{ufi_sale:request.saleId,tier:'standard',quantity:'2',event:'nye-2026',source:'door'}};
test('only a matching live door charge can confirm a group',async()=>{
  for (const change of [{created:0},{livemode:false},{amount:1000},{currency:'usd'},{status:'pending'},{amount_captured:500},
    {amount_refunded:10},{captured:false},{disputed:true},{payment_method_details:{type:'card'}},
    {metadata:{...charge.metadata,ufi_sale:randomUUID()}},{metadata:{...charge.metadata,tier:'late'}}]) {
    assert.equal((await verifyDoor({},principal,request,async()=>[{...charge,...change}])).verified,false);
  }
  for (const quantity of [0,11,1.5,'1']) await assert.rejects(verifyDoor({},principal,{...request,quantity}),{status:400});
});
test('early, standard and late prices verify once only',async()=>{
  for (const [tier,amount] of [['early',2000],['standard',3000],['late',4000]]) {
    let inserted=false;
    const db={async query(sql,args){
      assert.match(sql,/ON CONFLICT DO NOTHING/);
      assert.deepEqual(args,[request.saleId,charge.id,'scanner:'+principal.scannerSessionId,tier,2,amount]);
      if(inserted)return {rowCount:0};
      inserted=true;
      return {rowCount:1};
    }};
    const verify=()=>verifyDoor(db,principal,{...request,tier},async()=>[{...charge,amount,amount_captured:amount,metadata:{...charge.metadata,tier}}]);
    assert.deepEqual(await verify(),{verified:true,quantity:2,amount});
    await assert.rejects(verify(),{status:409});
  }
});
