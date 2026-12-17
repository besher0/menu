import type { ProductConfigurationV1 } from "@menu/shared";
import { API_URL } from "@/lib/client-api";
import { dashboardFetch, authHeaders } from "@/lib/session";
import {
  ProductCandidate,
  ProductConfigurationApiError,
  ProductConfigurationEnvelope
} from "./types";

type ApiPayload<T> = {
  data?: T;
  message?: string | string[];
  error?: string;
  issues?: Array<{ code: string; path: string; message: string }>;
  details?: unknown;
};

function unwrap<T>(payload: ApiPayload<T> | T): T {
  return payload && typeof payload === "object" && "data" in payload && (payload as ApiPayload<T>).data !== undefined
    ? (payload as ApiPayload<T>).data as T
    : payload as T;
}

function messageFromPayload(payload: ApiPayload<unknown> | null, fallback: string) {
  if (Array.isArray(payload?.message)) return payload.message.join("، ");
  return payload?.message || fallback;
}

async function configurationFetch<T>(path: string, init: RequestInit = {}) {
  const response = await dashboardFetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      ...authHeaders(),
      ...init.headers
    },
    cache: "no-store"
  });
  const payload = await response.json().catch(() => null) as ApiPayload<T> | T | null;
  if (!response.ok) {
    const body = payload as ApiPayload<unknown> | null;
    throw new ProductConfigurationApiError(
      messageFromPayload(body, `تعذر تنفيذ الطلب (HTTP ${response.status}).`),
      response.status,
      typeof body?.error === "string" ? body.error : undefined,
      Array.isArray(body?.issues) ? body.issues : [],
      body?.details
    );
  }
  if (payload === null) throw new ProductConfigurationApiError("استجابة الخادم فارغة.", response.status);
  return unwrap(payload);
}

export function loadProductConfiguration(productId: string) {
  return configurationFetch<ProductConfigurationEnvelope>(`/dashboard/products/${productId}/configuration`);
}

export function saveProductConfiguration(
  productId: string,
  expectedVersion: number,
  configuration: ProductConfigurationV1
) {
  return configurationFetch<ProductConfigurationEnvelope>(`/dashboard/products/${productId}/configuration`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ expectedVersion, configuration })
  });
}

export async function searchRestaurantProducts(search = "", signal?: AbortSignal) {
  type Page = { data: ProductCandidate[]; meta: { page: number; pages: number; total: number; windowSignature: string } };
  const params = new URLSearchParams({ view: "page", consistency: "window", limit: "100", sort: "sortOrder" });
  if (search.trim()) params.set("search", search.trim());
  const rows = new Map<string, ProductCandidate>();
  let first: Page["meta"] | undefined;
  const changed = () => new Error("تغيرت القائمة أثناء التحميل. أعد المحاولة.");
  for (let page = 1; ; page++) {
    signal?.throwIfAborted();
    params.set("page", String(page));
    const result = await configurationFetch<Page>("/dashboard/products?" + params, { signal });
    signal?.throwIfAborted();
    first ??= result.meta;
    if (!Number.isSafeInteger(first.total) || first.total < 0 ||
        result.meta.page !== page || result.meta.total !== first.total ||
        result.meta.pages !== Math.max(1, Math.ceil(first.total / 100)) ||
        !first.windowSignature || result.meta.windowSignature !== first.windowSignature ||
        result.data.length !== Math.min(100, first.total - rows.size)) throw changed();
    for (const row of result.data) {
      if (rows.has(row.id)) throw changed();
      rows.set(row.id, row);
    }
    if (page === first.pages) return Array.from(rows.values());
  }
}
