"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Archive, ArrowUpFromLine, Pencil, Plus, Search, Leaf, Utensils, Scale, Heart, Flame, Wheat, Drumstick, Beef, Clock3, Star, Sparkles } from "lucide-react";
import { dashboardFetch, authHeaders, getBrowserSession } from "@/lib/session";
import styles from "./media-library.module.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";
const kinds = { ingredients: "المكونات", "meal-details": "تفاصيل الوجبات" };
const icons = { utensils: [Utensils, "أدوات الطعام"], scale: [Scale, "ميزان"], heart: [Heart, "قلب"], flame: [Flame, "لهب"], wheat: [Wheat, "قمح"], drumstick: [Drumstick, "دجاج"], beef: [Beef, "لحم"], clock: [Clock3, "وقت"], star: [Star, "نجمة"], sparkles: [Sparkles, "لمعة"] } as const;
type Kind = keyof typeof kinds;
type Item = { id: string; adminName: string; displayName: string; isActive: boolean; updatedAt: string;
  imageUrl?: string | null; iconUrl?: string | null; icon?: string; valueType?: "VALUE" | "PRESENCE" };
type Editing = { kind: Kind; item?: Item; action: "edit" | "status" };

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await dashboardFetch(API_URL + path, { ...options, cache: "no-store", headers: { ...authHeaders(), ...options.headers } });
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const msg = json?.message ?? json?.error?.message;
    throw new Error(Array.isArray(msg) ? msg.join("، ") : typeof msg === "string" ? msg : "تعذّر إتمام الطلب.");
  }
  return json?.data ?? json;
}

function Picture({ item, kind }: { item: Item; kind: Kind }) {
  const url = kind === "ingredients" ? item.imageUrl : item.iconUrl;
  const [failedUrl, setFailedUrl] = useState<string>();
  const Icon = kind === "ingredients" ? Leaf : icons[item.icon as keyof typeof icons]?.[0] ?? Utensils;
  return <div className={styles.visual}>{url && failedUrl !== url ? <img src={url} alt={item.displayName} onError={()=>setFailedUrl(url)}/> : <Icon aria-hidden size={32}/>}</div>;
}

function DefinitionDialog({ editing, marketId, close, saved }: { marketId:string; editing: Editing; close(): void; saved(item: Item): void }) {
  const { kind, item, action } = editing;
  const detail = kind === "meal-details";
  const [adminName, setName] = useState(item?.adminName ?? "");
  const [displayName, setDisplay] = useState(item?.displayName ?? "");
  const [valueType, setType] = useState(item?.valueType ?? "VALUE");
  const [icon, setIcon] = useState(item?.icon ?? "utensils");
  const [image, setImage] = useState((detail ? item?.iconUrl : item?.imageUrl) ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const node = dialog.current!; node.showModal(); return () => node.close(); }, []);
  const statusLabel = item?.isActive ? "أرشفة" : "استعادة";
  const title = action === "status" ? statusLabel + " «" + item?.displayName + "»" : (item ? "تعديل " : "إضافة ") + (detail ? "تفصيل" : "مكوّن");

  async function save(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true); setError("");
    try {
      let body;
      if (action === "status" && item) {
        body = { isActive: !item.isActive, expectedUpdatedAt: item.updatedAt };
      } else {
        let url = image;
        if (file) {
          const data = new FormData();
          data.append("file", file); data.append("type", "IMAGE"); data.append("altText", displayName || adminName);
          const upload = await request<{ url: string }>("/dashboard/media/upload", { method: "POST", body: data });
          if (!upload?.url) throw new Error("تعذّر رفع الصورة.");
          url = upload.url; setImage(url); setFile(null);
        }
        body = { adminName: detail && !item ? displayName : adminName, displayName,
          ...(detail ? { icon, iconUrl: url, valueType } : { imageUrl: url }),
          ...(item ? { expectedUpdatedAt: item.updatedAt } : {}) };
      }
      const result = await request<Item>("/admin/library/" + kind + (item ? "/" + item.id : "") + "?marketId=" + encodeURIComponent(marketId), {
        method: item ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
      });
      saved(result);
    } catch (e) { setError(e instanceof Error ? e.message : "تعذّر الحفظ."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <dialog ref={dialog} className={styles.dialog} dir="rtl" aria-labelledby="definition-heading" onCancel={e=>{e.preventDefault(); if (!lock.current) close();}}>
    <form onSubmit={save}>
      <h2 id="definition-heading">{title}</h2>
      <fieldset disabled={busy}>
        {action === "edit" && <>
          {!detail && <label>الاسم الإداري<input required value={adminName} onChange={e=>setName(e.target.value)}/></label>}
          <label>{detail ? "اسم التفصيل" : "الاسم الظاهر للزبون"}<input required value={displayName} onChange={e=>setDisplay(e.target.value)}/></label>
          {detail && <>
            <label>نوع التفصيل<select disabled={Boolean(item)} value={valueType} onChange={e=>setType(e.target.value as Item["valueType"] ?? "VALUE")}>
              <option value="VALUE">قيمة يحدّدها المطعم</option><option value="PRESENCE">صفة دون قيمة</option>
            </select></label>
            <label>الأيقونة<select value={icon} onChange={e=>setIcon(e.target.value)}>
              {!(icon in icons) && <option value={icon}>{icon}</option>}
              {Object.entries(icons).map(([key,[,name]])=><option key={key} value={key}>{name}</option>)}
            </select></label>
          </>}
          <label>{detail ? "صورة الأيقونة" : "صورة المكوّن"}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>setFile(e.target.files?.[0] ?? null)}/></label>
          {image && <div className={styles.current}><img src={image} alt="الصورة الحالية"/><button type="button" onClick={()=>{setImage("");setFile(null);}}>إزالة الصورة</button></div>}
        </>}
        {error && <p role="alert">{error}</p>}
        <footer><button type="submit" className="primary-action">{busy ? "جارٍ الحفظ…" : action === "status" ? statusLabel : "حفظ"}</button><button type="button" onClick={close}>إلغاء</button></footer>
      </fieldset>
    </form>
  </dialog>;
}

function LibraryPanel({admin,marketId}: {admin:boolean;marketId:string}) {
  const [kind, setKind] = useState<Kind>("ingredients");
  const [active, setActive] = useState(true);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  useEffect(()=>{
    const controller = new AbortController();
    setLoading(true); setError("");
    request<Item[] | {data: Item[]}>((admin ? "/admin/library/" : "/dashboard/media/") + kind + (admin ? "?marketId=" + encodeURIComponent(marketId) : ""), { signal: controller.signal })
      .then(data=>{ if (!controller.signal.aborted) setItems(Array.isArray(data) ? data : data.data); })
      .catch(e=>{ if (!controller.signal.aborted) setError(e.message); })
      .finally(()=>{ if (!controller.signal.aborted) setLoading(false); });
    return ()=>controller.abort();
  },[kind, admin, marketId, revision]);
  const search = query.trim().toLocaleLowerCase();
  const visible = items.filter(item=>item.isActive === active && [item.adminName,item.displayName].some(v=>v.toLocaleLowerCase().includes(search)));
  function close() { setEditing(null); refresh(r=>r+1); }
  return <section className={styles.library} dir="rtl" aria-label="مكتبة الأصناف">
    <header><h1>المكتبة</h1>
      {admin && <button className="primary-action" onClick={()=>setEditing({kind,action:"edit"})}><Plus size={16}/>إضافة عنصر</button>}</header>
    <div className={styles.group}>{Object.entries(kinds).map(([key,label])=><button key={key} aria-pressed={kind===key} onClick={()=>{if(kind!==key){setItems([]);setLoading(true);setKind(key as Kind);setQuery("");}}}>{label}</button>)}</div>
    <div className={styles.toolbar}><label className={styles.search}><Search size={17}/><input aria-label="البحث في المكتبة" placeholder="ابحث في المكتبة" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {admin && <div className={styles.group}><button aria-pressed={active} onClick={()=>setActive(true)}>النشطة</button><button aria-pressed={!active} onClick={()=>setActive(false)}>المؤرشفة</button></div>}</div>
    {loading ? <p role="status">جارٍ تحميل المكتبة…</p> : error ? <p role="alert">{error} <button onClick={()=>refresh(r=>r+1)}>إعادة المحاولة</button></p> : visible.length ? <div className={styles.grid}>{visible.map(item=><article key={item.id}>
      <Picture item={item} kind={kind}/><h3>{item.displayName}</h3>
      {kind === "ingredients" && item.adminName !== item.displayName && <small>{item.adminName}</small>}
      {kind === "meal-details" && <small>{item.valueType === "PRESENCE" ? "صفة دون قيمة" : "قيمة لكل صنف"}</small>}
      {admin && <footer><button onClick={()=>setEditing({kind,item,action:"edit"})}><Pencil size={14}/>تعديل</button><button onClick={()=>setEditing({kind,item,action:"status"})}>{active ? <Archive size={14}/> : <ArrowUpFromLine size={14}/>} {active ? "أرشفة" : "استعادة"}</button></footer>}
    </article>)}</div> : <p role="status">{search ? "لا توجد نتائج مطابقة." : active ? "لا توجد عناصر نشطة." : "لا توجد عناصر مؤرشفة."}</p>}
    {editing && <DefinitionDialog marketId={marketId} editing={editing} close={close} saved={()=>{setActive(editing.action === "status" ? !editing.item?.isActive : editing.item?.isActive ?? true);close();}}/>}
  </section>;
}

type Market = {id:string; code:string; name:string};

export function MediaLibraryClient() {
  const [admin,setAdmin] = useState<boolean | null>(null);
  const [markets,setMarkets] = useState<Market[]>([]);
  const [marketId,selectMarket] = useState("");
  const [error,setError] = useState("");
  const [creating,setCreating] = useState(false);
  useEffect(() => setAdmin(getBrowserSession()?.user.role === "SUPER_ADMIN"), []);
  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    request<Market[]>("/admin/markets",{signal:controller.signal}).then(rows => {
      if (!controller.signal.aborted) {setMarkets(rows); selectMarket(rows[0]?.id ?? "");}
    }).catch(e => {if (!controller.signal.aborted) setError(e.message);});
    return () => controller.abort();
  },[admin]);

  async function createMarket(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setCreating(true); setError("");
    try {
      const row = await request<Market>("/admin/markets",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({name:data.get("name"),code:String(data.get("code")).trim().toUpperCase()})});
      setMarkets(current => [...current,row].sort((a,b)=>a.code.localeCompare(b.code)));
      selectMarket(row.id); form.reset();
    } catch (e) {setError(e instanceof Error ? e.message : "تعذّر إنشاء السوق.");}
    finally {setCreating(false);}
  }
  if (admin === null) return null;
  if (!admin) return <LibraryPanel admin={false} marketId=""/>;
  return <><section dir="rtl" className={styles.library}>
    <label>سوق المكتبة <select value={marketId} onChange={e=>selectMarket(e.target.value)}>
      {!markets.length && <option value="">اختر السوق</option>}
      {markets.map(m=><option key={m.id} value={m.id}>{m.name} ({m.code})</option>)}
    </select></label>
    <details><summary>إضافة سوق</summary><form onSubmit={createMarket}>
      <label>اسم السوق <input name="name" required maxLength={100}/></label>
      <label>رمز السوق <input name="code" dir="ltr" required maxLength={32} pattern="[a-zA-Z0-9][a-zA-Z0-9_\-]*"/></label>
      <button disabled={creating}>حفظ السوق</button>
    </form></details>
    {error && <p role="alert">{error}</p>}
  </section>{marketId && <LibraryPanel key={marketId} marketId={marketId} admin/>}</>;
}
