import {recordCash} from './door-cash.mjs';
import {startDoorSync} from './door-sync.mjs';
import {scannerStats,doorReportCsv} from './scanner-stats.mjs';
import {doorEnabled,verifyDoor} from './door-payments.mjs';
import {adTowns} from './ad-towns.mjs';
import {businessRange,preceding} from './reporting-range.mjs';
import {eventId,briefing,workerHealth,orders,salesReport} from './reporting.mjs';
import {sendStatic} from './static-response.mjs';
import {pushConfiguration,savePushSubscription,pushDeviceStatus,removePushSubscription,logoutWithPush,testPush,startPushWorker} from './notifications.mjs';
import {accountList,accountDetail} from './accounts.mjs';
import {liveTestData,createLiveTest,operateLiveTest} from './live-ticket-test.mjs';
import {reconcileCheckout} from './checkout-recovery.mjs';
import {adminBucketData,administerBucket,admitGuestBucketEntry} from './bucket.mjs';
import {scannerCookie,scannerPrincipal,checkIn,activateScanner,scannerDevices,enrolScanner,revokeScanner} from './scanner.mjs';
import {ingestTicketEmailEvents} from './ticket-email-events.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import {hash,sessionToken,sameOrigin,sessionCookie,csvCell,httpError} from './security.mjs';
import {reportingRange} from './reporting-range.mjs';
import {kpiTrends,dashboard,mutate,audit,subscriberSql,entrySql,competitionId} from './data.mjs';
import {metaAnalytics} from './meta.mjs';
import {metaSeries} from './meta-series.mjs';
import {createTrafficAnalytics} from './traffic.mjs';
import {campaignList,campaignDetail,saveCampaign,queueCampaign,verifyWebhook,ingestEvents,unsubscribe,startCampaignWorker,emailHTML} from './campaigns.mjs';
const production=process.env.NODE_ENV==='production';
const port=Number(process.env.PORT||4310),root=fileURLToPath(new URL('./public',import.meta.url));
const origin=process.env.ADMIN_ORIGIN||(process.env.RAILWAY_PUBLIC_DOMAIN?`https://${process.env.RAILWAY_PUBLIC_DOMAIN}`:`http://localhost:${port}`);
if(!process.env.DATABASE_URL||!process.env.AUTH_RATE_LIMIT_SECRET)throw new Error('DATABASE_URL and AUTH_RATE_LIMIT_SECRET are required.');
const db=new pg.Pool({connectionString:process.env.DATABASE_URL,max:8,connectionTimeoutMillis:10000,idleTimeoutMillis:30000,statement_timeout:15000,...(process.env.DB_SSL==='true'?{ssl:{rejectUnauthorized:false}}:{})});
const trafficAnalytics=createTrafficAnalytics({db});
db.on('error',()=>console.error('Database connection error'));
const client=await db.connect();try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(739128461)');await client.query(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));await client.query(await readFile(new URL('./notifications.sql',import.meta.url),'utf8'));await client.query('COMMIT');}catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
const types={'.webmanifest':'application/manifest+json','.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.woff2':'font/woff2'};
const dummy='$2b$12$lQAEeVgLq1f7nNcxz6A19u/wCgh4hfTi2qvYozqzDAt2JplQyhj5G';
function json(res,status,body){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body));}
async function body(req){if(!req.headers['content-type']?.startsWith('application/json'))throw httpError(415,'JSON required.');let chunks=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>65536)throw httpError(413,'Request too large.');chunks.push(chunk);}try{const v=JSON.parse(Buffer.concat(chunks).toString());if(!v||typeof v!=='object'||Array.isArray(v))throw Error();return v;}catch{throw httpError(400,'Invalid JSON.');}}
async function rate(key,limit,minutes=15){const r=await db.query(`INSERT INTO auth_rate_limits(bucket_key,attempt_count,window_started_at) VALUES($1,1,now()) ON CONFLICT(bucket_key) DO UPDATE SET attempt_count=CASE WHEN auth_rate_limits.window_started_at<now()-($2*interval '1 minute') THEN 1 ELSE auth_rate_limits.attempt_count+1 END,window_started_at=CASE WHEN auth_rate_limits.window_started_at<now()-($2*interval '1 minute') THEN now() ELSE auth_rate_limits.window_started_at END RETURNING attempt_count`,[hash(process.env.AUTH_RATE_LIMIT_SECRET+':admin:'+key),minutes]);return r.rows[0].attempt_count<=limit;}
async function admin(req){const token=sessionToken(req);if(!token)throw httpError(401,'Please sign in.');const r=await db.query(`SELECT u.id,u.email,u.display_name FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.disabled_at IS NULL AND u.email_verified_at IS NOT NULL AND u.role='admin'`,[hash(token)]);if(!r.rows[0])throw httpError(401,'Please sign in with an admin account.');return r.rows[0];}
const server=createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');res.setHeader('X-Robots-Tag','noindex, nofollow');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://res.cloudinary.com/brandduk/; font-src 'self'; connect-src 'self'; media-src https://res.cloudinary.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
 if(production)res.setHeader('Strict-Transport-Security','max-age=31536000');
 try{
 const url=new URL(req.url,origin),p=url.pathname;
 if(p==='/health'&&req.method==='GET'){await db.query('SELECT 1');return json(res,200,{ok:true});}
 if(p==='/webhooks/sendgrid'&&req.method==='POST'){
  let size=0,chunks=[];for await(const chunk of req){size+=chunk.length;if(size>2097152)throw httpError(413,'Event batch too large.');chunks.push(chunk);}
  const raw=Buffer.concat(chunks);verifyWebhook(raw,req.headers);let events;try{events=JSON.parse(raw.toString());}catch{throw httpError(400,'Invalid JSON.');}
  await ingestEvents(db,events);await ingestTicketEmailEvents(db,events);return json(res,200,{ok:true});
 }
 if(p==='/email/unsubscribe'){
  const token=url.searchParams.get('token');if(!/^[A-Za-z0-9_-]{43}$/.test(token||''))throw httpError(404,'Link not found.');
  if(req.method==='POST'){await unsubscribe(db,token);res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<h1>You have been unsubscribed from UPFORIT marketing emails.</h1>');}
  if(req.method!=='GET')throw httpError(405,'Method not allowed.');
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<meta name="viewport" content="width=device-width,initial-scale=1"><h1>Unsubscribe from UPFORIT emails?</h1><form method="post"><button type="submit">Unsubscribe</button></form>');
 }
 if(p.startsWith('/api/')){
  if(!['GET','POST'].includes(req.method))throw httpError(405,'Method not allowed.');
  if(req.method==='POST'&&!sameOrigin(req,origin))throw httpError(403,'Invalid request origin.');
  if(p==='/api/login'&&req.method==='POST'){
   const b=await body(req),email=typeof b.email==='string'?b.email.trim().toLowerCase():'',password=typeof b.password==='string'?b.password:'';
   if(email.length>254||Buffer.byteLength(password)>72||!email||!password)throw httpError(400,'Enter your email and password.');
   const ip=(req.headers['x-real-ip']||req.headers['x-forwarded-for']?.split(',')[0]||req.socket.remoteAddress||'unknown').slice(0,100);
   const limits=await Promise.all([rate('login-ip:'+ip,50),rate('login-email:'+email,10)]);if(limits.includes(false)){res.setHeader('Retry-After','900');throw httpError(429,'Too many attempts. Try again in 15 minutes.');}
   const user=(await db.query('SELECT id,password_hash,role,email_verified_at,disabled_at FROM users WHERE lower(email)=$1',[email])).rows[0];
   const matches=await bcrypt.compare(password,user?.password_hash||dummy);
   if(!user||!matches||user.disabled_at||!user.email_verified_at||user.role!=='admin')throw httpError(401,'Email or password is incorrect, or this account does not have admin access.');
   const previous=sessionToken(req);if(previous)await db.query('DELETE FROM user_sessions WHERE token_hash=$1',[hash(previous)]);
   const token=randomBytes(32).toString('base64url');await db.query(`INSERT INTO user_sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '12 hours')`,[randomUUID(),user.id,hash(token)]);
   await audit(db,user,'Admin signed in',user.id);res.setHeader('Set-Cookie',sessionCookie(token,43200,production));return json(res,200,{ok:true});
  }
  if(p==='/api/scanner/activate'&&req.method==='POST'){
   const ip=(req.headers['x-real-ip']||req.socket.remoteAddress||'unknown').slice(0,100);
   if(!await rate('scanner-activate:'+ip,60))throw httpError(429,'Too many activation attempts. Please wait.');
   const activated=await activateScanner(db,await body(req),req.headers['user-agent']);
   res.setHeader('Set-Cookie',scannerCookie(activated.token,activated.expires,production));return json(res,200,{ok:true});
  }
  if(['/api/scanner/session','/api/scanner/stats','/api/scanner/cash','/api/scanner/door-payment','/api/scanner/check-in','/api/scanner/logout'].includes(p)){
   let principal;
   try{const u=await admin(req);principal={userId:u.id,scannerSessionId:null,deviceLabel:u.display_name};}
   catch(error){if(error.status!==401)throw error;principal=await scannerPrincipal(db,req);if(!principal)throw error;}
   if(p==='/api/scanner/session'&&req.method==='GET')return json(res,200,{label:principal.deviceLabel,admin:!!principal.userId,doorSales:doorEnabled(),cashSales:true,testing:process.env.APP_ENV==='testing'});
   if(p==='/api/scanner/stats'&&req.method==='GET'){
    if(!await rate('scanner-stats:'+(principal.scannerSessionId||principal.userId),90,1))throw httpError(429,'Please wait before refreshing.');
    return json(res,200,{...await scannerStats(db,principal),doorSync:doorSync.status()});
   }
   if(p==='/api/scanner/cash'&&req.method==='POST'){
    if(!await rate('cash:'+(principal.scannerSessionId||principal.userId),60,1))throw httpError(429,'Please wait before retrying.');
    return json(res,200,await recordCash(db,principal,await body(req)));
   }
   if(p==='/api/scanner/door-payment'&&req.method==='POST'){
    if(!doorEnabled())throw httpError(503,'Live door payments unavailable.');
    if(!await rate('door:'+(principal.scannerSessionId||principal.userId),60,1))throw httpError(429,'Please wait before checking again.');
    return json(res,200,await verifyDoor(db,principal,await body(req)));
   }
   if(p==='/api/scanner/check-in'&&req.method==='POST'){
    if(!await rate('scan:'+(principal.scannerSessionId||principal.userId),180,1))throw httpError(429,'Too many scans. Please wait.');
    return json(res,200,await checkIn(db,principal,await body(req)));
   }
   if(p==='/api/scanner/logout'&&req.method==='POST'){
    if(principal.scannerSessionId)await db.query('UPDATE scanner_sessions SET revoked_at=now() WHERE id=$1',[principal.scannerSessionId]);
    res.setHeader('Set-Cookie',scannerCookie('',new Date(0),production));return json(res,200,{ok:true});
   }
   throw httpError(405,'Method not allowed.');
  }
  // Every data read, export and mutation rechecks the live user role and session.
  const user=await admin(req);
  if(p==='/api/door-report.csv'&&req.method==='GET'){
   const stats=await scannerStats(db,{userId:user.id});
   const csv=doorReportCsv(stats,doorSync.status());
   await audit(db,user,'End-of-night CSV exported','nye-2026');
   res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="UPFORIT-NYE-2026-door-report.csv"'});
   return res.end(csv);
  }
  if(p==='/api/session'&&req.method==='GET')return json(res,200,{user,storefront:process.env.STOREFRONT_URL||'https://www.upforitevents.co.uk'});
  if(p==='/api/logout'&&req.method==='POST'){const b=await body(req);await logoutWithPush(db,user.id,hash(sessionToken(req)),b.pushEndpoint);res.setHeader('Set-Cookie',sessionCookie('',0,production));return json(res,200,{ok:true});}
  if(p==='/api/notifications'&&req.method==='GET')return json(res,200,pushConfiguration());
  if(p.startsWith('/api/notifications/')&&req.method==='POST'){
   if(!await rate('push:'+user.id,60,1))throw httpError(429,'Too many notification requests. Please wait.');
   const b=await body(req);
   if(p==='/api/notifications/status')return json(res,200,await pushDeviceStatus(db,user.id,b.endpoint));
   if(p==='/api/notifications/subscribe')return json(res,200,await savePushSubscription(db,user.id,hash(sessionToken(req)),b));
   if(p==='/api/notifications/unsubscribe')return json(res,200,await removePushSubscription(db,user.id,b.endpoint));
   if(p==='/api/notifications/test'){
    if(!await rate('push-test:'+user.id,3,1))throw httpError(429,'Please wait before sending another test.');
    return json(res,200,await testPush(db,user.id,b.endpoint));
   }
  }
  if(p==='/api/scanner/devices'&&req.method==='GET')return json(res,200,{devices:await scannerDevices(db)});
  if(p==='/api/scanner/enrol'&&req.method==='POST'){
   if(!await rate('scanner-enrol:'+user.id,60))throw httpError(429,'Too many scanner access requests.');
   return json(res,200,await enrolScanner(db,user.id,await body(req),origin));
  }
  if(p==='/api/scanner/revoke'&&req.method==='POST'){
   const b=await body(req);await revokeScanner(db,user.id,b.id);await audit(db,user,'Scanner revoked',b.id);return json(res,200,{ok:true});
  }
  if(p==='/api/scanner/close-enrolment'&&req.method==='POST'){
   await db.query('UPDATE scanner_enrolments SET closed_at=now() WHERE closed_at IS NULL');return json(res,200,{ok:true});
  }
  if(p==='/api/bucket'&&req.method==='GET'){
   const data=await adminBucketData(db);
   if(url.searchParams.get('export')==='csv'){
    const cols=['dj_name','email','status','eligible','checked_in','created_at'];
    await audit(db,user,'Bucket CSV exported','nye-2026',{count:data.entries.length});
    res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="blackleys-bucket.csv"'});
    return res.end([cols.join(','),...data.entries.map(row=>cols.map(k=>csvCell(row[k] instanceof Date?row[k].toISOString():row[k])).join(','))].join('\r\n'));
   }
   return json(res,200,data);
  }
  if(p==='/api/bucket'&&req.method==='POST'){
   if(!await rate('bucket:'+user.id,120))throw httpError(429,'Too many draw updates. Please wait.');
   const b=await body(req);
   if(b.action==='add-guest'){
    await admitGuestBucketEntry(db,user.id,b);
    return json(res,200,await adminBucketData(db));
   }
   if(!['draw','played','skipped'].includes(b.action)||(b.action!=='draw'&&typeof b.entryId!=='string'))throw httpError(400,'Choose a valid draw action.');
   await administerBucket(db,user.id,b.action,b.entryId);
   return json(res,200,await adminBucketData(db));
  }
  if(p==='/api/ticket-test'&&req.method==='GET')return json(res,200,await liveTestData(db,user));
  if(p==='/api/ticket-test'&&req.method==='POST'){
   if(!await rate('live-ticket-test:'+user.id,20))throw httpError(429,'Too many test checkout requests. Please wait.');
   const b=await body(req);
   return json(res,200,b.action==='create'?await createLiveTest(db,user,b,origin):await operateLiveTest(db,user,b.id,b.action));
  }
  if(p==='/api/checkout/reconcile'&&req.method==='POST'){if(!await rate('checkout-reconcile:'+user.id,20))throw httpError(429,'Too many reconciliation requests.');const b=await body(req);return json(res,200,await reconcileCheckout(db,user,b.id));}
  const params=url.searchParams;
  if(p==='/api/worker-health'&&req.method==='GET')return json(res,200,await workerHealth(db));
  if(p==='/api/briefing'&&req.method==='GET')return json(res,200,await briefing(db,params.get('event')));
  if(p==='/api/target'&&req.method==='POST'){
   if(!await rate('target:'+user.id,60))throw httpError(429,'Too many updates.');
   const b=await body(req),id=eventId(b.event);
   if(!id||!Number.isInteger(b.target)||b.target<0||b.target>10000000)throw httpError(400,'Use a whole number up to 10 million.');
   const client=await db.connect();
   try{
    await client.query('BEGIN');
    if(b.target)await client.query('INSERT INTO admin_sales_targets VALUES ($1,$2) ON CONFLICT(event_id) DO UPDATE SET target=excluded.target',[id,b.target]);
    else await client.query('DELETE FROM admin_sales_targets WHERE event_id=$1',[id]);
    await audit(client,user,'Sales target updated',id,{target:b.target});await client.query('COMMIT');
   }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
   return json(res,200,{ok:true});
  }
  if(p==='/api/orders'&&req.method==='GET'){
   const csv=params.get('export')==='csv',result=await orders(db,params,csv);
   if(!csv)return json(res,200,result);
   const keys=['id','order_number','event_title','status','created_at','paid_at','display_name','email','currency','total_minor','refunded_minor','ticket_count','checked_in','source','campaign','email_status','simulated','live_test'];
   await audit(db,user,'Orders CSV exported',params.get('event'),{count:result.rows.length});
   res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="upforit-orders.csv"'});
   return res.end([keys.join(','),...result.rows.map(row=>{
    const record={...row,source:row.source_attribution?.source,campaign:row.source_attribution?.campaign};
    return keys.map(k=>csvCell(record[k] instanceof Date?record[k].toISOString():record[k])).join(',');
   })].join('\r\n'));
  }
  if(p==='/api/report'&&req.method==='GET'){
   const range=businessRange(params),previous=preceding(range),id=params.get('event');
   const [current,prior,traffic,priorTraffic]=await Promise.all([salesReport(db,range,id),salesReport(db,previous,id),trafficAnalytics(range),trafficAnalytics(previous)]);
   return json(res,200,{state:'ready',range,...current,traffic,prior,priorTraffic,updatedAt:new Date()});
  }
  if(p==='/api/section'&&req.method==='GET'){
   switch(params.get('view')){
    case 'signups':return json(res,200,{subscribers:(await db.query(subscriberSql+' ORDER BY s.created_at DESC')).rows});
    case 'competition':return json(res,200,{entries:(await db.query(entrySql+' ORDER BY e.created_at DESC',[competitionId])).rows});
    case 'settings':return json(res,200,{settings:(await db.query('SELECT * FROM mix_competitions WHERE id=$1',[competitionId])).rows[0]});
    case 'activity':return json(res,200,{activity:(await db.query('SELECT a.action,a.created_at,u.display_name actor FROM admin_audit_log a JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT 100')).rows});
    default:throw httpError(400,'Unknown section.');
   }
  }
  if(p==='/api/kpis'&&req.method==='GET'){
   const range=reportingRange(url.searchParams);
   const [rows,traffic]=await Promise.all([kpiTrends(db,range),trafficAnalytics(range)]);
   return json(res,200,{state:'ready',range,rows,traffic});
  }
  if(p==='/api/accounts'&&req.method==='GET')return json(res,200,await accountList(db,url.searchParams));
  if(p.startsWith('/api/accounts/')&&req.method==='GET')return json(res,200,await accountDetail(db,p.slice('/api/accounts/'.length)));
  if(p==='/api/dashboard'&&req.method==='GET')return json(res,200,await dashboard(db));
  if(p==='/api/campaigns'&&req.method==='GET')return json(res,200,await campaignList(db));
  if(p==='/api/campaign'&&req.method==='GET')return json(res,200,await campaignDetail(db,url.searchParams.get('id')));
  if(p==='/api/campaign/preview'&&req.method==='GET'){
   const detail=await campaignDetail(db,url.searchParams.get('id'));res.setHeader('Content-Security-Policy',"default-src 'none'; img-src https:; style-src 'unsafe-inline'; sandbox");res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(emailHTML(detail.campaign,'#preview-unsubscribe'));
  }
  if(['/api/campaign/save','/api/campaign/send'].includes(p)&&req.method==='POST'){
   if(!await rate('campaign:'+user.id,60))throw httpError(429,'Too many campaign updates.');
   return json(res,200,await(p.endsWith('/save')?saveCampaign:queueCampaign)(db,user,await body(req)));
  }
  if(p==='/api/meta-series'&&req.method==='GET')return json(res,200,await metaSeries(businessRange(url.searchParams),url.searchParams.get("campaign")||""));
  if(p==='/api/analytics' &&req.method==='GET'){
   const range=businessRange(url.searchParams);
   const report=await metaAnalytics(url.searchParams.get("campaign")||"",range);
   if(report.state!=='ready')return json(res,200,report);
   return json(res,200,{...report,adTowns:await adTowns(db,range,report.campaigns)});
  }
  if(p==='/api/traffic'&&req.method==='GET'){
   const days=Number(url.searchParams.get('days')||7);
   if(![1,7,30].includes(days))throw httpError(400,'Choose 1, 7 or 30 days.');
   return json(res,200,await trafficAnalytics(days));
  }
  if(p==='/api/export'&&req.method==='GET'){
   const type=url.searchParams.get('type');if(!['signups','mixes'].includes(type))throw httpError(400,'Invalid export.');
   const result=type==='signups'?await db.query(subscriberSql+' ORDER BY s.created_at DESC'):await db.query(entrySql+' ORDER BY e.created_at DESC',[competitionId]);
   const search=(url.searchParams.get('search')||'').toLowerCase(),status=url.searchParams.get('status')||'All',genre=url.searchParams.get('genre')||'All genres';
   const rows=result.rows.filter(r=>(status==='All'||(status==='Needs review'?!r.reviewed:r.status.toLowerCase()===status.toLowerCase()))&&(genre==='All genres'||r.genre===genre)&&[r.email,r.artist,r.title].filter(Boolean).join(' ').toLowerCase().includes(search));
   const cols=type==='signups'?['email','status','created_at']:['artist','title','genre','email','source','status','reviewed','votes','created_at'];
   await audit(db,user,'CSV exported',type,{count:rows.length,status});res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="upforit-${type}.csv"`});res.end([cols.join(','),...rows.map(r=>cols.map(c=>csvCell(r[c] instanceof Date?r[c].toISOString():r[c])).join(','))].join('\r\n'));return;
  }
  if(req.method==='POST'&&['/api/subscriber','/api/entry','/api/settings','/api/resend'].includes(p)){if(!await rate('mutation:'+user.id,300))throw httpError(429,'Too many updates. Please wait.');return json(res,200,await mutate(db,user,p,await body(req)));}
  throw httpError(404,'Not found.');
 }
 if(!['GET','HEAD'].includes(req.method))throw httpError(405,'Method not allowed.');
 if(p==='/vendor/zxing-browser.min.js'){
  const data=await readFile(new URL('./node_modules/@zxing/browser/umd/zxing-browser.min.js',import.meta.url));return sendStatic(req,res,data,'text/javascript; charset=utf-8');
 }
 const file=path.resolve(root,'.'+decodeURIComponent(p==='/'?'/index.html':p==='/mobile'?'/mobile.html':p==='/ticket-test'?'/ticket-test.html':['/scan','/scan/activate'].includes(p)?'/scanner.html':p));if(!file.startsWith(root+path.sep))throw httpError(404,'Not found.');
 const data=await readFile(file);sendStatic(req,res,data,types[path.extname(file)]||'application/octet-stream');
 }catch(e){const status=e.status||(e.code==='ENOENT'?404:500);if(status===500)console.error('Admin request failed',{code:e.code||e.name,...(!production?{message:e.message,position:e.position}:{})});if(!res.headersSent)json(res,status,{error:status===500?'Unable to complete the request. Please try again.':e.message,...(e.ticket?{ticket:e.ticket}:{})});else res.end();}
});
server.requestTimeout=20000;server.headersTimeout=15000;
server.listen(port,production?'0.0.0.0':'127.0.0.1',()=>console.log(`UPFORIT admin listening on port ${port}`));
const doorSync=startDoorSync(db);
const stopCampaignWorker=startCampaignWorker(db,origin);
const stopPushWorker=startPushWorker(db);
process.on('SIGTERM',()=>{doorSync.stop();stopCampaignWorker();stopPushWorker();server.close(()=>db.end().finally(()=>process.exit(0)));});
