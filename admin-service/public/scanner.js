const $ = id => document.getElementById(id);
let busy = false, controls = null, cameraRun = 0, lastScan = null, resultTimer = null, lastDecodedCode = null, lastDetectedAt = 0, cameraFailed = false;
const params = new URLSearchParams(location.hash.slice(1));
const activationToken = params.get('token');
const activationMode = new URLSearchParams(location.search).get('mode') === 'relink' ? 'relink' : 'enrol';
if (location.pathname === '/scan/activate') history.replaceState(null, '', '/scan/activate');

async function api(path, body, timeout = 20000) {
  const response = await fetch(path, {method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', signal: AbortSignal.timeout(timeout),
    headers: body === undefined ? {} : {'content-type': 'application/json'}, ...(body === undefined ? {} : {body: JSON.stringify(body)})});
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || 'Request failed.'), {status: response.status, ticket: data.ticket});
  return data;
}
function result(text, kind = 'error', ticket, uncertain = false) {
  clearTimeout(resultTimer);
  if (kind !== 'rehearsal') tone(kind === 'success' || kind === 'paid');
  const box = $('result'); box.hidden = false; box.className = `is-${kind}`;
  $('result-title').textContent = text;
  $('result-detail').textContent = ticket?.ticket_number || '';
  if (ticket?.status === 'checked_in' && kind === 'error') {
    $('result-title').textContent = 'Already admitted';
    $('result-detail').textContent = ticket.ticket_number+' · '+london(ticket.checked_in_at)+' UK time · Do not admit again';
  }
  if (ticket?.ticket_number) $('ticket-number').textContent = ticket.ticket_number;
  $('retry').hidden = !uncertain;
  $('dismiss').textContent = $('scanner').hidden ? 'Continue' : 'Scan next ticket';
  $('dismiss').hidden = kind === 'success' || kind === 'rehearsal' || uncertain;
  if (uncertain) $('retry').focus();
  else if (!$('dismiss').hidden) $('dismiss').focus();
}
function lock(value) {
  busy = value;
  for (const el of document.querySelectorAll('#manual button,#manual input')) el.disabled = value;
  $('scan-state').textContent = value ? 'Checking ticket…' : 'Ready to scan';
}
function dismissResult() {
  clearTimeout(resultTimer); $('result').hidden = true; lock(false);
  if (!$('scanner').hidden && !controls && !document.hidden && !cameraFailed) void startCamera();
}
$('dismiss').onclick = dismissResult;
function stopCamera() {
  $('torch').hidden = true;
  $('torch').setAttribute('aria-pressed','false');
  $('torch').textContent = 'Torch';
  cameraRun++; controls?.stop(); controls = null;
  $('camera').hidden = false; $('camera').textContent = 'Start camera';
}
async function scan(attempt) {
  if (busy || tab !== 'scan' || !$('result').hidden) return;
  lock(true); $('result').hidden = true; $('retry').hidden = true;
  $('ticket-number').textContent = /^UFI-T-/i.test(attempt.code) ? attempt.code.toUpperCase() : '—';
  try {
    const data = await api('/api/scanner/check-in', attempt, 15000);
    lastScan = null;
    result(data.validationOnly ? 'Rehearsal — valid ticket' : 'Ticket checked in', data.validationOnly ? 'rehearsal' : 'success', data.ticket);
    if (data.validationOnly) $('result-detail').textContent += ' · Not admitted';
    $('scan-state').textContent = data.validationOnly ? 'Rehearsal' : 'Checked in';
    $('manual').reset();
    if (!$('manual').hidden) manualEntry(false);
    if (!data.validationOnly) void refreshStats();
    resultTimer = setTimeout(dismissResult, 2000);
  } catch (error) {
    $('scan-state').textContent = 'Scan paused';
    if (!error.status || error.status >= 500) {
      lastScan = attempt;
      result('Not confirmed — do not admit', 'error', null, true);
      $('result-detail').textContent = 'Check your connection, then confirm this scan.';
    } else {
      lastScan = null;
      if (error.status === 401) {stopCamera(); $('scanner').hidden = true; $('access').hidden = false; $('management').hidden = true;}
      result(error.message, 'error', error.ticket);
    }
  }
}
$('manual').onsubmit = event => {event.preventDefault(); let code = new FormData(event.currentTarget).get('code').trim(); if (/^[0-9]{1,12}$/.test(code)) code='UFI-T-'+code.padStart(6,'0'); void scan({code, requestId: crypto.randomUUID()});};
$('retry').onclick = () => {if (lastScan) {lock(false); $('result').hidden = true; void scan(lastScan);}};
async function startCamera() {
  if (tab !== 'scan' || !$('manual').hidden || $('scanner').hidden || controls || document.hidden || busy || !$('result').hidden) return;
  $('camera-help').hidden = true;
  $('scan-state').textContent = 'Starting camera…';
  const run = ++cameraRun; cameraFailed = false; $('camera').hidden = true;
  try {
    const reader = new ZXingBrowser.BrowserQRCodeReader();
    const active = await reader.decodeFromConstraints({video: {facingMode: {ideal: 'environment'}}}, $('video'), decoded => {
      if (run !== cameraRun || !decoded) return;
      const code = decoded.getText(), now = Date.now();
      const held = code === lastDecodedCode && now - lastDetectedAt < 900;
      lastDecodedCode = code; lastDetectedAt = now;
      if (busy || !$('result').hidden || $('settings').open || held) return;
      void scan({code, requestId: crypto.randomUUID()});
    });
    if (run !== cameraRun) active.stop();
    else {
      controls = active;
      prepareAudio();
      $('scan-state').textContent = 'Ready to scan';
      $('torch').hidden = !videoTrack()?.getCapabilities?.().torch;
    }
  } catch {if (run === cameraRun) {stopCamera(); cameraFailed = true; $('camera-help').hidden = false; $('scan-state').textContent = 'Camera unavailable'; $('camera').textContent = 'Retry camera';}}
}
const tiers = {
  early: {name: 'Early', pence: 1000},
  standard: {name: 'Main', pence: 1500},
  late: {name: 'Late', pence: 2000}
};
let tab = 'scan', snapshot = null, refreshing = false, refreshAgain = false;
let soundContext;
const london = value => new Date(value).toLocaleTimeString('en-GB',{timeZone:'Europe/London'});
const pounds = pence => '£' + (pence/100).toFixed(2);
// A normal tap can unlock Web Audio on iOS, including after an app switch.
function prepareAudio() {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    if (!soundContext || soundContext.state === 'closed') soundContext = new Audio();
    if (soundContext.state !== 'running') void soundContext.resume().catch(()=>{});
    return soundContext;
  } catch { /* Audio unavailable on this device. */ }
}
for (const event of ['pointerup','click','keydown'])
  document.addEventListener(event, prepareAudio, {capture:true,passive:true});

function tone(ok) {
  const ctx = prepareAudio();
  // Never queue an old admission sound to play on a later guest's tap.
  if (ctx?.state !== 'running') return;
  try {
    for (const [i,freq] of (ok ? [740,1100] : [210,145]).entries()) {
      const osc=ctx.createOscillator(), volume=ctx.createGain(), start=ctx.currentTime+i*0.14;
      osc.type=ok?'sine':'triangle';
      osc.frequency.value=freq;
      volume.gain.setValueAtTime(0.001,start);
      volume.gain.exponentialRampToValueAtTime(0.28,start+0.01);
      volume.gain.exponentialRampToValueAtTime(0.001,start+0.14);
      osc.connect(volume).connect(ctx.destination);
      osc.start(start); osc.stop(start+0.15);
    }
  } catch { /* Visual feedback is always available. */ }
}
function videoTrack() { return $('video').srcObject?.getVideoTracks?.()[0]; }
$('torch').onclick = async () => {
  const track = videoTrack(), enabled = $('torch').getAttribute('aria-pressed') !== 'true';
  try {
    await track.applyConstraints({advanced:[{torch:enabled}]});
    if (track === videoTrack()) {
      $('torch').setAttribute('aria-pressed',String(enabled));
      $('torch').textContent = enabled ? 'Torch on' : 'Torch';
    }
  } catch { $('torch').hidden = true; }
};
function manualEntry(open) {
  $('manual').hidden = !open;
  $('manual-toggle').setAttribute('aria-expanded', String(open));
  $('manual-toggle').textContent = open ? 'Back to camera' : 'Enter ticket number';
  $('finder').hidden = open;
  $('camera-help').hidden = true;
  if (open) { stopCamera(); $('ticket-code').focus(); }
  else void startCamera();
}
$('manual-toggle').onclick = () => { if (!busy) manualEntry($('manual').hidden); };
function selectTab(name) {
  tab = name;
  selling = name === 'sell';
  $('settings').open = false;
  $('scan-panel').hidden = name !== 'scan';
  $('sales').hidden = !selling;
  $('stats').hidden = name !== 'stats';
  for (const [id,value] of [['back-scan','scan'],['open-sales','sell'],['open-stats','stats']])
    $(id).setAttribute('aria-current',name === value ? 'page' : 'false');
  if (name !== 'scan') stopCamera();
  window.scrollTo(0,0);
}
function canMove() { return !busy && !checking && $('result').hidden && !$('open-sales').disabled; }
$('open-stats').onclick = () => {
  if (!canMove()) return;
  selectTab('stats');
  void refreshStats();
};
function metric(left,right) {
  const row=document.createElement('div'), value=document.createElement('strong');
  row.className='door-row'; value.textContent=right; row.append(left,value); return row;
}
function reportRows(data) {
  const r=data.report;
  return [
    ['Advance sales',r.advance],['Door sales ('+r.payments+' payments)',r.door],
    ...r.tiers.map(t=>[tiers[t.tier].name+' × '+t.people,t.amount]),
    ['Combined sales',r.advance+r.door]
  ];
}
function connection(label,state) {
  $('network').textContent=label;
  $('network').className=state;
  $('download').disabled=state!=='online';
  $('pay').disabled=!tier || state!=='online';
}
function renderStats(data) {
  snapshot=data;
  $('attendance').textContent=$('headcount').textContent=data.total;
  $('advance-count').textContent=data.scanned;
  $('door-count').textContent=data.sold;
  $('updated').textContent='Updated '+london(data.updated)+' UK time';
  const states = {
    scheduled:'Payment app sync scheduled · 31 Dec 5pm to 1 Jan 2am UK',
    active:'Payment app sync active · one entry per £10, £15 or £20 payment',
    checking:'Checking Payment app sales…',
    delayed:'Payment app sync delayed · totals may be incomplete',
    closed:'Payment app sales window closed',
    disabled:'Payment app sync unavailable'
  };
  $('door-sync').textContent=states[data.doorSync] || '';
  $('door-sync').className=['delayed','disabled'].includes(data.doorSync)?'warning':'';
  $('door-tiers').hidden=!data.counts;
  if (data.counts) $('door-tiers').replaceChildren(...data.counts.map(({tier,people})=>{
    const item=document.createElement('div'), count=document.createElement('strong');
    count.textContent=people;
    item.append(tiers[tier].name+' £'+tiers[tier].pence/100,count);
    return item;
  }));
  $('report').hidden=!data.report;
  $('totals').replaceChildren(...(data.report?reportRows(data).map(([label,n])=>metric(label,pounds(n))):[]));
  $('activity').replaceChildren(...data.recent.map(r=>metric(london(r.at),r.label+(r.people>1?' · '+r.people+' people':'')+(r.amount==null?'':' · '+pounds(r.amount)))));
  if (!data.recent.length) $('activity').textContent='No admissions yet.';
}
async function refreshStats() {
  if ($('scanner').hidden || document.hidden) return;
  if (refreshing) { refreshAgain=true; return; }
  refreshing=true;
  try {
    const data=await api('/api/scanner/stats',undefined,7000);
    renderStats(data);
    connection('Online','online');
  } catch (error) {
    if (error.status===401) { location.reload(); return; }
    connection(navigator.onLine===false?'Offline':'No update','offline');
    $('door-sync').textContent='Payment app sync status unknown';
    $('updated').textContent=snapshot?'Last update '+london(snapshot.updated)+' · totals may be stale':'No live figures. Try refreshing.';
  } finally {
    refreshing=false;
    if (refreshAgain) { refreshAgain=false; void refreshStats(); }
  }
}
$('refresh').onclick=refreshStats;
$('download').onclick=()=>{
  if (!snapshot?.report || $('download').disabled) return;
  const rows=[['NYE 2026','As of UTC',snapshot.updated],['Payment app sync',snapshot.doorSync],['Admissions','People'],['Advance scans',snapshot.scanned],
    ['Verified door entries',snapshot.sold],['Total admitted',snapshot.total],['Sales','GBP'],
    ...reportRows(snapshot).map(([name,n])=>[name,(n/100).toFixed(2)]),
    ['Advance after recorded refunds. Door gross. Fees and later door refunds excluded.']];
  const url=URL.createObjectURL(new Blob([rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a'); link.href=url; link.download='UPFORIT-NYE-2026-door-report.csv';
  document.body.append(link); link.click(); link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
};
window.addEventListener('offline',()=>connection('Offline','offline'));
window.addEventListener('online',refreshStats);
window.addEventListener('pageshow',event=>{if(event.persisted){void refreshStats();if(selling)void verifySale();else void startCamera();}});
setInterval(refreshStats,12000);

let selling = false, tier = null, people = 1;
function updateSale() {
  for (const key of Object.keys(tiers)) $(key).setAttribute('aria-pressed', String(key === tier));
  $('people').textContent = String(people);
  $('minus').disabled = people <= 1;
  $('plus').disabled = people >= 10;
  $('pay').disabled = !tier || $('network').className !== 'online';
  $('pay').textContent = tier ? `Tap to Pay · £${tiers[tier].pence * people / 100}` : 'Choose a price';
}
const saleKey = 'upforit.nye2026.pending';
let pending = null, checking = false;
function resetSale() {
  pending = null;
  localStorage.removeItem(saleKey);
  tier = null;
  people = 1;
  $('sale-form').hidden = false;
  $('handoff').hidden = true;
  updateSale();
}
$('open-sales').onclick = async () => {
  if (!canMove() || selling) return;
  $('open-sales').disabled = true;
  try {
    const access = await api('/api/scanner/session');
    if (!access.doorSales || busy || !$('result').hidden) return;
    showSales();
  } catch (error) {
    if (error.status === 401) return location.reload();
    if (!busy && $('result').hidden) result('Could not open door sales. Check your connection.');
  } finally { $('open-sales').disabled = false; }
};
function showSales() {
  selectTab('sell');
  if (pending) {
    $('sale-form').hidden = true;
    $('handoff').hidden = false;
    void verifySale();
  } else resetSale();
}
async function verifySale() {
  if (checking || !pending || !selling || document.hidden) return;
  checking = true;
  for (const id of ['verify-sale','new-sale','back-scan']) $(id).disabled = true;
  const total = tiers[pending.tier].pence * pending.quantity;
  const summary = `£${total / 100} · ${pending.quantity} × ${tiers[pending.tier].name}`;
  $('sale-detail').textContent = summary + ' · Checking…';
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const data = await api('/api/scanner/door-payment', pending, 12000);
      if (data.verified && data.quantity === pending.quantity && data.amount === total) {
        resetSale();
        void refreshStats();
        result('Payment successful', 'paid');
        $('result-detail').textContent = `£${total / 100} paid · Admit ${data.quantity}`;
        $('dismiss').textContent = 'Next sale';
        return;
      }
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1300));
    }
    $('sale-detail').textContent = summary + ' · Unconfirmed. Do not admit or charge again until checked.';
  } catch (error) {
    $('sale-detail').textContent = error.status === 409 ? error.message : summary + ' · Unable to confirm. Do not admit. Check again.';
  } finally {
    checking = false;
    for (const id of ['verify-sale','new-sale','back-scan']) $(id).disabled = false;
  }
}
$('verify-sale').onclick = verifySale;
$('back-scan').onclick = () => {
  if (!canMove() || (tab === 'scan' && controls)) return;
  selectTab('scan');
  manualEntry(false);
};
for (const key of Object.keys(tiers)) $(key).onclick = () => { tier = key; updateSale(); };
$('minus').onclick = () => { people = Math.max(1, people - 1); updateSale(); };
$('plus').onclick = () => { people = Math.min(10, people + 1); updateSale(); };
$('new-sale').onclick = () => {
  if (!checking && confirm('Leave this payment check? Confirm its outcome before charging the same customer again.')) resetSale();
};
$('pay').onclick = () => {
  if ($('pay').disabled || !selling || !tier || $('sale-form').hidden) return;
  const {name, pence} = tiers[tier];
  const amount = pence * people;
  pending = {saleId: crypto.randomUUID(), tier, quantity: people};
  const description = `UPFORIT NYE 2026 Door - ${tier} x ${people} [${pending.saleId}]`;
  localStorage.setItem(saleKey, JSON.stringify(pending));
  const query = new URLSearchParams({
    amount: String(amount), currency: 'gbp', description, autoprocess: 'true',
    metadata: JSON.stringify({ufi_sale: pending.saleId, event: 'nye-2026', source: 'door', tier, quantity: String(people)})
  });
  // A Home Screen app has a separate cookie store. Avoid sending its callback to Safari.
  if (!navigator.standalone) {
    query.set('callback', location.origin + '/scan?door=return');
    query.set('auto_return','true');
  }
  // Keep iOS navigation in the tap gesture. A handoff is never proof of payment.
  $('sale-form').hidden = true;
  $('sale-detail').textContent = `${name} × ${people} · £${amount / 100} · Check payment`;
  $('handoff').hidden = false;
  location.href = 'payment://new?' + query.toString().replaceAll('+', '%20');
};
$('camera').onclick = () => void startCamera();
window.addEventListener('pagehide', stopCamera);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { prepareAudio(); void refreshStats(); }
  if (document.hidden) {
    stopCamera();
    if ($('result').className === 'is-paid') $('result').hidden = true;
  }
  else if (selling) void verifySale();
  else if (!$('scanner').hidden && !busy && $('result').hidden && !cameraFailed) void startCamera();
});
$('settings-content').append($('end-access'), $('management'));
async function session() {
  try {
    const data = await api('/api/scanner/session');
    $('identity').textContent = `${data.testing ? 'Testing scanner · test tickets only' : 'Live tickets'} · ${data.label}`;
    $('access').hidden = true; $('scanner').hidden = false; $('management').hidden = !data.admin; $('end-access').hidden = data.admin;
    $('open-sales').hidden = !data.doorSales;
    void refreshStats();
    if (data.doorSales) {
      // Never trust callback status, amount or charge IDs supplied by a redirect.
      if (new URLSearchParams(location.search).has('door')) history.replaceState(null, '', '/scan');
      pending = JSON.parse(localStorage.getItem(saleKey) || 'null');
      if (pending && Object.hasOwn(tiers, pending.tier)) showSales();
    }
    if (data.admin) void devices().catch(() => { $('devices').textContent = 'Device list unavailable.'; });
    if (!selling) void startCamera();
  } catch (error) {$('identity').textContent = 'Scanner access needed'; $('access').hidden = false; if (error.status !== 401) result(error.message);}
}
$('login').onsubmit = async event => {
  event.preventDefault(); const form = event.currentTarget, button = form.querySelector('button'); button.disabled = true;
  try {await api('/api/login', Object.fromEntries(new FormData(form))); form.reset(); $('result').hidden = true; await session();}
  catch (error) {result(error.message);} finally {button.disabled = false;}
};
$('activate').onsubmit = async event => {
  event.preventDefault(); const button = event.currentTarget.querySelector('button'); button.disabled = true;
  try {await api('/api/scanner/activate', {token: activationToken, mode: activationMode, label: new FormData(event.currentTarget).get('label')}); location.replace('/scan');}
  catch (error) {result(error.message); button.disabled = false;}
};
$('end-access').onclick = async () => {try {await api('/api/scanner/logout', {}); location.reload();} catch (error) {result(error.message);}};
async function enrol(sessionId) {
  try {
    const data = await api('/api/scanner/enrol', sessionId ? {sessionId} : {});
    $('enrol-qr').src = data.qrDataUrl; $('enrolment').hidden = false;
    $('enrol-description').textContent = `${sessionId ? 'Relink this device' : 'Scan with each door device'} before ${new Date(data.expires).toLocaleTimeString('en-GB')}. Access expires two hours after ${data.eventTitle} ends.`;
  } catch (error) {result(error.message);}
}
$('enrol').onclick = () => enrol();
$('close-enrolment').onclick = async () => {try {await api('/api/scanner/close-enrolment', {}); $('enrolment').hidden = true;} catch (error) {result(error.message);}};
async function devices() {
  const data = await api('/api/scanner/devices'); $('devices').replaceChildren();
  for (const device of data.devices) {
    const row = document.createElement('div'); row.className = 'scanner-device';
    const label = document.createElement('p'); label.textContent = `${device.device_label} · ${device.revoked_at ? 'Revoked' : 'Active'} · ${device.scan_count} scans`; row.append(label);
    const relink = document.createElement('button'); relink.className = 'button'; relink.textContent = 'Relink device'; relink.onclick = () => enrol(device.id); row.append(relink);
    if (!device.revoked_at) {const revoke = document.createElement('button'); revoke.className = 'button ghost'; revoke.textContent = 'Revoke'; revoke.onclick = async () => {revoke.disabled = true; try {await api('/api/scanner/revoke', {id: device.id}); await devices();} catch (error) {result(error.message); revoke.disabled = false;}}; row.append(revoke);}
    $('devices').append(row);
  }
}
if (location.pathname === '/scan/activate') {
  $('identity').textContent = 'Authorise this door device'; $('activation').hidden = false;
  if (!activationToken) {result('This link is missing its access key. Ask for a new scanner access QR.'); $('activate').querySelector('button').disabled = true;}
} else void session();
