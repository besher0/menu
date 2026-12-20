import {
  ABO_MALEK_THEME,
  themeToCssVariables,
  type ConfigurationSnapshotV2,
  type ConfigurationIssue,
  type LibraryIconTransform,
  type LibraryIconImageTransform,
  type PriceLine,
  type ProductConfigurationV2,
  type ProductSelectionV2,
  type BusinessType,
  type ThemeSettings
} from "@menu/shared";

export type PublicCategory = {
  id?: string;
  slug: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  libraryImageTransform?: LibraryIconImageTransform | null;
  imagePosition?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  color?: string | null;
  backgroundType?: "COLOR" | "IMAGE" | "TEXTURE" | "PATTERN" | "GRADIENT";
  backgroundValue?: string | null;
  backgroundOverlay?: string | null;
  backgroundCss?: string | null;
  visualScrollEnabled?: boolean;
  productsCount?: number;
  count?: number;
};

export type PublicIngredient = string | {
  name: string;
  displayName?: string;
  imageUrl?: string | null;
};

export type PublicMealDetail = {
  valueType?: "PRESENCE";
  label: string;
  displayName?: string;
  value: string;
  icon?: string | null;
  iconUrl?: string | null;
};

export type PublicProduct = {
  blocked?: boolean;
  pauseUntil?: string;
  forecastBlocked?: boolean;
  dependencyStatus?: string;
  id?: string;
  slug: string;
  name: string;
  description?: string | null;
  basePrice: number | null;
  basePriceExact?: string | null;
  price?: number | string | null;
  currency: string;
  imageUrl?: string | null;
  images?: Array<{ url: string; altText?: string | null; width?: number; height?: number }>;
  isFeatured?: boolean;
  isNew?: boolean;
  isPopular?: boolean;
  featured?: boolean;
  new?: boolean;
  popular?: boolean;
  moodKey?: string | null;
  moodKeys?: string[];
  ingredients?: PublicIngredient[];
  nutrition?: {
    details?: PublicMealDetail[];
    calories?: string;
    protein?: string;
    weight?: string;
    breadType?: string;
    spice?: string;
  } | null;
  category?: { slug: string; name: string } | null;
  categorySlug?: string;
  media?: {
    model3dUrl?: string | null;
    model3dFormat?: string | null;
    vrUrl?: string | null;
    vrType?: string | null;
    has3d?: boolean;
    hasVr?: boolean;
  };
  productConfiguration?: {
    mode: "NETWORK";
    configurationRevision: number;
    orderable: boolean;
    minimumPrice: string | null;
    priceDisplay: "EXACT" | "STARTING_AT" | "UNAVAILABLE";
    issueCodes: string[];
  };
};

export type PublicLinkedConfigurationSource = {
  productId: string;
  slug: string;
  name: string;
  currency: string;
  configurationRevision: number;
  mode: "NETWORK" | "LEGACY";
  available: boolean;
  orderable: boolean;
  configuration: ProductConfigurationV2;
};

export type PublicProductConfigurationResponse = {
  schemaVersion: 2;
  productId: string;
  productSlug: string;
  productName: string;
  currency: string;
  configurationRevision: number;
  configuration: ProductConfigurationV2;
  linkedProducts: PublicLinkedConfigurationSource[];
  orderable: boolean;
  minimumPrice: string | null;
  maximumRequiredPrice: string | null;
  priceDisplay: "EXACT" | "STARTING_AT" | "UNAVAILABLE";
  issues: ConfigurationIssue[];
  runtimeContext: {
    scope: "RESTAURANT";
    outletDifferentialApplied: false;
    serviceModeApplied: false;
    productScheduleApplied: false;
  };
};

export type PublicProductQuoteResponse = {
  schemaVersion: 2;
  productId: string;
  configurationRevision: number;
  selectionKey: string;
  canonicalSelection: ProductSelectionV2;
  currency: string;
  trustedTotal: string;
  baseIgnored: boolean;
  priceBreakdown: PriceLine[];
  snapshot: ConfigurationSnapshotV2;
  linkedSourceRevisions: { sourceProductId: string; mode: "NETWORK" | "LEGACY"; configurationRevision: number }[];
  configurationOrderable: true;
  runtimeContext: PublicProductConfigurationResponse["runtimeContext"];
};

export class PublicProductQuoteError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly code: string,
    readonly issues: ConfigurationIssue[] = [],
    readonly currentRevision?: number
  ) {
    super(message);
    this.name = "PublicProductQuoteError";
  }
}

export type PublicMenuData = {
  nextAvailabilityAt?: string;
  availabilityZone?: string;
  selectedBranchId?: string | null;
  networkWhatsappCheckoutEnabled?: boolean;
  restaurant: {
    slug: string;
    name: string;
    type?: string | null;
    businessType?: BusinessType | null;
    city?: string | null;
    country?: string | null;
    whatsappPhone?: string | null;
    instagramUrl?: string | null;
    facebookUrl?: string | null;
    tiktokUrl?: string | null;
    whatsappUrl?: string | null;
    feedbackMode?: "DASHBOARD" | "WHATSAPP";
    googleMapsUrl?: string | null;
    phone?: string | null;
    email?: string | null;
    description?: string | null;
    logoUrl?: string | null;
    heroImageUrl?: string | null;
    splashScreen?: {
      logoUrl?: string | null;
      backgroundType: "COLOR" | "IMAGE";
      backgroundColor?: string | null;
      backgroundImageUrl?: string | null;
      logoX: number;
      logoY: number;
    };
    currency?: string | null;
    showPrices?: boolean;
    deliveryFee?: string | null;
    productOpenMode?: "MODAL" | "PAGE";
    branches?: Array<{
      id: string;
      slug?: string;
      imageUrl?: string | null;
      name: string;
      address?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      city?: string | null;
      whatsappPhone?: string | null;
      openingHours?: Array<Record<string, unknown>> | Record<string, unknown> | null;
    }>;
  };
  categories: PublicCategory[];
  products: PublicProduct[];
  theme: ThemeSettings;
  menus?: Array<{
    slug?: string;
    pages?: Array<{
      isHome?: boolean;
      sections?: Array<{
        type: string;
        isActive?: boolean;
        settings?: {
          backgroundImageUrl?: string;
          title?: string;
          subtitle?: string;
          cardVariant?: string;
          categoryNavVariant?: string;
          showHomePage?: boolean;
          showLandingCategories?: boolean;
          showNestedCategoryStrip?: boolean;
          adBanners?: Array<{
            title?: string;
            subtitle?: string;
            imageUrl: string;
            targetUrl?: string;
            targetProductId?: string;
            badge?: string;
            isActive?: boolean;
          }>;
          moodItems?: Array<{
            key?: string;
            label: string;
            targetUrl?: string;
            iconUrl?: string;
            libraryImageTransform?: LibraryIconTransform | null;
            iconPosition?: "start" | "end" | "top" | "bottom" | "manual";
            iconX?: number;
            iconY?: number;
            iconWidth?: number;
            iconHeight?: number;
            color?: string;
            backgroundType?: "COLOR" | "IMAGE" | "TEXTURE" | "PATTERN" | "GRADIENT";
            backgroundValue?: string | null;
            backgroundCss?: string | null;
            visualScrollEnabled?: boolean;
          }>;
        } | null;
      }>;
    }>;
  }>;
};

export type PublicWhatsappCheckoutRequest = {
  locale: "ar" | "en";
  branchSlug?: string;
  customerName?: string;
  customerPhone?: string;
  fulfillmentType?: "pickup" | "delivery";
  deliveryArea?: string;
  deliveryNear?: string;
  deliveryBeside?: string;
  pickupTime?: string;
  orderNote?: string;
  items: Array<{
    mode: "LEGACY" | "NETWORK";
    lineId: string;
    productSlug?: string;
    productId?: string;
    quantity: number;
    selection?: ProductSelectionV2;
    note?: string;
    expectedUnitPrice?: string;
    expectedLinkedSourceRevisions?: PublicProductQuoteResponse["linkedSourceRevisions"];
  }>;
};

export type PublicWhatsappCheckoutDraft = {
  restaurantName: string;
  restaurantSlug: string;
  branchName?: string;
  currency: string;
  locale: "ar" | "en";
  details: Record<string, unknown>;
  items: Array<{ mode: "LEGACY" | "NETWORK"; lineId: string; productName: string; quantity: number;
    note?: string; unitPrice: string; lineTotal: string; changed: boolean }>;
  itemsSubtotal: string;
  deliveryFee: string | null;
  totalAmount: string | null;
  requiresExplicitAcceptance: true;
};

export type PublicWhatsappLineError = {
  lineId: string; code: string; issues: Array<{ code: string; path: string; message: string }>;
};
export type PublicWhatsappPriceChange = {
  lineId: string; previousUnitPrice: string; currentUnitPrice: string; quantity: number;
};

export class PublicWhatsappCheckoutError extends Error {
  constructor(message: string, readonly status: number, readonly code: string,
    readonly changedDraft?: PublicWhatsappCheckoutDraft, readonly acceptanceToken?: string,
    readonly changedMessagePreview?: string, readonly lineErrors: PublicWhatsappLineError[] = [],
    readonly priceChanges: PublicWhatsappPriceChange[] = []) {
    super(message);
  }
}

async function whatsappCheckoutPost<T>(slug: string, action: "prepare" | "confirm", body: unknown): Promise<T> {
  const response = await fetch(`${API_URL}/public/menus/${encodeURIComponent(slug)}/checkout/whatsapp/${action}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), cache: "no-store"
  });
  const payload = await response.json().catch(() => null) as {
    data?: T; error?: string; message?: string; changedDraft?: PublicWhatsappCheckoutDraft;
    acceptanceToken?: string; changedMessagePreview?: string; lineId?: string;
    issues?: PublicWhatsappLineError["issues"]; lineErrors?: PublicWhatsappLineError[];
    priceChanges?: PublicWhatsappPriceChange[]
  } | null;
  const lineErrors = Array.isArray(payload?.lineErrors) ? payload.lineErrors
    : typeof payload?.lineId === "string" && typeof payload?.error === "string"
      ? [{ lineId: payload.lineId, code: payload.error, issues: Array.isArray(payload.issues) ? payload.issues : [] }] : [];
  if (!response.ok) throw new PublicWhatsappCheckoutError(payload?.message ?? "Checkout could not be verified.",
    response.status, payload?.error ?? "WHATSAPP_CHECKOUT_FAILED", payload?.changedDraft,
    payload?.acceptanceToken, payload?.changedMessagePreview, lineErrors,
    Array.isArray(payload?.priceChanges) ? payload.priceChanges : []);
  if (!payload?.data) throw new PublicWhatsappCheckoutError("Trusted checkout response is unavailable.", 502, "WHATSAPP_CHECKOUT_RESPONSE_INVALID");
  return payload.data;
}

export function preparePublicWhatsappCheckout(slug: string, request: PublicWhatsappCheckoutRequest) {
  return whatsappCheckoutPost<{ draft: PublicWhatsappCheckoutDraft; messagePreview: string; acceptanceToken: string }>(slug, "prepare", request);
}

export function confirmPublicWhatsappCheckout(slug: string, request: PublicWhatsappCheckoutRequest,
  acceptanceToken: string, idempotencyKey: string) {
  return whatsappCheckoutPost<{ orderId: string; orderNumber: string; draft: PublicWhatsappCheckoutDraft;
    message: string; whatsappUrl: string; replayed: boolean }>(slug, "confirm", { request, acceptanceToken, idempotencyKey });
}

type ApiResponse<T> = {
  data: T;
  meta?: Record<string, unknown>;
  message?: string;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";

export class PublicMenuApiError extends Error {
  constructor(
    message: string,
    readonly kind: "not-found" | "http" | "network",
    readonly status?: number
  ) {
    super(message);
    this.name = "PublicMenuApiError";
  }
}

export function isPublicMenuNotFoundError(error: unknown) {
  return error instanceof PublicMenuApiError && error.kind === "not-found";
}

interface Revalidation<T> {
  current: T;
  etag?: string;
  remember(etag: string | null): void;
}

async function apiGet<T>(path: string, signal?: AbortSignal, received?: (length: string | null) => void,
  revalidation?: Revalidation<T>): Promise<T> {
  try {
    const internalOrigin = typeof window === "undefined"
      ? process.env.ORDERSAWA_INTERNAL_API_URL ?? process.env.ORDERSAWA_PREVIEW_INTERNAL_API_URL : undefined;
    const apiUrl = internalOrigin || API_URL;
    const url = `${apiUrl}${path}`;
    // Custom request headers on a cross-origin API would add a CORS preflight.
    const sameOrigin = revalidation && typeof window !== "undefined"
      && new URL(url, window.location.href).origin === window.location.origin;
    const validator = sameOrigin ? revalidation.etag : undefined;
    const response = await fetch(url, {
      cache: "no-store", signal,
      ...(validator ? { headers: { "If-None-Match": validator, "Cache-Control": "max-age=0" } } : {})
    });
    if (response.status === 304 && validator && revalidation) {
      received?.("0");
      return revalidation.current;
    }

    if (!response.ok) {
      if (response.status === 404) {
        throw new PublicMenuApiError("Public menu was not found.", "not-found", 404);
      }

      throw new PublicMenuApiError(`Public menu API failed with HTTP ${response.status}.`, "http", response.status);
    }

    const payload = (await response.json()) as ApiResponse<T> | T;
    if (sameOrigin) revalidation.remember(response.headers.get("etag"));
    if (received) {
      try { received(response.headers.get("content-length")); } catch { /* Optional diagnostics. */ }
    }
    return "data" in (payload as ApiResponse<T>) ? (payload as ApiResponse<T>).data : (payload as T);
  } catch (error) {
    if (error instanceof PublicMenuApiError) {
      throw error;
    }

    throw new PublicMenuApiError("Public menu API request failed.", "network");
  }
}

export async function getPublicMenu(slug: string, signal?: AbortSignal, received?: (length: string | null) => void,
  revalidation?: Revalidation<PublicMenuData>, branchId?: string): Promise<PublicMenuData> {
  const query = new URLSearchParams({ track: "0" });
  if (branchId) query.set("branchId", branchId);
  return apiGet<PublicMenuData>(
    `/public/menus/${encodeURIComponent(slug)}?${query}`, signal, received, revalidation
  );
}

function branchQuery(branchId?: string) {
  return branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
}

export type PublicCollection = { slug: string; name: string; logoUrl?: string | null; heroImageUrl?: string | null; members: Array<{ branchId: string; branchName: string; restaurantSlug: string; restaurantName: string; type?: string | null; imageUrl?: string | null; logoUrl?: string | null }> };

export function getCollectionLink(slug: string) {
  return apiGet<{ slug: string }>(`/public/collections/${encodeURIComponent(slug)}/link`);
}

export function getPublicCollection(slug: string) {
  return apiGet<PublicCollection>(`/public/collections/${encodeURIComponent(slug)}`);
}

export type PublicBranchesData = {
  restaurant: Pick<PublicMenuData["restaurant"], "slug" | "name" | "logoUrl" | "heroImageUrl" | "branches">;
};

export type PublicEntry =
  | { kind: "restaurant"; menu: PublicMenuData }
  | { kind: "picker"; restaurant: PublicBranchesData["restaurant"] }
  | { kind: "collection"; collection: PublicCollection };

export function getMenuEntry(slug: string, selected: string | undefined, legacy: string | undefined, home: boolean) {
  const query = new URLSearchParams();
  if (selected !== undefined) query.set("selectedBranch", selected);
  if (legacy !== undefined) query.set("branch", legacy);
  if (home) query.set("collection", "1");
  return apiGet<PublicEntry>(`/public/menus/${encodeURIComponent(slug)}/entry?${query}`);
}

export async function getPublicBranches(slug: string): Promise<PublicBranchesData> {
  return apiGet<PublicBranchesData>(`/public/menus/${encodeURIComponent(slug)}/branches`);
}

export async function getPublicProductConfiguration(
  restaurantSlug: string,
  productId: string,
  signal?: AbortSignal,
  branchId?: string
): Promise<PublicProductConfigurationResponse> {
  return apiGet<PublicProductConfigurationResponse>(
    `/public/menus/${encodeURIComponent(restaurantSlug)}/products/${encodeURIComponent(productId)}/configuration${branchQuery(branchId)}`, signal
  );
}

export async function getPublicProductQuote(
  restaurantSlug: string,
  productId: string,
  selection: ProductSelectionV2,
  signal?: AbortSignal,
  branchId?: string
): Promise<PublicProductQuoteResponse> {
  let response: Response;
  try {
    response = await fetch(
      `${API_URL}/public/menus/${encodeURIComponent(restaurantSlug)}/products/${encodeURIComponent(productId)}/quote${branchQuery(branchId)}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ selection }), cache: "no-store", signal }
    );
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new PublicProductQuoteError("تعذر الاتصال بخدمة التحقق من السعر.", null, "QUOTE_NETWORK_FAILURE");
  }
  const payload = await response.json().catch(() => null) as {
    data?: PublicProductQuoteResponse;
    error?: string;
    message?: string;
    issues?: ConfigurationIssue[];
    currentRevision?: number;
  } | null;
  if (!response.ok) {
    throw new PublicProductQuoteError(
      payload?.message ?? "تعذر التحقق من التكوين الحالي.",
      response.status,
      payload?.error ?? "QUOTE_HTTP_FAILURE",
      Array.isArray(payload?.issues) ? payload.issues : [],
      payload?.currentRevision
    );
  }
  if (!payload?.data) throw new PublicProductQuoteError("استجابة Quote غير صالحة.", response.status, "QUOTE_RESPONSE_INVALID");
  return payload.data;
}

export function emptyPublicMenu(slug = "restaurant"): PublicMenuData {
  return {
    restaurant: {
      slug,
      name: "مطعم جديد",
      currency: "ل.س"
    },
    categories: [],
    products: [],
    theme: ABO_MALEK_THEME
  };
}

export function cssVars(theme: ThemeSettings) {
  return themeToCssVariables(theme) as React.CSSProperties;
}
