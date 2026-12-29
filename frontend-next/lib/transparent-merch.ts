import type { MerchImage, MerchProduct, MerchVariant } from './merch';

export type View = 'front' | 'back' | 'left_sleeve' | 'right_sleeve' | 'side';
export const viewLabels: Record<View,string> = {front:'Front',back:'Back',left_sleeve:'Left sleeve',right_sleeve:'Right sleeve',side:'Side'};
const order: View[] = ['front','back','left_sleeve','right_sleeve','side'];
const colourKey = (value:string) => value.toLowerCase().replace(/[^a-z0-9]/g,'');
export type TransparentImage = {image:MerchImage;view:View;kind:'model'|'object';x:number;y:number};

export function transparentMerchImage(image?:MerchImage): TransparentImage | undefined {
  if (!image) return;
  const marker=image.src.match(/-(fb1|tp1)x(\d{1,5})y(\d{1,5})(?:-|\.)/);
  const view=image.alt?.match(/^(front-perspective|front|back|left_sleeve|right_sleeve|side)(?:\s|$)/i)?.[1].toLowerCase();
  if (!marker || !view || Number(marker[2])>10000 || Number(marker[3])>10000) return;
  return {image,view:view==='front-perspective'?'front':view as View,kind:marker[1]==='fb1'?'model':'object',x:Number(marker[2])/100,y:Number(marker[3])/100};
}

export function transparentVariantViews(product:MerchProduct, variant?:MerchVariant, mapped?:MerchImage): TransparentImage[] {
  // A legacy hero must stay on its present gallery; do not borrow a different colour's marked artwork.
  const primary=transparentMerchImage(mapped);
  if(!primary) return [];
  const position=product.options?.find(o=>/colou?r/i.test(o.name))?.position || 1;
  const value=variant ? String(position===1?variant.option1||'':position===2?variant.option2||'':variant.option3||'') : '';
  const colour=colourKey(value || mapped?.alt?.replace(/^\S+\s*/, '') || 'Default');
  const views=new Map<View,TransparentImage>();
  for(const image of product.images){
    const entry=transparentMerchImage(image);
    if(!entry || entry.kind!==primary.kind || colourKey(image.alt?.replace(/^\S+\s*/, '')||'')!==colour) continue;
    if(!views.has(entry.view)) views.set(entry.view,entry);
  }
  if(!views.has(primary.view)) views.set(primary.view,primary);
  // GG's approved cap construction references are shared across colours, but a
  // colour-specific rendered back/side always wins.
  if(primary.kind==='object') for(const image of product.images){
    const reference=image.src.includes('/template_product_images/cap-gallery-20261011/') && image.alt?.match(/^Blank cap (rear|side) construction reference$/i);
    if(!reference) continue;
    const view:View=reference[1].toLowerCase()==='rear'?'back':'side';
    if(!views.has(view)) views.set(view,{image,view,kind:'object',x:50,y:50});
  }
  return order.flatMap(view=>views.has(view)?[views.get(view)!]:[]);
}

export function preparedMerchWebp(src:string): boolean {
  try{
    const u=new URL(src);
    if(u.protocol!=='https:' || u.hostname!=='res.cloudinary.com' || u.search) return false;
    const m=u.pathname.match(/^\/dhlqooyuk\/image\/upload\/v(\d+)\/(product_imagery\/.*\.webp)$/i);
    if(!m) return false;
    return /^product_imagery\/display-webp-v1\//i.test(m[2]) || (Number(m[1])>=1796115552 && /\/reusable-v1\//i.test(m[2]));
  } catch {return false;}
}

export function transparentMerchDelivery(src:string, detail=false) {
  if(preparedMerchWebp(src) || !/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/v\d+\//.test(src) || src.includes('?')) return {src};
  const delivery=(width:number,quality:number)=>src.replace('/image/upload/',`/image/upload/c_limit,q_${quality},w_${width}/`).replace(/\.(png|webp)$/i,'.webp');
  return {src:delivery(768,82),srcSet:(detail?[768,1280,2048,3072]:[384,768,1024]).map(w=>`${delivery(w,detail?88:82)} ${w}w`).join(', ')};
}
