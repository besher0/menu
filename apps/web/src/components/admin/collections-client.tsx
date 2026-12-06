"use client";
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Download, Edit3, ExternalLink, ImagePlus, Loader2, Plus, QrCode, RefreshCcw, Search, Store, X } from "lucide-react";
import { apiFetch } from "@/lib/client-api";
import { preferredCollectionUrl, rootDomain } from "@/lib/public-routes";
import { getBrowserSession } from "@/lib/session";
import styles from "./collections.module.css";

type Branch = { id: string; name: string; restaurant: { name: string; slug: string } };
type Collection = { id: string; name: string; slug: string; isActive: boolean; logoUrl?: string | null; heroImageUrl?: string | null; members: Array<{ branch: Branch }> };
type Draft = { id?: string; name: string; slug: string; logoUrl: string; heroImageUrl: string; isActive: boolean; branchIds: string[] };
type Qr = { url: string; svg: string };
type ImageField = "logoUrl" | "heroImageUrl";
const empty = (): Draft => ({ name: "", slug: "", logoUrl: "", heroImageUrl: "", isActive: true, branchIds: [] });

export function CollectionsClient() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [search, setSearch] = useState("");
  const [collectionSearch, setCollectionSearch] = useState("");
  const [uploading, setUploading] = useState<ImageField | null>(null);
  const [qr, setQr] = useState<{ item: Collection; data?: Qr; error?: string } | null>(null);
  const [qrBusy, setQrBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const editor = useRef<HTMLDialogElement>(null);
  const qrDialog = useRef<HTMLDialogElement>(null);
  const qrRequest = useRef(0);

  function notify(value: string, ok = false) { setMessage(value); setSuccess(ok); }
  async function load() {
    setBusy(true);
    try {
      if (getBrowserSession()?.user.role !== "SUPER_ADMIN") throw new Error("هذه الصفحة مخصصة لمدير النظام.");
      const [items, options] = await Promise.all([apiFetch<Collection[]>("/admin/collections"), apiFetch<Branch[]>("/admin/collections/branches")]);
      setCollections(items); setBranches(options);
    } catch (error) { notify(error instanceof Error ? error.message : "تعذر تحميل التجمعات"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const listener = (event: Event) => setCollectionSearch(String((event as CustomEvent<string>).detail ?? ""));
    window.addEventListener("admin:global-search", listener);
    return () => window.removeEventListener("admin:global-search", listener);
  }, []);
  useEffect(() => {
    if (draft && !editor.current?.open) editor.current?.showModal();
    else if (!draft && editor.current?.open) editor.current.close();
  }, [draft]);
  useEffect(() => {
    if (qr && !qrDialog.current?.open) qrDialog.current?.showModal();
    else if (!qr && qrDialog.current?.open) qrDialog.current.close();
  }, [qr]);

  function openEditor(item?: Collection) {
    notify(""); setSearch("");
    setDraft(item ? { id: item.id, name: item.name, slug: item.slug, logoUrl: item.logoUrl ?? "", heroImageUrl: item.heroImageUrl ?? "", isActive: item.isActive, branchIds: item.members.map(m => m.branch.id) } : empty());
  }
  function closeEditor() { if (!busy && !uploading) setDraft(null); }
  async function uploadImage(event: ChangeEvent<HTMLInputElement>, field: ImageField) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploading || busy) return;
    if (file.size > 10 * 1024 * 1024) { notify("الحد الأقصى لحجم الصورة 10 MB"); return; }
    setUploading(field); notify("");
    try {
      const body = new FormData(); body.append("file", file);
      const result = await apiFetch<{ url: string; provider: string }>("/admin/collections/images", { method: "POST", body });
      if (result.provider !== "CLOUDINARY" || !result.url) throw new Error("تعذر رفع الصورة على Cloudinary");
      setDraft(current => current ? { ...current, [field]: result.url } : current);
    } catch (error) { notify(error instanceof Error ? error.message : "تعذر رفع الصورة"); }
    finally { setUploading(null); }
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy || uploading) return;
    setBusy(true); notify("");
    try {
      await apiFetch("/admin/collections" + (draft.id ? "/" + draft.id : ""), {
        method: draft.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: draft.name, slug: draft.slug, logoUrl: draft.logoUrl, heroImageUrl: draft.heroImageUrl, isActive: draft.isActive, branchIds: draft.branchIds })
      });
      setDraft(null); await load(); notify("تم حفظ التجمع.", true);
    } catch (error) { notify(error instanceof Error ? error.message : "تعذر الحفظ"); }
    finally { setBusy(false); }
  }
  async function fetchQr(item: Collection) {
    return apiFetch<Qr>("/admin/collections/" + item.id + "/qr");
  }
  function saveQr(item: Collection, data: Qr) {
    const url = URL.createObjectURL(new Blob([data.svg], { type: "image/svg+xml" }));
    const link = document.createElement("a"); link.href = url; link.download = item.slug + "-qr.svg"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function downloadQr(item: Collection) {
    setQrBusy(item.id);
    try { saveQr(item, await fetchQr(item)); }
    catch (error) { notify(error instanceof Error ? error.message : "تعذر تنزيل الرمز"); }
    finally { setQrBusy(null); }
  }
  async function showQr(item: Collection) {
    const request = ++qrRequest.current;
    setCopied(false); setQr({ item });
    try { const data = await fetchQr(item); if (request === qrRequest.current) setQr({ item, data }); }
    catch (error) { if (request === qrRequest.current) setQr({ item, error: error instanceof Error ? error.message : "تعذر تحميل الرمز" }); }
  }
  function closeQr() { qrRequest.current++; setQr(null); }
  async function copyQr() {
    if (!qr?.data) return;
    try { await navigator.clipboard.writeText(qr.data.url); setCopied(true); }
    catch { setCopied(false); }
  }
  function move(id: string, direction: number) {
    setDraft(current => {
      if (!current) return current;
      const ids = [...current.branchIds], index = ids.indexOf(id), next = index + direction;
      if (index < 0 || next < 0 || next >= ids.length) return current;
      [ids[index], ids[next]] = [ids[next], ids[index]];
      return { ...current, branchIds: ids };
    });
  }
  function toggleBranch(id: string, checked: boolean) {
    setDraft(current => current ? { ...current, branchIds: checked ? [...new Set([...current.branchIds, id])] : current.branchIds.filter(x => x !== id) } : current);
  }
  const filtered = collections.filter(item => (item.name + " " + item.slug + " " + item.members.map(m => m.branch.restaurant.name).join(" ")).toLowerCase().includes(collectionSearch.trim().toLowerCase()));
  const locked = busy || uploading !== null;
  return <div className={"branches-page " + styles.page} dir="rtl">
    <section className="builder-top">
      <div><span className="eyebrow">Collections</span><h1>تجمعات المطاعم</h1><p>أنشئ تجمعاً للمطاعم والفروع برابط ورمز QR مستقل.</p></div>
      <div className="builder-actions"><button type="button" onClick={() => void load()} disabled={locked}><RefreshCcw size={20} className={busy ? "spin" : ""} /> تحديث</button></div>
    </section>
    <div className="toolbar-row">
      <button className="primary-action" type="button" disabled={locked} onClick={() => openEditor()}><Plus size={22} /> إضافة تجمع</button>
      <label className={styles.search}><Search size={18}/><input aria-label="البحث عن تجمع" placeholder="البحث عن تجمع..." value={collectionSearch} onChange={e => setCollectionSearch(e.target.value)}/></label>
    </div>
    {!draft && message && <p role="status" className={success ? "form-message success" : "form-message"}>{message}</p>}
    {busy && !collections.length ? <p role="status" className={styles.empty}>جاري تحميل التجمعات...</p> : <div className="branches-grid">
      {filtered.map(item => <article className={"branch-card " + styles.card} key={item.id}>
        <header><div className={styles.cardTitle}>{item.logoUrl ? <img src={item.logoUrl} alt="" /> : <span className={styles.logoFallback}><Store size={23}/></span>}<div><h2>{item.name}</h2><p>{item.members.length} فرع مشارك</p></div></div><span className={item.isActive ? "availability on" : "availability off"}>{item.isActive ? "فعال" : "موقوف"}</span></header>
        {item.heroImageUrl ? <img className={styles.cover} src={item.heroImageUrl} alt={"غلاف " + item.name} loading="lazy" /> : <div className={styles.coverPlaceholder}><Store size={36}/></div>}
        <div className="branch-meta"><p>{item.members.map(m => m.branch.restaurant.name).filter((name,i,a) => a.indexOf(name) === i).join("، ")}</p><a className={styles.url} href={preferredCollectionUrl(item.slug)} target="_blank" rel="noreferrer" dir="ltr">{preferredCollectionUrl(item.slug)} <ExternalLink size={15}/></a></div>
        <div className={styles.actions}><button className="secondary-action" type="button" disabled={locked} onClick={() => openEditor(item)}><Edit3 size={17}/> تعديل</button><button className="secondary-action" type="button" onClick={() => void showQr(item)}><QrCode size={18}/> عرض QR</button><button className="secondary-action" type="button" disabled={qrBusy !== null} onClick={() => void downloadQr(item)}>{qrBusy === item.id ? <Loader2 className="spin" size={18}/> : <Download size={18}/>} تنزيل QR</button></div>
      </article>)}
      {!filtered.length && <div className={"data-card " + styles.empty}>{collections.length ? "لا توجد نتائج مطابقة." : "لا توجد تجمعات مطاعم بعد."}</div>}
    </div>}
    <dialog ref={editor} className={styles.dialog} onCancel={e => { e.preventDefault(); closeEditor(); }} onClick={e => { if (e.target === e.currentTarget) closeEditor(); }}>
      {draft && <form className={"branch-form " + styles.form} onSubmit={save}>
        <div className={styles.dialogHeading}><div><h2>{draft.id ? "تعديل التجمع" : "إضافة تجمع جديد"}</h2><p>حدد بيانات التجمع والمطاعم المشاركة.</p></div><button className="icon-button" type="button" onClick={closeEditor} disabled={locked} aria-label="إغلاق"><X size={22}/></button></div>
        <div className={styles.fields}><label><span>اسم التجمع</span><input required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label><label><span>اسم النطاق الفرعي (إنجليزي)</span><input required maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*" disabled={Boolean(draft.id)} value={draft.slug} onChange={e => setDraft({ ...draft, slug: e.target.value.toLowerCase() })}/><small className={styles.url} dir="ltr">{draft.slug || "foodcourt"}.{rootDomain()}</small></label></div>
        <div className={styles.fields}>{(["logoUrl", "heroImageUrl"] as const).map(field => <div key={field} className={styles.imageField}><strong>{field === "logoUrl" ? "شعار التجمع" : "صورة الغلاف"}</strong>{draft[field] ? <img className={field === "logoUrl" ? styles.logoPreview : styles.coverPreview} src={draft[field]} alt="معاينة الصورة"/> : <div className={styles.imagePlaceholder}><ImagePlus size={26}/><span>لم يتم اختيار صورة</span></div>}<label className={styles.upload}><ImagePlus size={18}/>{uploading === field ? "جاري رفع الصورة..." : draft[field] ? "تغيير الصورة" : "رفع صورة"}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={locked} onChange={e => void uploadImage(e, field)}/></label>{draft[field] && <button className="secondary-action" type="button" disabled={locked} onClick={() => setDraft({ ...draft, [field]: "" })}><X size={15}/> إزالة</button>}</div>)}</div>
        <small>JPG، PNG، WEBP، AVIF — حتى 10 MB. تُرفع الصور إلى Cloudinary.</small>
        <label><span>البحث عن مطعم أو فرع</span><input value={search} onChange={e => setSearch(e.target.value)} placeholder="اسم المطعم أو الفرع"/></label>
        <fieldset className={styles.members}><legend>الفروع المشاركة ({draft.branchIds.length})</legend>{branches.filter(b => (b.restaurant.name + " " + b.name).toLowerCase().includes(search.toLowerCase())).map(b => <label key={b.id} className={styles.check}><input type="checkbox" checked={draft.branchIds.includes(b.id)} onChange={e => toggleBranch(b.id, e.target.checked)}/><span>{b.restaurant.name} — {b.name}</span></label>)}</fieldset>
        {draft.branchIds.length > 0 && <div><strong>ترتيب ظهور المطاعم والفروع</strong><div className={styles.order}>{draft.branchIds.map((id,i) => {const b = branches.find(x => x.id === id); return <div className={styles.orderRow} key={id}><span>{i + 1}. {b ? b.restaurant.name + " — " + b.name : "فرع غير متاح"}</span><button type="button" className="icon-button" disabled={i === 0} onClick={() => move(id,-1)} aria-label="نقل لأعلى"><ArrowUp size={17}/></button><button type="button" className="icon-button" disabled={i === draft.branchIds.length - 1} onClick={() => move(id,1)} aria-label="نقل لأسفل"><ArrowDown size={17}/></button><button type="button" className="icon-button" onClick={() => toggleBranch(id,false)} aria-label="إزالة"><X size={17}/></button></div>;})}</div></div>}
        <label className={styles.check}><input type="checkbox" checked={draft.isActive} onChange={e => setDraft({ ...draft, isActive: e.target.checked })}/><span>التجمع مفعّل</span></label>
        {message && <p role="status" className="form-message">{message}</p>}
        <div className={styles.dialogActions}><button type="submit" className="primary-action" disabled={locked || !draft.branchIds.length}>{busy ? <Loader2 className="spin" size={18}/> : null} حفظ التجمع</button><button type="button" className="secondary-action" disabled={locked} onClick={closeEditor}>إلغاء</button></div>
      </form>}
    </dialog>
    <dialog ref={qrDialog} className={styles.qrDialog} onCancel={e => {e.preventDefault(); closeQr();}} onClick={e => {if(e.target === e.currentTarget) closeQr();}}>
      {qr && <div className={"branch-form " + styles.qrBody}>
        <div className={styles.dialogHeading}><div><h2>رمز QR للتجمع</h2><p>{qr.item.name}</p></div><button type="button" className="icon-button" onClick={closeQr} aria-label="إغلاق"><X size={22}/></button></div>
        {qr.data ? <><img className={styles.qrImage} src={"data:image/svg+xml;charset=utf-8," + encodeURIComponent(qr.data.svg)} alt={"QR " + qr.item.name}/><a className={styles.url} dir="ltr" href={qr.data.url} target="_blank" rel="noreferrer">{qr.data.url}</a><div className={styles.dialogActions}><button className="primary-action" type="button" onClick={() => qr.data && saveQr(qr.item, qr.data)}><Download size={18}/> تنزيل QR</button><button className="secondary-action" type="button" onClick={() => void copyQr()}><Copy size={18}/>{copied ? "تم النسخ" : "نسخ الرابط"}</button></div></> : qr.error ? <p className="form-message">{qr.error}</p> : <p className={styles.empty}><Loader2 size={24} className="spin"/> جاري تحميل الرمز...</p>}
      </div>}
    </dialog>
  </div>;
}
