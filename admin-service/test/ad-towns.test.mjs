import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adTowns} from '../ad-towns.mjs';
test('filters by period and campaign and measures the unrounded radius',async()=>{
 const db={query:async(sql,args)=>{
  assert.deepEqual(args,['start','end',['123']]);
  return {rows:[{town:'A',km:40,visits:3},{town:'B',km:40.01,visits:2},{town:null,km:null,visits:1}]};
 }};
 const report=await adTowns(db,{since:'start',until:'end'},[{id:'123'}]);
 assert.deepEqual([report.inside,report.outside,report.unknown],[3,2,1]);
 assert.deepEqual(report.towns.map(t=>t.inside),[true,false]);
});
