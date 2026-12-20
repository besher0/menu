import "./availability.css";
import {Home} from "lucide-react";
import type {ReactNode} from "react";
import {Ban, Clock3} from "lucide-react";
import type {PublicMenuData,PublicProduct} from "@/lib/api";

export function AvailabilityBadge({product,ar}:{product:Pick<PublicProduct,"blocked"|"pauseUntil">;ar:boolean}) {
  if (!product.blocked) return null;
  const Icon=product.pauseUntil ? Clock3 : Ban;
  return <i className="availability-badge" data-paused={!!product.pauseUntil}>
    <Icon aria-hidden size={13} strokeWidth={2}/>
    {product.pauseUntil ? ar?"غير متاح مؤقتاً":"Temporarily unavailable" : ar?"غير متاح":"Unavailable"}
  </i>;
}

export function expectedTime(data:PublicMenuData,product:PublicProduct,ar:boolean,now=Date.now()) {
  const timeZone=data.availabilityZone;
  const time=Date.parse(product.pauseUntil ?? "");
  if (!timeZone || !(time>now) || product.forecastBlocked) return;
  const branches=data.restaurant.branches ?? [];
  const branch=branches.find(b=>b.id===data.selectedBranchId) ?? (branches.length===1 ? branches[0] : undefined);
  if (!branch && branches.length) return;
  const unit=(ms:number)=>new Intl.DateTimeFormat("sv-SE",{timeZone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(ms);
  const [day,hm]=unit(time).split(" ");
  const today=unit(now).split(" ")[0];
  const hours=branch?.openingHours;
  if (hours && Object.keys(hours).length) {
    const weekday=new Date(day+"T00:00:00Z").getUTCDay();
    const open=Object.values(hours).some(row=>{
      const h=row as Record<string,unknown>;
      if(!h || h.isClosed || !h.opensAt || !h.closesAt) return false;
      const start=String(h.opensAt).slice(0,5),end=String(h.closesAt).slice(0,5);
      if(!/^\d\d:\d\d$/.test(start)||!/^\d\d:\d\d$/.test(end)) return false;
      return start<end ? h.day===weekday && hm>=start && hm<end :
        start>end && ((h.day===weekday && hm>=start)||(h.day===(weekday+6)%7 && hm<end));
    });
    if(!open) return;
  }
  const locale=ar?"ar":"en";
  const label=day===today ? ar?"اليوم":"today" : Date.parse(day)-Date.parse(today)===86400000 ? ar?"غداً":"tomorrow"
    :new Intl.DateTimeFormat(locale,{timeZone,dateStyle:"medium"}).format(time);
  return (ar?"التوفر المتوقع ":"Expected ")+label+(ar?" الساعة ":" at ")+new Intl.DateTimeFormat(locale,{timeZone,timeStyle:"short"}).format(time);
}

export function AvailabilityNotice({data,product,ar}:{data:PublicMenuData;product:PublicProduct;ar:boolean}){
  const time=expectedTime(data,product,ar);
  const paused=!!product.pauseUntil;
  const Icon=paused ? Clock3 : Ban;
  return <div role="status" className="availability-notice" data-paused={paused} dir={ar?"rtl":"ltr"}>
    <strong><Icon aria-hidden size={21}/>{paused
      ? ar?"هذا الصنف غير متاح مؤقتاً":"This item is temporarily unavailable"
      : ar?"هذا الصنف غير متاح حالياً":"This item is currently unavailable"}</strong>
    {time && <time dateTime={product.pauseUntil}>{time}</time>}
  </div>;
}

export function MissingProduct({children,homeHref,ar}:{children:ReactNode;homeHref:string;ar:boolean}) {
  return <main className="missing-product">
    <header>{children}</header>
    <section>
      <svg viewBox="0 0 160 160" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round">
        <circle cx="80" cy="80" r="80" fill="currentColor" fillOpacity=".08" stroke="none"/>
        <path d="M37 95a43 43 0 0 1 86 0H37ZM30 104h100M80 51v-7m-6-2h12M53 80q4-9 12-12"/>
        <circle cx="115" cy="107" r="20" fill="currentColor" stroke="var(--color-surface)"/>
        <path d="M107 107h16" stroke="var(--color-surface)" strokeWidth="4"/>
      </svg>
      <h1>{ar?"هذا الصنف غير متاح حالياً":"This item is currently unavailable"}</h1>
      <p>{ar?"يمكنك تصفّح باقي الأصناف المتوفرة لدينا":"Browse the other available items on our menu"}</p>
      <a href={homeHref}><Home aria-hidden size={20}/>{ar?"العودة إلى الرئيسية":"Back to home"}</a>
    </section>
  </main>;
}
