import {orderStatusBadge} from './order-status.js';
import {notifications,configureNotifications,resetNotifications,notificationLogoutEndpoint,clearLocalNotifications} from './notifications.js';
import {accounts,configureAccounts,resetAccounts} from './accounts.js';
import {kpiChart,kpiPeriodControl,bindKpiCharts} from './kpi-chart.js';
import {bucket,configureBucket,resetBucket} from './bucket.js';
import {campaigns,configureCampaigns,resetCampaigns} from './campaigns.js';
const icons={people:'<circle cx="9" cy="7" r="4"/><path d="M2 21v-2a7 6 0 0 1 14 0v2M16 4a4 4 0 0 1 0 7M18 14q4 1 4 7"/>',bell:'<path d="M4 17h16l-2-4V9a6 6 0 0 0-12 0v4zM10 20q2 3 4 0"/>',speaker:'<path d="M3 9v6h5l12 5V4L8 9zM8 9v6l2 6H6l-2-6"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',bucket:'<path d="M4 8h16l-2 13H6zM7 8a5 5 0 0 1 10 0"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/>',music:'<path d="M9 18V5l12-2v13M9 8l12-2"/><ellipse cx="6" cy="18" rx="3" ry="3"/><ellipse cx="18" cy="16" rx="3" ry="3"/>',ticket:'<path d="M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4V5Z"/><path d="M15 5v3m0 3v2m0 3v3"/>',chart:'<path d="M4 3v17h17M8 15v-4m5 4V7m5 8V4"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m9 3 6 0 1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z"/>',arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',external:'<path d="M14 3h7v7m0-7L10 14M10 3H3v18h18v-7"/>',download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',chevron:'<path d="m9 5 7 7-7 7"/>',logout:'<path d="M9 3H3v18h6m6-14 5 5-5 5M8 12h12"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 11h18"/>',check:'<path d="m5 12 4 4L19 6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',menu:'<path d="M3 6h18M3 12h18M3 18h18"/>',pound:'<path d="M17 6c0-5-9-5-9 1v13M5 12h10M5 20h14"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]||icons.grid}</svg>`;
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mobile=document.body.classList.contains('mobile-admin');
let campaignId='',campaignOptions=[];
let data=null,user=null,meta=null,kpi='tickets',analyticsKpi='revenue',route='',filter='All',query='',genre='All genres',storefront='https://www.upforitevents.co.uk';
const charts=Object.fromEntries(['overview','analytics'].map(context=>[context,{period:'7',from:new Date(Date.now()-29*86400000).toISOString().slice(0,10),to:new Date().toISOString().slice(0,10),result:null,request:0}]));
function resetCharts(){for(const state of Object.values(charts)){state.result=null;state.ads=null;state.request++;}}
const app=document.querySelector('#app'),dialog=document.querySelector('#detail');
const pages={overview:['grid','Overview'],tickets:['ticket','Tickets & orders'],bucket:['bucket','Blackley’s Bucket'],analytics:['chart','Analytics'],signups:['mail','Subscribers'],campaigns:['speaker','Email campaigns'],competition:['music','Mix competition'],accounts:['people','Accounts'],activity:['clock','Activity log'],notifications:['bell','Notifications'],settings:['settings','Settings']};
if(mobile)pages.more=['menu','More'];
const fmt=n=>Number(n||0).toLocaleString('en-GB'),money=(n,c='GBP')=>new Intl.NumberFormat('en-GB',{style:'currency',currency:c.toUpperCase()}).format(Number(n||0));
const date=(d,options={day:'2-digit',month:'short',year:'numeric'})=>d?new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',...options}).format(new Date(d)):'—';
const time=d=>date(d,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const badge=s=>`<span class="badge ${escape(s.toLowerCase().replaceAll(' ','-'))}">${escape(s)}</span>`;
const orderBadge=o=>{const {label,className}=orderStatusBadge(o);return `<span class="badge order-status-badge ${escape(className)}" data-order-status-id="${escape(o.id)}">${escape(label)}</span>`;};

const button=(label,action,primary=false,ic='arrow')=>`<button class="button ${primary?'primary':''}" data-action="${action}">${icon(ic)}${label}</button>`;
const stat=(label,value,ic='chart')=>`<article class="stat"><div class="stat-top">${icon(ic)}<span>${label}</span></div><div class="stat-value">${value}</div></article>`;
const heading=(tag,title,actions='')=>`<header class="page-heading"><div><h1>${title}</h1></div><div class="actions">${actions}${mobile?'':button('Refresh','refresh',false,'chart')}</div></header>`;
const empty=(text,columns=5)=>`<tr><td colspan="${columns}" class="empty">${text}</td></tr>`;
const pending=()=>data.entries.filter(e=>!e.reviewed).length;
function toast(message){const el=document.querySelector('#toast');el.textContent=message;el.classList.add('show');clearTimeout(window.toastTimer);window.toastTimer=setTimeout(()=>el.classList.remove('show'),5000);}
async function api(path,body){const r=await fetch(path,{method:body===undefined?'GET':'POST',credentials:'same-origin',signal:AbortSignal.timeout(20000),headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});let value;try{value=await r.json();}catch{throw Error('The server could not be reached. Try again.');}if(!r.ok){if(r.status===401&&path!=='/api/login'){user=null;data=null;meta=null;event='';section=null;orderFilter={};orderList=null;orderSeq++;sectionSeq++;briefingRequest++;campaignId='';campaignOptions=[];resetCharts();resetCampaigns();resetBucket();resetAccounts();resetNotifications();if(dialog.open)dialog.close();location.hash='login';login();}throw Error(value.error||'Request failed.');}return value;}
let briefingRequest=0;
async function reloadData(id=event){
 const seq=++briefingRequest,result=await api('/api/briefing?event='+encodeURIComponent(id));
 if(!user||seq!==briefingRequest)return;
 data=result;ticketData=data.event?.slug==='nye-2026'?data:null;event=data.event?.id||'';section=null;sectionSeq++;orderList=null;orderSeq++;
}
async function save(form,path,payload){const submit=form.querySelector('[type="submit"]');submit.disabled=true;const msg=form.querySelector('[role="status"]');msg.textContent='Saving…';try{await api(path,payload);if(dialog.open)dialog.close();try{await reloadData();render();toast('Changes saved.');}catch(e){toast('Saved. Refresh to load the latest data.');}}catch(e){msg.textContent=e.message;}finally{submit.disabled=false;}}
function login(){app.innerHTML=`<main id="main" class="admin-login">
<div class="sign-in-shell">
<header><img src="/assets/logo.png" alt="UPFORIT"><span>ADMIN</span></header>
<div class="login-form panel">
<h1>Sign in</h1>
<form id="login-form"><label class="field">Email address<input type="email" name="email" placeholder="Your admin email" autocomplete="username" required maxlength="254"></label><label class="field">Password<div class="password-wrap"><input id="password" type="password" name="password" placeholder="Enter your password" autocomplete="current-password" required><button class="icon-button" type="button" data-action="password" aria-label="Show password">${icon('eye')}</button></div></label><div class="login-options"><a class="text-link" href="${storefront}/account/forgot-password" target="_blank" rel="noopener">Forgot password?</a></div><button class="button primary" type="submit">Sign in ${icon('arrow')}</button><p id="login-message" role="status" class="form-message"></p></form></div>
<a class="scanner-link" href="/scan">Open ticket scanner ${icon('arrow')}</a>
</div></main>`;
 document.querySelector('#login-form').onsubmit=async e=>{e.preventDefault();const form=e.target,b=new FormData(form),submit=form.querySelector('[type="submit"]'),msg=document.querySelector('#login-message');submit.disabled=true;msg.textContent='Signing in…';try{await api('/api/login',{email:b.get('email'),password:b.get('password')});form.reset();const session=await api('/api/session');user=session.user;storefront=session.storefront;await reloadData();location.hash='overview';render();}catch(error){msg.textContent=error.message;}finally{submit.disabled=false;}};
}
function render(){route=location.hash.slice(1)||'overview';if(!user){login();return;}if(!Object.hasOwn(pages,route))route='overview';if(!data){app.innerHTML='<main id="main"><h1>Loading admin…</h1></main>';return;}
 if(sections.includes(route)&&section!==route)loadSection();
 const target={signups:'subscribers',competition:'entries',activity:'activity',settings:'settings'}[route];
 const content=target&&!Object.hasOwn(data,target)?(loadError?note(escape(loadError))+button('Retry','refresh'):'<div class="waiting">Loading…</div>'):({overview,activity,accounts,signups,campaigns,competition,bucket,tickets,analytics,settings:settingsPage,more:mobileMore,notifications}[route])();
 const focusedOrderView=route==='tickets'?document.activeElement?.dataset.orderView:null;
 const oldScroll=mobile?app.querySelector('.mobile-scroll'):null;
 const scrollTop=oldScroll?.querySelector('main')?.dataset.mobileRoute===route?oldScroll.scrollTop:0;
 app.innerHTML=mobile?mobileShell(content):`<aside class="sidebar"><a class="brand" href="#overview"><img class="logo" src="/assets/logo.png" alt="UPFORIT"></a><nav class="nav" aria-label="Admin navigation">${navigation()}</nav><div class="sidebar-foot"><div class="profile"><span class="avatar">${escape(user.display_name.slice(0,2).toUpperCase())}</span><strong title="${escape(user.email)}">${escape(user.display_name)}</strong><button class="icon-button" data-action="logout" aria-label="Sign out">${icon('logout')}</button></div></div></aside><div class="workspace"><button class="icon-button mobile-menu floating-menu" data-action="menu" aria-label="Toggle navigation">${icon('menu')}</button><main id="main">${content}</main></div>`;if(scrollTop)app.querySelector('.mobile-scroll').scrollTop=scrollTop;bind();bindKpiCharts();
 if(focusedOrderView)app.querySelector(`[data-order-view="${focusedOrderView}"]`)?.focus({preventScroll:true});
 if(route==='tickets'&&!orderList)loadOrders();
 if(charts[route]&&!charts[route].result)loadChartData(route);
}

function mobileShell(content){
 const dock=[['overview','grid','Home'],['tickets','ticket','Tickets'],['analytics','chart','Analytics'],['accounts','people','Accounts'],['more','menu','More']];
 const selected=dock.some(([id])=>id===route)?route:'more';
 return `<div class="mobile-shell"><div class="mobile-scroll"><header class="mobile-header"><a href="#overview" aria-label="UpForIt Admin home"><img src="/assets/logo.png" alt="UpForIt"></a><span>ADMIN</span><button type="button" class="mobile-refresh" data-action="refresh" aria-label="Refresh live data"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 11a8 8 0 1 0-1 5M20 4v7h-7"/></svg></button></header><main id="main" tabindex="-1" data-mobile-route="${route}">${content}</main></div><nav class="mobile-dock" aria-label="Main navigation">${dock.map(([id,ic,label])=>`<a href="#${id}" ${selected===id?'aria-current="page"':''}>${icon(ic)}<span>${label}</span></a>`).join('')}</nav></div>`;
}
function mobileMore(){
 const links=[['bucket','bucket','Blackley’s Bucket'],['activity','clock','Activity log'],['signups','mail','Email sign-ups'],['campaigns','speaker','Email campaigns'],['competition','music','Mix competition'],['notifications','bell','Notifications'],['settings','settings','Settings']];
 return '<h1 class="sr-only">More</h1><div class="mobile-more">'+links.map(([id,ic,title])=>`<a href="#${id}">${icon(ic)}<span>${title}</span></a>`).join('')+`<a href="/scan" target="_blank" rel="noopener">${icon('ticket')}<span>UpForIt SCANNER</span></a><a href="/ticket-test" target="_blank" rel="noopener">${icon('check')}<span>Live paid ticket test</span></a><button data-action="install-info">${icon('download')}<span>Add to Home Screen</span></button><button data-action="refresh">${icon('chart')}<span>Refresh live data</span></button><button data-action="logout">${icon('logout')}<span>Sign out</span></button></div><p class="mobile-user">${escape(user.display_name)}</p>`;
}
let tab='Performance',compare='',sortMetric='spend',descending=true,event='',sectionSeq=0,orderSeq=0;
let ticketData=null,orderFilter={},orderList=null,section=null,loadError='';
const sections=['competition','signups','settings','activity'];
const panel=(title,html)=>`<section class="panel report-box"><h2>${title}</h2>${html}</section>`;
const pair=(key,value)=>`<div class="pair"><span>${key}</span><strong>${value}</strong></div>`;
const note=value=>`<p class="report-note">${value}</p>`;
const pct=(n,total)=>total?(100*n/total).toFixed(1)+'%':'—';
const options=(list,value)=>list.map(([id,name])=>`<option value="${escape(id)}" ${id===value?'selected':''}>${escape(name)}</option>`).join('');
const eventPicker=()=>`<select id="report-event" aria-label="Event">${options(data.events.map(e=>[e.id,e.title]),event)}</select>`;
const cols=(...content)=>'<div class="report-cols">'+content.join('')+'</div>';
function navigation(){
 return [['',['overview']],['Events',['tickets','bucket','competition']],['Marketing',['analytics','campaigns','signups']],['Customers',['accounts']],['System',['settings','notifications','activity']]].map(([label,links])=>
 (label?`<small>${label}</small>`:'')+links.map(id=>`<a href="#${id}" class="${route===id?'active':''}" ${route===id?'aria-current="page"':''}>${icon(pages[id][0])}${pages[id][1]}</a>`).join('')).join('');
}
async function loadSection(){
 const view=route,seq=++sectionSeq;section=view;loadError='';
 try{const result=await api('/api/section?view='+view);if(user&&seq===sectionSeq)Object.assign(data,result);}
 catch(e){if(seq===sectionSeq)loadError=e.message;}
 if(user&&seq===sectionSeq&&route===view)render();
}
const paramsFor=state=>new URLSearchParams({...state.period==='custom'?{from:state.from,to:state.to}:{days:state.period},event});
async function loadChartData(context){
 const state=charts[context],request=++state.request,params=paramsFor(state);
 state.result={state:'loading'};state.ads=null;
 const accept=()=>user&&request===state.request;
 const update=()=>{if(accept()&&route===context)render();};
 const updateAds=()=>{
  if(!accept()||route!==context||state.result?.state!=='ready')return;
  if(ads||[compare,context==='overview'?kpi:analyticsKpi].some(k=>['spend','clicks','impressions'].includes(k)))return render();
  const spend=app.querySelector('[data-spend]');
  if(spend)spend.textContent=state.ads?.state==='ready'?money(state.ads.all.spend):'Unavailable';
 };
 const ads=context==='analytics'&&tab==='Meta ads';
 if(ads){meta=null;params.set('campaign',campaignId);}
 if(context==='overview'||ads||tab==='Performance'){
  api('/api/meta-series?'+params).then(value=>{if(accept())state.ads=value;}).catch(()=>{if(accept())state.ads={state:'error'};}).finally(updateAds);
 }
 try{
  const result=ads?await api('/api/analytics?'+params):await api('/api/report?'+params);
  if(!accept())return;
  if(ads){
   meta=result;
   if(!campaignId&&result.campaigns)campaignOptions=result.campaigns;
   state.result={state:'ready',rows:[]};
  }
  else state.result=result;
 }catch(e){if(accept())state.result={state:'error',message:e.message};}
 update();
}
function invalidate(){
 meta=null;compare='';resetCharts();render();
}
const metrics={signups:'Site sign-ups',mixes:'NYE mix entries',tickets:'Tickets issued',conversions:'Paid orders',revenue:'Net revenue',average:'Average order',visits:'Visits',pageviews:'Page views',visitors:'Visitors',depth:'Views per visit',spend:'Spend',impressions:'Impressions',clicks:'Link clicks',landingViews:'Landing views',cost:'Cost per landing'};
const graphable=['revenue','tickets','conversions','visits','pageviews','signups','mixes','spend','clicks','impressions'];
function totals(report,traffic){
 if(!report?.rows)return {};
 const sum=key=>report.rows.reduce((n,r)=>n+Number(r[key]),0);
 const conversions=sum('conversions'),revenue=sum('revenue');
 return {tickets:sum('tickets'),conversions,revenue,average:conversions?sum('paid_net')/conversions:null,visitors:traffic?.visitors,visits:traffic?.visits,pageviews:traffic?.pageviews,depth:traffic?.visits?traffic.pageviews/traffic.visits:null};
}
function card(key,value,before,active,interactive=true){
 const label=value==null?'—':['revenue','average','spend','cost'].includes(key)?money(value):key==='depth'?value.toFixed(2):fmt(value);
 const delta=before==null||value==null||before===value?'':!before?'New':(value>before?'↑ ':'↓ ')+pct(Math.abs(value-before),before);
 const click=interactive&&graphable.includes(key);
 const tag=click?'button':'div';
 return `<${tag} class="metric ${active===key?'chosen':''}" ${click?`data-kpi="${key}" aria-pressed="${active===key}"`:''}><span>${metrics[key]}</span><strong>${label}</strong>${delta?`<small class="${value>before?'up':value<before?'down':''}">${delta}</small>`:''}</${tag}>`;
}
function graph(key,mode){
 const state=charts[route],r=state.result,ads=mode==='Meta ads',web=mode==='Website',attr=mode==='Attribution',overview=mode==='Overview';
 const current=totals(r,r?.traffic),prior=totals(r?.prior,r?.priorTraffic);
 const keys=web?['visitors','visits','pageviews','depth']:ads?['spend','clicks','landingViews','cost']:['tickets','revenue','conversions','average'];
 const selectable=ads?['spend','clicks','impressions']:web?['visits','pageviews']:overview?graphable.slice(0,7):graphable;
 const selector=(id,choices,val)=>`<select aria-label="${id}" id="${id}">${options(choices.map(k=>[k,metrics[k]||'No comparison']),val)}</select>`;
 const values=ads&&meta?.state==='ready'?{...meta.all,cost:meta.all.landingViews?meta.all.spend/meta.all.landingViews:null}:current;
 const cards=`<div class="metrics">${keys.map(k=>card(k,values[k],ads||web&&(r?.priorTraffic?.incomplete||r?.traffic?.incomplete)?null:prior[k],attr?'':key,!attr)).join('')}</div>`;
 const custom=state.period==='custom';
 const props={compact:mobile,rows:r?.rows||[],traffic:r?.traffic,selected:key,context:route,selection:state,adSeries:state.ads,compare,result:r||{state:'loading'}};
 const html=kpiChart(props);
 const form=custom?html.slice(0,html.indexOf('</form>')+7):'';
 const plot=html.slice(form.length);
 if(r?.state!=='ready')return form+'<div class="panel waiting">'+plot+'</div>';
 if(ads&&meta?.state!=='ready')return form;
 if(attr)return form+cards+attribution(r.sources||[]);
 const waiting=(!state.ads&&['spend','clicks','impressions'].includes(key));
 const chart=`<section class="panel kpi-panel"><div class="plot-head">${selector('Metric',selectable,key)}${selector('Compare',['',...selectable.filter(k=>k!==key)],compare)}</div>
 ${waiting?'<p class="waiting">Loading Meta graph…</p>':plot}
 ${compare&&['spend','clicks','impressions'].includes(compare)&&state.ads?.state!=='ready'?note(state.ads?'Meta comparison unavailable.':'Loading Meta comparison…'):''}</section>`;
 return form+cards+(overview?cols(chart,inventory()):chart);
}
function inventory(){
 const m=data.metrics,e=data.event;if(!e)return panel('Inventory','No event selected.');
 const remaining=Math.max(0,e.target-m.issued_tickets);
 const forecast=e.days>0?Math.round(m.issued_tickets+m.pace/7*e.days):null;
 return panel('Event to date',pair('Event',date(e.starts_at))+pair('Sales',e.sales_open&&e.status==='published'&&Date.parse(e.ends_at)>Date.now()?'Enabled':'Closed')+pair('Customer tickets',m.issued_tickets)+pair('After refunds',money(m.revenue_minor/100))+
 (e.target?`<progress max="${e.target}" value="${Math.min(e.target,m.issued_tickets)}" aria-label="Ticket target"></progress>`+pair('To target',fmt(remaining))+(e.days>0?pair('Needed per day',Math.ceil(remaining/e.days)):''):'')+
 (forecast!==null?pair('Projected tickets',forecast):pair('Checked in',m.checked_in))+
 `<details><summary>${e.target?'Edit target · '+fmt(e.target):'Set a sales target'}</summary><form id="goal">${note('Enter 0 to remove the target.')}<input aria-label="Ticket target" type="number" min="0" max="10000000" required value="${e.target||''}"><button class="button">Save</button></form></details>`);
}
function alerts(metrics=data.metrics){
 return '<div id="worker-health">'+workerHealthNotice()+'</div>'+(metrics.attention?`<a class="notice" data-attention href="#tickets">${metrics.attention} customer orders need attention →</a>`:'');
}
const spendPair=a=>pair('Meta spend',`<span data-spend>${a?.state==='ready'?money(a.all.spend):a?'Unavailable':'Loading…'}</span>`);
function overview(){
 const e=data.event,r=charts.overview.result,a=charts.overview.ads;
 return heading('',mobile?'Overview':escape(e?.title||'Overview'),eventPicker()+kpiPeriodControl('overview',charts.overview))+
 (e?'':note('No event configured'))+
 alerts()+graph(kpi,'Overview')+cols(panel('Latest paid orders',(data.orders.map(o=>`<button class="order-link" data-action="order" data-id="${o.id}"><span>${escape(o.display_name||o.order_number)}<small>${time(o.paid_at)} · ${escape(orderSource(o))}</small></span><b>${money((o.total_minor-o.refunded_minor)/100)}</b></button>`).join('')||note('No paid orders yet.'))+
 '<a class="text-link" data-all-orders href="#tickets">All orders →</a>'),panel('Marketing snapshot',pair('Site visits',r?.traffic?.visits??'—')+pair('Visitors',r?.traffic?.visitors??'—')+spendPair(a)+pair('New accounts · 7 days',data.metrics.accounts)+'<a class="text-link" href="#analytics">Explore analytics →</a>'));
}
function attribution(rows){
 const n=rows.reduce((s,r)=>s+r.orders,0),covered=k=>rows.reduce((s,r)=>s+(r[k]?r.orders:0),0);
 return panel('Recorded sources',pair('With a source',covered('source')+' / '+n)+pair('With a campaign ID',covered('campaign_id')+' / '+n)+
 `<div class="table-wrap"><table><thead><tr><th>Source / campaign</th><th>Orders</th><th>Tickets</th><th>Revenue</th><th>Avg order</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escape(r.source||'Unrecorded')}<small>${escape(r.campaign||r.campaign_id||'')}</small></td><td>${r.orders}</td><td>${r.tickets}</td><td>${money(r.revenue)}</td><td>${money(r.revenue/r.orders)}</td></tr>`).join('')||empty('No paid orders.')}</tbody></table></div>`);
}
function analytics(){
 const state=charts.analytics,r=state.result,ads=tab==='Meta ads',web=tab==='Website';
 const tabs=['Performance','Website','Meta ads','Attribution'].map(t=>`<button data-tab="${t}" aria-pressed="${tab===t}">${t}</button>`).join('');
 const header=heading('','Analytics')+`<div class="report-bar"><div class="report-tabs">${tabs}</div><div class="pickers">${ads?campaignControl():web?'':eventPicker()}${kpiPeriodControl('analytics',state,ads)}</div></div>`;
 const top=header+graph(analyticsKpi,tab);
 if(r?.state!=='ready'||tab==='Attribution')return top;
 if(ads)return top+metaReport();
 if(web)return top+(r.traffic?.incomplete?note('Partial traffic data for this period.'):'')+trafficReport();
 return top+cols(panel('Checkout outcomes',pair('Started',r.started)+pair('Stripe session recorded',r.sessions)+pair('Reached payment',r.completed+' · '+pct(r.completed,r.started))+pair('Expired / pending / failed',[r.expired,r.pending,r.failed].join(' / '))),
 panel('Acquisition',pair('Sitewide visits',r.traffic?.visits??'—')+spendPair(state.ads)));
}
function activity(){
 return heading('','Activity log')+panel('Latest 100 admin actions',data.activity.map(r=>pair(escape(r.action),escape(r.actor)+' · '+time(r.created_at))).join('')||note('No recent actions.'));
}
async function loadOrders(){
 const seq=++orderSeq;orderList={loading:true};
 try{
  const nye=data.events.find(e=>e.slug==='nye-2026');
  if(!nye)throw Error('NYE 2026 is unavailable.');
  const [summary,value]=await Promise.all([
   ticketData||api('/api/briefing?event='+nye.id),
   api('/api/orders?'+new URLSearchParams({view:'sales',...orderFilter,event:nye.id}))
  ]);
  if(seq===orderSeq&&user){ticketData=summary;orderList=value;}
 }
 catch(e){if(seq===orderSeq)orderList={error:e.message};}
 if(seq===orderSeq&&user&&route==='tickets')render();
}
// Refresh visible ticket orders without resetting scroll position or forms.
let checkingOrderProgress=false;
async function refreshOrderProgress(){
 const snapshot=orderList,seq=orderSeq;
 if(checkingOrderProgress||!user||route!=='tickets'||document.hidden||dialog.open||!snapshot?.rows||!ticketData?.event?.id||(orderFilter.view||'sales')!=='sales')return;
 checkingOrderProgress=true;
 try{
  const value=await api('/api/orders?'+new URLSearchParams({view:'sales',...orderFilter,event:ticketData.event.id}));
  if(seq!==orderSeq||snapshot!==orderList||!user||route!=='tickets'||document.hidden||dialog.open)return;
  // Replace the whole view only for new orders or non-admission changes,
  // and never interrupt an in-progress filter edit.
  const withoutScans=({checked_in,admissions,...rest})=>rest;
  if(value.total!==snapshot.total||JSON.stringify(value.rows.map(withoutScans))!==JSON.stringify(snapshot.rows.map(withoutScans))){
   if(app.querySelector('#order-filters')?.contains(document.activeElement))return;
   orderList=value;render();return;
  }
  const updated=new Map(value.rows.map(o=>[o.id,o]));
  // Scan-only changes update the existing badges in place, including nodes
  // that mobile.js has moved from the table into the touch-sized cards.
  for(const row of snapshot.rows){
   const fresh=updated.get(row.id);
   Object.assign(row,{checked_in:fresh.checked_in,admissions:fresh.admissions});
  }
  for(const el of app.querySelectorAll('[data-order-status-id]')){
   const row=updated.get(el.dataset.orderStatusId);
   if(!row)continue;
   const {label,className}=orderStatusBadge(row);
   if(el.textContent!==label||!el.classList.contains(className)){
    el.className='badge order-status-badge '+className;el.textContent=label;
   }
  }
 }catch{/* Keep the last known data until the next successful refresh. */}
 finally{checkingOrderProgress=false;}
}
setInterval(refreshOrderProgress,12000);
document.addEventListener('visibilitychange',refreshOrderProgress);
function tickets(){
 if(!ticketData)return heading('','Tickets & orders')+note(escape(orderList?.error||'Loading NYE 2026…'));
 const event=ticketData.event.id;
 const m=ticketData.metrics,f=orderFilter,list=orderList,view=f.view||'sales';
 const attempts=view==='attempts',attentionView=view==='attention';
 const orderViews=[['sales','Ticket orders'],['attempts','Checkout attempts'],...(attentionView?[['attention','Needs attention']]:[])];
 const viewPicker=`<div class="report-tabs order-views" role="group" aria-label="Order views">${orderViews.map(([id,label])=>`<button type="button" data-order-view="${id}" aria-pressed="${view===id}">${label}</button>`).join('')}</div>`;
 const select=(name,label,items)=>`<select aria-label="${label}" name="${name}">${options(items,f[name])}</select>`;
 const expanded=app.querySelector('#order-search')?.open;
 const filters=`<details id="order-search" ${expanded?'open':''}><summary>Search &amp; filters${f.q||f.source||f.sort?' · Active':''}</summary>
 <form id="order-filters"><input type="search" name="q" aria-label="Search orders" placeholder="Order, name, email or campaign" value="${escape(f.q||'')}">
 ${attentionView?'<input type="hidden" name="status" value="attention">':''}
 ${select('source','Source',[['','All sources'],...(m.sources||[]).map(s=>[s,s])])}
 ${select('sort','Sort orders',[['','Newest first'],...(attempts?[]:[['paid','Latest payment']]),['oldest','Oldest first'],['amount','Highest total']])}
 <button class="button primary">Apply</button><a class="button" href="/api/orders?${escape(new URLSearchParams({view,...f,event,export:'csv'}))}">Export results</a></form></details>`;
 const table=list?.rows?`<div class="table-wrap"><table><thead><tr><th>Order</th><th>Customer</th><th>Tickets</th><th>Net paid</th><th>Source</th><th>Status</th><th></th></tr></thead><tbody>${list.rows.map(o=>`<tr${mobile?` data-order-card-date="${escape(date(o.paid_at||o.created_at))}"`:''}><td>${escape(o.order_number||o.id.slice(0,8))}${o.simulated||o.live_test?'<small>Test</small>':''}<small>${time(o.created_at)}</small></td><td>${escape(o.display_name||'Guest')}<small>${escape(o.email||'')}</small></td><td ${o.paid_at?`data-purchased="${Number(o.purchased_count)}" data-free="${Number(o.free_count)}"`:''}>${o.ticket_count}</td><td>${o.paid_at?money((o.total_minor-o.refunded_minor)/100,o.currency):'—'}</td><td>${escape(orderSource(o))}<small>${escape(o.source_attribution?.campaign||'')}</small></td><td>${orderBadge(o)}${o.admissions_hold?'<small>Admissions hold</small>':''}<small>${escape(o.email_status||'')}</small></td><td><button class="row-button" data-action="order" data-id="${o.id}">View order</button></td></tr>`).join('')||empty(attempts?'No matching checkout attempts.':'No matching orders.',7)}</tbody></table></div>
 <div class="table-footer"><button class="button" data-page="${list.page-1}" ${list.page?'':'disabled'}>Previous</button><span>${list.total} results · Page ${list.page+1}</span><button class="button" data-page="${list.page+1}" ${(list.page+1)*25>=list.total?'disabled':''}>Next</button></div>`:note(escape(list?.error||'Loading orders…'));
 const doorExport=!mobile ? '<a class="button" href="/api/door-report.csv">End-of-night CSV</a>' : '';
 return heading('','Tickets & orders',doorExport)+alerts(m)+
 `<section class="stats">${stat('Paid orders',fmt(m.paid_orders),'ticket')}${stat('Issued',fmt(m.issued_tickets),'ticket')}${stat('Net revenue',money(m.revenue_minor/100),'pound')}${stat('Checked in',fmt(m.checked_in),'check')}</section>`+
 panel(attempts?'Checkout attempts':attentionView?'Needs attention':'Ticket orders',viewPicker+filters+table)+panel('Inventory',ticketData.tiers.map(t=>pair(escape(t.name)+' · '+money(t.price_minor/100)+(t.is_active?'':' · inactive'),t.sold+' issued'+(t.capacity==null?' · uncapped':' · '+Math.max(0,t.capacity-t.allocated)+' available'))).join(''));
}
function adTownPanel(report){
 const title='Estimated ad visits by town · Bletchley +40 km';
 if(!report)return panel(title,note('Town reporting is temporarily unavailable.'));
 const {inside,outside,unknown,towns}=report,located=inside+outside;
 const summary=`<div class="campaign-values">${pair('Visits',fmt(located+unknown))}${pair('Within 40 km',fmt(inside)+(located?' · '+pct(inside,located):''))}${pair('Beyond 40 km',fmt(outside))}${pair('Unknown',fmt(unknown))}</div>`;
 const list=towns.map(t=>`<li><strong>${escape(t.town)}</strong><span class="${t.inside?'local-town':''}">${t.km.toFixed(1)} km · ${t.inside?'Within':'Beyond'}</span><b>${fmt(t.visits)}</b></li>`).join('');
 return panel(title,summary+
  (located?
  `<div class="town-list" tabindex="0" aria-label="Town distances and visits"><div><span>Town</span><span>From Bletchley</span><span>Visits</span></div><ul>${list}</ul></div>`:
  note(unknown?'No town could be estimated for these visits.':'No tagged website visits recorded for this selection. Tracking began on 16 December 2026.'))+
  '<a class="text-link" href="https://db-ip.com">IP Geolocation by DB-IP</a>');
}
function campaignsReport(){
 const a=meta.all;
 const sorted=[...meta.campaigns].sort((a,b)=>(a[sortMetric]-b[sortMetric])*(descending?-1:1));
 const columns=['spend','clicks','impressions','landingViews'];
 const sort=columns.map(k=>`<button data-sort="${k}" aria-pressed="${sortMetric===k}">${metrics[k]}${sortMetric===k?descending?' ↓':' ↑':''}</button>`).join('');
 return adTownPanel(meta.adTowns)+
 panel('Campaigns',`<div class="report-tabs">${sort}</div>`+sorted.map(c=>{
 const ads=meta.ads?.rows?.filter(ad=>ad.campaignId===c.id)||[];
 return `<details class="campaign-row"><summary><strong>${escape(c.name)}</strong><small>${escape([c.status,c.objective].filter(Boolean).join(' · ').replaceAll('_',' '))}</small><div class="campaign-values">${columns.map(k=>pair(metrics[k],k==='spend'?money(c[k]):fmt(c[k]))).join('')}</div></summary>${meta.ads?.state==='ready'?metaAdsReport(ads):note('Ad details unavailable.')}</details>`;
 }).join('')||note('No campaigns.'))+
 cols(panel('Efficiency',pair('Impressions',fmt(a.impressions))+pair('Outbound clicks',fmt(a.outboundClicks))+pair('Link click-through',pct(a.clicks,a.impressions))+pair('Cost per click',a.clicks?money(a.spend/a.clicks):'—')),
 panel('Delivery breakdowns',[['Platform & placement','placements'],['Device','devices'],['Country','countries']].map(([label,key])=>`<details><summary>${label}</summary>${metaBreakdown(label,key)}</details>`).join('')));
}
function bindReports(){
 const on=(id,type,fn)=>document.getElementById(id)?.addEventListener(type,fn);
 on('report-event','change',async e=>{
  try{e.target.disabled=true;await reloadData(e.target.value);orderFilter={};invalidate();}
  catch(error){toast(error.message);render();}
 });
 on('goal','submit',async e=>{
  e.preventDefault();
  try{await api('/api/target',{event,target:Number(e.target.querySelector('input').value)});await reloadData();render();toast('Sales target saved.');}catch(error){toast(error.message);}
 });
 on('order-filters','submit',e=>{e.preventDefault();orderFilter={view:orderFilter.view||'sales',...Object.fromEntries(new FormData(e.target))};orderList=null;render();});
 on('Metric','change',e=>{if(route==='overview')kpi=e.target.value;else analyticsKpi=e.target.value;if(compare===e.target.value)compare='';render();});
 on('Compare','change',e=>{compare=e.target.value;render();});
 for(const el of app.querySelectorAll('[data-tab]'))el.onclick=()=>{
  if(tab===el.dataset.tab)return;
  tab=el.dataset.tab;analyticsKpi=tab==='Website'?'visits':tab==='Meta ads'?'spend':'revenue';
  if(tab==='Meta ads'&&charts.analytics.period==='1'){charts.analytics.period='today';toast('Meta tables use calendar days. Showing today.');}
  invalidate();
 };
 for(const el of app.querySelectorAll('[data-sort]'))el.onclick=()=>{descending=sortMetric!==el.dataset.sort||!descending;sortMetric=el.dataset.sort;render();};
 for(const el of app.querySelectorAll('[data-page]'))el.onclick=()=>{orderFilter.page=el.dataset.page;orderList=null;render();};
 for(const el of app.querySelectorAll('[data-order-view]'))el.onclick=()=>{
  const view=el.dataset.orderView;
  if(view===(orderFilter.view||'sales'))return;
  const {status,page,sort,...filters}=orderFilter;
  orderFilter={...filters,view};orderList=null;render();
  app.querySelector(`[data-order-view="${view}"]`)?.focus({preventScroll:true});
 };
 for(const el of app.querySelectorAll('[data-all-orders]'))el.onclick=()=>{orderFilter={};orderList=null;};
 for(const el of app.querySelectorAll('[data-attention]'))el.onclick=()=>{orderFilter={view:'attention',status:'attention'};orderList=null;if(route==='tickets')render();};
}

function entryRows(list){return list.map(e=>`<tr><td><div class="person"><span class="avatar">${escape(e.artist.slice(0,2))}</span><div><strong>${escape(e.artist)}</strong><small>${escape(e.title)}</small></div></div></td><td>${escape(e.genre)}</td><td>${badge(e.status==='published'?'Published':'Hidden')}</td><td>${fmt(e.votes)}</td><td><button class="row-button" data-action="entry" data-id="${e.id}">Review ${icon('chevron')}</button></td></tr>`).join('')||empty('No entries to show.');}
function toolbar(placeholder,options,extra=''){return `<div class="toolbar"><label class="search">${icon('search')}<input id="search" type="search" aria-label="${placeholder}" placeholder="${placeholder}" value="${escape(query)}"></label><div class="actions"><select id="filter" aria-label="Filter by status">${options.map(s=>`<option ${filter===s?'selected':''}>${s}</option>`).join('')}</select>${extra}</div></div>`;}
function signupList(){return data.subscribers;}
function signupTable(){const list=signupList();return `<div class="table-wrap"><table><thead><tr><th>Email address</th><th>Joined</th><th>Subscription</th><th></th></tr></thead><tbody>${list.map(s=>`<tr><td><div class="person"><span class="avatar">${icon('mail')}</span><strong>${escape(s.email)}</strong></div></td><td>${date(s.created_at)}</td><td>${badge(s.status)}</td><td><button class="row-button" data-action="subscriber" data-id="${s.id}">Manage ${icon('chevron')}</button></td></tr>`).join('')||empty('No sign-ups match these filters.',4)}</tbody></table></div><div class="table-footer"><span>${fmt(list.length)} of ${fmt(data.subscribers.length)} sign-ups</span><span>Europe/London</span></div>`;}
function signups(){const subs=data.subscribers,month=new Date().toLocaleDateString('en-CA',{timeZone:'Europe/London',year:'numeric',month:'2-digit'});return heading('Community / Email','Email sign-ups',button(mobile?'Export all CSV':'Export CSV','export-signups',false,'download'))+`<section class="stats">${stat('Total sign-ups',fmt(subs.length),'mail')}${stat('Subscribed',fmt(subs.filter(s=>s.status==='Subscribed').length),'check')}${stat('Last 30 days',fmt(subs.filter(r=>Date.parse(r.created_at)>=Date.now()-30*86400000).length),'chart')}${stat('Unsubscribed',fmt(subs.filter(s=>s.status==='Unsubscribed').length),'mail')}</section><section class="panel"><div id="table-content">${signupTable()}</div></section>`;}
function mixList(){return data.entries.filter(e=>(filter==='All'||filter==='Needs review'&&!e.reviewed||e.status===filter.toLowerCase())&&(genre==='All genres'||genre===e.genre)&&`${e.artist} ${e.title} ${e.email}`.toLowerCase().includes(query.toLowerCase()));}
function mixTable(){const list=mixList();return `<div class="table-wrap"><table><thead><tr><th>Artist / mix</th><th>Genre</th><th>Visibility</th><th>Votes</th><th></th></tr></thead><tbody>${entryRows(list)}</tbody></table></div><div class="table-footer"><span>${fmt(list.length)} of ${fmt(data.entries.length)} entries</span><span>Newest first</span></div>`;}
function competition(){const s=data.settings;return heading('Music / NYE 2026','Mix competition',`<a class="button ghost" href="#settings">${icon('settings')}Settings</a>${button('Export CSV','export-mixes',false,'download')}`)+`<section class="stats">${stat('Total entries',fmt(data.entries.length),'music')}${stat('Needs review',pending(),'eye')}${stat('Published',fmt(data.entries.filter(e=>e.status==='published').length),'check')}${stat('Valid votes',fmt(data.entries.reduce((n,e)=>n+e.votes,0)),'chart')}</section><section class="panel">${toolbar('Search artist, mix or email…',['All','Needs review','Published','Hidden'],`<select id="genre" aria-label="Filter by genre">${['All genres','Dubstep','Grime','UKG','Garage','House','Multi-genre','Other'].map(g=>`<option ${genre===g?'selected':''}>${g}</option>`).join('')}</select>`)}<div id="table-content">${mixTable()}</div></section>`;}
let checkingWorkers=false;
async function refreshWorkers(){
 const snapshot=data;
 if(checkingWorkers||!user||!snapshot||document.hidden||!['overview','tickets'].includes(route))return;
 checkingWorkers=true;
 try{
  const health=await api('/api/worker-health');
  if(snapshot===data)Object.assign(data,health,{healthUnavailable:false});
 }catch{
  if(snapshot===data)data.healthUnavailable=true;
 }finally{
  checkingWorkers=false;
  const slot=document.getElementById('worker-health');
  if(slot&&snapshot===data)slot.innerHTML=workerHealthNotice();
 }
}
setInterval(refreshWorkers,30000);
document.addEventListener('visibilitychange',refreshWorkers);
window.addEventListener('hashchange',refreshWorkers);
function workerHealthNotice(){
 if(data.healthUnavailable)return '<div class="notice" role="status">Unable to check worker health. Retrying automatically.</div>';
 const workers=data.workers||[],stale=['email','maintenance'].filter(name=>{const row=workers.find(w=>w.worker===name);return !row||row.last_error||row.stale;});
 const other=workers.filter(w=>!['email','maintenance'].includes(w.worker)&&(w.last_error||w.stale)).map(w=>w.worker);
 const messages=[...stale,...other];
 return messages.length||data.emailQueue?.overdue?`<div class="notice" role="status">${messages.length?`Worker attention needed: ${escape(messages.join(', '))}. `:''}${data.emailQueue?.overdue?`${data.emailQueue.overdue} emails overdue by more than five minutes. `:''}Check worker logs before resending tickets.</div>`:'';
}
function orderSource(o){const a=o.source_attribution;if(!a)return o.meta_consent_granted?'Not recorded':'Not recorded — no consent';const names={fb:'Facebook',ig:'Instagram',facebook:'Facebook',instagram:'Instagram',direct:'Direct / unknown',search:'Search'};return (names[a.source]||a.source)+(a.medium==='paid_social'?' · Paid social':'');}
function orderSourceDetail(o){const a=o.source_attribution;if(!a)return `<p>Source: ${escape(orderSource(o))}</p>`;return `<h3>Recorded visit source</h3><p>${escape(orderSource(o))}</p>${[['Medium',a.medium],['Campaign',a.campaign],['Campaign ID',a.campaignId],['Ad ID / content',a.content],['Ad set ID',a.adsetId],['Placement',a.placement],['Referring website',a.referrerHost],['Landing page',a.landingPath],['Captured',time(a.capturedAt)]].filter(([,v])=>v).map(([k,v])=>`<p>${escape(k)}: ${escape(v)}</p>`).join('')}`;}
function campaignControl(){return `<select id="meta-campaign" aria-label="Filter analytics by campaign"><option value="">All campaigns</option>${campaignOptions.map(c=>`<option value="${escape(c.id)}" ${campaignId===c.id?'selected':''}>${escape(c.name)}</option>`).join('')}</select>`;}

function metaAdsReport(rows){if(!meta.ads)return '';if(meta.ads.state!=='ready')return '<section class="panel"><h2>Ads</h2><p class="empty">Individual ads are temporarily unavailable. Campaign totals remain available.</p></section>';return `<section class="panel"><div class="panel-head"><h2>Ads</h2></div><div class="table-wrap"><table><thead><tr><th>Ad</th><th>Status</th><th>Starts · London time</th><th>Pixel</th><th>Spend</th><th>Impressions</th><th>Link clicks</th></tr></thead><tbody>${rows.map(a=>{const future=a.startTime&&Date.parse(a.startTime)>Date.now();const status=a.status==='ACTIVE'&&future?'Scheduled':(a.status||'UNKNOWN').toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());return `<tr><td>${escape(a.name)}<div class="tiny">${escape(a.campaignName)}</div></td><td>${badge(status)}</td><td>${a.startTime?escape(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(a.startTime))):'—'}</td><td>${a.pixelId?escape(a.pixelId):'—'}</td><td>${money(a.spend)}</td><td>${fmt(a.impressions)}</td><td>${fmt(a.clicks)}</td></tr>`;}).join('')||empty('No ads.',7)}</tbody></table></div></section>`;}
function metaReport(){let html='';if(!meta||meta.state==='loading')return html+'<section class="panel"><p class="empty" role="status">Loading Meta reporting…</p></section>';if(meta.state!=='ready')return html+`<p class="empty" role="status">${meta.state==='not_configured'?'Meta reporting is not configured.':meta.reason==='authorization'?'Meta reporting token is invalid or expired. Renew the Marketing API token to reconnect.':meta.reason==='permissions'?'Meta reporting token cannot read this ad account. Check account access and ads_read permission.':meta.reason==='rate_limit'?'Meta rate limit reached. Retry shortly.':'Meta reporting is temporarily unavailable. Retry shortly.'}</p>${button('Retry','retry-meta')}`;return campaignsReport();}
function metaBreakdown(title,key){
 const report=meta.breakdowns?.[key];
 const label=dimensions=>dimensions.map(value=>{if(key==='countries'&&/^[A-Z]{2}$/.test(value)){try{return new Intl.DisplayNames(['en'],{type:'region'}).of(value);}catch{}}
 return ({facebook:'Facebook',instagram:'Instagram',iphone:'iPhone',ipad:'iPad',unknown:'Unknown'})[value]||value.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());}).join(' · ');
 return `<section class="panel"><div class="panel-head"><h2>${title}</h2></div>${report?.state==='ready'?`<div class="table-wrap"><table><thead><tr><th>Source</th><th>Link clicks</th><th>Outbound clicks</th><th>Impressions</th></tr></thead><tbody>${report.rows.map(r=>`<tr><td>${escape(label(r.dimensions))}</td><td>${fmt(r.clicks)}</td><td>${fmt(r.outboundClicks)}</td><td>${fmt(r.impressions)}</td></tr>`).join('')||empty('No activity reported in this period.',4)}</tbody></table></div>`:'<p class="empty" role="status">Meta could not return this breakdown. Try again shortly.</p>'}</section>`;
}
function trafficTable(title,rows,metric,label){
 return `<section class="panel"><div class="panel-head"><h2>${title}</h2></div><div class="table-wrap"><table><thead><tr><th>Page</th><th>${label}</th></tr></thead><tbody>${rows.filter(r=>r[metric]>0).map(r=>`<tr><td>${escape(r.label)}</td><td>${fmt(r[metric])} · ${pct(r[metric],charts.analytics.result.traffic[metric])}</td></tr>`).join('')||empty('No recorded visits in this period.',2)}</tbody></table></div></section>`;
}
function trafficReport(){
 const report=charts.analytics.result,traffic=report?.traffic;
 let html=`<section aria-label="Traffic pages">`;
 if(report?.state==='pending')return '';
 if(report?.state==='error')return '';
 if(!traffic||traffic.state==='loading')return html+'<p class="empty" role="status">Loading page analytics…</p></section>';
 if(traffic.state!=='ready'){
  const message='Website reporting is unavailable. Retry shortly.';
  return html+`<p class="empty" role="status">${message}</p>${button('Retry website reporting','retry-traffic')}</section>`;
 }
 html+=`<div class="columns">${trafficTable('Most-viewed pages · top 10',traffic.pages,'pageviews','Page views')}${trafficTable('Landing pages · top 10',traffic.landings,'visits','Entries')}</div></section>`;
 return html;
}
// ISO UTC input avoids daylight-saving ambiguities when saving competition deadlines.
const inputDate=d=>new Date(d).toISOString().slice(0,16);
function settingsPage(){const s=data.settings;return heading('Manage / Controls','Settings')+`<div class="columns"><section class="panel"><div class="panel-head"><h2>NYE 2026 competition</h2></div>${s?`<form id="settings-form"><div class="settings-body"><div class="switch-row"><h3>Accept submissions</h3><input type="checkbox" class="switch" name="submissions" aria-label="Accept submissions" ${s.submissions_open?'checked':''}></div><div class="switch-row"><h3>Open voting</h3><input type="checkbox" class="switch" name="voting" aria-label="Open voting" ${s.voting_open?'checked':''}></div></div><div class="form-grid"><label class="field">Submissions close (UTC)<input type="datetime-local" name="close" value="${inputDate(s.submissions_close_at)}" required></label><label class="field">Voting closes (UTC)<input type="datetime-local" name="voteClose" value="${inputDate(s.voting_close_at)}" required></label><label class="field full">Winner announcement (UTC)<input type="datetime-local" name="announce" value="${inputDate(s.announce_at)}" required></label><div class="field full"><button class="button primary" type="submit">Save settings ${icon('check')}</button><p role="status" class="form-message"></p></div></div></form>`:'<p class="empty">Competition not configured.</p>'}</section><section class="panel" style="align-self:start"><div class="panel-head"><h2>Admin account</h2></div><div class="settings-body"><h3>${escape(user.display_name)}</h3><p style="margin:15px 0">${escape(user.email)}</p><a class="button ghost" style="margin-top:20px" href="${storefront}/account" target="_blank" rel="noopener">Manage account ${icon('external')}</a></div></section></div>`;}
function bind(){
 bindReports();
 const campaign=document.querySelector('#meta-campaign');if(campaign)campaign.onchange=()=>{campaignId=campaign.value;if(campaignId&&!['spend','impressions','clicks'].includes(analyticsKpi))analyticsKpi='spend';meta=null;compare='';charts.analytics.request++;charts.analytics.result=null;render();};
 for(const period of document.querySelectorAll('[data-chart-period]'))period.onchange=()=>{
  const state=charts[route];meta=null;state.ads=null;state.period=period.value;state.request++;
  state.result=state.period==='custom'?{state:'pending'}:null;render();
 };
 const rangeForm=document.querySelector('[data-chart-range]');
 if(rangeForm){
  for(const input of rangeForm.querySelectorAll('input'))input.oninput=()=>{charts[route][input.name==='from'?'draftFrom':'draftTo']=input.value;};
  rangeForm.onsubmit=e=>{e.preventDefault();const state=charts[route],fields=new FormData(rangeForm);state.from=fields.get('from');state.to=fields.get('to');state.request++;state.result=null;render();};
 }
for(const selector of document.querySelectorAll('[data-kpi]'))selector.onclick=()=>{if(compare===selector.dataset.kpi)compare='';if(route==='overview')kpi=selector.dataset.kpi;else analyticsKpi=selector.dataset.kpi;render();};const refresh=()=>{document.querySelector('#table-content').innerHTML=route==='signups'?signupTable():mixTable();};const s=document.querySelector('#search');if(s)s.oninput=e=>{query=e.target.value;refresh();};const f=document.querySelector('#filter');if(f)f.onchange=e=>{filter=e.target.value;refresh();};const g=document.querySelector('#genre');if(g)g.onchange=e=>{genre=e.target.value;refresh();};const form=document.querySelector('#settings-form');if(form)form.onsubmit=e=>{e.preventDefault();const d=new FormData(form);save(form,'/api/settings',{submissions:d.has('submissions'),voting:d.has('voting'),close:d.get('close')+':00Z',voteClose:d.get('voteClose')+':00Z',announce:d.get('announce')+':00Z'});};}
const dialogHead=(title,desc='')=>`<div class="panel-head"><div><h2 id="dialog-title">${title}</h2>${desc?`<p>${desc}</p>`:''}</div><button class="icon-button" data-action="close" aria-label="Close dialog">${icon('close')}</button></div>`;
function openDialog(html){dialog.innerHTML=html;dialog.setAttribute('aria-labelledby','dialog-title');dialog.showModal();}
const safeUrl=(url,hosts)=>{try{const u=new URL(url);return u.protocol==='https:'&&hosts.includes(u.hostname)?u.href:null;}catch{return null;}};
function entryDetail(id){const e=data.entries.find(e=>e.id===id);if(!e)return;const audio=safeUrl(e.audio_url,['res.cloudinary.com']),link=safeUrl(e.source_url,['soundcloud.com','www.soundcloud.com','on.soundcloud.com']);openDialog(dialogHead('Review mix entry',escape(e.artist))+`<form id="entry-form"><div class="form-grid"><label class="field">Artist name<input name="artist" maxlength="80" value="${escape(e.artist)}" required></label><label class="field">Genre<select name="genre">${['Dubstep','Grime','UKG','Garage','House','Multi-genre','Other'].map(g=>`<option ${e.genre===g?'selected':''}>${g}</option>`).join('')}</select></label><label class="field full">Mix title<input name="title" maxlength="120" value="${escape(e.title)}" required></label><label class="field full">Contact email<input name="email" type="email" maxlength="254" value="${escape(e.email)}" required></label><label class="field">Visibility<select name="status"><option value="published" ${e.status==='published'?'selected':''}>Published</option><option value="hidden" ${e.status==='hidden'?'selected':''}>Hidden</option></select></label><label class="field">Review status<select name="reviewed"><option value="true" ${e.reviewed?'selected':''}>Reviewed</option><option value="false" ${!e.reviewed?'selected':''}>Needs review</option></select></label>${e.source==='Upload'?`<label class="field full">Allow public downloads<input type="checkbox" class="switch" name="allow_download" ${e.allow_download?'checked':''}></label>`:''}</div><div class="detail-meta"><div>Votes<strong>${e.votes}</strong></div><div>Submitted<strong>${date(e.created_at)}</strong></div></div><div class="settings-body">${audio?`<audio controls preload="none" src="${escape(audio)}" style="width:100%">Audio playback unavailable.</audio>`:link?`<a class="button ghost" href="${escape(link)}" target="_blank" rel="noopener">Listen on SoundCloud ${icon('external')}</a>`:'Audio unavailable.'}<p class="form-message" role="status"></p></div><div class="dialog-actions"><button class="button ghost" type="button" data-action="close">Cancel</button><button class="button primary" type="submit">Save changes</button></div></form>`);document.querySelector('#entry-form').onsubmit=ev=>{ev.preventDefault();const b=new FormData(ev.target);save(ev.target,'/api/entry',{id:e.id,artist:b.get('artist'),title:b.get('title'),email:b.get('email'),genre:b.get('genre'),status:b.get('status'),reviewed:b.get('reviewed')==='true',allow_download:b.has('allow_download')});};}
function subscriberDetail(id){const s=data.subscribers.find(s=>s.id===Number(id));if(!s)return;openDialog(dialogHead('Manage subscriber')+`<form id="subscriber-form"><div class="form-grid"><label class="field full">Email address<input value="${escape(s.email)}" readonly></label><label class="field full">Subscription status<select name="status"><option ${s.status==='Subscribed'?'selected':''}>Subscribed</option><option ${s.status==='Unsubscribed'?'selected':''}>Unsubscribed</option></select></label><p class="field full">Joined ${date(s.created_at)}</p><p class="field full form-message" role="status"></p></div><div class="dialog-actions"><button class="button ghost" type="button" data-action="close">Cancel</button><button class="button primary" type="submit">Save changes</button></div></form>`);document.querySelector('#subscriber-form').onsubmit=ev=>{ev.preventDefault();save(ev.target,'/api/subscriber',{id:s.id,status:new FormData(ev.target).get('status')});};}
function orderDetail(id){const o=(route==='tickets'?orderList?.rows||[]:data.orders).find(o=>o.id===id);if(!o)return;openDialog(dialogHead(escape(o.order_number||o.id.slice(0,8)),escape(o.event_title))+`<div class="detail-meta"><div>Customer<strong>${escape(o.display_name||'Guest')}</strong></div><div>Tickets<strong>${o.ticket_count}</strong></div><div>Total<strong>${money(o.total_minor/100,o.currency)}</strong></div></div><div class="settings-body"><p>${escape(o.email)}</p>${`<p>Ordered: ${time(o.created_at)}</p><p>Net paid: ${o.paid_at?money((o.total_minor-o.refunded_minor)/100,o.currency):"—"} · ${o.free_count} free tickets</p>${o.simulated?'<p>Test simulation</p>':''}${o.live_test?'<p>Live test</p>':''}${o.admissions_hold?'<p>Admissions hold</p>':''}`}<p style="margin:15px 0">${badge(o.status[0].toUpperCase()+o.status.slice(1))}</p><p>Checked in: ${o.checked_in} / ${o.ticket_count}</p>${o.admissions?.length?`<details><summary>Admissions</summary>${o.admissions.map(t=>pair(escape(t.number)+' · '+escape(t.type),escape(t.status.replace('_',' '))+(t.checked?' · '+time(t.checked):''))).join('')}</details>`:''}${orderSourceDetail(o)}<p style="margin-top:15px">Confirmation: ${escape(({sent:'Accepted by email provider',delivered:'Delivered',bounced:'Bounced',unknown:'Review required',pending:'Queued',processing:'Sending',failed:'Failed / retrying',cancelled:'Cancelled'})[o.email_status]||'Not queued')}</p></div><div class="dialog-actions"><a class="button ghost" target="_blank" rel="noopener" href="${storefront}/account/orders/${o.id}">Open ticket documents</a>${o.status==='pending'?`<button class="button primary" data-action="reconcile-checkout" data-id="${o.id}">Check Stripe checkout</button>`:''}${!o.admissions_hold&&['paid','refund_review'].includes(o.status)?`<button class="button primary" data-action="resend" data-id="${o.id}">Resend confirmation</button>`:''}<button class="button ghost" data-action="close">Close</button></div>`);}
document.addEventListener('click',async ev=>{if(ev.target.closest('.skip')){ev.preventDefault();const main=document.querySelector('#main');main.tabIndex=-1;main.focus();return;}const el=ev.target.closest('[data-action]');if(!el)return;const action=el.dataset.action,id=el.dataset.id;try{
 if(action==='close')dialog.close();
 else if(action==='install-info'){openDialog(dialogHead('UpForIt ADMIN')+'<div class="settings-body install-help"><img src="/assets/admin-icon-192.png" alt="UpForIt ADMIN icon" width="96" height="96"><p>On iPhone, open this page in Safari, tap Share, then Add to Home Screen. Enable Open as Web App if shown.</p><p>On Android, use your browser’s Install app or Add to Home screen option.</p><p>Open the new icon and sign in with your existing UPFORIT admin account.</p></div>');}
 else if(action==='password'){const p=document.querySelector('#password');p.type=p.type==='password'?'text':'password';el.setAttribute('aria-label',p.type==='password'?'Show password':'Hide password');}
 else if(action==='menu')document.querySelector('.sidebar').classList.toggle('open');
 else if(action==='logout'){const pushEndpoint=await notificationLogoutEndpoint();await clearLocalNotifications();await api('/api/logout',{pushEndpoint});user=null;data=null;meta=null;event='';section=null;orderFilter={};orderList=null;orderSeq++;sectionSeq++;briefingRequest++;campaignId='';campaignOptions=[];resetCharts();resetCampaigns();resetBucket();resetAccounts();resetNotifications();location.hash='login';login();}
 else if(action==='refresh'){el.disabled=true;await reloadData();meta=null;resetCharts();resetCampaigns();resetBucket();resetAccounts();resetNotifications();render();if(!mobile)toast('Live data refreshed.');}
 else if(action==='retry-chart'){charts[route].result=null;render();}
 else if(action==='retry-meta'){invalidate();}
 else if(action==='retry-traffic'){charts.analytics.result=null;render();}
 else if(action==='entry')entryDetail(id);
 else if(action==='subscriber')subscriberDetail(id);
 else if(action==='order')orderDetail(id);
 else if(action==='reconcile-checkout'){el.disabled=true;const result=await api('/api/checkout/reconcile',{id});await reloadData();dialog.close();render();toast(result.message);}
 else if(action==='resend'){el.disabled=true;await api('/api/resend',{id});toast('Confirmation queued for delivery.');dialog.close();}
 else if(action.startsWith('export-')){const params=new URLSearchParams({type:action==='export-signups'?'signups':'mixes',status:filter,search:query,genre});const r=await fetch('/api/export?'+params,{credentials:'same-origin'});if(!r.ok){const v=await r.json();throw Error(v.error||'Export failed.');}const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download=`upforit-${params.get('type')}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('CSV exported.');}
 }catch(e){toast(e.message);el.disabled=false;}});
window.addEventListener('hashchange',()=>{compare='';query='';filter='All';genre='All genres';if(dialog.open)dialog.close();render();window.scrollTo(0,0);});
async function start(){app.innerHTML='<main id="main"><h1>Loading admin…</h1></main>';try{const session=await api('/api/session');user=session.user;storefront=session.storefront;await reloadData();render();}catch(e){if(!user)login();else app.innerHTML=`<main id="main"><h1>Unable to load data.</h1><p class="form-message">${escape(e.message)}</p><button class="button primary" data-action="refresh">Retry</button></main>`;}}
configureNotifications({api,render,toast});
configureCampaigns({api,render,openDialog,dialogHead,dialog,toast});
configureBucket({api,render,toast});
start();

configureAccounts({api,render,openDialog,dialogHead,toast});
