import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {paymentApp,verifyDoor} from '../door-payments.mjs';
import {opens,closes,directSale,syncDirect,startDoorSync} from '../door-sync.mjs';

const direct = {id:'ch_mock',application:paymentApp,created:opens,livemode:true,status:'succeeded',paid:true,
  captured:true,amount:2000,amount_captured:2000,amount_refunded:0,currency:'gbp',payment_method_details:{type:'card_present'}};
test('exact direct price selects a single tier throughout the agreed UK window',()=>{
  assert.equal(new Date(opens*1000).toISOString(),'2026-12-31T15:00:00.000Z');
  assert.equal(new Date(closes*1000).toISOString(),'2027-01-01T02:00:00.000Z');
  for(const created of [opens,opens+3600,opens+7199,closes-1]) for(const [amount,tier] of [[1000,'early'],[1500,'standard'],[2000,'late'],[30,null],[3000,null]])
    assert.deepEqual(directSale({...direct,created,amount,amount_captured:amount}),tier ? {tier,quantity:1} : null);
  for(const change of [{created:opens-1},{created:closes},{currency:'usd'},{application:'other'},{status:'failed'},
    {captured:false},{disputed:true},{amount_refunded:10},{livemode:false},{metadata:{ufi_sale:randomUUID()}},
    {payment_method_details:{type:'card'}}]) assert.equal(directSale({...direct,...change}),null);
});
test('phone handoff missing metadata is matched by exact description and never imported as one late entry',async()=>{
  const saleId=randomUUID(), description=`UPFORIT NYE 2026 Door - early x 2 [${saleId}]`;
  assert.equal(directSale({...direct,description}),null);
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
    },async()=>new Map());
  assert.deepEqual(saved.map(s=>s.charge),['ch_mock','ch_next']);
  assert.ok(!JSON.stringify(saved).includes('private'));
});
test('worker stays idle before 3pm, catches up on restart and reports readiness',async()=>{
  for(const [when,state,calls] of [[opens-1,'scheduled',0],[opens,'active',1],[opens+3600,'active',1],[opens+7200,'active',1],[closes+300,'closed',1],[closes+86400,'closed',0]]){
    let count=0;
    const job=startDoorSync({},true,()=>when,async(start,end)=>{count++;assert.equal(start,opens);assert.equal(end,closes);return {data:[]};});
    try{await job.ready;assert.equal(job.status(),state);assert.equal(count,calls);}finally{job.stop();}
  }
});

test('one transaction can admit a same-price group without guessing ambiguous totals',()=>{
  const read=(amount,description)=>directSale({...direct,amount,amount_captured:amount,description});
  for (const [tier,price] of [['early',1000],['standard',1500],['late',2000]]) {
    for (let quantity=1;quantity<=10;quantity++)
      assert.deepEqual(read(price*quantity,String(quantity)),{tier,quantity});
  }
  assert.deepEqual(read(2000,''),{tier:'late',quantity:1});
  assert.deepEqual(read(2000,'2'),{tier:'early',quantity:2});
  assert.deepEqual(read(3000,' 2 tickets '),{tier:'standard',quantity:2});
  assert.deepEqual(read(3000,'3'),{tier:'early',quantity:3});
  for (const [amount,note] of [[3000,''],[2000,'3'],[2000,'0'],[2500,'2'],[11000,'11'],[2000,'2.0'],[4000,'2+2']])
    assert.equal(read(amount,note),null);
});

import {catalogue,paidInvoices,linkedInvoice} from '../door-catalogue.mjs';
test('product cart quantities resolve using a linked invoice or product description',async()=>{
  for(const [index,item] of catalogue.entries()) {
    for(const quantity of [1,2,3,10]) {
      const amount=[1000,1500,2000][index]*quantity;
      const charge={...direct,amount,amount_captured:amount,payment_intent:'pi_mock'};
      const invoice={id:'in_mock',livemode:true,status:'paid',currency:'gbp',amount_paid:amount,total:amount,
        payments:{data:[{status:'paid',payment:{payment_intent:'pi_mock'}}]},
        lines:{data:[{amount,quantity,pricing:{price_details:{product:item.product,price:item.price}}}]}};
      const invoices=await paidInvoices(opens,closes,async()=>({ok:true,json:async()=>({data:[invoice]})}));
      const group={tier:item.tier,quantity};
      assert.deepEqual(directSale(charge,linkedInvoice(charge,invoices)),group);
      for (const description of [item.name,item.name+' × '+quantity,quantity+'x '+item.name])
        assert.deepEqual(directSale({...charge,description}),group);
      for(const change of [{status:'draft'},{currency:'eur'},{amount_paid:amount-1},{lines:{has_more:true}},{lines:{data:[]}}])
        assert.equal(directSale(charge,{...invoice,...change}),null);
    }
  }
  assert.equal(directSale({...direct,description:'NYE Early x 3'}),null);
  assert.equal(directSale({...direct,metadata:{invoice_id:'in_pending'}}),null);
});
test('paid invoice matches by exact charge reference, not amount',async()=>{
  const invoices=await paidInvoices(opens,closes,async()=>({ok:true,json:async()=>({data:[
    {id:'in_one',metadata:{charge_id:direct.id}},{id:'in_two',metadata:{charge_id:'ch_other'}}
  ]})}));
  assert.equal(linkedInvoice(direct,invoices).id,'in_one');
  assert.equal(linkedInvoice({...direct,id:'ch_missing'},invoices),undefined);
});

test('5pm restart recovers pre-doors card sales but excludes charges before 3pm and at close',async()=>{
  const saved=[];
  const charges=[{...direct,id:'ch_before',created:opens-1},{...direct,id:'ch_3pm',created:opens},
    {...direct,id:'ch_4pm',created:opens+3600},{...direct,id:'ch_5pm',created:opens+7200},
    {...direct,id:'ch_close',created:closes}];
  await syncDirect({query:async(sql,[values])=>saved.push(...JSON.parse(values))},opens,
    async(start,end)=>{assert.deepEqual([start,end],[opens,closes]);return {data:charges};},async()=>new Map());
  assert.deepEqual(saved.map(s=>s.charge),['ch_3pm','ch_4pm','ch_5pm']);
});
