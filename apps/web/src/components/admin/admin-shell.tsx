"use client";

import "./product-editing.css";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BadgeDollarSign,
  BarChart3,
  Globe2,
  Home,
  Image,
  LayoutDashboard,
  LogOut,
  MapPinned,
  MessageSquare,
  Package,
  Palette,
  PanelsTopLeft,
  QrCode,
  ReceiptText,
  Settings,
  ShoppingBag,
  Store,
  Tags,
  Utensils
} from "lucide-react";
import { RestaurantContextSync } from "@/components/dashboard/restaurant-context-sync";
import { DashboardRestaurantSwitcher } from "@/components/dashboard/dashboard-restaurant-switcher";
import { endBrowserSession, getBrowserSession, goToLogin, resolveStoredRestaurant, SESSION_KEY, tokenExpiry } from "@/lib/session";

import { API_URL } from "@/lib/client-api";

const adminBaseNavItems = [
  { href: "/admin", label: "الرئيسية", icon: LayoutDashboard },
  { href: "/admin/restaurants", label: "المطاعم", icon: Store },
  { href: "/admin/collections", label: "تجميعات المطاعم", icon: Store },
  { href: "/admin/subscriptions", label: "الباقات", icon: BadgeDollarSign }
];

const restaurantOwnerNavItems = [
  { href: "/dashboard", label: "الصفحة الرئيسية", icon: Home },
  { href: "/dashboard/products", label: "المنيو", icon: ShoppingBag },
  { href: "/dashboard/categories", label: "الأقسام", icon: Tags },
  { href: "/dashboard/banners", label: "البنرات", icon: Image },
  { href: "/dashboard/feedback", label: "التقييمات والشكاوي", icon: MessageSquare },
  { href: "/dashboard/settings", label: "الإعدادات", icon: Settings }
];

const restaurantAdminNavItems = [
  { href: "/dashboard", label: "داشبورد المطعم", icon: Home },
  { href: "/dashboard/products", label: "المنيو", icon: Package },
  { href: "/dashboard/categories", label: "الأقسام", icon: Tags },
  { href: "/dashboard/orders", label: "الطلبات", icon: ReceiptText },
  { href: "/dashboard/analytics", label: "التحليلات", icon: BarChart3 },
  { href: "/dashboard/banners", label: "البنرات", icon: Image },
  { href: "/dashboard/builder", label: "منشئ الواجهة", icon: PanelsTopLeft },
  { href: "/dashboard/media", label: "مكتبة", icon: Image },
  { href: "/dashboard/theme", label: "الثيمات", icon: Palette },
  { href: "/dashboard/branches", label: "الفروع", icon: MapPinned },
  { href: "/dashboard/qr", label: "رموز QR", icon: QrCode },
  { href: "/dashboard/domains", label: "الدومينات", icon: Globe2 },
  { href: "/dashboard/feedback", label: "التقييمات والشكاوي", icon: MessageSquare },
  { href: "/dashboard/settings", label: "الإعدادات", icon: Settings }
];

const adminNavItems = [...adminBaseNavItems, ...restaurantAdminNavItems];

export function AdminShell({
  active,
  children
}: {
  active: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [authChecked, setAuthChecked] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [canViewFeedback, setCanViewFeedback] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState(false);

  async function logout() {
    if (logoutBusy) return;
    const token = getBrowserSession()?.accessToken;
    setLogoutBusy(true);
    setLogoutError(false);
    try {
      if (token) {
        const response = await fetch(`${API_URL}/auth/logout`, {
          method: "POST", cache: "no-store", headers: { Authorization: `Bearer ${token}` }
        });
        if (!response.ok && response.status !== 401) throw new Error();
      }
      const current = getBrowserSession();
      if (current && current.accessToken !== token) {
        setLogoutBusy(false);
        return;
      }
      endBrowserSession("logout");
      setAuthChecked(false);
      goToLogin();
    } catch {
      setLogoutError(true);
      setLogoutBusy(false);
    }
  }

  const isDashboard = active.startsWith("/dashboard");
  const ownerNavItems = restaurantOwnerNavItems.filter((item) => item.href !== "/dashboard/categories" && (item.href !== "/dashboard/feedback" || canViewFeedback));
  const navItems = active.startsWith("/admin")
    ? adminNavItems
    : isSuperAdmin
      ? adminNavItems
      : ownerNavItems;

  useEffect(() => {
    let timer: number | undefined;
    function checkSession() {
      window.clearTimeout(timer);
      const session = getBrowserSession();
      if (!session) {
        setAuthChecked(false);
        goToLogin();
        return;
      }
      if (pathname.startsWith("/admin") && session.user.role !== "SUPER_ADMIN") {
        setAuthChecked(false);
        router.replace("/dashboard");
        return;
      }
      setIsSuperAdmin(session.user.role === "SUPER_ADMIN");
      const restaurantId = resolveStoredRestaurant(session)?.id;
      setCanViewFeedback(session.user.role === "SUPER_ADMIN" || session.memberships.some(m => m.restaurant.id === restaurantId && m.role === "OWNER"));
      setAuthChecked(true);
      const expiry = tokenExpiry(session.accessToken);
      if (expiry !== undefined) timer = window.setTimeout(checkSession, Math.min(2147483647, Math.max(1, expiry - Date.now())));
    }
    function onStorage(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === SESSION_KEY || event.key === null)) checkSession();
    }
    checkSession();
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", checkSession);
    document.addEventListener("visibilitychange", checkSession);
    window.addEventListener("focus", checkSession);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", checkSession);
      document.removeEventListener("visibilitychange", checkSession);
      window.removeEventListener("focus", checkSession);
    };
  }, [pathname, router, searchParams]);

  if (!authChecked) {
    return null;
  }

  return (
    <div className="admin-shell restaurant-admin-shell">
      <aside className="admin-sidebar" aria-label="لوحة تحكم المطعم">
        <div className="admin-brand">
          <Utensils size={42} strokeWidth={1.8} />
        </div>
        <nav>
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.href;

            return (
              <Link key={item.href} href={item.href} className={isActive ? "side-link active" : "side-link"}>
                <Icon size={21} strokeWidth={1.9} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <button type="button" className="dashboard-signout" disabled={logoutBusy} onClick={logout}>
          <LogOut size={18} aria-hidden="true" /> تسجيل الخروج
        </button>
        {logoutError && <p role="alert">تعذّر إنهاء الجلسة. تحقق من الاتصال وأعد المحاولة.</p>}
      </aside>
      <main className="admin-main restaurant-admin-main">
        <RestaurantContextSync />
        {isDashboard && <div className="merchant-switcher"><DashboardRestaurantSwitcher /></div>}
        {children}
      </main>
    </div>
  );
}
