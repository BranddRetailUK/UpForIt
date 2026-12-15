import test from 'node:test';
import assert from 'node:assert/strict';
import {kpiSeries,kpiChart,kpiCards,chartScale,chartDateTicks,kpiPeriodControl} from '../public/kpi-chart.js';
test('mobile charts fit phone width and retain all hourly values with fewer axis labels',()=>{
 const rows=Array.from({length:120},(_,i)=>({day:new Date(Date.UTC(2026,10,1,i)).toISOString().slice(0,16)+':00Z',revenue:i,conversions:1}));
 const html=kpiChart({rows,selected:'revenue',context:'overview',renderWidth:280,compact:true});
 assert.match(html,/viewBox="0 0 280 215"/);
 assert.equal((html.match(/class="kpi-hit"/g)||[]).length,120);
 assert.ok(chartDateTicks(120,3).length<=4);
 const cards=kpiCards({rows,selected:'revenue',context:'overview',compact:true});
 assert.equal((cards.match(/data-kpi=/g)||[]).length,4);
 assert.match(cards,/£7,140.00/);
 assert.match(kpiCards({rows,selected:'revenue',context:'overview'}),/Email sign-ups/);
});
test('website chart preserves missing UTC dates and preserves partial boundary days',()=>{
 const traffic={state:'ready',range:{since:'2026-10-01T20:00:00Z',until:'2026-10-03T20:00:00Z'},daily:[{label:'2026-10-01',pageviews:2},{label:'2026-10-03',pageviews:5}]};
 assert.deepEqual(kpiSeries([],traffic,'pageviews'),[{day:'2026-10-01',value:2},{day:'2026-10-02',value:null},{day:'2026-10-03',value:5}]);
 assert.equal(kpiSeries([],{state:'error'},'pageviews'),null);
 assert.equal(kpiSeries([],{state:'not_configured'},'visits'),null);
});
test('database metrics use numeric daily values and currency labels without depending on traffic reporting',()=>{
 const rows=[{day:'2026-10-19',revenue:'15.50',conversions:'2'},{day:'2026-10-20',revenue:'20',conversions:'1'}];
 assert.deepEqual(kpiSeries(rows,null,'conversions').map(r=>r.value),[2,1]);
 const html=kpiChart({rows,traffic:null,selected:'revenue',context:'overview'});
 assert.match(kpiCards({rows,traffic:null,selected:'revenue',context:'overview'}),/£35.50/);assert.doesNotMatch(html,/Daily values|chart-dates/);assert.doesNotMatch(html,/NaN|Infinity/);
 const zero=kpiChart({rows:[{day:'2026-10-20',tickets:0}],selected:'tickets',context:'analytics'});
 assert.doesNotMatch(zero,/NaN|Infinity/);
});
test('custom range ends on the selected date without an extra zero day',()=>{
 const traffic={state:'ready',range:{since:'2026-10-01T00:00:00Z',until:'2026-10-03T00:00:00Z'},daily:[]};
 assert.deepEqual(kpiSeries([],traffic,'pageviews').map(r=>r.day),['2026-10-01','2026-10-02']);
 const html=kpiChart({rows:[],selected:'tickets',context:'analytics',selection:{period:'custom',from:'2026-10-01',to:'2026-10-02'},result:{state:'pending'}});
 assert.match(html,/Apply range/);const control=kpiPeriodControl('analytics',{period:'1'});assert.match(control,/24 hours/);assert.match(control,/7 days/);assert.match(control,/30 days/);assert.doesNotMatch(html,/data-chart-period/);assert.match(html,/Choose dates and apply/);assert.doesNotMatch(html,/<svg/);
});

test('axes use uniform readable increments and cover the complete value range',()=>{
 for(const peak of [0,1,7,18,999,15203]){const {ticks,step,max}=chartScale([peak]);assert.ok(max>=peak);assert.ok(ticks.length>=6);for(let i=1;i<ticks.length;i++)assert.equal(ticks[i]-ticks[i-1],step);}
 for(const length of [1,2,7,8,31,366]){const ticks=chartDateTicks(length);assert.ok(ticks.every(i=>i>=0&&i<length));for(let i=2;i<ticks.length;i++)assert.equal(ticks[i]-ticks[i-1],ticks[1]-ticks[0]);}
});

test('unrecorded history breaks lines and is not a zero total',()=>{
 const traffic={state:'ready',range:{since:'2026-10-01T00:00:00Z',until:'2026-10-04T00:00:00Z'},daily:[{label:'2026-10-01',pageviews:20},{label:'2026-10-03',pageviews:3}]};
 const html=kpiChart({rows:[],traffic,selected:'pageviews',context:'overview'});
 assert.doesNotMatch(html,/Partial data|Hover or focus/);assert.match(html,/role="tooltip" hidden/);assert.match(html,/Not recorded/);assert.equal((html.match(/<polyline /g)||[]).length,2);assert.equal((html.match(/<circle /g)||[]).length,2);
 const missing=kpiChart({rows:[],traffic:{...traffic,daily:[]},selected:'pageviews',context:'analytics'});
 assert.match(kpiCards({rows:[],traffic:{...traffic,daily:[]},selected:'pageviews',context:'analytics'}),/<strong class="kpi-card-value">—<\/strong>/);assert.doesNotMatch(missing,/<circle |<polyline /);
});

test('hourly series retain intraday points and totals without stretching the SVG',()=>{
 const rows=[{day:'2026-10-23T09:00:00Z',revenue:0},{day:'2026-10-23T10:00:00Z',revenue:10},{day:'2026-10-23T11:00:00Z',revenue:0}];
 assert.equal(kpiSeries(rows,null,'revenue').length,3);
 const html=kpiChart({rows,selected:'revenue',context:'overview'});
 assert.match(html,/10:00/);
 assert.match(html,/preserveAspectRatio="xMidYMid meet"/);
 assert.doesNotMatch(html,/preserveAspectRatio="none"/);
 assert.match(kpiCards({rows,selected:'revenue',context:'overview'}),/£10.00/);
});

test('comparison graph uses a separate scale, retains gaps and exposes paired values',()=>{
 const rows=[{day:'2026-12-10',revenue:40,tickets:3},{day:'2026-12-11',revenue:0,tickets:0}];
 const html=kpiChart({rows,selected:'revenue',compare:'tickets',context:'overview',renderWidth:640});
 assert.match(html,/stroke="#80ceff"/);
 assert.match(html,/Tickets issued: 3/);
 assert.match(html,/£40.00/);
 assert.doesNotMatch(html,/NaN|Infinity/);
 assert.doesNotMatch(kpiChart({rows,selected:'revenue',compare:'spend',context:'overview'}),/stroke="#80ceff"/);
});
