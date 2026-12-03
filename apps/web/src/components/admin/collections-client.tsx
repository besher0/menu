"use client";
import { FormEvent, useEffect, useState } from "react";
import { apiFetch } from "@/lib/client-api";
import { preferredCollectionUrl, rootDomain } from "@/lib/public-routes";
import { getBrowserSession } from "@/lib/session";

type Branch = { id: string; name: string; restaurant: { name: string; slug: string } };
type Collection = { id: string; name: string; slug: string; isActive: boolean; logoUrl?: string | null; heroImageUrl?: string | null; members: Array<{ branch: Branch }> };
type Draft = { id?: string; name: string; slug: string; logoUrl: string; heroImageUrl: string; isActive: boolean; branchIds: string[] };
const empty = (): Draft => ({ name: "", slug: "", logoUrl: "", heroImageUrl: "", isActive: true, branchIds: [] });

export function CollectionsClient() {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  async function load() {
    setBusy(true);
    try {
      if (getBrowserSession()?.user.role !== "SUPER_ADMIN") throw new Error("هذه الصفحة مخصصة لمدير النظام.");
      const [items, options] = await Promise.all([apiFetch<Collection[]>("/admin/collections"), apiFetch<Branch[]>("/admin/collections/branches")]);
      setCollections(items); setBranches(options);
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تحميل التجمعات"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true); setMessage("");
    try {
      await apiFetch("/admin/collections" + (draft.id ? "/" + draft.id : ""), {
        method: draft.id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: draft.name, slug: draft.slug, logoUrl: draft.logoUrl, heroImageUrl: draft.heroImageUrl, isActive: draft.isActive, branchIds: draft.branchIds })
      });
      setDraft(null); await load(); setMessage("تم حفظ التجمع.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر الحفظ"); }
    finally { setBusy(false); }
  }
  async function downloadQr(item: Collection) {
    try {
      const result = await apiFetch<{ url: string; svg: string }>("/admin/collections/" + item.id + "/qr");
      const url = URL.createObjectURL(new Blob([result.svg], { type: "image/svg+xml" }));
      const link = document.createElement("a"); link.href = url; link.download = item.slug + "-qr.svg"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setMessage(error instanceof Error ? error.message : "تعذر تنزيل الرمز"); }
  }
  function move(id: string, direction: number) {
    if (!draft) return;
    const ids = [...draft.branchIds], index = ids.indexOf(id), next = index + direction;
    if (index < 0 || next < 0 || next >= ids.length) return;
    [ids[index], ids[next]] = [ids[next], ids[index]];
    setDraft({ ...draft, branchIds: ids });
  }
  return <section dir="rtl" style={{ padding: 24 }}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
      <h1>تجمعات المطاعم</h1>
      <button className="primary-action" type="button" disabled={busy} onClick={() => { setDraft(empty()); setSearch(""); }}>إضافة تجمع</button>
    </div>
    {message && <p role="status">{message}</p>}
    {draft && <form className="product-form-card" onSubmit={save} style={{ marginBlock: 20 }}>
      <h2 className="full">{draft.id ? "تعديل التجمع" : "تجمع جديد"}</h2>
      <label><span>الاسم</span><input required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
      <label><span>اسم النطاق الفرعي (إنجليزي)</span><input required maxLength={63} pattern="[a-z0-9]+(-[a-z0-9]+)*" disabled={Boolean(draft.id)} value={draft.slug} onChange={e => setDraft({ ...draft, slug: e.target.value.toLowerCase() })} /><small dir="ltr">{draft.slug || "foodcourt"}.{rootDomain()}</small></label>
      <label><span>رابط اللوغو</span><input type="url" value={draft.logoUrl} onChange={e => setDraft({ ...draft, logoUrl: e.target.value })} /></label>
      <label><span>رابط الغلاف</span><input type="url" value={draft.heroImageUrl} onChange={e => setDraft({ ...draft, heroImageUrl: e.target.value })} /></label>
      <label className="full"><span>البحث عن مطعم أو فرع</span><input value={search} onChange={e => setSearch(e.target.value)} /></label>
      <fieldset className="full" style={{ maxHeight: 300, overflow: "auto" }}>
        <legend>الفروع المشاركة</legend>
        {branches.filter(b => (b.restaurant.name + " " + b.name).toLowerCase().includes(search.toLowerCase())).map(b => <label key={b.id} style={{ display: "flex", gap: 8, alignItems: "center", margin: 8 }}><input type="checkbox" style={{ width: "auto" }} checked={draft.branchIds.includes(b.id)} onChange={e => setDraft({ ...draft, branchIds: e.target.checked ? [...draft.branchIds, b.id] : draft.branchIds.filter(id => id !== b.id) })} />{b.restaurant.name} — {b.name}</label>)}
      </fieldset>
      <div className="full">
        <h3>ترتيب ظهور المطاعم والفروع</h3>
        {draft.branchIds.map((id, i) => { const b = branches.find(x => x.id === id); return <div key={id} style={{ display: "flex", alignItems: "center", gap: 8, marginBlock: 6 }}><span style={{ flex: 1 }}>{b ? b.restaurant.name + " — " + b.name : "فرع غير متاح"}</span><button type="button" disabled={i === 0} onClick={() => move(id, -1)} aria-label="نقل لأعلى">↑</button><button type="button" disabled={i === draft.branchIds.length - 1} onClick={() => move(id, 1)} aria-label="نقل لأسفل">↓</button><button type="button" onClick={() => setDraft({ ...draft, branchIds: draft.branchIds.filter(x => x !== id) })}>إزالة</button></div>; })}
      </div>
      <label className="full" style={{ display: "flex", gap: 8, alignItems: "center" }}><input type="checkbox" style={{ width: "auto" }} checked={draft.isActive} onChange={e => setDraft({ ...draft, isActive: e.target.checked })} />التجمع مفعّل</label>
      <div className="full" style={{ display: "flex", gap: 10 }}><button className="primary-action" disabled={busy || !draft.branchIds.length} type="submit">حفظ</button><button type="button" disabled={busy} onClick={() => setDraft(null)}>إلغاء</button></div>
    </form>}
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16, marginTop: 16 }}>
      {collections.map(item => <article className="product-form-card" key={item.id}>
        <h2 className="full">{item.name}</h2><p className="full">{item.isActive ? "مفعّل" : "متوقف"} · {item.members.length} فرع</p>
        <a className="full" href={preferredCollectionUrl(item.slug)} target="_blank" rel="noreferrer" dir="ltr">{preferredCollectionUrl(item.slug)}</a>
        <div className="full" style={{ display: "flex", gap: 10 }}><button className="primary-action" type="button" onClick={() => void downloadQr(item)}>تنزيل QR</button>
        <button type="button" onClick={() => { setSearch(""); setDraft({ id: item.id, name: item.name, slug: item.slug, logoUrl: item.logoUrl ?? "", heroImageUrl: item.heroImageUrl ?? "", isActive: item.isActive, branchIds: item.members.map(m => m.branch.id) }); }}>تعديل</button></div>
      </article>)}
    </div>
    {!busy && !collections.length && <p>لا توجد تجمعات مطاعم بعد.</p>}
  </section>;
}
