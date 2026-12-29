import {describe,expect,it} from 'vitest';
import {preparedMerchWebp,transparentMerchImage,transparentMerchDelivery,transparentVariantViews} from './transparent-merch';
import type {MerchProduct,MerchImage,MerchVariant} from './merch';
const base='https://res.cloudinary.com/dhlqooyuk/image/upload/';
const mk=(id:string,alt:string,marker='fb1x5175y3210')=>({id,alt,src:`${base}v1797000000/product_imagery/mockups/shirt-${marker}-${id}.png`});
const blackBack=mk('bb','back Black'),blackFront=mk('bf','front Black'),whiteBack=mk('wb','back White','old'),whiteFront=mk('wf','front White');
const variant:MerchVariant={id:'1',sku:'A',option1:'Black',available:true,priceMinor:2000,imageId:'bb'};
const product:MerchProduct={id:'1',slug:'a',title:'a',description:'',priceMinor:2000,currency:'gbp',images:[blackBack,whiteBack,blackFront,whiteFront],variants:[variant],options:[{name:'Colour',position:1,values:['Black','White']}]};
describe('Good Game transparent merch presentation',()=>{
 it('recognises canonical markers and views, including perspective and exact focal metadata',()=>{expect(transparentMerchImage(blackBack)).toMatchObject({view:'back',kind:'model',x:51.75,y:32.1});expect(transparentMerchImage(mk('p','front-perspective Default','tp1x5000y6000'))).toMatchObject({view:'front',kind:'object'});expect(transparentMerchImage(mk('bad','front Black','fb1x99999y10'))).toBeUndefined();});
 it('only shows selected-colour marked views and retains legacy gallery for unmarked hero',()=>{expect(transparentVariantViews(product,variant,blackBack).map(v=>v.image.id)).toEqual(['bf','bb']);expect(transparentVariantViews(product,{...variant,option1:'White'},whiteBack)).toEqual([]);});
 it('keeps delivery bounded and requests high resolution only for zoom',()=>{const src=blackBack.src;expect(transparentMerchDelivery(src).srcSet).not.toContain('3072');expect(transparentMerchDelivery(src,true).srcSet).toContain('3072w');expect(transparentMerchDelivery(src).src).toContain('w_768/');});
 it('preserves capped prepared WebP and does not mistake unsigned external URLs',()=>{for(const s of [`${base}v1797000000/product_imagery/display-webp-v1/1/a.webp`,`${base}v1797000000/product_imagery/reusable-v1/abc/a.webp`]){expect(preparedMerchWebp(s)).toBe(true);expect(transparentMerchDelivery(s,true)).toEqual({src:s});}expect(preparedMerchWebp(`${base}v1796000000/product_imagery/reusable-v1/abc/a.webp`)).toBe(false);expect(preparedMerchWebp(`${base}v1797000000/product_imagery/display-webp-v1/1/a.webp?x=1`)).toBe(false);});
});
