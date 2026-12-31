// Display-only admission progress. Payment status remains authoritative.
export function orderStatusBadge(order){
 const status=String(order.status||'').replaceAll('_',' ');
 const base={label:status,className:status.toLowerCase().replaceAll(' ','-')};
 if(order.status!=='paid'||order.admissions_hold)return base;
 const total=Number(order.ticket_count),checked=Number(order.checked_in);
 if(!Number.isSafeInteger(total)||!Number.isSafeInteger(checked)||total<=0||checked<=0||checked>total)return base;
 return {label:checked===total?'scanned':`${checked} of ${total}`,className:'scanned'};
}
