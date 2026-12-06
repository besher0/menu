"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, Utensils, Scale, Heart, Flame, Wheat, Drumstick, Beef, Clock3, Star, Sparkles } from "lucide-react";
import { dashboardFetch, authHeaders, getBrowserSession } from "@/lib/session";
import { LibraryIconVisual, isIconKind } from "./library-icon-visual";
import { LibraryIconEditor } from "./library-icon-editor";
import type { LibraryIconImageTransform } from "@menu/shared";
import { WorkbookImportModal } from "./workbook-import-modal";
import styles from "./media-library.module.css";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";
const kinds = { "icons/category":"أيقونات الأقسام", "icons/mood":"أيقونات شو مزاجك", ingredients: "مكونات الوجبات", "meal-details": "تفاصيل الوجبات" };
const icons = { utensils: [Utensils, "أدوات الطعام"], scale: [Scale, "ميزان"], heart: [Heart, "قلب"], flame: [Flame, "لهب"], wheat: [Wheat, "قمح"], drumstick: [Drumstick, "دجاج"], beef: [Beef, "لحم"], clock: [Clock3, "وقت"], star: [Star, "نجمة"], sparkles: [Sparkles, "لمعة"] } as const;
type Kind = keyof typeof kinds;
type Item = { id: string; adminName: string; displayName: string; isActive: boolean; updatedAt: string;
  imageUrl?: string | null; imageTransform?: LibraryIconImageTransform | null; iconUrl?: string | null; icon?: string; valueType?: "VALUE" | "PRESENCE" };
type Editing = { kind: Kind; item?: Item; action: "edit" | "status" };
type Deleting = { kind: Kind; item: Item; trigger: HTMLButtonElement };
type UsageGroup = { id:string; name:string; branches:{id:string;name:string}[]; links:{id:string;name:string;branch:{id:string;name:string}|null}[] };
type DeletionPreview = { name:string; linkedProductCount?:number; token:string; usageCount?:number; restaurantCount?:number; restaurants?:UsageGroup[] };
function libraryRow(kind:Kind, row:Item & {name?:string}):Item {
  return isIconKind(kind) ? {...row,displayName:row.name ?? "",adminName:""} : row;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await dashboardFetch(API_URL + path, { ...options, cache: "no-store", headers: { ...authHeaders(), ...options.headers } });
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    const msg = json?.message ?? json?.error?.message;
    throw Object.assign(new Error(Array.isArray(msg) ? msg.join("، ") : typeof msg === "string" ? msg : "تعذّر إتمام الطلب."), { status: response.status });
  }
  return json?.data ?? json;
}

function Picture({ item, kind }: { item: Item; kind: Kind }) {
  const url = kind === "ingredients" ? item.imageUrl : item.iconUrl;
  const [failedUrl, setFailedUrl] = useState<string>();
  const Icon = icons[item.icon as keyof typeof icons]?.[0] ?? Utensils;
  if (isIconKind(kind)) return <LibraryIconVisual kind={kind} src={item.imageUrl} name={item.displayName} imageTransform={item.imageTransform}/>;
  return <div className={styles.visual}>{url && failedUrl !== url ? <img src={url} alt={item.displayName} onError={()=>setFailedUrl(url)}/> : kind === "ingredients" ? <span aria-hidden>▣</span> : <Icon aria-hidden size={32}/>}</div>;
}

function DeleteDefinitionDialog({ target, marketId, close, deleted }: {
  target: Deleting; marketId: string; close(): void; deleted(): void;
}) {
  const [preview, setPreview] = useState<DeletionPreview>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewAgain, setReviewAgain] = useState(false);
  const lock = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const path = "/admin/library/" + target.kind + "/" + encodeURIComponent(target.item.id) +
    "/permanent?marketId=" + encodeURIComponent(marketId);

  useEffect(() => {
    const node = dialog.current!;
    const controller = new AbortController();
    node.showModal();
    cancel.current?.focus();
    request<DeletionPreview>(path, { signal: controller.signal }).then(setPreview).catch(e => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => { controller.abort(); node.close(); };
  }, [path]);

  async function remove() {
    if (!preview || preview.usageCount || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await request(path, { method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: preview.token }) });
      deleted();
    } catch (e) {
      if ((e as {status?: number}).status === 409) {
        setPreview(undefined);
        try {
          setPreview(await request<DeletionPreview>(path));
          setReviewAgain(true);
        } catch (refreshError) {
          setError(refreshError instanceof Error ? refreshError.message : "تعذّر تحديث الارتباطات.");
        }
      } else {
        setError(e instanceof Error ? e.message : "تعذّر حذف العنصر.");
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function dismiss() {
    if (lock.current) return;
    dialog.current?.close();
    target.trigger.focus();
    close();
  }

  const count = preview?.linkedProductCount ?? 0;
  return <dialog ref={dialog} className={styles.dialog} dir="rtl" aria-labelledby="delete-library-title"
    aria-describedby="delete-library-impact" onCancel={event => { event.preventDefault(); dismiss(); }}>
    <h2 id="delete-library-title">حذف «{preview?.name ?? target.item.displayName}» نهائيًا</h2>
    <div id="delete-library-impact" aria-live="polite">
      {reviewAgain && preview && <p>تغيّرت الارتباطات. راجع العدد الحالي ثم أكّد مجددًا.</p>}
      {preview?.usageCount ? <>
        <p>يتعذّر حذف الأيقونة أثناء استخدامها. عدد المطاعم {preview.restaurantCount}، وعدد الارتباطات {preview.usageCount}.</p>
        <div className={styles.usageList} tabIndex={0} aria-label="استخدامات الأيقونة">{preview.restaurants?.map(r=><section key={r.id}>
          <h3>{r.name}</h3><ul>{r.links.map(link=><li key={link.id}>{target.kind === "icons/category" ? "قسم" : "كارد مزاج"} — {link.name}
            {link.branch ? " · "+link.branch.name : r.branches.length ? " · على مستوى المطعم" : ""}</li>)}</ul>
          {r.links.some(link=>!link.branch) && r.branches.length>0 && <p>فروع المطعم: {r.branches.map(b=>b.name).join("، ")}</p>}
        </section>)}</div>
      </> : preview ? <p>{count > 0
        ? <>هذا العنصر مستخدم في <strong>{count}</strong> صنفًا. سيؤدي حذفه إلى إزالته من هذه الأصناف دون حذف الأصناف نفسها. لا يمكن التراجع عن هذا الإجراء.</>
        : "هل تريد حذف هذا العنصر نهائيًا؟ لا يمكن التراجع عن هذا الإجراء."}</p>
        : !error && <p>جارٍ فحص ارتباطات العنصر…</p>}
    </div>
    {error && <p role="alert">{error}</p>}
    <footer>
      <button ref={cancel} type="button" disabled={busy} onClick={dismiss}>إلغاء</button>
      <button type="button" className={styles.deleteConfirm} disabled={!preview || Boolean(preview.usageCount) || busy} onClick={remove}>
        {busy ? "جارٍ الحذف…" : "حذف نهائي"}
      </button>
    </footer>
  </dialog>;
}

function DefinitionDialog({ editing, marketId, close, saved }: { marketId:string; editing: Editing; close(): void; saved(item: Item): void }) {
  const {kind, item, action} = editing;
  if (!isIconKind(kind) || action === "status") return <LegacyDefinitionDialog {...{editing,marketId,close,saved}}/>;
  const base = "/admin/library/" + kind;
  const query = "?marketId=" + encodeURIComponent(marketId);
  const id = item ? "/" + encodeURIComponent(item.id) : "";

  return <LibraryIconEditor kind={kind} initial={item && {...item, name: item.displayName}} close={close} save={async (name, file, imageTransform) => {
    let row: Item;
    if (file) {
      const body = new FormData();
      body.append("file", file);
      body.append("name", name);
      body.append("imageTransform", JSON.stringify(imageTransform));
      if (item) body.append("expectedUpdatedAt", item.updatedAt);
      row = await request<Item>(base + "/with-image" + id + query, {method: "POST", body});
    } else {
      row = await request<Item>(base + id + query, {method: "PATCH", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({name, imageTransform, expectedUpdatedAt:item?.updatedAt})});
    }
    saved(libraryRow(kind,row));
  }}/>;
}

function LegacyDefinitionDialog({ editing, marketId, close, saved }: { marketId:string; editing: Editing; close(): void; saved(item: Item): void }) {
  const { kind, item, action } = editing;
  const detail = kind === "meal-details";
  const [adminName, setName] = useState(item?.adminName ?? "");
  const [displayName, setDisplay] = useState(item?.displayName ?? "");
  const [valueType, setType] = useState(item?.valueType ?? "VALUE");
  const [icon, setIcon] = useState(item?.icon ?? "utensils");
  const [image, setImage] = useState((detail ? item?.iconUrl : item?.imageUrl) ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => { const node = dialog.current!; node.showModal(); return () => node.close(); }, []);
  const statusLabel = item?.isActive ? "أرشفة" : "استعادة";
  const title = action === "status" ? statusLabel + " «" + item?.displayName + "»" : (item ? "تعديل" : "إضافة") + " — " + kinds[kind];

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
      saved(libraryRow(kind,result));
    } catch (e) { setError(e instanceof Error ? e.message : "تعذّر الحفظ."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <dialog ref={dialog} className={styles.dialog} dir="rtl" aria-labelledby="definition-heading" onCancel={e=>{e.preventDefault(); if (!lock.current) close();}}>
    <form onSubmit={save}>
      <h2 id="definition-heading">{title}</h2>
      <fieldset disabled={busy}>
        {action === "edit" && <>
          <label>{detail ? "اسم التفصيل" : "الاسم الظاهري (عربي)"}<input required value={displayName} onChange={e=>setDisplay(e.target.value)}/></label>
          {!detail && <label>الاسم الإداري (عربي)<input required value={adminName} onChange={e=>setName(e.target.value)}/></label>}
          {detail && <>
            <label>نوع التفصيل<select disabled={Boolean(item)} value={valueType} onChange={e=>setType(e.target.value as Item["valueType"] ?? "VALUE")}>
              <option value="VALUE">قيمة يحدّدها المطعم</option><option value="PRESENCE">صفة دون قيمة</option>
            </select></label>
            <label>الأيقونة<select value={icon} onChange={e=>setIcon(e.target.value)}>
              {!(icon in icons) && <option value={icon}>{icon}</option>}
              {Object.entries(icons).map(([key,[,name]])=><option key={key} value={key}>{name}</option>)}
            </select></label>
          </>}
          <div className={styles.fileField}>
            <label htmlFor="definition-image">الصورة / الأيقونة (1:1 مربع)</label>
            <div className={styles.upload}>
              <input ref={fileInput} id="definition-image" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e=>setFile(e.target.files?.[0] ?? null)}/>
              <div className={styles.preview}>{(preview || image) && <img src={preview || image} alt="معاينة الصورة"/>}</div>
              <span className={styles.uploadStatus} role="status">{busy && file ? "جارٍ رفع الصورة…" : file ? "لم تُحفظ الصورة بعد" : "لا يوجد رفع جارٍ"}</span>
              {(file || image) && <button type="button" onClick={()=>{
                setImage(""); setFile(null);
                if (fileInput.current) fileInput.current.value = "";
              }}>إزالة الصورة</button>}
            </div>
          </div>
        </>}
        {error && <p role="alert">{error}</p>}
        <footer><button type="button" onClick={close}>إلغاء</button><button type="submit" className="primary-action">{busy ? "جارٍ الحفظ…" : action === "status" ? statusLabel : "حفظ"}</button></footer>
      </fieldset>
    </form>
  </dialog>;
}

function LibraryPanel({admin,marketId}: {admin:boolean;marketId:string}) {
  const [kind, setKind] = useState<Kind>(admin ? "icons/category" : "ingredients");
  const [importOpen, setImportOpen] = useState(false);
  const [importNotice, setImportNotice] = useState("");
  const [active, setActive] = useState(true);
  const [query, setQuery] = useState("");
  const [catalog, setCatalog] = useState<Partial<Record<Kind, Item[]>>>({});
  const [errors, setErrors] = useState<Partial<Record<Kind, string>>>({});
  const [revision, refresh] = useState(0);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<Deleting | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    setCatalog({});
    setErrors({});
    for (const key of Object.keys(kinds) as Kind[]) {
      if (!admin && isIconKind(key)) continue;
      const path = admin
        ? "/admin/library/" + key + "?marketId=" + encodeURIComponent(marketId)
        : "/dashboard/media/" + key;
      request<Item[] | {data: Item[]}>(path, { signal: controller.signal }).then(result => {
        if (controller.signal.aborted) return;
        const rows = Array.isArray(result) ? result : result.data;
        setCatalog(current => ({ ...current, [key]: rows.map(row=>libraryRow(key,row)) }));
      }).catch(e => {
        if (!controller.signal.aborted) setErrors(current => ({ ...current, [key]: e.message }));
      });
    }
    return () => controller.abort();
  }, [admin, marketId, revision]);
  const items = catalog[kind] ?? [];
  const error = errors[kind];
  const loading = !error && !catalog[kind];
  const search = query.trim().toLocaleLowerCase();
  const visible = items.filter(item=>item.isActive === active && [item.adminName,item.displayName].some(v=>v.toLocaleLowerCase().includes(search)));
  function close() { setEditing(null); refresh(r=>r+1); }
  return <section className={styles.library} dir="rtl" aria-label="مكتبة الأصناف">
    <header><h1>المكتبة</h1>
      {admin && <button className="primary-action" onClick={()=>setEditing({kind,action:"edit"})}><Plus size={16}/>إضافة عنصر</button>}</header>
    <div className={styles.group}>{(Object.keys(kinds) as Kind[]).filter(key=>admin || !isIconKind(key)).map(key =>
      <button key={key} aria-label={kinds[key]} aria-pressed={kind===key} onClick={()=>{setKind(key);setQuery("");}}>
        {kinds[key]}
      </button>
    )}</div>
    <div className={styles.toolbar}><label className={styles.search}><input aria-label="البحث في المكتبة" placeholder="ابحث عن اسم العنصر..." value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {admin && kind === "ingredients" && <button onClick={()=>{setImportNotice("");setImportOpen(true);}}>استيراد من Excel</button>}
      {admin && <button onClick={()=>setActive(!active)}>{active ? "العناصر المؤرشفة" : "العناصر النشطة"}</button>}</div>
    {loading ? <p role="status">جارٍ تحميل المكتبة…</p> : error ? <p role="alert">{error} <button onClick={()=>refresh(r=>r+1)}>إعادة المحاولة</button></p> : visible.length ? <div className={styles.grid}>{visible.map(item=><article key={item.id} data-archived={!item.isActive}>
      <Picture item={item} kind={kind}/><h3>{item.displayName}</h3>
      {kind === "ingredients" && <small><b>الاسم الإداري:</b> {item.adminName}</small>}
      {kind === "meal-details" && item.valueType === "PRESENCE" && <small className={styles.tag}>صفة وجودية</small>}
      {admin && <footer>
        <button onClick={()=>setEditing({kind,item,action:"edit"})}>تعديل</button>
        <button onClick={()=>setEditing({kind,item,action:"status"})}>{active ? "أرشفة" : "استعادة"}</button>
        <button className={styles.deleteAction} onClick={event=>setDeleting({kind,item,trigger:event.currentTarget})}>حذف</button>
      </footer>}
    </article>)}</div> : <p role="status">{search ? "لا توجد نتائج مطابقة." : active ? "لا توجد عناصر نشطة." : "لا توجد عناصر مؤرشفة."}</p>}
    {admin && kind === "ingredients" && importNotice && <p role="status">{importNotice}</p>}
    {admin && kind === "ingredients" && importOpen && <WorkbookImportModal ingredientMarket={marketId}
      onClose={()=>setImportOpen(false)} onImported={count=>{setImportOpen(false);setImportNotice(count ? "تمت إضافة "+count+" مكون." : "لا توجد مكونات جديدة.");refresh(r=>r+1);}}/>}
    {editing && <DefinitionDialog marketId={marketId} editing={editing} close={close} saved={()=>{setActive(editing.action === "status" ? !editing.item?.isActive : editing.item?.isActive ?? true);close();}}/>}
    {deleting && <DeleteDefinitionDialog marketId={marketId} target={deleting} close={()=>setDeleting(null)}
      deleted={()=>{setDeleting(null);refresh(r=>r+1);}}/>}
  </section>;
}

export function MediaLibraryClient({ libraryMarketId }: { libraryMarketId: string }) {
  const [admin, setAdmin] = useState<boolean | null>(null);
  useEffect(() => setAdmin(getBrowserSession()?.user.role === "SUPER_ADMIN"), []);
  if (admin === null) return null;
  if (admin && !libraryMarketId) return <p role="alert">المكتبة غير مهيأة.</p>;
  return <LibraryPanel admin={admin} marketId={admin ? libraryMarketId : ""}/>;
}
