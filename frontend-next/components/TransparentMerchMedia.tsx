"use client";
import {useEffect,useRef,useState,type CSSProperties} from 'react';
import {transparentMerchDelivery,viewLabels,type TransparentImage,type View} from '../lib/transparent-merch';
import styles from './TransparentMerchMedia.module.css';

export default function TransparentMerchMedia({views,initialView,title,card=false,priority=false}:{views:TransparentImage[];initialView:View;title:string;card?:boolean;priority?:boolean}){
  const [selected,setSelected]=useState(initialView);
  const [preview,setPreview]=useState<View|null>(null);
  const [zoom,setZoom]=useState(1);
  const [previewZoom,setPreviewZoom]=useState<number|null>(null);
  const ref=useRef<HTMLDivElement>(null);
  const current=views.find(v=>v.view===(preview??selected))||views.find(v=>v.view===initialView)||views[0];
  const level=previewZoom??zoom;
  useEffect(()=>{
    if(!card || !ref.current)return;
    const el=ref.current,query=window.matchMedia('(max-width: 900px) and (prefers-reduced-motion: no-preference)');let frame=0;
    const update=()=>{frame=0;if(!query.matches){el.style.removeProperty('--focus');return;}const b=el.getBoundingClientRect();const p=Math.max(0,1-Math.abs(b.top+b.height/2-window.innerHeight/2)/(window.innerHeight*.55));el.style.setProperty('--focus',(p*p*(3-2*p)).toFixed(4));};
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};schedule();window.addEventListener('scroll',schedule,{passive:true});window.addEventListener('resize',schedule);query.addEventListener('change',schedule);
    return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);query.removeEventListener('change',schedule);};
  },[card]);
  if(!current)return null;
  const scale=380;
  const style={'--x':`${current.x}%`,'--origin':`${current.x}% ${current.y}%`,'--close-top':`${50-scale*current.y/100}%`,'--card-top':`${50-230*current.y/100}%`} as CSSProperties;
  return <div ref={ref} className={`${styles.media} ${card?styles.card:styles.detail}`} data-kind={current.kind} data-zoom={level} style={style}>
    {!card&&views.length>1&&<div className={styles.controls} aria-label="Product view">{views.map(v=><button key={v.view} type="button" aria-label={viewLabels[v.view]} aria-pressed={current.view===v.view} onPointerEnter={e=>{if(e.pointerType==='mouse')setPreview(v.view)}} onPointerLeave={()=>setPreview(null)} onPointerCancel={()=>setPreview(null)} onClick={()=>{setSelected(v.view);setPreview(null)}}>{viewLabels[v.view]}</button>)}</div>}
    <div className={styles.viewport}><img {...transparentMerchDelivery(current.image.src,!card&&level===2)} className={styles.image} alt={`${title}, ${viewLabels[current.view]}`} sizes={card?'(max-width: 900px) 50vw, 360px':level===2?'(max-width: 900px) 160vw, 1500px':'(max-width: 900px) 90vw, 640px'} loading={card&&!priority?'lazy':'eager'} fetchPriority={priority?'high':'auto'} decoding="async"/></div>
    {!card&&<div className={styles.controls} aria-label="Image zoom">{['Full length','Product crop','Design close-up'].map((label,i)=>current.kind==='object'&&i===0?null:<button key={label} type="button" title={label} aria-label={label} aria-pressed={zoom===i} onPointerEnter={e=>{if(e.pointerType==='mouse')setPreviewZoom(i)}} onPointerLeave={()=>setPreviewZoom(null)} onPointerCancel={()=>setPreviewZoom(null)} onClick={()=>{setZoom(i);setPreviewZoom(null)}}><svg width={17+i*6} height={17+i*6} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6M7 10h6M10 7v6"/></svg></button>)}</div>}
  </div>;
}
