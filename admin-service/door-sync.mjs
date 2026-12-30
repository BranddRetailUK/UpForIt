import {invoiceGroup,namedGroup,paidInvoices,linkedInvoice} from './door-catalogue.mjs';
import {randomUUID} from 'node:crypto';
import {capturedCard, chargePage, doorEnabled, paymentApp, prices} from './door-payments.mjs';

// Fixed, agreed NYE door-sales window in London (GMT), including the two-hour pre-doors opening. Never expand it to match scanner session expiry.
export const opens = Date.parse('2026-12-31T15:00:00Z') / 1000;
export const closes = Date.parse('2027-01-01T02:00:00Z') / 1000;
const tierByAmount = new Map([...prices].map(([tier, amount]) => [amount,tier]));

export function directSale(charge,invoice) {
  if (!(charge.created >= opens && charge.created < closes) || charge.application !== paymentApp ||
      !capturedCard(charge) || !charge.id || charge.metadata?.ufi_sale ||
      charge.metadata?.source === 'door' || /UPFORIT NYE 2026 Door - .*\[[a-f0-9-]{36}\]/i.test(charge.description || '')) return null;
  if (invoice) return invoiceGroup(invoice, charge.amount);
  // A bare £20 is Late. Only an explicit headcount can make it two Early entries.
  const note = (charge.description || '').trim();
  if (/NYE (Early|Main|Late)/i.test(note)) return namedGroup(note,charge.amount);
  if (charge.invoice || charge.metadata?.invoice_id) return null;
  const match = /^(?:x\s*)?(\d+)(?:\s+(?:people|tickets?|guests?))?$/i.exec(note);
  if (!match && /\d/.test(note)) return null;
  const quantity = match ? Number(match[1]) : 1;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10) return null;
  const tier = tierByAmount.get(charge.amount / quantity);
  return tier ? {tier,quantity} : null;
}

export async function syncDirect(db, since, list = chargePage, invoices = paidInvoices) {
  let cursor;
  let index;
  do {
    const page = await list(Math.max(opens,since), closes, cursor);
    if (!index && page.data.some(c=>c.application===paymentApp && capturedCard(c))) {
      index = await invoices(Math.max(opens,since),closes);
    }
    const sales = [];
    for (const charge of page.data) {
      const group = directSale(charge,index && linkedInvoice(charge,index));
      if (group) sales.push({sale:randomUUID(),charge:charge.id,...group,amount:charge.amount,created:charge.created});
    }
    if (sales.length) {
      await db.query(`INSERT INTO admin_door_payments
        (sale_id,charge_id,operator_key,event_slug,tier,quantity,amount_minor,verified_at)
        SELECT sale,charge,'payment-app','nye-2026',tier,quantity,amount,to_timestamp(created)
        FROM jsonb_to_recordset($1::jsonb) AS entries(sale uuid,charge text,tier text,quantity int,amount int,created bigint)
        ON CONFLICT (charge_id) DO UPDATE SET tier=excluded.tier,quantity=excluded.quantity
        WHERE admin_door_payments.operator_key='payment-app'
          AND admin_door_payments.amount_minor=excluded.amount_minor
          AND admin_door_payments.quantity=1 AND excluded.quantity>1`,[JSON.stringify(sales)]);
    }
    const next = page.data.at(-1)?.id;
    if (page.has_more && (!next || next === cursor)) throw Error('Incomplete charge listing');
    cursor = page.has_more ? next : null;
  } while (cursor);
}

export function startDoorSync(db, enabled = doorEnabled(), now = () => Math.floor(Date.now()/1000), list = chargePage) {
  let timer, stopped = false, lastFull = 0, lastSuccess = 0, failed = false;
  const status = () => {
    const time = now();
    if (!enabled) return 'disabled';
    if (time < opens) return 'scheduled';
    if (time >= closes + 86400) return 'closed';
    if (failed || (time < closes && lastSuccess && time-lastSuccess > 60)) return 'delayed';
    if (!lastSuccess) return 'checking';
    return time < closes ? 'active' : 'closed';
  };
  async function run() {
    const time = now();
    if (!enabled || stopped || time >= closes+86400) return;
    if (time >= opens) {
      // Recover the whole window on startup, after failures and periodically.
      const full = !lastFull || failed || time-lastFull >= 300 || time >= closes;
      try {
        await syncDirect(db,full ? opens : time-600,list);
        lastSuccess = time;
        if (full) lastFull = time;
        failed = false;
      } catch {
        if (!failed) console.error('NYE Payment app sync delayed. Retrying automatically.');
        failed = true;
      }
    }
    const delay = time < opens ? Math.min(opens-time,3600) :
      time >= closes+900 && !failed ? 900 : 10;
    if (!stopped) timer=setTimeout(run,delay*1000);
  }
  const ready=run();
  return {status,ready,stop(){ stopped=true;clearTimeout(timer); }};
}
