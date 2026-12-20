"use client";
import {useEffect, useRef, useState} from "react";
import {createPortal} from "react-dom";
import {X} from "lucide-react";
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

function PauseDialog({clock, close, apply, name}:{clock:Clock;close:()=>void;apply:(v:string)=>void;name:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [start]=useState(()=>Date.now()+clock.offset);
  const [minutes,setMinutes]=useState(30);
  const [value,setValue]=useState("");
  const end=minutes ? start+minutes*60000 : wallInstant(value,clock.zone);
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
  const label=paused?"غير متاح مؤقتاً":enabled?"متاح":"غير متاح";
  const update=(patch:AvailabilityChange)=>onChange({...change,...patch,...(patch.state && patch.state!=="TEMPORARY"?{until:undefined}:{})});
  return <section className={compact?styles.row:styles.panel} aria-label={"التوفر والتشغيل "+name}>
    <div className={styles.status}>
      {!compact&&<strong>التوفر والتشغيل</strong>}
      <span data-state={paused?"pause":enabled?"on":"off"}>{label}</span>
      {paused && clock && <time dateTime={until}>{format(Date.parse(until),clock.zone)}</time>}
    </div>
    <div className={styles.actions}>
      <button disabled={disabled} type="button" onClick={()=>update({state:!enabled||paused?"AVAILABLE":"UNAVAILABLE"})}>{!enabled||paused?"متاح":"غير متاح"}</button>
      {paused && <button type="button" disabled={disabled} onClick={()=>update({state:"UNAVAILABLE"})}>غير متاح</button>}
      <button type="button" disabled={disabled||!clock} onClick={()=>setOpen(true)}>{paused?"تعديل الموعد":"غير متاح مؤقتاً"}</button>
      <button type="button" disabled={disabled} onClick={()=>update({visible:!visible})}>{visible?"إخفاء":"إظهار"}</button>
    </div>
    {open && clock && <PauseDialog name={name} clock={clock} close={()=>setOpen(false)} apply={until=>{update({state:"TEMPORARY",until});setOpen(false);}}/>}
  </section>;
}
