import {prices} from './door-payments.mjs';

// Public catalogue identifiers from the live Up For It Events account.
export const catalogue = [
  {tier:'early',name:'NYE Early',product:'prod_Vp4iT5Of48ri37',price:'price_1UnQZ95FVhXuYclCvFeNwLpJ'},
  {tier:'standard',name:'NYE Main',product:'prod_Vp4iQoiHvEx6ps',price:'price_1UnQZA5FVhXuYclC3ov6NrdD'},
  {tier:'late',name:'NYE Late',product:'prod_Vp4iYWXST7PhmW',price:'price_1UnQZA5FVhXuYclChohnw8Qp'}
];
const id = item => typeof item === 'string' ? item : item?.id;

export function invoiceGroup(invoice, amount) {
  if (!invoice.livemode || invoice.status !== 'paid' || invoice.currency !== 'gbp' ||
      invoice.total !== amount || invoice.amount_paid !== amount || invoice.lines?.has_more ||
      !invoice.lines?.data?.length) return null;
  let tier, quantity = 0;
  for (const line of invoice.lines.data) {
    const info = line.pricing?.price_details || {price:line.price,product:line.price?.product};
    const item = catalogue.find(v => id(info.product) === v.product || id(info.price) === v.price);
    if (!item || (tier && tier !== item.tier) || (id(info.product) && id(info.product) !== item.product) ||
        !Number.isInteger(line.quantity) || line.quantity < 1 || line.amount !== prices.get(item.tier)*line.quantity) return null;
    tier=item.tier;
    quantity+=line.quantity;
  }
  return quantity <= 10 && prices.get(tier)*quantity === amount ? {tier,quantity} : null;
}

// The app may also send just the product name on the captured charge.
export function namedGroup(description, amount) {
  const match=/^(?:(\d+)\s*[x×]\s*)?(NYE Early|NYE Main|NYE Late)(?:\s*[x×]\s*(\d+))?$/i.exec(description);
  if (!match || (match[1] && match[3])) return null;
  const {tier}=catalogue.find(item=>item.name.toLowerCase()===match[2].toLowerCase());
  const quantity=amount/prices.get(tier);
  const stated=match[1] || match[3];
  return Number.isInteger(quantity) && quantity>=1 && quantity<=10 && (!stated || Number(stated)===quantity)
    ? {tier,quantity} : null;
}

export async function paidInvoices(since, until, request = fetch) {
  const index = new Map();
  const query = new URLSearchParams({'created[gte]':String(since-3600),'created[lt]':String(until+3600),
    status:'paid',limit:'100','expand[]':'data.payments'});
  for (;;) {
    const response=await request('https://api.stripe.com/v1/invoices?'+query,{
      headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY},signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) throw Error('Unable to read paid invoices');
    const page=await response.json();
    for (const invoice of page.data) {
      const refs=[invoice.id,invoice.metadata?.charge_id,invoice.metadata?.payment_intent_id,
        id(invoice.charge),id(invoice.payment_intent)];
      for (const p of invoice.payments?.data || []) {
        if (p.status === 'paid') refs.push(id(p.payment?.payment_intent),id(p.payment?.charge));
      }
      for (const ref of refs) if (ref) index.set(ref,invoice);
    }
    if (!page.has_more) return index;
    const next=page.data.at(-1)?.id;
    if (!next || next===query.get('starting_after')) throw Error('Incomplete invoice listing');
    query.set('starting_after',next);
  }
}

export function linkedInvoice(charge,index) {
  return index.get(charge.id) || index.get(id(charge.payment_intent)) ||
    index.get(id(charge.invoice)) || index.get(charge.metadata?.invoice_id);
}
