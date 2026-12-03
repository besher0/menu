import { ABO_MALEK_THEME, themeToCssVariables, ThemeSettings } from "@menu/shared";

export type PublicCategory = {
  id?: string;
  slug: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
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
  label: string;
  displayName?: string;
  value: string;
  icon?: string | null;
  iconUrl?: string | null;
};

export type PublicProduct = {
  id?: string;
  slug: string;
  name: string;
  description?: string | null;
  basePrice: number;
  price?: number;
  currency: string;
  imageUrl?: string | null;
  images?: Array<{ url: string; altText?: string | null }>;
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
};

export type PublicMenuData = {
  restaurant: {
    slug: string;
    name: string;
    type?: string | null;
    city?: string | null;
    country?: string | null;
    whatsappPhone?: string | null;
    instagramUrl?: string | null;
    facebookUrl?: string | null;
    tiktokUrl?: string | null;
    whatsappUrl?: string | null;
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
    productOpenMode?: "MODAL" | "PAGE";
    branches?: Array<{
      imageUrl?: string | null;
      id: string;
      slug: string;
      name: string;
      address?: string | null;
      city?: string | null;
      whatsappPhone?: string | null;
      openingHours?: Array<Record<string, unknown>> | Record<string, unknown> | null;
    }>;
  };
  categories: PublicCategory[];
  products: PublicProduct[];
  theme: ThemeSettings;
  menus?: Array<{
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

async function apiGet<T>(path: string, fresh = false): Promise<T> {
  try {
    const response = await fetch(`${API_URL}${path}`, fresh ? { cache: "no-store" } : {
      next: {
        revalidate: 60,
        tags: ["public-menu"]
      }
    });

    if (!response.ok) {
      if (response.status === 404) {
        throw new PublicMenuApiError("Public menu was not found.", "not-found", 404);
      }

      throw new PublicMenuApiError(`Public menu API failed with HTTP ${response.status}.`, "http", response.status);
    }

    const payload = (await response.json()) as ApiResponse<T> | T;
    return "data" in (payload as ApiResponse<T>) ? (payload as ApiResponse<T>).data : (payload as T);
  } catch (error) {
    if (error instanceof PublicMenuApiError) {
      throw error;
    }

    throw new PublicMenuApiError("Public menu API request failed.", "network");
  }
}

export async function getPublicMenu(slug: string, options: { track?: boolean; branchId?: string } = {}): Promise<PublicMenuData> {
  const query = new URLSearchParams({ track: "0" });
  if (options.branchId) query.set("branchId", options.branchId);
  return apiGet<PublicMenuData>(`/public/menus/${encodeURIComponent(slug)}?${query}`, true);
}

export type PublicCollection = { slug: string; name: string; logoUrl?: string | null; heroImageUrl?: string | null; members: Array<{ branchId: string; branchName: string; restaurantSlug: string; restaurantName: string; type?: string | null; imageUrl?: string | null; logoUrl?: string | null }> };

export function getPublicCollection(slug: string) {
  return apiGet<PublicCollection>(`/public/collections/${encodeURIComponent(slug)}`, true);
}

export type PublicBranchesData = {
  restaurant: Pick<PublicMenuData["restaurant"], "slug" | "name" | "logoUrl" | "heroImageUrl" | "branches">;
};

export async function getPublicBranches(slug: string): Promise<PublicBranchesData> {
  return apiGet<PublicBranchesData>(`/public/menus/${encodeURIComponent(slug)}/branches`, true);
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
