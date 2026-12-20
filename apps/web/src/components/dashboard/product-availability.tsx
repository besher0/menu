"use client";
import {useEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {Ban, Clock3, Eye, EyeOff, Pencil, X} from "lucide-react";
import type {AvailabilityChange, ProductOperation} from "@menu/shared";
import {apiFetch} from "@/lib/client-api";
import {wallInstant} from "./market-clock";
import styles from "./product-availability.module.css";

type Clock = {zone:string; offset:number; current:number};
export function useMarketClock(scope:string, dates:(string | null | undefined)[]) {
  const [clock,setClock] = useState<Clock>();
  useEffect(() => {
    let live=true;
    setClock(undefined);
    apiFetch<{zone:string;now:number}>("/dashboard/products/availability/clock").then(({zone,now}) => {
      if(live) setClock({zone,offset:now-Date.now(),current:now});
    }).catch(() => { /* Keep timed operations disabled without a verified clock. */ });
    return () => {live=false;};
  },[scope]);
  const next=dates.reduce<number>((first,date)=>date && Date.parse(date)>(clock?.current??0)?Math.min(first,Date.parse(date)):first,Infinity);
  useEffect(()=>{
    if(!clock || !Number.isFinite(next)) return;
    const update=()=>setClock({...clock,current:Date.now()+clock.offset});
    const timer=setTimeout(update,Math.max(1,Math.min(next-Date.now()-clock.offset+10,2147483647)));
    window.addEventListener("focus",update);
    return ()=>{clearTimeout(timer);window.removeEventListener("focus",update);};
  },[clock,next]);
  return clock;
}
const format=(ms:number,timeZone:string)=>new Intl.DateTimeFormat("ar",{timeZone,dateStyle:"medium",timeStyle:"short"}).format(ms);

function PauseDialog({clock, close, apply, name, until}:{clock:Clock;until?:string;close:()=>void;apply:(v:string)=>void;name:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [start]=useState(()=>Date.now()+clock.offset);
  const [initial]=useState(()=>until ? new Intl.DateTimeFormat("sv-SE",{
    timeZone:clock.zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
  }).format(Date.parse(until)).replace(" ","T") : "");
  const [minutes,setMinutes]=useState(until ? 0 : 30);
  const [value,setValue]=useState(initial);
  const end=minutes ? start+minutes*60000 : until && value===initial ? Date.parse(until) : wallInstant(value,clock.zone);
  const valid=end!==null && end>Date.now()+clock.offset;
  useEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close();},[]);
  return createPortal(<dialog dir="rtl" aria-label="غير متاح مؤقتاً" className={styles.dialog} ref={dialog}
    onCancel={close} onKeyDown={e=>e.stopPropagation()}>
    <header><strong>غير متاح مؤقتاً</strong><button type="button" aria-label="إغلاق" onClick={close}><X size={18}/></button></header>
    <div>
      <b>{name}</b>
      <div className={styles.presets}>{([30,60,120,0] as const).map((n,i)=>
        <button type="button" key={n} aria-pressed={minutes===n} onClick={()=>setMinutes(n)}>{["30 دقيقة","ساعة","ساعتين","مخصص"][i]}</button>)}</div>
      {!minutes && <input type="datetime-local" aria-label="تاريخ ووقت الاستئناف" value={value} onChange={e=>setValue(e.target.value)}/>}
      <div className={styles.date} aria-live="polite">
        {valid ? "الاستئناف "+format(end,clock.zone) : "اختر موعداً مستقبلياً صالحاً"} <bdi>{clock.zone}</bdi>
      </div>
    </div>
    <footer><button type="button" disabled={!valid} onClick={()=>{if(valid && end>Date.now()+clock.offset) apply(new Date(end).toISOString());}}>تطبيق</button>
    <button type="button" onClick={close}>إلغاء</button></footer>
  </dialog>,document.body);
}

export function ProductAvailability({clock,name,operation,change,disabled,onChange,compact=false}:{
  clock?:Clock; name:string; operation?:ProductOperation; change?:AvailabilityChange; disabled:boolean;
  onChange:(value:AvailabilityChange)=>void;compact?:boolean;
}){
  const [open,setOpen]=useState(false);
  const visible=change?.visible ?? operation?.visible ?? true;
  const until=change?.state ? change.until : operation?.until;
  const enabled=change?.state ? change.state!=="UNAVAILABLE" : operation?.enabled ?? true;
  const paused=enabled && until && (!clock || Date.parse(until)>clock.current);
  const iconSize=compact ? 14 : 16;
  const update=(patch:AvailabilityChange)=>onChange({...change,...patch,...(patch.state && patch.state!=="TEMPORARY"?{until:undefined}:{})});
  return <section className={compact?styles.row:styles.panel} aria-label={"التوفر والتشغيل "+name}>
    {!compact && <strong>التوفر والتشغيل</strong>}
    <div className={styles.actions}>
      <button type="button" className={styles.manual} disabled={disabled} aria-pressed={!enabled}
        onClick={()=>update({state:enabled?"UNAVAILABLE":"AVAILABLE"})}>
        <Ban size={iconSize} aria-hidden/>غير متاح
      </button>
      <div className={styles.timing}>
        <button type="button" className={styles.pause} disabled={disabled||(!paused&&!clock)} aria-pressed={!!paused}
          onClick={()=>paused ? update({state:"AVAILABLE"}) : setOpen(true)}>
          <Clock3 size={iconSize} aria-hidden/>غير متاح مؤقتاً
        </button>
        {paused && <button type="button" className={styles.edit} disabled={disabled||!clock}
          aria-label="تعديل الموعد" onClick={()=>setOpen(true)}><Pencil size={iconSize} aria-hidden/></button>}
        {paused && clock && <time dateTime={until}>{format(Date.parse(until),clock.zone)}</time>}
      </div>
      <button type="button" className={visible?styles.hide:styles.show} disabled={disabled} onClick={()=>update({visible:!visible})}>
        {visible?<EyeOff size={iconSize} aria-hidden/>:<Eye size={iconSize} aria-hidden/>}{visible?"إخفاء":"إظهار"}
      </button>
    </div>
    {open && clock && <PauseDialog until={paused ? until : undefined} name={name} clock={clock} close={()=>setOpen(false)} apply={until=>{update({state:"TEMPORARY",until});setOpen(false);}}/>}
  </section>;
}
