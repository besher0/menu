"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import type { LibraryIconImageTransform } from "@menu/shared";
import { dashboardFetch } from "@/lib/session";
import { LibraryIconVisual, type IconKind } from "./library-icon-visual";
import styles from "./media-library.module.css";

type Icon = {id:string;name:string;imageUrl:string;imageTransform?:LibraryIconImageTransform|null};
export function LibraryIconPicker({kind,selected,headers,onSelect}: {
  kind:IconKind;selected?:string|null;headers:()=>HeadersInit;onSelect:(icon:Icon|null)=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<AbortController>();
  const [rows,setRows] = useState<Icon[]>([]);
  const [state,setState] = useState<"loading"|"ready"|"error">("loading");
  const [query,setQuery] = useState("");
  useEffect(()=>()=>pending.current?.abort(),[]);
  async function open() {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current=controller;
    setState("loading");setRows([]);setQuery("");dialog.current?.showModal();
    try {
      const res = await dashboardFetch((process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000")+"/dashboard/media/"+kind,
        {headers:headers(),signal:controller.signal,cache:"no-store"});
      if (!res.ok) throw Error();
      const json=await res.json();
      if (!controller.signal.aborted) {setRows(json.data ?? json);setState("ready");}
    } catch { if (!controller.signal.aborted) setState("error"); }
  }
  const visible = rows.filter(row=>row.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function choose(icon:Icon|null) { onSelect(icon); dialog.current?.close(); }
  return <div>
    <button type="button" onClick={open}>اختيار أيقونة من المكتبة</button>
    {selected && <button type="button" onClick={()=>choose(null)}>فك ارتباط الأيقونة</button>}
    <dialog ref={dialog} className={styles.dialog} dir="rtl" aria-label="اختيار أيقونة من المكتبة" onClose={()=>pending.current?.abort()}>
      <header className={styles.pickerHead}><h2>اختيار أيقونة من المكتبة</h2><button type="button" aria-label="إغلاق" onClick={()=>dialog.current?.close()}><X size={16}/></button></header>
      <input type="search" aria-label="البحث عن أيقونة" placeholder="ابحث عن أيقونة..." value={query} onChange={e=>setQuery(e.target.value)}
        onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();if(e.key==="Escape"){e.preventDefault();dialog.current?.close();}}}/>
      {state==="loading" ? <p role="status">جارٍ تحميل المكتبة…</p> : state==="error" ? <p role="alert">تعذّر تحميل الأيقونات. <button type="button" onClick={open}>إعادة المحاولة</button></p> :
        visible.length ? <div className={styles.pickerGrid}>{visible.map(row=><button type="button" key={row.id} aria-pressed={selected===row.id}
          onClick={()=>choose(row)}><LibraryIconVisual kind={kind} src={row.imageUrl} name={row.name} imageTransform={row.imageTransform}/>{row.name}</button>)}</div> : <p>لا توجد أيقونات مطابقة.</p>}
    </dialog>
  </div>;
}
