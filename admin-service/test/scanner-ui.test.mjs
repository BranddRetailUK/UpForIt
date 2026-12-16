import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../public/scanner.js',import.meta.url),'utf8');
async function fixture(responses=[]){
 const elements=new Map(),timers=[],requests=[];let decode,now=10000;
 const element=id=>{if(!elements.has(id))elements.set(id,{hidden:['result','scanner','retry','manual'].includes(id),textContent:'',className:'',append(){},replaceChildren(){},setAttribute(k,v){this[k]=v;},focus(){},reset(){},querySelector(){return element('button');}});return elements.get(id);};
 const context=vm.createContext({document:{hidden:false,getElementById:element,querySelectorAll:()=>[],addEventListener(){}},window:{addEventListener(){},scrollTo(){}},setInterval(){},navigator:{},location:{hash:'',search:'',pathname:'/scan'},URLSearchParams,crypto:{randomUUID:()=>`request-${requests.length}`},AbortSignal,Date:class extends Date{static now(){return now;}},setTimeout:(fn,ms)=>{timers.push({fn,ms});return timers.length;},clearTimeout(){},ZXingBrowser:{BrowserQRCodeReader:class{async decodeFromConstraints(a,b,cb){decode=cb;return {stop(){}};}}},fetch:async(path,options)=>{if(path.endsWith('/stats'))return {ok:true,json:async()=>({updated:new Date().toISOString(),total:5,scanned:2,sold:3,cashOpen:true,cashPeople:0,recent:[]})};if(path.endsWith('/session'))return {ok:true,json:async()=>({admin:false,label:'Test scanner'})};requests.push(JSON.parse(options.body));const response=responses.shift();if(response instanceof Error)throw response;return {ok:!response?.status,status:response?.status,json:async()=>response||{ok:true,ticket:{ticket_number:'UFI-T-010001'}}};}});
 vm.runInContext(source,context);await new Promise(setImmediate);
 return {element,requests,timers,scan:code=>{decode({getText:()=>code});return new Promise(setImmediate);},tick:ms=>{now+=ms;},run:code=>vm.runInContext(code,context)};
}
test('successful scans hold for two seconds, preserve ticket number and ignore a held QR',async()=>{
 const f=await fixture();await f.scan('first-ticket');assert.equal(f.element('result').className,'is-success');assert.equal(f.element('ticket-number').textContent,'UFI-T-010001');assert.equal(f.timers[0].ms,2000);
 await f.scan('second-ticket');assert.equal(f.requests.length,1);
 f.timers[0].fn();assert.equal(f.element('result').hidden,true);assert.equal(f.element('scan-state').hidden,true);
 await f.scan('second-ticket');assert.equal(f.requests.length,1);
 f.tick(1000);await f.scan('second-ticket');assert.equal(f.requests.length,2);
});
test('uncertain network outcome stays paused and retry preserves the original request ID',async()=>{
 const f=await fixture([new Error('offline'),{ok:true,replayed:true,ticket:{ticket_number:'UFI-T-010001'}}]);await f.scan('ticket');
 assert.equal(f.element('result').className,'is-error');assert.equal(f.element('retry').hidden,false);assert.equal(f.element('dismiss').hidden,true);assert.equal(f.timers.length,0);
 await f.scan('other');assert.equal(f.requests.length,1);f.element('retry').onclick();await new Promise(setImmediate);
 assert.deepEqual(f.requests[0],f.requests[1]);assert.equal(f.element('result').className,'is-success');
});
test('duplicate rejection requires acknowledgement; rehearsals are explicitly not admissions',async()=>{
 const f=await fixture([{status:409,error:'Already used',ticket:{ticket_number:'UFI-T-010001'}},{ok:true,validationOnly:true,ticket:{ticket_number:'UFI-T-010002'}}]);
 await f.scan('used');assert.equal(f.element('result').className,'is-error');assert.equal(f.element('dismiss').hidden,false);assert.equal(f.timers.length,0);
 f.element('dismiss').onclick();await f.scan('future');assert.equal(f.element('result').className,'is-rehearsal');assert.match(f.element('result-detail').textContent,/Not admitted/);assert.equal(f.timers[0].ms,2000);
});
test('cash pauses scans and retries the same confirmed group without double submission',async()=>{
 const f=await fixture([new Error('network'),{recorded:true,replayed:true,saleId:'request-0',quantity:3,amount:4500}]);
 f.run("globalThis.localStorage={getItem(){},setItem(){},removeItem(){}};globalThis.confirm=()=>false");
 f.element('open-sales').onclick();
 await f.scan('do-not-check-in');
 f.element('standard').onclick();f.element('plus').onclick();f.element('plus').onclick();
 assert.equal(f.element('cash').textContent,'Buy tickets');
 await f.element('cash').onclick();
 assert.equal(f.requests.length,0);
 f.run('confirm=()=>true');
 await Promise.all([f.element('cash').onclick(),f.element('cash').onclick()]);
 assert.equal(f.requests.length,1);
 assert.equal(f.element('result').hidden,true);
 assert.equal(f.element('plus').disabled,true);
 await f.element('cash').onclick();
 assert.deepEqual(f.requests[0],f.requests[1]);
 assert.equal(f.element('result-title').textContent,'Cash already logged');
 assert.match(f.element('result-detail').textContent,/Do not admit twice/);
 assert.equal(f.element('cash').disabled,true);
 assert.doesNotMatch(source,/payment:\/\/new/);
});
test('stats and manual mode pause the camera, and Scan resumes it',async()=>{
 const f=await fixture();
 f.element('open-stats').onclick();
 await f.scan('held-while-reviewing');
 assert.equal(f.requests.length,0);
 assert.equal(f.element('headcount').textContent,5);
 assert.equal(f.element('stats').hidden,false);
 f.element('back-scan').onclick();await new Promise(setImmediate);
 f.element('manual-toggle').onclick();await f.scan('held-while-typing');
 assert.equal(f.requests.length,0);
 f.element('manual-toggle').onclick();await new Promise(setImmediate);
 await f.scan('next');assert.equal(f.requests.length,1);
});
test('a duplicate shows an explicit refusal and UK check-in time',async()=>{
 const f=await fixture([{status:409,ticket:{status:'checked_in',ticket_number:'UFI-T-010001',checked_in_at:'2026-12-31T22:16:00Z'}}]);
 await f.scan('duplicate');
 assert.equal(f.element('result-title').textContent,'Already admitted');
 assert.match(f.element('result-detail').textContent,/22:16:00 UK time · Do not admit again/);
});
test('tones need no switch and suspended audio never queues a stale result',async()=>{
 const f=await fixture();
 assert.doesNotMatch(readFileSync(new URL('../public/scanner.html',import.meta.url),'utf8'),/id="sound"/);
 f.run(`const notes=[];
 window.AudioContext=class {
   state='suspended'; currentTime=0;
   resume(){return Promise.resolve();}
   createOscillator(){return {frequency:{},connect(){return {connect(){}}},start(){notes.push(this.frequency.value)},stop(){}};}
   createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}};}
 };
 tone(true);`);
 assert.equal(f.run('notes.length'),0);
 f.run("soundContext.state='running';result('OK','success');result('No','error');result('Paid','paid')");
 assert.deepEqual([...f.run('notes')],[740,1100,210,145,740,1100]);
});

test('camera pill only appears on failure and clears on retry',async()=>{
 const f=await fixture();
 assert.equal(f.element('scan-state').hidden,true);
 await f.run(`const Reader=ZXingBrowser.BrowserQRCodeReader;
 stopCamera(); ZXingBrowser.BrowserQRCodeReader=class {async decodeFromConstraints(){throw Error('denied');}};startCamera()`);
 assert.equal(f.element('scan-state').hidden,false);
 await f.run('ZXingBrowser.BrowserQRCodeReader=Reader;startCamera()');
 assert.equal(f.element('scan-state').hidden,true);
 f.run('cameraError(cameraRun-1)');
 assert.equal(f.element('scan-state').hidden,true);
 f.run('cameraError(cameraRun)');
 assert.equal(f.element('scan-state').hidden,false);
});
