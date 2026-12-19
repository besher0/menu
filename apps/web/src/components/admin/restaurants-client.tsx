"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Plus, Power, PowerOff, RotateCcw, Store, Trash2 } from "lucide-react";
import { BUSINESS_TYPES, BUSINESS_TYPE_LABELS, type BusinessType } from "@menu/shared";
import { apiFetch } from "@/lib/client-api";
import { preferredRestaurantUrl } from "@/lib/public-routes";
import { SkeletonTable } from "@/components/ui/skeleton";
import { StatCard } from "./stat-card";

type Restaurant = {
  id: string;
  name: string;
  slug: string;
  city?: string | null;
  type?: string | null;
  businessType?: BusinessType | null;
  isActive: boolean;
  logoUrl?: string | null;
  createdAt: string;
  plan?: string | null;
  planKey?: string | null;
  counts?: {
    branches: number;
    products: number;
    orders: number;
  };
};

type Plan = {
  key: string;
  name: string;
};

export function RestaurantsClient() {
  const [typeFilter, setTypeFilter] = useState<BusinessType | "ALL" | "UNCLASSIFIED">("ALL");
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [typeCandidate, setTypeCandidate] = useState<{ restaurant: Restaurant; businessType: BusinessType; reapply?: boolean } | null>(null);
  const [savingType, setSavingType] = useState(false);
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);
  const [savingStatusId, setSavingStatusId] = useState<string | null>(null);
  const [deletingRestaurantId, setDeletingRestaurantId] = useState<string | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<Restaurant | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let mounted = true;

    async function loadRestaurants() {
      setStatus("loading");
      setMessage("");

      try {
        const [restaurantsData, plansData] = await Promise.all([
          apiFetch<Restaurant[]>("/admin/restaurants"),
          apiFetch<Plan[]>("/admin/subscriptions").catch(() => [])
        ]);

        if (mounted) {
          setRestaurants(restaurantsData);
          setPlans(plansData);
          setStatus("ready");
        }
      } catch (error) {
        if (mounted) {
          setStatus("error");
          setMessage(error instanceof Error ? error.message : "تعذر تحميل المطاعم.");
        }
      }
    }

    void loadRestaurants();

    return () => {
      mounted = false;
    };
  }, []);


  const stats = useMemo(() => {
    const active = restaurants.filter((restaurant) => restaurant.isActive).length;
    const inactive = restaurants.length - active;
    const products = restaurants.reduce((total, restaurant) => total + (restaurant.counts?.products ?? 0), 0);

    return { active, inactive, products };
  }, [restaurants]);


  const filteredRestaurants = typeFilter === "ALL" ? restaurants : restaurants.filter(restaurant => typeFilter === "UNCLASSIFIED" ? !restaurant.businessType : restaurant.businessType === typeFilter);

  function dashboardHref(restaurant: Restaurant) {
    const params = new URLSearchParams({
      restaurantId: restaurant.id,
      restaurantSlug: restaurant.slug,
      restaurantName: restaurant.name
    });

    return `/dashboard?${params.toString()}`;
  }

  async function updateBusinessType() {
    if (!typeCandidate) return;
    const { restaurant, businessType, reapply } = typeCandidate;
    setSavingType(true);
    setMessage("");
    try {
      const updated = await apiFetch<{ id: string; businessType: BusinessType; type: string }>(`/admin/restaurants/${restaurant.id}/business-type`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ businessType, reapply: Boolean(reapply) })
      });
      setRestaurants(current => current.map(item => item.id === updated.id ? { ...item, businessType: updated.businessType, type: updated.type } : item));
      setTypeCandidate(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تغيير نوع المنشأة.");
      setTypeCandidate(null);
    } finally { setSavingType(false); }
  }

  async function updatePlan(restaurant: Restaurant, planKey: string) {
    const plan = plans.find((item) => item.key === planKey);
    setSavingPlanId(restaurant.id);
    setMessage("");

    try {
      const updatedSubscription = await apiFetch<{ plan: string; planKey: string }>(`/admin/restaurants/${restaurant.id}/subscription`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planKey })
      });

      setRestaurants((current) =>
        current.map((item) =>
          item.id === restaurant.id
            ? { ...item, plan: updatedSubscription.plan ?? plan?.name ?? item.plan, planKey: updatedSubscription.planKey ?? planKey }
            : item
        )
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تغيير اشتراك المطعم.");
    } finally {
      setSavingPlanId(null);
    }
  }

  async function updateStatus(restaurant: Restaurant) {
    setSavingStatusId(restaurant.id);
    setMessage("");

    try {
      const updated = await apiFetch<{ id: string; isActive: boolean }>(`/admin/restaurants/${restaurant.id}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !restaurant.isActive })
      });

      setRestaurants((current) =>
        current.map((item) => (item.id === restaurant.id ? { ...item, isActive: updated.isActive } : item))
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر تغيير حالة المطعم.");
    } finally {
      setSavingStatusId(null);
    }
  }

  async function deleteRestaurant() {
    if (!deleteCandidate) return;
    setDeletingRestaurantId(deleteCandidate.id);
    setMessage("");

    try {
      await apiFetch<{ deleted: boolean }>(`/admin/restaurants/${deleteCandidate.id}`, { method: "DELETE" });
      setRestaurants((current) => current.filter((restaurant) => restaurant.id !== deleteCandidate.id));
      setDeleteCandidate(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "تعذر حذف المطعم.");
    } finally {
      setDeletingRestaurantId(null);
    }
  }

  function exportRestaurants() {
    downloadCsv("restaurants.csv", [
      ["Name", "Slug", "City", "Type", "Plan", "Status", "Branches", "Products", "Orders", "Public URL"],
      ...restaurants.map((restaurant) => [
        restaurant.name,
        restaurant.slug,
        restaurant.city ?? "",
        restaurant.type ?? "",
        restaurant.plan ?? "",
        restaurant.isActive ? "active" : "inactive",
        restaurant.counts?.branches ?? 0,
        restaurant.counts?.products ?? 0,
        restaurant.counts?.orders ?? 0,
        preferredRestaurantUrl(restaurant.slug)
      ])
    ]);
  }

  return (
    <>
      <div className="admin-grid four">
        <StatCard label="إجمالي المطاعم" value={String(restaurants.length)} note="مطاعم محفوظة" icon={Store} />
        <StatCard label="المطاعم الفعالة" value={String(stats.active)} note="تعمل الآن" icon={Store} />
        <StatCard label="المطاعم الموقوفة" value={String(stats.inactive)} note="غير مفعلة" icon={Store} />
        <StatCard label="إجمالي المنتجات" value={String(stats.products)} note="ضمن كل المطاعم" icon={Store} />
      </div>

      <div className="toolbar-row">
        <select className="table-select" aria-label="نوع المنشأة" value={typeFilter} onChange={event => setTypeFilter(event.target.value as BusinessType | "ALL" | "UNCLASSIFIED")}>
          <option value="ALL">كل المنشآت</option>
          <option value="UNCLASSIFIED">غير مصنفة</option>
          {BUSINESS_TYPES.map(type => <option key={type} value={type}>{BUSINESS_TYPE_LABELS[type]}</option>)}
        </select>
        <Link className="primary-action" href="/admin/restaurants/new">
          <Plus size={22} />
          إضافة مطعم
        </Link>
        <button className="secondary-action" type="button" onClick={exportRestaurants}>
          <Download size={22} />
          Export
        </button>
      </div>

      <section className="data-card full">
        {status === "loading" ? (
          <SkeletonTable rows={7} columns={6} />
        ) : null}

        {status === "error" ? <EmptyState title="تعذر تحميل المطاعم" text={message} /> : null}
        {status === "ready" && message ? <p className="form-message">{message}</p> : null}

        {status === "ready" && filteredRestaurants.length === 0 ? (
          <EmptyState title="لا توجد مطاعم" text="ابدأ بإضافة مطعم جديد، وبعدها ستظهر قائمة المطاعم هنا." />
        ) : null}

        {status === "ready" && filteredRestaurants.length > 0 ? (
          <table className="admin-table">
            <thead>
              <tr>
                <th>المنشأة</th>
                <th>النوع</th>
                <th>المدينة</th>
                <th>الباقة</th>
                <th>المنتجات</th>
                <th>الحالة</th>
                <th>الرابط</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredRestaurants.map((restaurant) => (
                <tr key={restaurant.id}>
                  <td>
                    <span className="table-avatar" />
                    <strong>{restaurant.name}</strong>
                  </td>
                  <td>
                    <select className="table-select" aria-label={`نوع ${restaurant.name}`} title={restaurant.type ?? undefined}
                      value={restaurant.businessType ?? ""} disabled={savingType}
                      onChange={event => {
                        const businessType = event.target.value as BusinessType;
                        if (BUSINESS_TYPES.includes(businessType) && businessType !== restaurant.businessType) setTypeCandidate({ restaurant, businessType });
                      }}>
                      {!restaurant.businessType && <option value="" disabled>غير مصنف</option>}
                      {BUSINESS_TYPES.map(type => <option key={type} value={type}>{BUSINESS_TYPE_LABELS[type]}</option>)}
                    </select>
                    {restaurant.businessType ? <button className="table-icon-action" type="button" disabled={savingType}
                      aria-label={`إعادة تطبيق قالب ${restaurant.name}`} title="إعادة تطبيق قالب النوع"
                      onClick={() => setTypeCandidate({ restaurant, businessType: restaurant.businessType!, reapply: true })}>
                      <RotateCcw size={15} />
                    </button> : null}
                  </td>
                  <td>{restaurant.city ?? "-"}</td>
                  <td>
                    <select
                      className="table-select"
                      value={restaurant.planKey ?? ""}
                      disabled={savingPlanId === restaurant.id || plans.length === 0}
                      onChange={(event) => void updatePlan(restaurant, event.target.value)}
                    >
                      <option value="">{restaurant.plan ?? "-"}</option>
                      {plans.map((plan) => (
                        <option key={plan.key} value={plan.key}>
                          {plan.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>{restaurant.counts?.products ?? 0}</td>
                  <td>
                    <span className={restaurant.isActive ? "status-pill on" : "status-pill off"}>
                      {restaurant.isActive ? "فعال" : "موقوف"}
                    </span>
                  </td>
                  <td>
                    <div className="table-actions-inline">
                      <Link
                        className="table-link"
                        href={dashboardHref(restaurant)}
                      >
                        <Store size={16} />
                        داشبورد المطعم
                      </Link>
                      {restaurant.isActive ? (
                        <Link className="table-link" href={preferredRestaurantUrl(restaurant.slug)}>
                          <ExternalLink size={16} />
                          Open
                        </Link>
                      ) : (
                        <span className="table-link disabled-link">
                          <ExternalLink size={16} />
                          Inactive
                        </span>
                      )}
                    </div>
                  </td>
                  <td>
                    <div className="table-actions-inline">
                      <button
                        className="table-icon-action"
                        disabled={savingStatusId === restaurant.id}
                        type="button"
                        onClick={() => void updateStatus(restaurant)}
                      >
                        {restaurant.isActive ? <PowerOff size={16} /> : <Power size={16} />}
                        {restaurant.isActive ? "إيقاف" : "تفعيل"}
                      </button>
                      <button
                        className="table-icon-action danger"
                        disabled={deletingRestaurantId === restaurant.id}
                        type="button"
                        onClick={() => setDeleteCandidate(restaurant)}
                      >
                        <Trash2 size={16} />
                        حذف
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>
      {typeCandidate ? (
        <ConfirmDialog busy={savingType} destructive={false} title={typeCandidate.reapply ? "إعادة تطبيق قالب النوع" : "تغيير نوع المنشأة"} confirmLabel={typeCandidate.reapply ? "تطبيق القالب" : "حفظ النوع"}
          message={`${typeCandidate.reapply ? "إعادة تطبيق" : "تغيير"} قالب "${typeCandidate.restaurant.name}" إلى ${BUSINESS_TYPE_LABELS[typeCandidate.businessType]} يعيد خيارات عرض الأقسام وبطاقات المنتجات إلى القالب المختار مع الاحتفاظ بالمنتجات والبيانات والألوان والخطوط والبنرات.`}
          onCancel={() => setTypeCandidate(null)} onConfirm={updateBusinessType} />
      ) : null}
      {deleteCandidate ? (
        <ConfirmDialog
          busy={deletingRestaurantId === deleteCandidate.id}
          confirmLabel="حذف المطعم نهائياً"
          message={`سيتم حذف المطعم "${deleteCandidate.name}" وسجلاته المرتبطة من قاعدة البيانات بعد التأكيد. لا يتم حذف ملفات الصور من التخزين، ولا يتم تنفيذ الحذف قبل الضغط على زر التأكيد.`}
          title="تأكيد حذف المطعم"
          onCancel={() => setDeleteCandidate(null)}
          onConfirm={deleteRestaurant}
        />
      ) : null}
    </>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="empty-state">
      <b>{title}</b>
      <p>{text}</p>
    </div>
  );
}

function ConfirmDialog({
  busy,
  destructive = true,
  cancelLabel = "إلغاء",
  confirmLabel = "تأكيد",
  message,
  title,
  onCancel,
  onConfirm
}: {
  busy?: boolean;
  destructive?: boolean;
  cancelLabel?: string;
  confirmLabel?: string;
  message: string;
  title: string;
  onCancel: () => void;
  onConfirm: () => Promise<void> | void;
}) {
  return (
    <div className="confirm-backdrop" role="presentation">
      <div aria-modal="true" className="confirm-dialog" role="dialog">
        <h2>{title}</h2>
        <p>{message}</p>
        <div className="confirm-actions">
          <button className="ghost-action" disabled={busy} type="button" onClick={onCancel}>{cancelLabel}</button>
          <button className={destructive ? "danger-action" : "primary-action"} disabled={busy} type="button" onClick={() => void onConfirm()}>
            {busy ? "جار التنفيذ..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function downloadCsv(filename: string, rows: Array<Array<string | number>>) {
  const escapeCell = (value: string | number) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = "\uFEFF" + rows.map((row) => row.map(escapeCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
