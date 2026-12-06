export type BrowserSession = {
  accessToken: string;
  user: {
    id: string;
    email: string;
    name?: string | null;
    role: "SUPER_ADMIN" | "USER";
  };
  memberships: Array<{
    role: string;
    restaurant: {
      id: string;
      name: string;
      slug: string;
    };
  }>;
};

export type StoredRestaurant = { slug?: string; id?: string; name?: string };

export const SESSION_KEY = "menu-builder-session";
const RESTAURANT_KEY = "menu-builder-restaurant";
const MODE_KEY = "menu-builder-session-mode";

type EndReason = "expired" | "changed" | "logout";

export function tokenExpiry(token: string): number | undefined {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return Number.isSafeInteger(payload.exp) ? payload.exp * 1000 : undefined;
  } catch {
    // The API is authoritative for opaque, malformed or revoked credentials.
    return undefined;
  }
}

function clearTab(reason: EndReason) {
  sessionStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(RESTAURANT_KEY);
  sessionStorage.setItem(MODE_KEY, reason);
}

function clearRemembered() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(RESTAURANT_KEY);
}

export function endBrowserSession(reason: EndReason) {
  const raw = sessionStorage.getItem(SESSION_KEY);
  if (sessionStorage.getItem(MODE_KEY) === "remembered" && raw && raw === localStorage.getItem(SESSION_KEY)) clearRemembered();
  clearTab(reason);
}

export function goToLogin() {
  const reason = sessionStorage.getItem(MODE_KEY);
  const suffix = reason === "expired" || reason === "changed" ? "?reason=" + reason : "";
  window.location.replace("/login" + suffix);
}

export function saveBrowserSession(session: BrowserSession, remember: boolean) {
  const raw = JSON.stringify(session);
  sessionStorage.removeItem(RESTAURANT_KEY);
  sessionStorage.setItem(SESSION_KEY, raw);
  sessionStorage.setItem(MODE_KEY, remember ? "remembered" : "tab");
  if (remember) {
    localStorage.removeItem(RESTAURANT_KEY);
    localStorage.setItem(SESSION_KEY, raw);
  }
  const first = session.memberships[0]?.restaurant;
  if (first) setStoredRestaurant(first);
}

export function getBrowserSession(): BrowserSession | null {
  if (typeof window === "undefined") return null;
  const mode = sessionStorage.getItem(MODE_KEY);
  if (mode === "expired" || mode === "logout" || mode === "changed") return null;
  let raw = sessionStorage.getItem(SESSION_KEY);
  if (mode !== "tab") {
    const remembered = localStorage.getItem(SESSION_KEY);
    if (raw && raw !== remembered) {
      clearTab(remembered ? "changed" : "logout");
      return null;
    }
    if (!raw && remembered) {
      raw = remembered;
      sessionStorage.setItem(SESSION_KEY, raw);
      sessionStorage.setItem(MODE_KEY, "remembered");
      const legacyRestaurant = localStorage.getItem(RESTAURANT_KEY);
      if (legacyRestaurant) sessionStorage.setItem(RESTAURANT_KEY, legacyRestaurant);
    }
  }
  if (!raw) return null;
  try {
    const session = JSON.parse(raw) as BrowserSession;
    if (typeof session.accessToken === "string" && session.accessToken && session.user?.id &&
        Array.isArray(session.memberships) && (tokenExpiry(session.accessToken) ?? Infinity) > Date.now()) {
      return session;
    }
  } catch { /* Discard an unreadable stored session. */ }
  endBrowserSession("expired");
  return null;
}

export async function dashboardFetch(url: string, init: RequestInit = {}) {
  if (typeof window === "undefined") return fetch(url, init);
  const token = getBrowserSession()?.accessToken;
  const authorization = new Headers(init.headers).get("authorization");
  if (!token || authorization !== "Bearer " + token) {
    if (!token) goToLogin();
    throw new Error("جلسة الطلب غير صالحة");
  }
  const response = await fetch(url, init);
  const current = getBrowserSession();
  if (!current || current.accessToken !== token) {
    if (!current) goToLogin();
    throw new Error("تغيّرت جلسة الطلب");
  }
  if (response.status === 401) {
    endBrowserSession("expired");
    goToLogin();
    throw new Error("انتهت جلسة تسجيل الدخول");
  }
  return response;
}

export function authHeaders(): Record<string, string> {
  const session = getBrowserSession();
  const parsedRestaurant = resolveStoredRestaurant(session);

  return {
    ...(session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {}),
    ...(parsedRestaurant?.id ? { "x-restaurant-id": parsedRestaurant.id } : {})
  };
}

export function adminAuthHeaders(): Record<string, string> {
  const session = getBrowserSession();

  return {
    ...(session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {})
  };
}

export function getStoredRestaurant(): StoredRestaurant | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = window.sessionStorage.getItem(RESTAURANT_KEY);
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw) as StoredRestaurant;
  } catch {
    window.sessionStorage.removeItem(RESTAURANT_KEY);
    return null;
  }
}

export function canUseRestaurant(restaurant: StoredRestaurant | null | undefined, session = getBrowserSession()) {
  if (!restaurant?.id && !restaurant?.slug) {
    return false;
  }

  if (!session) return false;
  if (session.user.role === "SUPER_ADMIN") {
    return true;
  }

  return session.memberships.some((membership) => {
    const membershipRestaurant = membership.restaurant;
    return (
      (!restaurant.id || membershipRestaurant.id === restaurant.id) &&
      (!restaurant.slug || membershipRestaurant.slug === restaurant.slug)
    );
  });
}

export function resolveStoredRestaurant(session = getBrowserSession()): StoredRestaurant | null {
  if (!session) return null;
  const stored = getStoredRestaurant();

  if (canUseRestaurant(stored, session)) {
    return stored;
  }

  const fallback = session?.memberships[0]?.restaurant ?? null;
  if (fallback) {
    setStoredRestaurant(fallback);
  } else if (stored && typeof window !== "undefined" && session?.user.role !== "SUPER_ADMIN") {
    window.sessionStorage.removeItem(RESTAURANT_KEY);
  }

  return fallback;
}

export function setStoredRestaurant(restaurant: { id: string; slug: string; name?: string }) {
  if (typeof window === "undefined") {
    return false;
  }

  if (!getBrowserSession() || !canUseRestaurant(restaurant)) {
    return false;
  }

  const raw = JSON.stringify(restaurant);
  window.sessionStorage.setItem(RESTAURANT_KEY, raw);
  if (sessionStorage.getItem(MODE_KEY) === "remembered") localStorage.setItem(RESTAURANT_KEY, raw);
  return true;
}

export function canReorderCatalog(session = getBrowserSession()) {
  if (!session) return false;
  const restaurant = resolveStoredRestaurant(session);
  return session.user.role === "SUPER_ADMIN" || session.memberships.some(
    membership => membership.restaurant.id === restaurant?.id && membership.role === "OWNER"
  );
}
