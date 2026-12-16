import {httpError} from './security.mjs';

export const prices = new Map([['early',1000],['standard',1500],['late',2000]]);
export function doorEnabled() {
  return process.env.NODE_ENV === 'production' && process.env.APP_ENV === 'production'
    && !!process.env.STRIPE_SECRET_KEY?.startsWith('sk_live_');
}

// Stripe Connect application ID observed on the verified UPFORIT phone payment.
// This is a public application identifier, not an API credential.
export const paymentApp = 'ca_55LxoMsExjmikRwlsg4mVe5fPQpgb8qg';

export function capturedCard(c) {
  return c.livemode === true && c.status === 'succeeded' && c.paid === true && c.captured === true &&
    !c.refunded && !c.disputed && c.amount_refunded === 0 && c.currency === 'gbp' &&
    c.amount === c.amount_captured && c.payment_method_details?.type === 'card_present';
}

export async function chargePage(since, until, cursor) {
  const query = new URLSearchParams({'created[gte]':String(since),limit:'100'});
  if (until) query.set('created[lt]',String(until));
  if (cursor) query.set('starting_after',cursor);
  const response = await fetch('https://api.stripe.com/v1/charges?' + query, {
    headers:{Authorization:'Bearer ' + process.env.STRIPE_SECRET_KEY}, signal:AbortSignal.timeout(8000)
  });
  if (!response.ok) throw httpError(502,'Payment check unavailable.');
  return response.json();
}

async function recentCharges(since) {
  return (await chargePage(since)).data;
}

export async function verifyDoor(db, principal, {saleId,tier,quantity}, list = recentCharges) {
  if (typeof saleId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(saleId)
    || !prices.has(tier) || !Number.isInteger(quantity) || quantity < 1 || quantity > 10)
    throw httpError(400,'Invalid door sale.');
  const amount = prices.get(tier) * quantity;
  const operator = principal.userId ? 'admin:'+principal.userId : 'scanner:'+principal.scannerSessionId;
  const since = Math.floor(Date.now()/1000) - 600;
  // Some Payment app versions retain the description but drop custom metadata.
  const description = `UPFORIT NYE 2026 Door - ${tier} x ${quantity} [${saleId}]`;
  const matches = (await list(since)).filter(c =>
    c.created >= since && capturedCard(c) && c.amount === amount && (
      (c.metadata?.ufi_sale === saleId && c.metadata.event === 'nye-2026' && c.metadata.source === 'door' &&
        c.metadata.tier === tier && c.metadata.quantity === String(quantity)) ||
      (!c.metadata?.ufi_sale && c.application === paymentApp && c.description === description)
    ));
  if (matches.length !== 1) return {verified:false};
  // One charge can authorise one group only, even across simultaneous Safari tabs.
  const inserted = await db.query(`INSERT INTO admin_door_payments
    (sale_id,charge_id,operator_key,event_slug,tier,quantity,amount_minor)
    VALUES ($1,$2,$3,'nye-2026',$4,$5,$6) ON CONFLICT DO NOTHING`,
    [saleId,matches[0].id,operator,tier,quantity,amount]);
  if (!inserted.rowCount) throw httpError(409,'Payment already recorded. Do not admit twice.');
  return {verified:true,quantity,amount};
}
