"use client";
import { AvailabilityBadge, AvailabilityNotice, MissingProduct } from "./availability";
import { SocialIcon } from "./social-icon";
import { PublicInfoContent } from "./public-info-dialog";
import { publicAboutInfo } from "./public-feedback-model";

import Link from "./restaurant-link";
import { withSelectedBranch } from "./branch-aware-link";
import { sidebarSocialLinks } from "./sidebar-social-links";
import { PublicBackButton, PublicHeaderLogo } from "./public-header-controls";
import { categoryCardStyle, libraryIconImageStyle, moodCardStyle } from "./menu-card-style";
import { readScopedStorage } from "./branch-storage";
import { observeRowPhoto } from "./observe-row-photo";
import { PublicImage } from "./public-image";
import { SpotlightMedia } from "./spotlight-media";
import { useRestaurantShell } from "./restaurant-shell-context";
import { useRouter, useSearchParams } from "next/navigation";
import { createContext, createElement, memo, useContext, type CSSProperties, type PointerEvent, type TouchEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Beef, ChevronDown, ChevronLeft, ChevronRight, Clock3, Drumstick, Facebook, Flame, Heart, Home, Image as ImageIcon, Instagram, LayoutGrid, List, Loader2, Menu, MessageCircle, Minus, Pencil, Plus, Rotate3D, Scale, ShoppingBag, ShoppingCart, Sparkles, Star, Trash2, Truck, Utensils, Wheat, X, type LucideIcon } from "lucide-react";
import { PublicCategory, PublicMenuData, PublicProduct, cssVars, type PublicWhatsappLineError, type PublicWhatsappPriceChange } from "@/lib/api";
import { getPublicProductConfiguration, getPublicProductQuote, PublicProductQuoteError, type PublicProductQuoteResponse } from "@/lib/api";
import { clientUuid } from "@/lib/client-uuid";
import { bannerSection, resolvePublicTemplate, compareMoney, currencyDisplayLabel, multiplyMoney, sumMoney } from "@menu/shared";
import { displayCurrencyAmount } from "@/lib/currency-display";
import { restaurantPath } from "@/lib/public-routes";
import { ProductConfigurator, preloadProductConfigurator } from "./lazy-product-configurator";
import { rebaseSelectionRevisions } from "./product-configurator-model";
import { networkCartChoiceLabels, networkCartHeading } from "./cart-presentation";
import {
  acceptNetworkRecheck,
  addOrEditNetworkCartItem,
  applyNetworkRecheck,
  applyRebasedNetworkRecheck,
  cartNeedsPreviewGate,
  cartCatalogReview,
  canAssignRestaurantCart,
  acceptLegacyCatalogPrice,
  createNetworkCartLineId,
  networkCartItemFromQuote,
  putLegacyCartItem,
  restoreCartStorage,
  serializeCartStorage,
  shouldUseTrustedWhatsappCheckout,
  updateCartLineNote,
  updateCartLineQuantity,
  type CartItem,
  type LegacyCartItem,
  type NetworkCartItem
} from "./cart-model";
import { cartDisplayedTotal, useTrustedWhatsappCheckout } from "./trusted-whatsapp-checkout";
import { invoiceDragHeight, shouldExpandInvoice } from "./invoice-sheet-motion";
import { leaveTrackedProduct, trackVisibleView } from "./view-tracking";
import { productMealDetails } from "./product-meal-details";
import { commitPublicNavigation, hasSavedPublicScroll, replaceMenuQuery, saveMenuPosition, rememberPublicNavigation, returnFromPublicProduct } from "./public-history";
import { indexMenuProducts, indexMenuQuantities } from "./menu-render-model";

type PublicLanguage = "ar" | "en";
type ThumbnailSelection = { key: string; url: string };
const ThumbnailContext = createContext<{ restaurant: string; selection: { current: ThumbnailSelection | null } } | null>(null);
const MenuLanguageContext = createContext<PublicLanguage>("ar");
type CategoryProductListLayout = "single" | "double";
type MenuDisplayMode = "large" | "list";
type ProductMediaMode = "image" | "3d";
type NormalizedIngredient = { name: string; imageUrl?: string | null };
type FulfillmentType = "pickup" | "delivery";
type PublicThemeUiSettings = NonNullable<PublicMenuData["theme"]["publicUi"]> & {
  whatsappOrderingEnabled?: boolean;
};
type CheckoutDetails = {
  fulfillmentType: FulfillmentType;
  deliveryArea?: string;
  deliveryNear?: string;
  deliveryBeside?: string;
  orderNote?: string;
  pickupTime?: string;
};

const PUBLIC_API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000";
const MENU_SECTION_SCROLL_GAP = 6;
const BANNER_AUTO_ADVANCE_MS = 3000;

const translations = {
  ar: {
    chooseCategory: "اختر أحد الأصناف وتصفح..",
    menu: "القائمة",
    close: "إغلاق",
    newOrderFrom: "طلب جديد من",
    items: "العناصر:",
    total: "الإجمالي",
    time: "الوقت",
    cartItems: "عناصر",
    whatsapp: "واتساب",
    language: "اللغة",
    complaints: "الشكاوي",
    social: "التواصل الاجتماعي",
    questions: "الأسئلة",
    rating: "تقييم",
    switchLanguage: "English",
    moodToday: "شو مزاجك اليوم؟",
    todayOffer: "عرض اليوم",
    mostPopular: "الأكثر طلباً",
    newItems: "جديدنا",
    viewAll: "عرض الكل",
    newTaste: "طعم جديد ومميز",
    mealDetails: "تفاصيل الوجبة",
    itemCount: "صنف",
    add: "إضافة",
    viewMealRealSize: "شاهد الوجبة بحجمها الحقيقي",
    arHint: "وجود 3D/AR يعتمد على الباقة والملف المرفوع",
    tryAr: "تجربة الواقع المعزز",
    mealIncludes: "ماذا تحتوي الوجبة؟",
    approximateWeight: "الوزن التقريبي",
    meatType: "نوع اللحم",
    breadType: "نوع الخبز",
    spiceLevel: "مستوى الحدة",
    chicken: "دجاج",
    plate: "صحن",
    medium: "متوسط",
    addToCart: "إضافة إلى السلة",
    startingAt: "ابتداءً من",
    youMayLike: "قد يعجبك أيضاً",
    newBadge: "جديد",
    home: "الرئيسية",
    offers: "العروض",
    settings: "الإعدادات",
    hours: "الدوام",
    listView: "عرض قائمة",
    gridView: "عرض بطاقات",
    photos: "الصور",
    photo: "صورة",
    open3d: "تشغيل 3D",
    openVr: "تشغيل VR",
    noVrPreview: "افتح تجربة VR في نافذة جديدة",
    cart: "السلة",
    editCart: "تعديل السلة",
    hideCart: "إخفاء السلة",
    sendOrder: "إرسال الطلب",
    preparingOrder: "يتم تجهيز الطلب...",
    cartReady: "طلبك جاهز للإرسال",
    cartTotal: "المجموع",
    orderError: "تعذر إنشاء الطلب. حدّث الصفحة وراجع أصناف السلة وأسعارها ثم حاول مجددًا. لم يُرسل الطلب.",
    removeItem: "حذف المنتج",
    emptyCart: "السلة فارغة",
    viewCart: "عرض السلة",
    checkoutTitle: "تأكيد الطلب",
    subtotal: "سعر الأصناف",
    deliveryFee: "رسوم التوصيل",
    finalTotal: "المجموع النهائي",
    sendViaWhatsapp: "ارسال عبر الوتس",
    selectedItems: "العناصر المختارة",
    orderNumber: "رقم الطلب"
  },
  en: {
    chooseCategory: "Choose a category and browse..",
    menu: "Menu",
    close: "Close",
    newOrderFrom: "New order from",
    items: "Items:",
    total: "Total",
    time: "Time",
    cartItems: "items",
    whatsapp: "WhatsApp",
    language: "Language",
    complaints: "Complaints",
    social: "Social media",
    questions: "Questions",
    rating: "Rating",
    switchLanguage: "العربية",
    moodToday: "What are you craving today?",
    todayOffer: "Today offer",
    mostPopular: "Most popular",
    newItems: "New items",
    viewAll: "View all",
    newTaste: "Fresh and special taste",
    mealDetails: "Meal details",
    itemCount: "items",
    add: "Add",
    viewMealRealSize: "View the meal in real size",
    arHint: "3D/AR availability depends on the plan and uploaded file",
    tryAr: "Try augmented reality",
    mealIncludes: "What does the meal include?",
    approximateWeight: "Approximate weight",
    meatType: "Meat type",
    breadType: "Bread type",
    spiceLevel: "Spice level",
    chicken: "Chicken",
    plate: "Plate",
    medium: "Medium",
    addToCart: "Add to cart",
    startingAt: "Starting at",
    youMayLike: "You may also like",
    newBadge: "New",
    home: "Home",
    offers: "Offers",
    settings: "Settings",
    hours: "Hours",
    listView: "List view",
    gridView: "Grid view",
    photos: "Photos",
    photo: "Photo",
    open3d: "Open 3D",
    openVr: "Open VR",
    noVrPreview: "Open VR experience in a new window",
    cart: "Cart",
    editCart: "Edit cart",
    hideCart: "Hide cart",
    sendOrder: "Send order",
    preparingOrder: "Preparing order...",
    cartReady: "Your order is ready",
    cartTotal: "Total",
    orderError: "Could not create the order. Reload and review your cart items and prices before retrying. The order was not sent.",
    removeItem: "Remove item",
    emptyCart: "Your cart is empty",
    viewCart: "View cart",
    checkoutTitle: "Confirm order",
    subtotal: "Items subtotal",
    deliveryFee: "Delivery fee",
    finalTotal: "Final total",
    sendViaWhatsapp: "Send via WhatsApp",
    selectedItems: "Selected items",
    orderNumber: "Order number"
  }
} as const;

type PublicTranslations = Record<keyof typeof translations.ar, string>;

type MoodItem = {
  key?: string;
  label: string;
  href: string;
  iconUrl?: string;
  libraryImageTransform?: PublicCategory["libraryImageTransform"];
  iconPosition?: "start" | "end" | "top" | "bottom" | "manual";
  iconX?: number;
  iconY?: number;
  iconWidth?: number;
  iconHeight?: number;
  color?: string;
  backgroundType?: PublicCategory["backgroundType"];
  backgroundValue?: string | null;
  backgroundCss?: string | null;
  visualScrollEnabled?: boolean;
};

function productPrice(product: PublicProduct) {
  return product.price ?? product.basePrice;
}

function isNetworkProduct(product: PublicProduct) {
  return product.productConfiguration?.mode === "NETWORK";
}

function legacyProductPrice(product: PublicProduct) {
  const price = productPrice(product);
  if (price === null) return null;
  const parsed = typeof price === "number" ? price : Number(price);
  return Number.isFinite(parsed) ? parsed : null;
}

function hasLegacyOrderPrice(product: PublicProduct) {
  return !product.blocked && !isNetworkProduct(product) && legacyProductPrice(product) !== null;
}

function moodMenuHref(restaurantSlug: string, key: string, useSubdomainRoutes = false) {
  return `${restaurantPath(restaurantSlug, "/menu", useSubdomainRoutes)}?mood=${encodeURIComponent(key)}`;
}

function collectionMenuHref(restaurantSlug: string, collection: "popular" | "new", useSubdomainRoutes = false) {
  return `${restaurantPath(restaurantSlug, "/menu", useSubdomainRoutes)}?collection=${collection}`;
}

function safeInternalHref(value?: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return null;
  }

  return value;
}

function productHref(restaurantSlug: string, product: PublicProduct, returnHref?: string | null, useSubdomainRoutes = false) {
  const href = restaurantPath(restaurantSlug, `/product/${encodeURIComponent(product.id || product.slug)}`, useSubdomainRoutes);
  const safeReturnHref = safeInternalHref(returnHref);
  return safeReturnHref ? `${href}?from=${encodeURIComponent(safeReturnHref)}` : href;
}

function normalizeRestaurantInternalHref(restaurantSlug: string, href: string, useSubdomainRoutes: boolean) {
  const sameRestaurantPrefix = `/m/${restaurantSlug}`;

  if (href === sameRestaurantPrefix) {
    return restaurantPath(restaurantSlug, "/", useSubdomainRoutes);
  }

  if (href.startsWith(`${sameRestaurantPrefix}/`)) {
    return restaurantPath(restaurantSlug, href.slice(sameRestaurantPrefix.length), useSubdomainRoutes);
  }

  return href;
}

function navigateBack(fallbackHref: string, navigateTo?: (href: string) => void) {
  window.dispatchEvent(new Event("app:navigation-start"));
  if (window.history.length > 1) {
    window.history.back();
    return;
  }

  if (navigateTo) {
    navigateTo(fallbackHref);
  }
}

function isProductRouteMatch(product: PublicProduct, value?: string) {
  if (!value) return false;
  const decoded = normalizeMenuKey(value);
  return product.id === value
    || product.slug === value
    || normalizeMenuKey(product.id) === decoded
    || normalizeMenuKey(product.slug) === decoded;
}

function normalizeMenuKey(value?: string | null) {
  if (!value) return "";
  try {
    return decodeURIComponent(value).trim().toLowerCase().replace(/\s+/g, "-");
  } catch {
    return value.trim().toLowerCase().replace(/\s+/g, "-");
  }
}

function productMoodKeys(product: PublicProduct) {
  return product.moodKeys?.length ? product.moodKeys : product.moodKey ? [product.moodKey] : [];
}

function mealDetailIcon(iconKey?: string | null): LucideIcon {
  const icons: Record<string, LucideIcon> = {
    beef: Beef,
    clock: Clock3,
    drumstick: Drumstick,
    flame: Flame,
    heart: Heart,
    scale: Scale,
    sparkles: Sparkles,
    star: Star,
    utensils: Utensils,
    wheat: Wheat
  };

  return icons[iconKey || ""] ?? Utensils;
}

function menuSectionScrollOffset(strip: HTMLElement | null, showNestedCategoryStrip: boolean) {
  if (!showNestedCategoryStrip) {
    return 16;
  }

  return (strip?.getBoundingClientRect().height ?? 79) + MENU_SECTION_SCROLL_GAP;
}

function formatOpeningHours(hours?: Array<Record<string, unknown>> | Record<string, unknown> | null, language: PublicLanguage = "ar") {
  if (!hours) return null;
  const dayNames = language === "ar"
    ? ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"]
    : ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const list = Array.isArray(hours) ? hours : Object.values(hours);
  const rows = list
    .filter((hour): hour is Record<string, unknown> => hour !== null && typeof hour === "object" && "day" in hour && Number.isInteger(hour.day) && Number(hour.day)>=0 && Number(hour.day)<=6)
    .map((hour) => {
      const dayIndex = Number(hour.day ?? 0);
      const day = dayNames[dayIndex] ?? String(hour.day ?? "");
      const closed = Boolean(hour.isClosed);
      const from = String(hour.opensAt ?? "");
      const to = String(hour.closesAt ?? "");
      return `${day}: ${closed ? (language === "ar" ? "مغلق" : "Closed") : (from && to ? `${from} – ${to}` : (language === "ar" ? "غير محدد" : "Not provided"))}`;
    })
    .filter((row) => row.trim().length > 2);
  return rows.length ? rows : null;
}

function productImage(product: Pick<PublicProduct, "imageUrl" | "images">) {
  return product.imageUrl ?? product.images?.find((image) => image.url)?.url ?? null;
}

function productImages(product: PublicProduct) {
  const images = [
    ...(product.imageUrl ? [{ url: product.imageUrl, altText: product.name }] : []),
    ...(product.images ?? [])
  ];
  const uniqueImages = new Map<string, { url: string; altText?: string | null }>();

  images.forEach((image) => {
    if (image.url && !uniqueImages.has(image.url)) {
      uniqueImages.set(image.url, image);
    }
  });

  return Array.from(uniqueImages.values());
}

function ProductImageMedia({
  product,
  image,
  decorative = false,
  sizes,
  loading,
  fetchPriority,
  preserveIntrinsicSize
}: {
  product: Pick<PublicProduct, "slug" | "name" | "imageUrl" | "images">;
  image?: { url?: string | null; altText?: string | null } | null;
  decorative?: boolean;
  sizes?: string;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "low" | "auto";
  preserveIntrinsicSize?: boolean;
}) {
  const thumbnails = useContext(ThumbnailContext);
  const imageUrl = image?.url?.trim() || productImage(product) || "";

  if (imageUrl) {
    const source = preserveIntrinsicSize ? product.images?.find(entry => entry.url === imageUrl) : undefined;
    const originalDimensions = source?.width && source.height ? { width: source.width, height: source.height } : undefined;
    const key = JSON.stringify([thumbnails?.restaurant, product.slug, imageUrl]);
    const selected = thumbnails?.selection.current;
    return <PublicImage key={key} productImageKey={!image ? key : undefined}
      readyThumbnail={image && fetchPriority === "high" && selected?.key === key ? selected.url : undefined} src={imageUrl} alt={image?.altText || product.name} decorative={decorative} sizes={sizes}
      loading={loading} fetchPriority={fetchPriority} preserveIntrinsicSize={preserveIntrinsicSize} originalDimensions={originalDimensions} />;
  }

  return (
    <span
      className="product-image-placeholder"
      role={decorative ? undefined : "img"}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : product.name}
    >
      <ImageIcon size={24} />
    </span>
  );
}

function isFeatured(product: PublicProduct) {
  return product.isFeatured ?? product.featured ?? false;
}

function isPopular(product: PublicProduct) {
  return product.isPopular ?? product.popular ?? false;
}

function isNew(product: PublicProduct) {
  return product.isNew ?? product.new ?? false;
}

function publicTemplate(data: PublicMenuData) {
  return resolvePublicTemplate(data.restaurant.businessType, data.restaurant.type, data.theme);
}

function footerVariant(data: PublicMenuData) {
  return data.theme?.publicUi?.footerVariant === "floating-pill" || publicTemplate(data) === "vertigo" ? "floating-pill" : "default";
}

function bannerHref(
  restaurantSlug: string,
  banner: { targetUrl?: string; targetProductId?: string },
  products: PublicProduct[],
  useSubdomainRoutes = false
) {
  const product = banner.targetProductId
    ? products.find((item) => item.id === banner.targetProductId || item.slug === banner.targetProductId)
    : null;

  if (product) {
    return productHref(restaurantSlug, product, null, useSubdomainRoutes);
  }

  const targetUrl = banner.targetUrl?.trim();

  if (!targetUrl || isDefaultMenuBannerTarget(restaurantSlug, targetUrl)) {
    return null;
  }

  return targetUrl
    ? normalizeRestaurantInternalHref(restaurantSlug, targetUrl, useSubdomainRoutes)
    : null;
}

function isDefaultMenuBannerTarget(restaurantSlug: string, targetUrl: string) {
  const normalizedTarget = normalizeMenuTargetPath(targetUrl);
  return normalizedTarget === "/menu" || normalizedTarget === `/m/${restaurantSlug}/menu`;
}

function normalizeMenuTargetPath(targetUrl: string) {
  const trimmed = targetUrl.trim();

  try {
    const url = new URL(trimmed);
    return stripTrailingSlash(url.pathname);
  } catch {
    return stripTrailingSlash(trimmed.split("?")[0]?.split("#")[0] ?? "");
  }
}

function stripTrailingSlash(value: string) {
  return value.length > 1 ? value.replace(/\/+$/, "") : value;
}

function productIngredients(product: PublicProduct): NormalizedIngredient[] {
  return (product.ingredients ?? [])
    .map((ingredient) =>
      typeof ingredient === "string"
        ? { name: ingredient.trim(), imageUrl: null }
        : { name: (ingredient.displayName || ingredient.name)?.trim() ?? "", imageUrl: ingredient.imageUrl ?? null }
    )
    .filter((ingredient) => ingredient.name || ingredient.imageUrl);
}

function canRecommend(product: PublicProduct) {
  return isNetworkProduct(product)
    ? !product.blocked && !!product.id && product.productConfiguration?.orderable === true
    : hasLegacyOrderPrice(product);
}

function getRelatedProducts(products: PublicProduct[], product: PublicProduct) {
  const related: PublicProduct[] = [];
  const seen = new Set([product.slug]);
  const productCategorySlug = product.category?.slug ?? product.categorySlug;

  function addMatches(matches: PublicProduct[]) {
    for (const match of matches) {
      if (seen.has(match.slug) || !canRecommend(match)) continue;
      seen.add(match.slug);
      related.push(match);
      if (related.length >= 8) break;
    }
  }

  if (productCategorySlug) {
    addMatches(products.filter((item) => (item.category?.slug ?? item.categorySlug) === productCategorySlug));
  }

  addMatches(products.filter(isPopular));
  addMatches(products.filter((item) => isNew(item) || isFeatured(item)));
  addMatches(products);

  return related.slice(0, 8);
}

// Retain one visited menu, never a collection of hidden product/configuration trees.
// The parser installs this on the SSR menu before its buttons are parsed. Only
// this list owns the captured clicks, until its restored cart is ready.
const menuActionBootstrap = `(() => {
  const menu = document.currentScript.parentElement;
  const pending = [];
  let opening = false;
  let scope;
  let pressed;
  function release() {
    pressed?.cancel();
    pressed = undefined;
  }
  function clear() {
    release();
    pending.length = 0;
    opening = false;
  }
  function cancelOpen(event) {
    if (event.key !== "Escape" || !opening) return;
    release();
    pending.pop();
    opening = false;
  }
  function capture(event) {
    if (!menu.isConnected) { menu.takePendingActions(); return; }
    const button = event.target.closest?.("button[data-menu-increase],button[data-menu-open]");
    if (!event.isTrusted || event.defaultPrevented || !button || !menu.contains(button) || button.disabled || menu.hidden) return;
    event.stopPropagation();
    if (scope !== location.href) clear();
    scope = location.href;
    if (opening) return;
    pending.push(button);
    if (button.hasAttribute("data-menu-open")) {
      opening = true;
      pressed = button.animate?.([{opacity: 0.82}, {opacity: 0.82}], {duration: 1, fill: "forwards"});
    }
  }
  // React delegates at the document root and may intercept a discrete event
  // during hydration. Take ownership before it, only for this menu's buttons.
  window.addEventListener("click", capture, true);
  window.addEventListener("pagehide", clear);
  window.addEventListener("popstate", clear);
  window.addEventListener("keydown", cancelOpen);
  menu.takePendingActions = () => {
    if (scope !== location.href) clear();
    release();
    window.removeEventListener("click", capture, true);
    window.removeEventListener("pagehide", clear);
    window.removeEventListener("popstate", clear);
    window.removeEventListener("keydown", cancelOpen);
    delete menu.takePendingActions;
    return pending;
  };
})();`;

type EarlyMenuElement = HTMLElement & { takePendingActions?: () => HTMLButtonElement[] };

const PersistentMenuView = memo(MenuView, (previous, next) => !previous.active && !next.active);

export function PublicMenuClient({
  data,
  view,
  productSlug,
  initialUseSubdomainRoutes: useSubdomainRoutes = true
}: {
  data: PublicMenuData;
  view: "home" | "menu" | "product" | "cart";
  productSlug?: string;
  initialUseSubdomainRoutes?: boolean;
}) {
  const router = useRouter();
  const routeSearch = useSearchParams();
  const shell = useRestaurantShell();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const cartRef = useRef<CartItem[]>([]);
  cartRef.current = cart;
  const cartRecheckGeneration = useRef(0);
  const lineQuoteRequests = useRef(new Map<string, number>());
  const recheckBusyLines = useRef(new Set<string>());
  function nextLineQuoteRequest(lineId: string) {
    const next = (lineQuoteRequests.current.get(lineId) ?? 0) + 1;
    lineQuoteRequests.current.set(lineId, next);
    return next;
  }
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLElement>(null);
  const [orderSubmitting, setOrderSubmitting] = useState(false);
  const orderSubmittingRef = useRef(false);
  const [orderMessage, setOrderMessage] = useState<string | null>(null);
  const [language, setLanguage] = useState<PublicLanguage>("ar");
  const aboutInfo = publicAboutInfo(data.restaurant);
  const [openSection, setOpenSection] = useState<"hours" | "about" | "feedback" | null>(null);
  const [menuNested, setMenuNested] = useState(false);
  const [menuBackSignal, setMenuBackSignal] = useState(0);
  const selection = useRef<ThumbnailSelection | null>(null);
  const thumbnails = useMemo(() => ({ restaurant: data.restaurant.slug, selection }), [data.restaurant.slug]);
  const [homeVisited, setHomeVisited] = useState(view === "home");
  useEffect(() => { if (view === "home") setHomeVisited(true); }, [view]);
  const [menuVisited, setMenuVisited] = useState(view === "menu");
  const branchId = data.selectedBranchId ?? undefined;
  const soleBranch = data.restaurant.branches?.length === 1;
  const storageKey = `cart:${data.restaurant.slug}:${branchId ?? "main"}`;
  const languageStorageKey = `language:${data.restaurant.slug}`;
  const products = data.products;
  const activeProduct = productSlug
    ? products.find((product) => isProductRouteMatch(product, productSlug))
    : undefined;
  const t = translations[language];
  const showPrices = data.restaurant.showPrices ?? true;
  const publicUi = data.theme?.publicUi as PublicThemeUiSettings | undefined;
  const whatsappOrderingEnabled = publicUi?.whatsappOrderingEnabled !== false;
  const firstBranch = branchId
    ? data.restaurant.branches?.find(branch => branch.id === branchId)
    : data.restaurant.branches?.[0];
  const publicPath = (pathname = "") => withSelectedBranch(
    restaurantPath(data.restaurant.slug, pathname, useSubdomainRoutes),
    branchId
  );

  const navigateTo = useCallback((href: string) => {
    href = withSelectedBranch(href, branchId);
    if (shell?.navigate(href)) return;
    rememberPublicNavigation(href, data.restaurant.slug);
    window.dispatchEvent(new Event("app:navigation-start"));
    router.push(href);
  }, [shell, data.restaurant.slug, router, branchId]);
  useLayoutEffect(() => {
    const scroll = commitPublicNavigation(data.restaurant.slug);
    if (view === "menu") {
      // A fresh category link is aligned by MenuView. A saved history entry
      // takes precedence. Wait for content height if the SSR list is still growing.
      let settledTimer = 0;
      const capture = () => {
        window.clearTimeout(settledTimer);
        saveMenuPosition(data.restaurant.slug, window.scrollY);
      };
      const onScroll = () => {
        window.clearTimeout(settledTimer);
        settledTimer = window.setTimeout(capture, 120);
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("scrollend", capture);
      const onVisibility = () => { if (document.visibilityState === "hidden") capture(); };
      window.addEventListener("pagehide", capture);
      document.addEventListener("visibilitychange", onVisibility);
      const controller = new AbortController();
      let observer: ResizeObserver | undefined;
      const nativeRestoration = history.scrollRestoration;
      const stop = () => { observer?.disconnect(); controller.abort(); };
      if (scroll !== undefined) {
        // This entry has an exact offset. Native load-time restoration could
        // otherwise replay the preceding reload's position after hydration.
        history.scrollRestoration = "manual";
        const restore = () => {
          if (Math.abs(window.scrollY - scroll) > 1) window.scrollTo({ top: scroll, behavior: "instant" });
          if (Math.abs(window.scrollY - scroll) <= 1) observer?.disconnect();
        };
        observer = new ResizeObserver(restore);
        observer.observe(document.body);
        if (document.readyState !== "complete") {
          window.addEventListener("pageshow", restore, { once: true, signal: controller.signal });
        }
        for (const event of ["pointerdown", "touchstart", "wheel", "keydown"]) {
          window.addEventListener(event, stop, { passive: true, signal: controller.signal });
        }
        restore();
      }
      return () => {
        stop();
        if (scroll !== undefined) history.scrollRestoration = nativeRestoration;
        window.clearTimeout(settledTimer);
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("scrollend", capture);
        window.removeEventListener("pagehide", capture);
        document.removeEventListener("visibilitychange", onVisibility);
      };
    }
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        window.scrollTo({ top: scroll ?? 0, behavior: "instant" });
      });
    });
    return () => { window.cancelAnimationFrame(first); window.cancelAnimationFrame(second); };
  }, [view, productSlug, data.restaurant.slug]);
  const openingHours = drawerOpen && openSection === "hours" ? formatOpeningHours(firstBranch?.openingHours, language) : null;
  const allBuilderSections = data.menus?.flatMap((menu) => menu.pages?.flatMap((page) => page.sections ?? []) ?? []) ?? [];
  const hasHomeSections = publicTemplate(data) !== "cafe" && (!data.menus?.length || allBuilderSections.some((section) =>
    ["HERO", "MOOD_STRIP", "FEATURED_PRODUCTS"].includes(section.type) && section.isActive !== false
  ));
  const requestedView = view === "home" && !hasHomeSections ? "menu" : view;
  const activeView = !whatsappOrderingEnabled && requestedView === "cart"
    ? hasHomeSections ? "home" : "menu"
    : requestedView;
  const showMenuNavItem = Boolean(data.products.length || data.categories.length);
  useEffect(() => { if (activeView === "menu") setMenuVisited(true); }, [activeView]);
  useEffect(() => {
    if (activeView !== "home" && activeView !== "menu" && activeView !== "product") {
      leaveTrackedProduct();
      return;
    }
    let recorded = false;
    const record = () => {
      if (recorded || document.visibilityState !== "visible") return;
      recorded = true;
      const slug = data.restaurant.slug;
      if (activeView === "product") {
        if (activeProduct?.slug) trackVisibleView({ slug, type: "PRODUCT_VIEWED",
          path: `/m/${slug}/product/${activeProduct.slug}`,
          metadata: { productId: activeProduct.id ?? undefined, productSlug: activeProduct.slug } });
      } else {
        trackVisibleView({ slug, type: "MENU_VIEWED", path: `/m/${slug}${activeView === "menu" ? "/menu" : ""}` });
      }
    };
    record();
    document.addEventListener("visibilitychange", record);
    return () => document.removeEventListener("visibilitychange", record);
  }, [activeView, data.restaurant.slug, activeProduct?.slug]);
  const showBottomNav = [hasHomeSections, showMenuNavItem].filter(Boolean).length > 1;
  const isSingleMenuPage = activeView === "menu" && !hasHomeSections && (showMenuNavItem || publicTemplate(data) === "cafe");
  const templateKey = publicTemplate(data);
  const bottomNavVariant = footerVariant(data);

  useEffect(() => {
    setCartLoaded(false);
    if (!whatsappOrderingEnabled) {
      setCart([]);
      window.localStorage.removeItem(storageKey);
      setCartLoaded(true);
      return;
    }
    const prefix = `cart:${data.restaurant.slug}`;
    const previousKeys = branchId ? [`${prefix}:branch:${branchId}`, ...(soleBranch ? [prefix + ":main"] : [])] : [];
    const stored = readScopedStorage(window.localStorage, storageKey, previousKeys, (raw, key) =>
      key !== prefix + ":main" || canAssignRestaurantCart(raw, data.restaurant.slug, data.restaurant.currency ?? "ل.س", data.products));
    setCart(restoreCartStorage(stored, data.restaurant.slug, data.restaurant.currency ?? "ل.س"));
    setCartLoaded(true);
  }, [data.restaurant.currency, data.restaurant.slug, storageKey, whatsappOrderingEnabled, branchId, soleBranch]);

  useEffect(() => {
    const stored = window.localStorage.getItem(languageStorageKey);
    if (stored === "ar" || stored === "en") {
      setLanguage(stored);
    }
  }, [languageStorageKey]);

  useEffect(() => {
    if (!cartLoaded || !whatsappOrderingEnabled) {
      return;
    }
    try {
      window.localStorage.setItem(storageKey, serializeCartStorage(cart, data.restaurant.slug));
    } catch {
      // Storage can be unavailable or full; the in-memory cart remains usable.
    }
  }, [cart, cartLoaded, data.restaurant.slug, storageKey, whatsappOrderingEnabled]);

  useEffect(() => {
    if (!cartLoaded || (activeView !== "cart" && activeView !== "menu")) return;
    const generation = ++cartRecheckGeneration.current;
    const lines = cartRef.current.filter((item): item is NetworkCartItem => item.mode === "NETWORK");
    if (!lines.length) return;
    setCart((current) => current.map((item) => item.mode === "NETWORK" ? { ...item, status: "CHECKING" } : item));
    for (const line of lines) {
      const requestId = nextLineQuoteRequest(line.lineId);
      void getPublicProductQuote(line.restaurantSlug, line.productId, line.selection, undefined, branchId)
        .then((quote) => {
          if (cartRecheckGeneration.current !== generation || lineQuoteRequests.current.get(line.lineId) !== requestId) return;
          setCart((current) => current.map((item) => item.mode === "NETWORK" && item.lineId === line.lineId && item.identity === line.identity
            ? applyNetworkRecheck(item, quote) : item));
        })
        .catch((error: unknown) => {
          if (cartRecheckGeneration.current !== generation || lineQuoteRequests.current.get(line.lineId) !== requestId) return;
          const known = error instanceof PublicProductQuoteError ? error : null;
          setCart((current) => current.map((item) => item.mode === "NETWORK" && item.lineId === line.lineId && item.identity === line.identity
            ? { ...item, status: known?.status && known.status < 500 ? "INVALID" : "OFFLINE",
              proposedQuote: undefined,
              issues: known?.issues.length ? known.issues : [{ code: known?.code ?? "QUOTE_NETWORK_FAILURE", path: "$cart", message: known?.message ?? "Quote service is unavailable." }] }
            : item));
        });
    }
    return () => { cartRecheckGeneration.current += 1; };
  }, [activeView, cartLoaded, data.restaurant.slug, data.products]);

  useEffect(() => {
    window.localStorage.setItem(languageStorageKey, language);
  }, [language, languageStorageKey]);

  useEffect(() => {
    const manifest = {
      name: `${data.restaurant.name} Menu`,
      short_name: data.restaurant.name || "Menu",
      start_url: publicPath(),
      scope: restaurantPath(data.restaurant.slug, "/", useSubdomainRoutes),
      display: "standalone",
      background_color: "#ffffff",
      theme_color: data.theme?.colors?.primary ?? "#e51f2a",
      dir: language === "ar" ? "rtl" : "ltr",
      lang: language,
      icons: [
        {
          src: data.restaurant.logoUrl || "/assets/public/menu-home.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "any maskable"
        }
      ]
    };
    const href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: "application/manifest+json" }));
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');

    if (!link) {
      link = document.createElement("link");
      link.rel = "manifest";
      document.head.appendChild(link);
    }

    const previousHref = link.href;
    link.href = href;

    return () => {
      link.href = previousHref;
      URL.revokeObjectURL(href);
    };
  }, [data.restaurant.logoUrl, data.restaurant.name, data.restaurant.slug, data.theme?.colors?.primary, language, useSubdomainRoutes]);


  useEffect(() => {
    if (activeView !== "menu") {
      setMenuNested(false);
    }
  }, [activeView]);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }

    const opener=document.activeElement as HTMLElement|null;
    drawerRef.current?.querySelector<HTMLButtonElement>(".drawer-close")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {setDrawerOpen(false);setOpenSection(null);}
      if (event.key === "Tab") {
        const controls=Array.from(drawerRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled)')??[]).filter(el=>el.getClientRects().length>0);
        const first=controls[0],last=controls.at(-1);
        if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}
      }
    };
    window.addEventListener("keydown",onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      window.removeEventListener("keydown",onKey);
      if(opener?.isConnected) opener.focus();
      document.body.style.overflow = previousOverflow;
    };
  }, [drawerOpen]);

  useEffect(() => {
    if (activeView !== "product" || hasSavedPublicScroll(data.restaurant.slug)) {
      return;
    }

    const frame = window.requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => window.cancelAnimationFrame(frame);
  }, [activeView, productSlug]);

  const legacyCart = cart.filter((item): item is LegacyCartItem => item.mode === "LEGACY");
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  function addNetworkQuote(product: PublicProduct, quote: PublicProductQuoteResponse, editingLineId?: string, quantity = 1, note?: string) {
    if (product.blocked || !showPrices || !whatsappOrderingEnabled || data.networkWhatsappCheckoutEnabled !== true
      || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) return false;
    const lineId = createNetworkCartLineId(cartRef.current.map((item) => item.lineId));
    const incoming = networkCartItemFromQuote({ product, restaurantSlug: data.restaurant.slug, quote, lineId });
    if (!incoming) return false;
    const previous = editingLineId ? cartRef.current.find((item) => item.mode === "NETWORK" && item.lineId === editingLineId) : undefined;
    incoming.note = note ?? previous?.note;
    const remainingUnits = cartRef.current.reduce((sum, item) => sum + item.quantity, 0) - (previous?.quantity ?? 0);
    if (remainingUnits + quantity > 100) return false;
    if (editingLineId) nextLineQuoteRequest(editingLineId);
    const matched = cartRef.current.find((item) => item.mode === "NETWORK" && item.identity === incoming.identity && (item.note ?? "") === (incoming.note ?? ""));
    if (matched) nextLineQuoteRequest(matched.lineId);
    setCart((current) => addOrEditNetworkCartItem(current, incoming, editingLineId, quantity));
    return true;
  }

  const addToCart = useCallback((product: PublicProduct) => {
    if (product.blocked || !whatsappOrderingEnabled || isNetworkProduct(product)) {
      return;
    }
    const price = legacyProductPrice(product);
    if (price === null) return;

    setCart((current) => {
      const existing = current.find((item) => item.mode === "LEGACY" && item.slug === product.slug);
      return putLegacyCartItem(current, product, price, productImage(product), (existing?.quantity ?? 0) + 1);
    });
  }, [whatsappOrderingEnabled]);

  const setProductQuantity = useCallback((product: PublicProduct, quantity: number) => {
    if (product.blocked || !whatsappOrderingEnabled || isNetworkProduct(product)) {
      return;
    }
    const price = legacyProductPrice(product);
    if (price === null) return;

    setCart((current) => putLegacyCartItem(current, product, price, productImage(product), Math.max(0, quantity)));
  }, [whatsappOrderingEnabled]);

  function updateCartItem(lineId: string, quantity: number) {
    setCart((current) => updateCartLineQuantity(current, lineId, quantity));
  }

  function updateCartNote(lineId: string, note: string) {
    setCart((current) => updateCartLineNote(current, lineId, note));
  }

  function removeCartItem(lineId: string) {
    nextLineQuoteRequest(lineId);
    setCart((current) => current.filter((item) => item.lineId !== lineId));
  }

  function getCartQuantity(slug: string) {
    return cart.find((item) => item.mode === "LEGACY" && item.slug === slug)?.quantity ?? 0;
  }

  async function acceptNetworkPrice(lineId: string): Promise<NetworkCartItem | null> {
    const item = cartRef.current.find((candidate): candidate is NetworkCartItem => candidate.mode === "NETWORK" && candidate.lineId === lineId);
    if (!item || item.status !== "CHANGED") return null;
    const requestId = nextLineQuoteRequest(lineId);
    try {
      const quote = await getPublicProductQuote(item.restaurantSlug, item.productId, item.proposedSelection ?? item.selection, undefined, branchId);
      if (lineQuoteRequests.current.get(lineId) !== requestId) return null;
      const accepted = acceptNetworkRecheck(item, quote);
      setCart((current) => current.map((candidate) => candidate.mode === "NETWORK" && candidate.lineId === lineId && candidate.identity === item.identity
        ? acceptNetworkRecheck(candidate, quote) : candidate));
      return accepted;
    } catch (error) {
      if (lineQuoteRequests.current.get(lineId) !== requestId) return null;
      const known = error instanceof PublicProductQuoteError ? error : null;
      const invalid = { ...item, status: known?.status && known.status < 500 ? "INVALID" as const : "OFFLINE" as const,
        proposedQuote: undefined, proposedSelection: undefined, issues: known?.issues.length ? known.issues : [{ code: known?.code ?? "QUOTE_NETWORK_FAILURE", path: "$cart", message: known?.message ?? "Quote service is unavailable." }] };
      setCart((current) => current.map((candidate) => candidate.mode === "NETWORK" && candidate.lineId === lineId && candidate.identity === item.identity
        ? invalid
        : candidate));
      return invalid;
    }
  }

  async function retryNetworkLine(lineId: string): Promise<NetworkCartItem | null> {
    const item = cartRef.current.find((candidate): candidate is NetworkCartItem => candidate.mode === "NETWORK" && candidate.lineId === lineId);
    if (!item || recheckBusyLines.current.has(lineId)) return null;
    recheckBusyLines.current.add(lineId);
    const requestId = nextLineQuoteRequest(lineId);
    setCart((current) => current.map((candidate) => candidate.mode === "NETWORK" && candidate.lineId === lineId ? { ...candidate, status: "CHECKING" } : candidate));
    try {
      let quote: PublicProductQuoteResponse;
      let rebased = null;
      try {
        quote = await getPublicProductQuote(item.restaurantSlug, item.productId, item.selection, undefined, branchId);
      } catch (error) {
        if (!(error instanceof PublicProductQuoteError)
          || !["CONFIGURATION_REVISION_CHANGED", "LINKED_CONFIGURATION_REVISION_CHANGED"].includes(error.code)) throw error;
        const current = await getPublicProductConfiguration(item.restaurantSlug, item.productId, undefined, branchId);
        if (!current.orderable) throw error;
        rebased = rebaseSelectionRevisions(item.selection, current.configuration,
          new Map(current.linkedProducts.map((source) => [source.productId, source])));
        if (!rebased) throw error;
        quote = await getPublicProductQuote(item.restaurantSlug, item.productId, rebased, undefined, branchId);
      }
      if (lineQuoteRequests.current.get(lineId) !== requestId) return null;
      const refreshed = rebased ? applyRebasedNetworkRecheck(item, quote, rebased) : applyNetworkRecheck(item, quote);
      setCart((current) => current.map((candidate) => candidate.mode === "NETWORK" && candidate.lineId === lineId && candidate.identity === item.identity
        ? rebased ? applyRebasedNetworkRecheck(candidate, quote, rebased) : applyNetworkRecheck(candidate, quote) : candidate));
      return refreshed;
    } catch (error) {
      if (lineQuoteRequests.current.get(lineId) !== requestId) return null;
      const known = error instanceof PublicProductQuoteError ? error : null;
      const invalid = { ...item, status: known?.status && known.status < 500 ? "INVALID" as const : "OFFLINE" as const,
        proposedQuote: undefined, proposedSelection: undefined, issues: known?.issues.length ? known.issues : [{ code: known?.code ?? "QUOTE_NETWORK_FAILURE", path: "$cart", message: known?.message ?? "Quote service is unavailable." }] };
      setCart((current) => current.map((candidate) => candidate.mode === "NETWORK" && candidate.lineId === lineId && candidate.identity === item.identity
        ? invalid
        : candidate));
      return invalid;
    } finally {
      recheckBusyLines.current.delete(lineId);
    }
  }

  function requestMenuBack() {
    setMenuNested(false);
    setMenuBackSignal((current) => current + 1);
  }

  function goToRestaurantHome() {
    navigateTo(publicPath());
  }

  function openDrawer() {
    setOpenSection(null);
    setDrawerOpen(true);
  }

  function closeDrawer() {
    setDrawerOpen(false);
    setOpenSection(null);
  }


  const socialLinks = sidebarSocialLinks(data.restaurant);

  function normalizeCheckoutDetails(details?: CheckoutDetails): CheckoutDetails | undefined {
    if (!details) return undefined;

    return {
      fulfillmentType: details.fulfillmentType,
      deliveryArea: details.deliveryArea?.trim(),
      deliveryNear: details.deliveryNear?.trim(),
      deliveryBeside: details.deliveryBeside?.trim(),
      orderNote: details.orderNote?.trim(),
      pickupTime: details.pickupTime?.trim()
    };
  }

  function checkoutDetailsMessage(details?: CheckoutDetails) {
    if (!details) return "";

    const lines = [
      details.fulfillmentType ? `طريقة الاستلام: ${details.fulfillmentType === "delivery" ? "توصيل دليفري" : "استلام من المطعم"}` : null,
      details.fulfillmentType === "delivery" && details.deliveryArea ? `المنطقة: ${details.deliveryArea}` : null,
      details.fulfillmentType === "delivery" && details.deliveryNear ? `قريب من: ${details.deliveryNear}` : null,
      details.fulfillmentType === "delivery" && details.deliveryBeside ? `جانب: ${details.deliveryBeside}` : null,
      details.fulfillmentType === "pickup" && details.pickupTime ? `وقت الاستلام: ${details.pickupTime}` : null,
      details.orderNote ? `ملاحظة الطلب: ${details.orderNote}` : null
    ].filter(Boolean);

    return lines.length ? `\n\n${lines.join("\n")}` : "";
  }

  async function sendWhatsappOrder(details?: CheckoutDetails) {
    if (!whatsappOrderingEnabled || !cart.length || cartNeedsPreviewGate(cart, products) || orderSubmittingRef.current) {
      return;
    }

    orderSubmittingRef.current = true;
    setOrderSubmitting(true);
    setOrderMessage(null);
    const checkoutDetails = normalizeCheckoutDetails(details);
    const request = {
      ...(branchId && firstBranch?.slug
        ? { branchSlug: firstBranch.slug } : {}),
      fulfillmentType: checkoutDetails?.fulfillmentType,
      deliveryArea: checkoutDetails?.deliveryArea,
      deliveryNear: checkoutDetails?.deliveryNear,
      deliveryBeside: checkoutDetails?.deliveryBeside,
      orderNote: checkoutDetails?.orderNote,
      pickupTime: checkoutDetails?.pickupTime,
      items: legacyCart.map((item) => ({
        productSlug: item.slug,
        productId: item.productId,
        expectedUnitPrice: item.priceText ?? String(item.price),
        quantity: item.quantity,
        ...(item.note?.trim() ? { note: item.note.trim() } : {})
      }))
    };
    const tab = window.open("about:blank", "_blank");
    if (tab) tab.opener = null;

    try {
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(request)));
      const fingerprint = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
      const attemptKey = `whatsapp-attempt:${storageKey}:${fingerprint}`;
      const idempotencyKey = sessionStorage.getItem(attemptKey) ?? clientUuid();
      sessionStorage.setItem(attemptKey, idempotencyKey);
      const response = await fetch(`${PUBLIC_API_BASE_URL}/public/menus/${data.restaurant.slug}/orders/whatsapp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...request, idempotencyKey })
      });
      const payload = await response.json().catch(() => null) as { data?: { whatsappUrl?: string; orderNumber?: string }; whatsappUrl?: string; message?: string } | null;
      const nextWhatsappUrl = payload?.data?.whatsappUrl ?? payload?.whatsappUrl;

      if (!response.ok || !nextWhatsappUrl?.startsWith("https://wa.me/")) {
        throw new Error(payload?.message ?? "WhatsApp order failed");
      }
      try {
        if (tab) tab.location.href = nextWhatsappUrl;
        else window.location.href = nextWhatsappUrl;
        sessionStorage.removeItem(attemptKey);
      } catch {
        setOrderMessage(language === "ar"
          ? `حُفظ الطلب رقم ${payload?.data?.orderNumber ?? ""}، لكن تعذّر فتح WhatsApp. اضغط مجددًا لإعادة فتحه دون طلب جديد.`
          : "The order was saved, but WhatsApp could not open. Tap again to retry without a new order.");
      }
    } catch {
      tab?.close();
      setOrderMessage(t.orderError);
      // A failed server checkout must never fall back to stale browser prices.
    } finally {
      orderSubmittingRef.current = false;
      setOrderSubmitting(false);
    }
  }

  return (
    <MenuLanguageContext.Provider value={language}>
    <ThumbnailContext.Provider value={thumbnails}>
    <div
      className={`public-screen view-${activeView} template-${templateKey} footer-${bottomNavVariant} ${showPrices ? "" : "prices-hidden"} ${showBottomNav ? "" : "no-bottom-nav"} ${activeView === "menu" && menuNested ? "menu-nested" : ""}`}
      onClickCapture={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const card = event.target instanceof Element ? event.target.closest("a,button") : null;
        if (card) {
          const img = card.querySelector<HTMLImageElement>("img[data-product-image-key]");
          selection.current = img?.dataset.productImageKey && img.srcset && img.currentSrc && img.complete && img.naturalWidth > 0
            ? { key: img.dataset.productImageKey, url: img.currentSrc } : null;
        }
        const link = event.target instanceof Element ? event.target.closest("a") : null;
        if (!link || link.hasAttribute("download") || link.target && link.target !== "_self") return;
        const url = new URL(link.href, window.location.href);
        if (url.origin === location.origin) {
          if (shell?.navigate(url.pathname + url.search + url.hash)) {
            event.preventDefault(); event.stopPropagation();
          } else rememberPublicNavigation(url.pathname + url.search, data.restaurant.slug);
        }
      }}
      dir={language === "ar" ? "rtl" : "ltr"}
      onContextMenu={(event) => event.preventDefault()}
      style={cssVars(data.theme)}
    >
      {activeView !== "product" ? <header className="public-header">
        {activeView === "cart" ? (
          <PublicBackButton locale={language} onClick={() => navigateBack(publicPath(), navigateTo)} />
        ) : activeView === "menu" && menuNested ? (
          <PublicBackButton locale={language} onClick={requestMenuBack} />
        ) : isSingleMenuPage ? (
          <button className="public-header-menu-button public-nav-control" onClick={openDrawer} aria-label={t.menu}>
            <Menu size={24} />
          </button>
        ) : activeView === "menu" ? (
          <PublicBackButton locale={language} onClick={goToRestaurantHome} />
        ) : (
          <button className="public-nav-control" onClick={openDrawer} aria-label={t.menu}>
            <Menu size={24} />
          </button>
        )}
        <p className={isSingleMenuPage ? "public-header-title single-menu-title" : "public-header-title"}>
          {activeView === "cart" ? (
            "تأكيد الطلب"
          ) : templateKey === "vertigo" && activeView === "home" ? (
            ""
          ) : templateKey === "vertigo" && activeView === "menu" ? (
            `أهلاً وسهلاً في ${data.restaurant.name}`
          ) : isSingleMenuPage ? (
            <span className="restaurant-name">{data.restaurant.name.trim() || t.menu}</span>
          ) : (
            t.chooseCategory
          )}
        </p>
        <PublicHeaderLogo src={data.restaurant.logoUrl} name={data.restaurant.name} homeHref={publicPath()} restaurantSlug={data.restaurant.slug} locale={language} />
      </header> : null}

      {activeView === "menu" || menuVisited ? (
        <PersistentMenuView
          active={activeView === "menu"}
          cartLoaded={cartLoaded}
          query={routeSearch.toString()}
          data={data}
          addToCart={addToCart}
          setProductQuantity={setProductQuantity}
          getCartQuantity={getCartQuantity}
          cart={cart}
          updateCartItem={updateCartItem}
          onNetworkQuote={(product, quote, quantity) => addNetworkQuote(product, quote, undefined, quantity)}
          networkCheckoutEnabled={data.networkWhatsappCheckoutEnabled === true}
          language={language}
          t={t}
          showPrices={showPrices}
          whatsappOrderingEnabled={whatsappOrderingEnabled}
          menuBackSignal={menuBackSignal}
          onNestedChange={setMenuNested}
          navigateTo={navigateTo}
          useSubdomainRoutes={useSubdomainRoutes}
        />
      ) : null}
      {hasHomeSections && (activeView === "home" || homeVisited) ? (
        <HomeView key={data.restaurant.slug} active={activeView === "home"} data={data} addToCart={addToCart} t={t} showPrices={showPrices} whatsappOrderingEnabled={whatsappOrderingEnabled} useSubdomainRoutes={useSubdomainRoutes} />
      ) : null}
      {activeView === "product" && activeProduct ? (
        <ProductView
          key={activeProduct.id ?? activeProduct.slug}
          data={data}
          product={activeProduct}
          addToCart={addToCart}
          setProductQuantity={setProductQuantity}
          getCartQuantity={getCartQuantity}
          cartCount={cartCount}
          cart={cart}
          onNetworkQuote={(quote, editingLineId, quantity) => addNetworkQuote(activeProduct, quote, editingLineId, quantity)}
          t={t}
          language={language}
          showPrices={showPrices}
          whatsappOrderingEnabled={whatsappOrderingEnabled}
          networkWhatsappCheckoutEnabled={data.networkWhatsappCheckoutEnabled === true && whatsappOrderingEnabled}
          navigateTo={navigateTo}
          useSubdomainRoutes={useSubdomainRoutes}
        />
      ) : activeView === "product" ? (
        <MissingProduct homeHref={publicPath()} ar={language==="ar"}>
          <PublicBackButton locale={language} onClick={() => navigateBack(publicPath(), navigateTo)} />
          <strong dir="auto">{data.restaurant.name}</strong>
          <PublicHeaderLogo src={data.restaurant.logoUrl} name={data.restaurant.name} homeHref={publicPath()}
            restaurantSlug={data.restaurant.slug} locale={language} />
        </MissingProduct>
      ) : activeView === "cart" ? (
        <CartView
          data={data}
          cart={cart}
          updateCartItem={updateCartItem}
          updateCartNote={updateCartNote}
          removeCartItem={removeCartItem}
          addToCart={addToCart}
          sendWhatsappOrder={sendWhatsappOrder}
          orderSubmitting={orderSubmitting}
          orderMessage={orderMessage}
          whatsappOrderingEnabled={whatsappOrderingEnabled}
          networkWhatsappCheckoutEnabled={data.networkWhatsappCheckoutEnabled === true && whatsappOrderingEnabled}
          language={language}
          acceptLegacyPrice={(lineId) => setCart(current => acceptLegacyCatalogPrice(current, lineId, data.products))}
          acceptNetworkPrice={acceptNetworkPrice}
          retryNetworkLine={retryNetworkLine}
          saveNetworkEdit={(product, quote, lineId, quantity, note) => addNetworkQuote(product, quote, lineId, quantity, note)}
          t={t}
          showPrices={showPrices}
          useSubdomainRoutes={useSubdomainRoutes}
        />
      ) : null}

      {whatsappOrderingEnabled && cartCount > 0 && activeView !== "cart" && activeView !== "product" ? (
        <Link href={publicPath("/cart")} className={`sticky-cart-button ${showPrices ? "" : "prices-hidden"}`}>
          <ShoppingCart size={20} />
          <span>{t.viewCart}</span>
          <b>{cartCount}</b>
        </Link>
      ) : null}

      <BottomNav
        slug={data.restaurant.slug}
        active={activeView}
        t={t}
        showHome={hasHomeSections}
        showMenu={showMenuNavItem}
        useSubdomainRoutes={useSubdomainRoutes}
      />


      {drawerOpen ? <button className="public-drawer-backdrop" type="button" onClick={closeDrawer} aria-label={t.close} /> : null}

      {drawerOpen ? (
        <aside className="public-drawer" ref={drawerRef} dir={language === "ar" ? "rtl" : "ltr"} lang={language}>
          <button className="drawer-close" onClick={closeDrawer} aria-label={t.close}>
            <X size={24} />
          </button>
          {data.restaurant.logoUrl ? (
            <PublicImage className="public-drawer-logo" src={data.restaurant.logoUrl} alt={data.restaurant.name} sizes="96px" />
          ) : (
            <span className="public-drawer-logo" />
          )}
          <DrawerSocialLinks links={socialLinks} onNavigate={closeDrawer} />
          {(data.restaurant.branches?.length ?? 0) > 1 ? (
            <a className="os-change-branch"
              href={restaurantPath(data.restaurant.slug, "/branches", useSubdomainRoutes)}>
              {language === "ar" ? "تغيير الفرع" : "Change branch"}
            </a>
          ) : null}

          <div className="drawer-language"><span>{t.language}</span><div role="group" aria-label={t.language} className="drawer-language-control" dir="ltr">
            {(["ar","en"] as const).map(value=><button type="button" key={value} aria-pressed={language===value} onClick={()=>setLanguage(value)}>{value.toUpperCase()}</button>)}
          </div></div>
          {(["hours", ...(aboutInfo.visible ? ["about"] : []), "feedback"] as Array<"hours"|"about"|"feedback">).map(section=><section className="drawer-section" key={section}>
            <button type="button" className="drawer-section-toggle" aria-expanded={openSection===section} aria-controls={`drawer-${section}`} onClick={()=>setOpenSection(current=>current===section?null:section)}>
              <span>{section==="hours"?t.hours:section==="about"?(language==="ar"?"من نحن":"About us"):(language==="ar"?"التقييم والشكاوي":"Ratings & feedback")}</span><ChevronDown className="drawer-chevron" aria-hidden="true" size={16}/>
            </button>
            <div id={`drawer-${section}`} className="drawer-section-content" hidden={openSection!==section}>
              {section==="hours"?<div className="drawer-hours-list">{openingHours?.length?openingHours.map((row,index)=>{
                const separator=row.indexOf(":");return <div className="drawer-hours-row" key={index}><span>{row.slice(0,separator)}</span><span dir="auto">{row.slice(separator+1).trim()}</span></div>;
              }):<p>{language==="ar"?"لا توجد أوقات دوام محددة":"No opening hours provided"}</p>}</div>:<PublicInfoContent drawerAbout kind={section} restaurant={data.restaurant} language={language}/>}
            </div>
          </section>)}
          <small>Version 0.1.0+12</small>
        </aside>
      ) : null}
    </div>
    </ThumbnailContext.Provider>
    </MenuLanguageContext.Provider>
  );
}

function HomeView({
  active,
  data,
  addToCart,
  t,
  showPrices,
  whatsappOrderingEnabled,
  useSubdomainRoutes
}: {
  active: boolean;
  data: PublicMenuData;
  addToCart: (product: PublicProduct) => void;
  t: PublicTranslations;
  showPrices: boolean;
  whatsappOrderingEnabled: boolean;
  useSubdomainRoutes: boolean;
}) {
  const home = useRef<HTMLElement>(null);
  const visibleSlots = useRef(new Set<string>());
  useEffect(() => {
    const root = home.current;
    if (!active || !root) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const slot = (entry.target as HTMLElement).dataset.homeSlot;
        if (slot && !entry.isIntersecting) visibleSlots.current.delete(slot);
      }
      for (const entry of entries) {
        const slot = (entry.target as HTMLElement).dataset.homeSlot;
        if (slot && entry.isIntersecting && visibleSlots.current.size < 6) visibleSlots.current.add(slot);
      }
    });
    visibleSlots.current.clear();
    root.querySelectorAll("[data-home-slot]").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [active, data]);
  const featured = data.products.filter(isFeatured);
  const popular = data.products.filter(isPopular);
  const newProducts = data.products.filter(isNew).slice(0, 10);
  const allPages = data.menus?.flatMap((menu) => menu.pages ?? []) ?? [];
  const homePage = allPages.find((page) => page.isHome && page.sections?.some((section) => section.type === "HERO" && section.isActive !== false))
    ?? allPages.find((page) => page.isHome)
    ?? allPages[0];
  const heroSection = homePage?.sections?.find((section) => section.type === "HERO" && section.isActive !== false);
  const featuredSection = homePage?.sections?.find((section) => section.type === "FEATURED_PRODUCTS" && section.isActive !== false);
  const moodSection = homePage?.sections?.find((section) => section.type === "MOOD_STRIP" && section.isActive !== false);
  const moodKeys = useMemo(() => {
    if (!moodSection) return new Set<string>();
    const categories = new Map(data.categories.map(category => [category.slug, category.name]));
    return new Set(data.products.flatMap(product => {
      const slug = product.category?.slug ?? product.categorySlug ?? "";
      return [...productMoodKeys(product), slug, product.category?.name, categories.get(slug)].map(normalizeMenuKey);
    }));
  }, [moodSection, data.categories, data.products]);
  const moodItems: MoodItem[] = moodSection?.settings?.moodItems?.length
    ? moodSection.settings.moodItems
      .filter(item => item.label?.trim() && [item.key, item.label].some(key => key && moodKeys.has(normalizeMenuKey(key))))
      .map((item) => {
        const label = item.label.trim();
        const key = item.key?.trim() || label;
        return {
          key,
          label,
          href: moodMenuHref(data.restaurant.slug, key, useSubdomainRoutes),
          iconUrl: item.iconUrl,
          libraryImageTransform: item.libraryImageTransform,
          iconPosition: "manual",
          iconX: item.iconX,
          iconY: item.iconY,
          iconWidth: item.iconWidth,
          iconHeight: item.iconHeight,
          color: item.color,
          backgroundType: item.backgroundType,
          backgroundValue: item.backgroundValue,
          backgroundCss: item.backgroundCss,
          visualScrollEnabled: item.visualScrollEnabled
        };
      })
    : [];
  const shouldShowMoodStrip = Boolean(moodSection && moodItems.length > 0);
  const bannerHero = bannerSection(data.menus);
  const bannerSlides = bannerHero?.isActive !== false
    ? bannerHero?.settings?.adBanners?.filter((banner) => banner.imageUrl && banner.isActive !== false) ?? []
    : [];
  const homeReturnHref = restaurantPath(data.restaurant.slug, "/", useSubdomainRoutes);
  const isVertigo = publicTemplate(data) === "vertigo";
  const heroPromoClassName = [
    "hero-promo",
    bannerSlides.length ? "hero-promo-carousel" : "hero-promo-empty",
    isVertigo && bannerSlides.length === 1 ? "hero-promo-no-dots" : ""
  ].filter(Boolean).join(" ");
  const featuredCardVariant = featuredSection?.settings?.cardVariant ?? (isVertigo ? "featured-overlay-large" : "wide-image");
  const heroImageUrl = heroSection?.settings?.backgroundImageUrl || data.restaurant.heroImageUrl || data.restaurant.logoUrl || "";
  const heroTitle = heroSection?.settings?.title?.trim() ?? "";
  const heroSubtitle = heroSection?.settings?.subtitle?.trim() ?? "";
  const shouldShowVertigoHeroCopy = Boolean(heroTitle || heroSubtitle);
  const [activeBanner, setActiveBanner] = useState(0);
  const bannerTouchStartX = useRef<number | null>(null);

  useEffect(() => {
    setActiveBanner(0);
  }, [bannerSlides.length]);

  useEffect(() => {
    if (!active || bannerSlides.length <= 1) {
      return;
    }

    const timer = window.setTimeout(() => {
      setActiveBanner((current) => (current + 1) % bannerSlides.length);
    }, BANNER_AUTO_ADVANCE_MS);

    return () => window.clearTimeout(timer);
  }, [active, activeBanner, bannerSlides.length]);

  useEffect(() => { if (!active) setActiveBanner(0); }, [active]);

  function moveBanner(direction: -1 | 1) {
    if (bannerSlides.length <= 1) {
      return;
    }

    setActiveBanner((current) => (current + direction + bannerSlides.length) % bannerSlides.length);
  }

  function handleBannerTouchStart(event: TouchEvent<HTMLElement>) {
    bannerTouchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function handleBannerTouchEnd(event: TouchEvent<HTMLElement>) {
    const startX = bannerTouchStartX.current;
    bannerTouchStartX.current = null;

    if (startX === null) {
      return;
    }

    const endX = event.changedTouches[0]?.clientX ?? startX;
    const deltaX = endX - startX;

    if (Math.abs(deltaX) < 40) {
      return;
    }

    moveBanner(deltaX > 0 ? 1 : -1);
  }

  return (
    <main ref={home} className="public-content" hidden={!active} aria-hidden={active ? undefined : true}
      inert={!active}
      style={active ? undefined : { display: "none" }}>
      {active && isVertigo ? (
        <section className="vertigo-home-hero">
          {heroImageUrl ? <PublicImage src={heroImageUrl} alt={data.restaurant.name} fetchPriority="high" /> : null}
          {shouldShowVertigoHeroCopy ? (
            <div className="vertigo-hero-copy">
              {heroTitle ? <h1 dir="auto">{heroTitle}</h1> : null}
              {heroSubtitle ? <p dir="auto">{heroSubtitle}</p> : null}
            </div>
          ) : null}
        </section>
      ) : null}

      {active && shouldShowMoodStrip ? (
        <section className="mood-strip">
          <h1>
            <Flame size={18} />
            {t.moodToday}
          </h1>
          <div>
            {moodItems.map((item, index) => (
              <Link
                key={`${item.label}-${index}`}
                href={item.href}
                scroll
                onClick={() => window.scrollTo(0, 0)}
                className={`mood-chip ${item.visualScrollEnabled ? "visual-scroll" : ""}`}
                style={moodCardStyle(item)}
              >
                {item.iconUrl ? <PublicImage src={item.iconUrl} alt="" decorative sizes="32px"
                  style={item.libraryImageTransform ? libraryIconImageStyle("mood") : undefined} /> : null}
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      {active && <section
        className={heroPromoClassName}
        onTouchStart={handleBannerTouchStart}
        onTouchEnd={handleBannerTouchEnd}
      >
        {bannerSlides.length ? (
          <>
            <div className="hero-promo-track">
              {bannerSlides.map((banner, index) => {
                const href = bannerHref(data.restaurant.slug, banner, data.products, useSubdomainRoutes);
                const className = index === activeBanner ? "hero-promo-slide active" : "hero-promo-slide";
                const content = (
                  <>
                    <PublicImage src={banner.imageUrl} alt={banner.title || t.todayOffer}
                      sizes="(max-width: 430px) calc(100vw - 32px), 430px"
                      loading={index === activeBanner || index === 0 ? "eager" : "lazy"}
                      fetchPriority={index === 0 ? "high" : "low"} />
                    {banner.badge ? <span>{banner.badge}</span> : null}
                  </>
                );

                return href ? (
                  <Link
                    key={`${banner.imageUrl}-${index}`}
                    className={className}
                    href={href}
                    aria-hidden={index === activeBanner ? undefined : true}
                  >
                    {content}
                  </Link>
                ) : (
                  <div
                    key={`${banner.imageUrl}-${index}`}
                    className={className}
                    aria-hidden={index === activeBanner ? undefined : true}
                  >
                    {content}
                  </div>
                );
              })}
            </div>
            {!isVertigo || bannerSlides.length > 1 ? (
              <div className="hero-promo-dots" aria-label="بنرات الإعلان">
                {bannerSlides.map((banner, index) => (
                  <button
                    key={`${banner.imageUrl}-dot-${index}`}
                    type="button"
                    className={index === activeBanner ? "active" : ""}
                    onClick={() => setActiveBanner(index)}
                    aria-label={`البنر ${index + 1}`}
                  />
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </section>}

      {isVertigo && featuredCardVariant === "featured-overlay-large" ? (
        <VertigoFeaturedProducts
          title={featuredSection?.settings?.title || "الأصناف المميزة"}
          products={active ? featured : []}
          restaurantSlug={data.restaurant.slug}
          showPrices={showPrices}
          returnHref={homeReturnHref}
          t={t}
          useSubdomainRoutes={useSubdomainRoutes}
        />
      ) : popular.length > 0 ? (
      <ProductRail
        title={t.mostPopular}
        active={active}
        products={active ? popular : popular.filter(p => visibleSlots.current.has("rail:" + p.slug))}
        restaurantSlug={data.restaurant.slug}
        t={t}
        fillPlaceholders={false}
        showPrices={showPrices}
        showViewAll={false}
        returnHref={homeReturnHref}
        useSubdomainRoutes={useSubdomainRoutes}
      />
      ) : null}

      {!isVertigo && newProducts.length > 0 ? <section className="new-grid">
        <div className="rail-head">
          <h2>
            <Star size={16} />
            {t.newItems}
          </h2>
        </div>
        <div>
          {(active ? newProducts : newProducts.filter(p => visibleSlots.current.has("wide:" + p.slug))).map((product, index) => {
            return product ? (
            <Link key={`${product.id}-${product.slug}`} href={productHref(data.restaurant.slug, product, homeReturnHref, useSubdomainRoutes)} data-blocked={product.blocked} className="wide-product" data-home-slot={"wide:" + product.slug}>
              <ProductImageMedia product={product} sizes="201px" loading="lazy" />
              <b>{product.name}</b>
              {product.blocked ? <CardBadge product={product}/> : <span>{t.newTaste}</span>}
              <em>{t.mealDetails}</em>
            </Link>
            ) : (
              <span key={`featured-placeholder-${index}`} className="wide-product wide-product-placeholder" aria-hidden="true" />
            );
          })}
        </div>
      </section> : null}
    </main>
  );
}

function VertigoFeaturedProducts({
  title,
  products,
  restaurantSlug,
  showPrices,
  returnHref,
  t,
  useSubdomainRoutes
}: {
  title: string;
  products: PublicProduct[];
  restaurantSlug: string;
  showPrices: boolean;
  returnHref: string;
  t: PublicTranslations;
  useSubdomainRoutes: boolean;
}) {
  if (!products.length) {
    return null;
  }

  return (
    <section className="vertigo-featured-products">
      <div className="rail-head">
        <h2>{title}</h2>
        <Link href={restaurantPath(restaurantSlug, "/menu", useSubdomainRoutes)}>{t.viewAll}</Link>
      </div>
      <div>
        {products.slice(0, 6).map((product) => (
          <Link key={`${product.id}-${product.slug}`} href={productHref(restaurantSlug, product, returnHref, useSubdomainRoutes)} data-blocked={product.blocked} className="vertigo-feature-card">
            <ProductImageMedia product={product} sizes="(max-width: 430px) 50vw, 215px" loading="lazy" />
            <div>
              <b>{product.name}</b>
              {product.description ? <p>{product.description}</p> : null}
              {showPrices ? <ProductPrice price={productPrice(product)} currency={product.currency} priceFirst startingAt={product.productConfiguration?.priceDisplay === "STARTING_AT"} startingAtLabel={t.startingAt} /> : null}{product.blocked && <CardBadge product={product}/>}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

// Default shallow comparison includes every callback: no stale event closures.
const MenuProductCard = memo(function MenuProductCard({
  product, productListLayout, productClassName, imagePosition, quantity, showNetworkControl,
  showRowQuantityControls, showPrices, startingAtLabel, increaseDisabled,
  openProduct, prefetchConfiguration, setManagedNetworkProduct, setNewNetworkProduct,
  setProductQuantity, addToCart
}: {
  product: PublicProduct; productListLayout: CategoryProductListLayout; productClassName: string;
  imagePosition: number; quantity: number; showNetworkControl: boolean; showRowQuantityControls: boolean;
  showPrices: boolean; startingAtLabel: string; increaseDisabled: boolean;
  openProduct: (product: PublicProduct) => void; prefetchConfiguration: (product: PublicProduct) => void;
  setManagedNetworkProduct: (product: PublicProduct) => void; setNewNetworkProduct: (product: PublicProduct) => void;
  setProductQuantity: (product: PublicProduct, quantity: number) => void; addToCart: (product: PublicProduct) => void;
}) {
    // Keep the first screen in the server HTML. For stable-height list rows
    // further away, start photo delivery when scrolling brings the row near.
    const distant = imagePosition < 0 && productListLayout === "single" && !productClassName.includes("card-horizontal-contained");
    const photoSlot = useRef<HTMLSpanElement>(null);
    const [approached, setApproached] = useState(false);
    useEffect(() => {
      if (!distant || approached || !photoSlot.current) return;
      return observeRowPhoto(photoSlot.current, () => setApproached(true));
    }, [distant, approached]);
    const photo = <ProductImageMedia product={product} sizes={productListLayout === "double" ? "(max-width: 430px) 50vw, 215px" : "142px"}
      loading={imagePosition >= 0 ? "eager" : "lazy"}
      fetchPriority={imagePosition === 0 ? "high" : "low"} />;
    const price = showPrices && (!product.blocked || productPrice(product)!==null) ? <ProductPrice
    price={productPrice(product)}
    currency={product.currency}
    priceFirst={productListLayout === "double"}
    startingAt={product.productConfiguration?.priceDisplay === "STARTING_AT"}
    startingAtLabel={startingAtLabel}
            /> : null;
  const productContent = (
      <>
        <span className="menu-product-image-link" ref={photoSlot}>
          {!distant || approached || !productImage(product) ? photo : <noscript>{photo}</noscript>}
        </span>
        <div className="menu-product-copy">
          <b dir="auto">{product.name}</b>
          <p>{product.description}</p>
          {product.blocked ? <div className="availability-line">{price}<CardBadge product={product}/></div> : price}
        </div>
      </>
    );

    return (
      <article key={`${product.id}-${product.slug}`} data-blocked={product.blocked} className={productClassName} data-cart-mode={isNetworkProduct(product) ? "NETWORK" : "LEGACY"}
        onPointerEnter={(event) => { if (event.pointerType === "mouse") prefetchConfiguration(product); }}
        onFocus={() => prefetchConfiguration(product)}>
        <button type="button" className="menu-product-open" data-menu-open={product.slug} onClick={() => openProduct(product)}>
          {productContent}
        </button>
        {!product.blocked && showRowQuantityControls && showNetworkControl ? (
          <QuantityControl
            className="menu-product-quantity"
            compactIcons
            increaseSlug={product.slug}
            quantity={quantity}
            onDecrease={() => setManagedNetworkProduct(product)}
            onIncrease={() => setNewNetworkProduct(product)}
            label={product.name}
            increaseDisabled={increaseDisabled}
          />
        ) : showRowQuantityControls && !isNetworkProduct(product) && hasLegacyOrderPrice(product) ? (
          <QuantityControl
            className="menu-product-quantity"
            compactIcons
            increaseSlug={product.slug}
            quantity={quantity}
            onDecrease={() => setProductQuantity(product, quantity - 1)}
            onIncrease={() => addToCart(product)}
            label={product.name}
          />
        ) : null}
      </article>
    );
});

function MenuView({
  cartLoaded,
  active,
  query,
  data,
  addToCart,
  setProductQuantity,
  getCartQuantity,
  cart,
  updateCartItem,
  onNetworkQuote,
  networkCheckoutEnabled,
  language,
  t,
  showPrices,
  whatsappOrderingEnabled,
  menuBackSignal,
  onNestedChange,
  navigateTo,
  useSubdomainRoutes
}: {
  cartLoaded: boolean;
  active: boolean;
  query: string;
  data: PublicMenuData;
  addToCart: (product: PublicProduct) => void;
  setProductQuantity: (product: PublicProduct, quantity: number) => void;
  getCartQuantity: (slug: string) => number;
  cart: CartItem[];
  updateCartItem: (lineId: string, quantity: number) => void;
  onNetworkQuote: (product: PublicProduct, quote: PublicProductQuoteResponse, quantity: number) => boolean;
  networkCheckoutEnabled: boolean;
  language: PublicLanguage;
  t: PublicTranslations;
  showPrices: boolean;
  whatsappOrderingEnabled: boolean;
  menuBackSignal: number;
  onNestedChange: (nested: boolean) => void;
  navigateTo: (href: string) => void;
  useSubdomainRoutes: boolean;
}) {
  const menuElement = useRef<EarlyMenuElement>(null);
  const savedQuery = useRef(query);
  const menuQuery = active ? query : savedQuery.current;
  useEffect(() => { if (active) savedQuery.current = menuQuery; }, [active, menuQuery]);
  const menuParams = useMemo(() => new URLSearchParams(menuQuery), [menuQuery]);
  const menuShell = useRestaurantShell();
  const prefetchConfiguration = useCallback((product: PublicProduct) => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;
    if (product.productConfiguration?.mode === "NETWORK") preloadProductConfigurator();
    menuShell?.configurations.prefetch(product, language, product.currency);
  }, [menuShell, language]);
  const selectedMood = menuParams.get("mood")?.trim() || "";
  const selectedCollection = menuParams.get("collection") === "popular" || menuParams.get("collection") === "new"
    ? menuParams.get("collection")
    : "";
  const selectedCategoryParam = menuParams.get("category")?.trim() || "";
  const displayParam = menuParams.get("display");
  const menuSections = useMemo(() => data.menus?.flatMap(menu => menu.pages?.flatMap(page => page.sections ?? []) ?? []) ?? [], [data.menus]);
  const categoryGridSection = menuSections.find(section => section.type === "CATEGORY_GRID");
  const productListSection = menuSections.find(section => section.type === "PRODUCT_LIST");
  const isVertigo = publicTemplate(data) === "vertigo";
  const isCafe = publicTemplate(data) === "cafe";
  const productListLayout: CategoryProductListLayout = data.theme?.layout?.categoryProductListLayout === "single" ? "single" : "double";
  const selectedDisplayParam: MenuDisplayMode = productListLayout === "double"
    ? "list"
    : displayParam === "large" ? "large" : "list";
  const categoryNavVariant = categoryGridSection?.settings?.categoryNavVariant ?? (isVertigo || isCafe ? "text-tabs" : "image-chips");
  const productCardVariant = productListSection?.settings?.cardVariant ?? (isVertigo ? "horizontal-contained" : "");
  const productClassName = `${productListLayout === "double" ? "menu-product-card" : "menu-product-row"} ${productCardVariant ? `card-${productCardVariant}` : ""}`.trim();
  const categoryControlsEnabled = categoryGridSection ? categoryGridSection.isActive !== false : true;
  const showCategoryLanding = !isCafe && categoryControlsEnabled && (categoryGridSection?.settings?.showLandingCategories ?? (data.restaurant.businessType !== "RESTAURANT"));
  const showNestedCategoryStrip = categoryControlsEnabled && categoryGridSection?.settings?.showNestedCategoryStrip !== false;
  const [selectedCategorySlug, setSelectedCategorySlug] = useState(
    selectedCategoryParam || (selectedMood || selectedCollection || !showCategoryLanding ? "all" : "")
  );
  // A modal must use the live public listing, even while the cart holds a draft.
  const listed = (selection: PublicProduct | null) => selection &&
    data.products.find(p => p.id === selection.id && p.slug === selection.slug);
  const [quickSelection, setSelectedProduct] = useState<PublicProduct | null>(null);
  const [newSelection, setNewNetworkProduct] = useState<PublicProduct | null>(null);
  const openNetworkConfiguration = useCallback((product: PublicProduct) => {
    // Start both dependencies on selection, including clicks replayed after hydration.
    preloadProductConfigurator();
    menuShell?.configurations.prefetch(product, language, product.currency);
    setNewNetworkProduct(product);
  }, [menuShell, language]);
  const [managedSelection, setManagedNetworkProduct] = useState<PublicProduct | null>(null);
  const selectedProduct = listed(quickSelection);
  const newNetworkProduct = listed(newSelection);
  const managedNetworkProduct = listed(managedSelection);
  useEffect(() => {
    if (!active) { setSelectedProduct(null); setNewNetworkProduct(null); setManagedNetworkProduct(null); }
  }, [active]);
  const newNetworkDialogRef = useRef<HTMLElement | null>(null);
  const managedNetworkDialogRef = useRef<HTMLElement | null>(null);
  const [activeSpotlightIndex, setActiveSpotlightIndex] = useState(0);
  const spotlightTouchStartX = useRef<number | null>(null);
  const spotlightPointerStartX = useRef<number | null>(null);
  const spotlightPointerStartY = useRef<number | null>(null);
  const spotlightPointerId = useRef<number | null>(null);
  const spotlightDragMoved = useRef(false);
  const writtenMenuHref = useRef("");
  const pendingCategoryClick = useRef("");
  const categoryStripRef = useRef<HTMLElement | null>(null);
  const categoryJump = useRef<{ slug: string; cancel: () => void } | null>(null);
  const [menuDisplayMode, setMenuDisplayMode] = useState<MenuDisplayMode>(selectedDisplayParam);
  const menuCartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const quantities = useMemo(() => indexMenuQuantities(cart), [cart]);
  const managedNetworkLines = managedNetworkProduct
    ? cart.filter((line): line is NetworkCartItem => line.mode === "NETWORK" && line.productId === managedNetworkProduct.id) : [];

  useEffect(() => {
    if (!newNetworkProduct && !managedNetworkProduct) return;
    const oldOverflow = document.body.style.overflow;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = newNetworkDialogRef.current ?? managedNetworkDialogRef.current;
    document.body.style.overflow = "hidden";
    dialog?.querySelector<HTMLButtonElement>("header button")?.focus({ preventScroll: true });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setNewNetworkProduct(null); setManagedNetworkProduct(null); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = oldOverflow; document.removeEventListener("keydown", onKeyDown); previouslyFocused?.focus({ preventScroll: true }); };
  }, [newNetworkProduct, managedNetworkProduct]);

  function keepNetworkDialogFocus(event: React.KeyboardEvent<HTMLElement>) {
    if (event.key !== "Tab") return;
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])"))
      .filter((element) => element.getClientRects().length > 0);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  const lastMenuBackSignal = useRef(menuBackSignal);
  const allCategory = useMemo(() => data.categories.find((category) => category.slug === "all"), [data.categories]);
  const regularCategories = useMemo(() => data.categories.filter((category) => category.slug !== "all"), [data.categories]);
  const { moodProducts, collectionProducts, moodLabel } = useMemo(() => {
    const selectedMoodKey = normalizeMenuKey(selectedMood);
    const moodAliases = new Set([selectedMoodKey]);
    let moodLabel = selectedMood;
    data.menus?.forEach((menu) => {
      menu.pages?.forEach((page) => {
        page.sections?.forEach((section) => {
          section.settings?.moodItems?.forEach((item) => {
            const key = item.key?.trim() || "";
            const label = item.label?.trim() || "";
            if ([key, label].some((value) => normalizeMenuKey(value) === selectedMoodKey)) {
              if (label) moodLabel = label;
              if (key) moodAliases.add(normalizeMenuKey(key));
              if (label) moodAliases.add(normalizeMenuKey(label));
            }
          });
        });
      });
    });
    const moodProducts = selectedMood
      ? data.products.filter((product) => {
        const productCategorySlug = product.category?.slug ?? product.categorySlug ?? "";
        const category = regularCategories.find((item) => item.slug === productCategorySlug);
        return [
          ...productMoodKeys(product),
          productCategorySlug,
          product.category?.name,
          category?.slug,
          category?.name
        ].some((value) => moodAliases.has(normalizeMenuKey(value)));
      })
      : [];
    const collectionProducts = selectedCollection === "popular"
      ? data.products.filter(isPopular)
      : selectedCollection === "new"
        ? data.products.filter(isNew)
        : [];
    return { moodProducts, collectionProducts, moodLabel };
  }, [selectedMood, selectedCollection, data.menus, data.products, regularCategories]);
  const contextTitle = moodLabel || (selectedCollection === "popular" ? t.mostPopular : selectedCollection === "new" ? t.newItems : "");
  const contextProducts = selectedMood ? moodProducts : collectionProducts;
  const categoryProductsSource = selectedMood ? data.products : selectedCollection ? contextProducts : data.products;
  const productIndex = useMemo(() => indexMenuProducts(categoryProductsSource, regularCategories), [categoryProductsSource, regularCategories]);
  // Native lazy loading waits for layout. Let the HTML parser discover the leading
  // screen of cards immediately, in the same category order as the rendered list.
  const visibleProducts = productIndex.ordered;
  const leadingProducts = useMemo(() => visibleProducts.slice(0, productListLayout === "double" ? 8 : 6), [visibleProducts, productListLayout]);
  const showRowQuantityControls = whatsappOrderingEnabled && productListLayout === "single" && !(isVertigo && productCardVariant === "horizontal-contained");
  const menuReturnParams = new URLSearchParams(menuQuery);

  if (productListLayout === "single") {
    menuReturnParams.set("display", menuDisplayMode);
  } else {
    menuReturnParams.delete("display");
  }

  if (selectedCategorySlug && !selectedMood && !selectedCollection) {
    menuReturnParams.set("category", selectedCategorySlug);
  } else {
    menuReturnParams.delete("category");
  }

  const menuReturnQuery = menuReturnParams.toString();
  // Only event handlers read this ref, after commit. Category highlighting must
  // not invalidate 500 card callbacks; opening still uses the latest query.
  const menuReturnQueryRef = useRef(menuReturnQuery);
  useLayoutEffect(() => { menuReturnQueryRef.current = menuReturnQuery; }, [menuReturnQuery]);
  const menuReturnHref = `${restaurantPath(data.restaurant.slug, "/menu", useSubdomainRoutes)}${menuReturnQuery ? `?${menuReturnQuery}` : ""}`;
  const activeCategory = selectedCategorySlug === "all"
    ? allCategory
    : regularCategories.find((category) => category.slug === selectedCategorySlug);
  const activeProducts = selectedCategorySlug === "all"
    ? visibleProducts
    : productIndex.byCategory.get(selectedCategorySlug) ?? [];
  const normalizedSpotlightIndex = activeProducts.length
    ? Math.min(Math.max(activeSpotlightIndex, 0), activeProducts.length - 1)
    : 0;
  const canMoveSpotlightPrevious = activeProducts.length > 1 && normalizedSpotlightIndex > 0;
  const canMoveSpotlightNext = activeProducts.length > 1;
  const spotlightProduct = activeProducts[normalizedSpotlightIndex];
  function spotlightFrame(product: PublicProduct) {
    return { key: JSON.stringify([data.restaurant.slug, product.slug, productImage(product)]),
      media: <ProductImageMedia product={product} fetchPriority={product === spotlightProduct ? "auto" : "low"} /> };
  }
  const spotlightCategorySlug = spotlightProduct ? spotlightProduct.category?.slug ?? spotlightProduct.categorySlug ?? "" : "";
  const spotlightCategoryName = spotlightCategorySlug
    ? regularCategories.find((category) => category.slug === spotlightCategorySlug)?.name ?? spotlightProduct?.category?.name ?? ""
    : "";
  const highlightedCategorySlug = menuDisplayMode === "large" && selectedCategorySlug === "all" && spotlightCategorySlug
    ? spotlightCategorySlug
    : selectedCategorySlug;
  // Scroll tracking changes the highlighted chip; list membership must stay stable.
  const productsWithoutCategory = productIndex.uncategorized;
  const orderedCategories = useMemo(() => allCategory ? [allCategory, ...regularCategories] : regularCategories, [allCategory, regularCategories]);

  useEffect(() => {
    if (selectedMood || selectedCollection) {
      setSelectedCategorySlug("all");
    }
  }, [selectedCollection, selectedMood]);

  useEffect(() => {
    const nextCategorySlug = selectedCategoryParam || (selectedMood || selectedCollection || !showCategoryLanding ? "all" : "");
    setSelectedCategorySlug((current) => current === nextCategorySlug ? current : nextCategorySlug);
  }, [selectedCategoryParam, selectedCollection, selectedMood, showCategoryLanding]);

  useEffect(() => {
    setMenuDisplayMode((current) => current === selectedDisplayParam ? current : selectedDisplayParam);
  }, [selectedDisplayParam]);

  useEffect(() => {
    if (!showCategoryLanding && !selectedCategorySlug) {
      setSelectedCategorySlug("all");
    }
  }, [selectedCategorySlug, showCategoryLanding]);

  useEffect(() => {
    onNestedChange(active && Boolean(selectedCategorySlug) && (showCategoryLanding || Boolean(selectedMood || selectedCollection)));
  }, [active, onNestedChange, selectedCategorySlug, selectedCollection, selectedMood, showCategoryLanding]);

  useEffect(() => {
    if (lastMenuBackSignal.current === menuBackSignal) {
      return;
    }

    lastMenuBackSignal.current = menuBackSignal;

    if (!selectedCategorySlug) {
      return;
    }

    if (selectedMood || selectedCollection) {
      navigateTo(restaurantPath(data.restaurant.slug, "/", useSubdomainRoutes));
      return;
    }

    if (showCategoryLanding) {
      categoryJump.current?.cancel();
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete("category");
      replaceMenuQuery(currentUrl, data.restaurant.slug);
      writtenMenuHref.current = currentUrl.href;
      setSelectedCategorySlug("");
      window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "smooth" }));
      return;
    }

    setSelectedCategorySlug("");
  }, [data.restaurant.slug, menuBackSignal, selectedCategorySlug, selectedCollection, selectedMood, showCategoryLanding]);

  useEffect(() => {
    setActiveSpotlightIndex(0);
  }, [selectedCategorySlug, activeProducts.length]);

  const hasSelectedCategory = Boolean(selectedCategorySlug);
  useEffect(() => {
    if (!active || !showNestedCategoryStrip || menuDisplayMode !== "list" || !hasSelectedCategory) {
      return;
    }

    const categorySections = regularCategories
      .filter((category) => productIndex.byCategory.has(category.slug))
      .map((category) => ({ slug: category.slug, id: `category-section-${category.slug}` }));

    let pendingFrame = 0;
    function syncActiveCategoryToScroll() {
      pendingFrame = 0;
      if (categoryJump.current || pendingCategoryClick.current) {
        return;
      }

      const threshold = menuSectionScrollOffset(categoryStripRef.current, showNestedCategoryStrip) + 8;
      let nextSlug = "all";

      for (const section of categorySections) {
        const element = document.getElementById(section.id);
        if (!element) continue;

        if (element.getBoundingClientRect().top <= threshold) {
          nextSlug = section.slug;
        }
      }

      setSelectedCategorySlug(current => current === nextSlug ? current : nextSlug);
      if (!selectedMood && !selectedCollection) {
        const url = new URL(location.href);
        // An explicit "all" keeps the customer inside the list on landing-card menus.
        if ((url.searchParams.get("category") || "all") !== nextSlug) {
          url.searchParams.set("category", nextSlug);
          replaceMenuQuery(url, data.restaurant.slug);
          writtenMenuHref.current = url.href;
        }
      }
      // The category-change effect scrolls the chip only when it changes.
      // Repeating scrollIntoView on every scroll frame causes redundant work.
    }

    function scheduleCategorySync() {
      if (!pendingFrame) pendingFrame = window.requestAnimationFrame(syncActiveCategoryToScroll);
    }
    scheduleCategorySync();
    window.addEventListener("scroll", scheduleCategorySync, { passive: true });
    window.addEventListener("resize", scheduleCategorySync);

    return () => {
      window.cancelAnimationFrame(pendingFrame);
      window.removeEventListener("scroll", scheduleCategorySync);
      window.removeEventListener("resize", scheduleCategorySync);
    };
  }, [active, productIndex, menuDisplayMode, regularCategories, hasSelectedCategory, showNestedCategoryStrip, selectedMood, selectedCollection, data.restaurant.slug]);

  useEffect(() => {
    if (!active || !showNestedCategoryStrip || !highlightedCategorySlug) {
      return;
    }
    // Restoring the saved language can reverse the strip after hydration.
    // Only the visible selection should request a horizontal scroll.
    const frame = scrollCategoryChipIntoView(highlightedCategorySlug);
    return () => window.cancelAnimationFrame(frame);
  }, [active, highlightedCategorySlug, language, menuDisplayMode, showNestedCategoryStrip]);

  useLayoutEffect(() => {
    if (!active) { writtenMenuHref.current = ""; return; }
    if (pendingCategoryClick.current) {
      const slug = pendingCategoryClick.current;
      pendingCategoryClick.current = "";
      scrollToCategory(slug);
      return;
    }
    if (writtenMenuHref.current === location.href || hasSavedPublicScroll(data.restaurant.slug)
        || !selectedCategoryParam || selectedCategoryParam === "all" || selectedMood || selectedCollection || menuDisplayMode !== "list") return;
    if (categoryJump.current?.slug !== selectedCategoryParam) scrollToCategory(selectedCategoryParam, "instant");
  }, [active, hasSelectedCategory, menuDisplayMode, selectedCategoryParam, selectedCollection, selectedMood, data.restaurant.slug]);

  useLayoutEffect(() => () => categoryJump.current?.cancel(), [active, menuDisplayMode]);

  function scrollToCategory(slug: string, behavior: ScrollBehavior = "smooth") {
    categoryJump.current?.cancel();
    const targetId = menuDisplayMode === "large" || slug === "all" ? "menu-products-start" : `category-section-${slug}`;
    const element = document.getElementById(targetId);
    const list = element?.closest("#menu-products-start");
    if (!element) return;
    const controller = new AbortController();
    let lastTop: number | undefined;
    function align() {
      if (controller.signal.aborted || !element?.isConnected) return;
      const top = Math.max(0, element.getBoundingClientRect().top + window.scrollY - menuSectionScrollOffset(categoryStripRef.current, showNestedCategoryStrip));
      if (lastTop !== undefined && Math.abs(lastTop - top) < 1) return;
      window.scrollTo({ top, behavior: lastTop === undefined ? behavior : "instant" });
      lastTop = top;
    }
    const frame = window.requestAnimationFrame(align);
    // During a long jump, fonts and newly visible variable-height rows can move
    // the destination. Re-align only on layout change, until the next input.
    const observer = new ResizeObserver(align);
    if (list) observer.observe(list);
    document.fonts.ready.then(align);
    function cancel() {
      controller.abort();
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      window.clearTimeout(expiry);
      categoryJump.current = null;
    }
    const expiry = window.setTimeout(cancel, 2500);
    categoryJump.current = { slug, cancel };
    for (const event of ["pointerdown", "touchstart", "wheel", "keydown"]) {
      window.addEventListener(event, cancel, { passive: true, signal: controller.signal });
    }
  }

  function scrollCategoryChipIntoView(slug: string) {
    return window.requestAnimationFrame(() => {
      const strip = categoryStripRef.current;
      const chips = Array.from(strip?.querySelectorAll<HTMLButtonElement>("[data-category-slug]") ?? []);
      const chip = chips.find((item) => item.dataset.categorySlug === slug);

      if (!strip || !chip) {
        return;
      }

      // Center only this horizontal scroll container. scrollIntoView can also
      // scroll its document ancestor, competing with the category/history jump.
      // Physical viewport coordinates work for both negative RTL and LTR scrollLeft.
      const chipBounds = chip.getBoundingClientRect();
      const stripBounds = strip.getBoundingClientRect();
      const distance = chipBounds.left + chipBounds.width / 2 - stripBounds.left - stripBounds.width / 2;
      if (menuDisplayMode === "large" && Math.abs(distance) <= 1) {
        // The chip is centered now, but a smooth scroll to the previous chip may still be pending.
        strip.scrollTo({ left: strip.scrollLeft, behavior: "instant" });
      } else if (Math.abs(distance) > 1) {
        strip.scrollBy({ left: distance, behavior: menuDisplayMode === "large" ? "instant" : "smooth" });
      }
    });
  }

  function selectCategory(slug: string) {
    setSelectedCategorySlug(slug);

    if (!selectedMood && !selectedCollection) {
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.set("category", slug);
      if (productListLayout === "single") {
        currentUrl.searchParams.set("display", menuDisplayMode);
      }
      replaceMenuQuery(currentUrl, data.restaurant.slug);
      writtenMenuHref.current = currentUrl.href;
    }

    if (hasSelectedCategory) scrollToCategory(slug);
    else pendingCategoryClick.current = slug;
  }

  function moveSpotlightPrevious() {
    if (!canMoveSpotlightPrevious) return false;
    setActiveSpotlightIndex((current) => Math.max(0, Math.min(current, activeProducts.length - 1) - 1));
    return true;
  }

  function moveSpotlightNext() {
    if (!canMoveSpotlightNext) return false;
    setActiveSpotlightIndex((current) => {
      const normalizedCurrent = Math.max(0, Math.min(current, activeProducts.length - 1));
      return (normalizedCurrent + 1) % activeProducts.length;
    });
    return true;
  }

  function moveSpotlight(direction: -1 | 1) {
    if (direction === -1) {
      return moveSpotlightPrevious();
    }

    return moveSpotlightNext();
  }

  function markSpotlightDragged() {
    spotlightDragMoved.current = true;
    window.setTimeout(() => {
      spotlightDragMoved.current = false;
    }, 120);
  }

  function changeMenuDisplayMode(mode: MenuDisplayMode) {
    setMenuDisplayMode(mode);

    const currentUrl = new URL(window.location.href);
    currentUrl.searchParams.set("display", mode);
    replaceMenuQuery(currentUrl, data.restaurant.slug);
    writtenMenuHref.current = currentUrl.href;
  }

  const openProduct = useCallback((product: PublicProduct) => {
    if (productListLayout === "double" && !product.blocked) {
      setSelectedProduct(product);
      return;
    }

    // On touch there may be no hover or focus before navigation. Start the
    // selected product's normal request alongside the configurator chunk.
    if (product.id && isNetworkProduct(product)) {
      preloadProductConfigurator();
      menuShell?.configurations.prefetch(product, language, product.currency);
    }
    const returnQuery = menuReturnQueryRef.current;
    const returnHref = `${restaurantPath(data.restaurant.slug, "/menu", useSubdomainRoutes)}${returnQuery ? `?${returnQuery}` : ""}`;
    navigateTo(productHref(data.restaurant.slug, product, returnHref, useSubdomainRoutes));
  }, [productListLayout, data.restaurant.slug, navigateTo, useSubdomainRoutes, menuShell, language]);

  function handleSpotlightTouchStart(event: TouchEvent<HTMLElement>) {
    spotlightTouchStartX.current = event.touches[0]?.clientX ?? null;
  }

  function handleSpotlightTouchEnd(event: TouchEvent<HTMLElement>) {
    if (spotlightTouchStartX.current === null) return;
    const endX = event.changedTouches[0]?.clientX ?? spotlightTouchStartX.current;
    const deltaX = endX - spotlightTouchStartX.current;
    spotlightTouchStartX.current = null;
    if (Math.abs(deltaX) < 40) return;
    if (moveSpotlight(deltaX > 0 ? 1 : -1)) {
      markSpotlightDragged();
    }
  }

  function handleSpotlightPointerDown(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "touch") return;

    spotlightPointerStartX.current = event.clientX;
    spotlightPointerStartY.current = event.clientY;
    spotlightPointerId.current = event.pointerId;
  }

  function handleSpotlightPointerMove(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "touch" || spotlightPointerId.current !== event.pointerId
      || spotlightPointerStartX.current === null || spotlightPointerStartY.current === null) return;

    const deltaX = Math.abs(event.clientX - spotlightPointerStartX.current);
    const deltaY = Math.abs(event.clientY - spotlightPointerStartY.current);
    if (deltaX >= 40 && deltaX > deltaY * 1.15 && !event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  }

  function handleSpotlightPointerEnd(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "touch" || spotlightPointerId.current !== event.pointerId || spotlightPointerStartX.current === null || spotlightPointerStartY.current === null) {
      return;
    }

    const deltaX = event.clientX - spotlightPointerStartX.current;
    const deltaY = event.clientY - spotlightPointerStartY.current;
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    spotlightPointerStartX.current = null;
    spotlightPointerStartY.current = null;
    spotlightPointerId.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    if (absX < 40 || absX < absY * 1.15) return;
    event.preventDefault();
    if (moveSpotlight(deltaX > 0 ? 1 : -1)) {
      markSpotlightDragged();
    }
  }

  function handleSpotlightPointerCancel() {
    spotlightPointerStartX.current = null;
    spotlightPointerStartY.current = null;
    spotlightPointerId.current = null;
  }

  function handleSpotlightOpen(product: PublicProduct) {
    if (spotlightDragMoved.current) {
      spotlightDragMoved.current = false;
      return;
    }

    openProduct(product);
  }

  function renderCategoryLanding() {
    return (
      <section className="category-banner-list category-landing-list" id="menu-categories">
        {orderedCategories.map((category, index) => {
          const productsCount = category.slug === "all"
            ? visibleProducts.length
            : productIndex.byCategory.get(category.slug)?.length ?? 0;
          return (
            <button
              type="button"
              key={category.slug}
              className={category.visualScrollEnabled ? "visual-scroll" : ""}
              onClick={() => selectCategory(category.slug)}
              style={categoryCardStyle(category, "banner")}
            >
              {category.imageUrl ? (
                <span className="category-banner-visual" aria-hidden="true">
                  <PublicImage src={category.imageUrl} alt="" decorative sizes="144px"
                    style={category.libraryImageTransform ? libraryIconImageStyle("category") : undefined}
                    loading={index < 7 ? "eager" : "lazy"} fetchPriority={index === 0 ? "high" : "auto"} />
              </span>
              ) : null}
              <div className="category-banner-copy">
                <span className={category.name.length > 8 ? "category-banner-long-title" : undefined}>{category.name}</span>
                <b>{productsCount} {t.itemCount}</b>
              </div>
              <svg className="category-banner-arrow" viewBox="0 0 38 24" aria-hidden="true">
                <path d="M34 11 C24 8 15 9 6 14" />
                <path d="M14 5 L6 14 L17 20" />
              </svg>
            </button>
          );
        })}
      </section>
    );
  }

  useLayoutEffect(() => {
    const menu = menuElement.current;
    if (!menu?.takePendingActions || !cartLoaded) return;
    const buttons = menu.takePendingActions();
    if (!active || !buttons.length) return;
    let count = menuCartCount;
    for (const button of buttons) {
      const slug = button.dataset.menuOpen;
      if (slug !== undefined) {
        // The first requested navigation uses the hydrated card's normal handler, including its thumbnail.
        const target = menu.contains(button) ? button : menu.querySelector<HTMLButtonElement>(`button[data-menu-open="${CSS.escape(slug)}"]`);
        target?.click();
        break;
      }
      if (!whatsappOrderingEnabled || !menu.contains(button) || button.disabled) continue;
      const product = visibleProducts.find(item => item.slug === button.dataset.menuIncrease);
      if (!product) continue;
      if (isNetworkProduct(product)) {
        if (!product.blocked && count < 100 && networkCheckoutEnabled && showPrices && product.id && product.productConfiguration?.orderable) {
          openNetworkConfiguration(product);
        }
      } else if (hasLegacyOrderPrice(product)) {
        addToCart(product);
        count++;
      }
    }
  }, [active, addToCart, cartLoaded, menuCartCount, networkCheckoutEnabled, openNetworkConfiguration, showPrices, visibleProducts, whatsappOrderingEnabled]);

  function canConfigureFromMenu(product: PublicProduct) {
    return !product.blocked && Boolean(product.id) && isNetworkProduct(product) && product.productConfiguration?.orderable === true
      && whatsappOrderingEnabled && networkCheckoutEnabled && showPrices;
  }

  function renderProduct(product: PublicProduct) {
    const network = isNetworkProduct(product);
    const canConfigure = canConfigureFromMenu(product);
    return <MenuProductCard key={`${product.id}-${product.slug}`} product={product}
      productListLayout={productListLayout} productClassName={productClassName} imagePosition={leadingProducts.indexOf(product)}
      quantity={network ? quantities.network.get(product.id!) ?? 0 : quantities.legacy.get(product.slug) ?? 0}
      showNetworkControl={canConfigure} showRowQuantityControls={showRowQuantityControls}
      showPrices={showPrices} startingAtLabel={t.startingAt}
      increaseDisabled={canConfigure && menuCartCount >= 100}
      openProduct={openProduct} prefetchConfiguration={prefetchConfiguration}
      setManagedNetworkProduct={setManagedNetworkProduct} setNewNetworkProduct={openNetworkConfiguration}
      setProductQuantity={setProductQuantity} addToCart={addToCart} />;
  }
  return (
    <main ref={menuElement} className="public-content" hidden={!active} style={active ? undefined : { display: "none" }}>
      <script dangerouslySetInnerHTML={{ __html: menuActionBootstrap }} />
      {!selectedCategorySlug && showCategoryLanding ? renderCategoryLanding() : (
        <>
          {contextTitle && contextProducts.length ? (
            <section className="menu-context-products">
              <ProductRail
                title={contextTitle}
                products={contextProducts}
                restaurantSlug={data.restaurant.slug}
                t={t}
                fillPlaceholders={false}
                showPrices={showPrices}
                showViewAll={false}
                onAddToCart={whatsappOrderingEnabled ? addToCart : undefined}
                networkConfigureEnabled={whatsappOrderingEnabled && showPrices && data.networkWhatsappCheckoutEnabled === true}
                returnHref={menuReturnHref}
                useSubdomainRoutes={useSubdomainRoutes}
              />
            </section>
          ) : null}

          {showNestedCategoryStrip ? <section className={`menu-category-strip category-nav-${categoryNavVariant}`} id="menu-categories" ref={categoryStripRef}>
            {orderedCategories.map((category) => {
              const isAllCategory = category.slug === "all";
              const isActive = category.slug === highlightedCategorySlug;
              const productsCount = isAllCategory
                ? visibleProducts.length
                : productIndex.byCategory.get(category.slug)?.length ?? 0;

              return (
                <button
                  type="button"
                  key={category.slug}
                  className={`menu-category-chip ${isActive ? "active" : ""} ${category.visualScrollEnabled ? "visual-scroll" : ""}`}
                  data-category-slug={category.slug}
                  onClick={() => selectCategory(category.slug)}
                >
                  {categoryNavVariant !== "text-tabs" ? <span className="menu-category-icon" style={categoryCardStyle(category, "strip")}>
                    {category.imageUrl ? <PublicImage src={category.imageUrl} alt="" decorative sizes="64px"
                      style={category.libraryImageTransform ? libraryIconImageStyle("category") : undefined} /> : <LayoutGrid size={24} />}
                  </span> : null}
                  <span>{category.name}</span>
                  <small>{productsCount}</small>
                </button>
              );
            })}
          </section> : null}

          {productListLayout === "single" ? <div className="menu-view-switch" role="group" aria-label="تغيير شكل المنتجات">
            <button
              type="button"
              className={menuDisplayMode === "large" ? "active" : ""}
              onClick={() => changeMenuDisplayMode("large")}
              aria-label="عرض المنتج الكبير"
              title="عرض المنتج الكبير"
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              className={menuDisplayMode === "list" ? "active" : ""}
              onClick={() => changeMenuDisplayMode("list")}
              aria-label="عرض المنتجات"
              title="عرض المنتجات"
            >
              <List size={16} />
            </button>
          </div> : null}

          {menuDisplayMode === "large" && spotlightProduct ? (
            <section className="category-spotlight" id="menu-products-start">
              <article
                data-blocked={spotlightProduct.blocked} className="category-spotlight-card"
                onPointerCancel={handleSpotlightPointerCancel}
                onPointerDown={handleSpotlightPointerDown}
                onPointerMove={handleSpotlightPointerMove}
                onPointerUp={handleSpotlightPointerEnd}
                onTouchStart={handleSpotlightTouchStart}
                onTouchEnd={handleSpotlightTouchEnd}
              >
                <button type="button" className="category-spotlight-open" onClick={() => handleSpotlightOpen(spotlightProduct)}>
                  <SpotlightMedia active={active} current={spotlightFrame(spotlightProduct)}
                    next={canMoveSpotlightNext ? spotlightFrame(activeProducts[(normalizedSpotlightIndex + 1) % activeProducts.length]) : undefined}
                    previous={canMoveSpotlightPrevious ? spotlightFrame(activeProducts[normalizedSpotlightIndex - 1]) : undefined} />
                </button>
                <div className="category-spotlight-copy">
                  <button type="button" className="category-spotlight-title-row" onClick={() => handleSpotlightOpen(spotlightProduct)}>
                    <b>{spotlightProduct.name}</b>
                    {showPrices ? <ProductPrice price={productPrice(spotlightProduct)} currency={spotlightProduct.currency} className="spotlight-price" priceFirst startingAt={spotlightProduct.productConfiguration?.priceDisplay === "STARTING_AT"} startingAtLabel={t.startingAt} /> : null}
                  </button>
                  <div className="category-spotlight-detail-row">
                    <button type="button" className="category-spotlight-description-open" onClick={() => handleSpotlightOpen(spotlightProduct)}>{spotlightProduct.blocked && <CardBadge product={spotlightProduct}/>}
                      {spotlightProduct.description ? <p title={spotlightProduct.description}>{spotlightProduct.description}</p> : null}
                    </button>
                    {!isVertigo && canConfigureFromMenu(spotlightProduct) ? (
                      <QuantityControl
                        className="spotlight-quantity"
                        quantity={quantities.network.get(spotlightProduct.id!) ?? 0}
                        onDecrease={() => setManagedNetworkProduct(spotlightProduct)}
                        onIncrease={() => openNetworkConfiguration(spotlightProduct)}
                        increaseSlug={spotlightProduct.slug}
                        increaseDisabled={menuCartCount >= 100}
                        label={spotlightProduct.name}
                      />
                    ) : whatsappOrderingEnabled && !isVertigo && hasLegacyOrderPrice(spotlightProduct) ? (
                      <QuantityControl
                        className="spotlight-quantity"
                        quantity={getCartQuantity(spotlightProduct.slug)}
                        onDecrease={() => setProductQuantity(spotlightProduct, getCartQuantity(spotlightProduct.slug) - 1)}
                        onIncrease={() => addToCart(spotlightProduct)}
                        increaseSlug={spotlightProduct.slug}
                        label={spotlightProduct.name}
                      />
                    ) : null}
                  </div>
                </div>
              </article>
              <div className="spotlight-actions">
                <div className="spotlight-pager">
                  <button type="button" className="spotlight-arrow prev" onClick={moveSpotlightPrevious} aria-label="المنتج السابق" disabled={!canMoveSpotlightPrevious}>
                    <ChevronRight size={22} />
                  </button>
                  <button type="button" className="spotlight-arrow next" onClick={moveSpotlightNext} aria-label="المنتج التالي" disabled={!canMoveSpotlightNext}>
                    <ChevronLeft size={22} />
                  </button>
                </div>
              </div>
            </section>
          ) : null}

          {menuDisplayMode === "list" ? (
            <section className={`product-list category-product-list-${productListLayout}`} id="menu-products-start">
              {regularCategories.map((category) => {
                const products = productIndex.byCategory.get(category.slug) ?? [];
                if (!products.length) {
                  return null;
                }

                return (
                  <div key={category.slug} id={`category-section-${category.slug}`}>
                    <h2 className="category-section-title">
                      <span>{category.name}</span>
                    </h2>
                    <div className={productListLayout === "double" ? "menu-product-grid" : "menu-product-stack"}>
                      {products.map(renderProduct)}
                    </div>
                  </div>
                );
              })}
              {productsWithoutCategory.length ? (
                <div id="category-section-all-products">
                  <h2 className="category-section-title">
                    <span>{selectedMood || allCategory?.name || "الكل"}</span>
                  </h2>
                  <div className={productListLayout === "double" ? "menu-product-grid" : "menu-product-stack"}>
                    {productsWithoutCategory.map(renderProduct)}
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}

          {!activeProducts.length ? (
            <div className="menu-empty-products" id={menuDisplayMode === "large" ? "menu-products-start" : undefined}>
              <b>{selectedMood || activeCategory?.name || "الكل"}</b>
              <span>لا توجد منتجات مرتبطة بهذا الخيار حالياً.</span>
            </div>
          ) : null}
        </>
      )}

      {selectedProduct ? (
        <ProductQuickViewModal
          product={selectedProduct}
          data={data} language={language}
          showPrices={showPrices}
          startingAtLabel={t.startingAt}
          onClose={() => setSelectedProduct(null)}
        />
      ) : null}
      {newNetworkProduct ? <div className="menu-network-modal-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setNewNetworkProduct(null);
      }}><section ref={newNetworkDialogRef} onKeyDown={keepNetworkDialogFocus} className="menu-network-modal menu-network-modal-new" role="dialog" aria-modal="true" aria-labelledby="menu-network-new-title" dir={language === "ar" ? "rtl" : "ltr"}>
        <header><h2 id="menu-network-new-title" dir="auto">{language === "ar" ? `تكوين جديد — ${newNetworkProduct.name}` : `New configuration — ${newNetworkProduct.name}`}</h2>
          <button type="button" onClick={() => setNewNetworkProduct(null)} aria-label={language === "ar" ? "إغلاق" : "Close"}><X size={20} /></button></header>
        <div className="menu-network-modal-scroll menu-network-modal-new-content"><ProductConfigurator key={newNetworkProduct.id} menuProduct={newNetworkProduct} menuData={data}
          restaurantSlug={data.restaurant.slug} productId={newNetworkProduct.id!} currency={newNetworkProduct.currency}
          initialQuantity={1} maxQuantity={Math.max(0, 100 - menuCartCount)} freshStart editableQuantity
          onNetworkQuote={(quote, _lineId, amount = 1) => {
            const saved = onNetworkQuote(newNetworkProduct, quote, amount);
            if (saved) window.setTimeout(() => setNewNetworkProduct(null), 0);
            return saved;
          }} checkoutEnabled={networkCheckoutEnabled} orderingEnabled={whatsappOrderingEnabled && networkCheckoutEnabled && showPrices}
          showPrices={showPrices} showBottomBar hideBottomBarCartIcon locale={language} /></div>
      </section></div> : null}
      {managedNetworkProduct && managedNetworkLines.length ? <div className="menu-network-modal-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setManagedNetworkProduct(null);
      }}><section ref={managedNetworkDialogRef} onKeyDown={keepNetworkDialogFocus} className="menu-network-modal" role="dialog" aria-modal="true" aria-labelledby="menu-network-manage-title" dir={language === "ar" ? "rtl" : "ltr"}>
        <header><h2 id="menu-network-manage-title" dir="auto">{language === "ar" ? `تكوينات ${managedNetworkProduct.name} في السلة` : `${managedNetworkProduct.name} configurations in cart`}</h2>
          <button type="button" onClick={() => setManagedNetworkProduct(null)} aria-label={language === "ar" ? "إغلاق" : "Close"}><X size={20} /></button></header>
        <div className="menu-network-modal-scroll"><div className="menu-network-saved-list">
          {managedNetworkLines.map((line) => <article key={line.lineId} className="menu-network-saved-line">
            <b dir="auto">{networkCartHeading(line)}</b>
            <p dir="auto">{networkCartChoiceLabels(line.acceptedQuote.priceBreakdown).slice(0, 4).map((choice) => choice.label).join(" • ")}</p>
            {line.note ? <small dir="auto">{language === "ar" ? "ملاحظة:" : "Note:"} {line.note}</small> : null}
            <QuantityControl quantity={line.quantity} label={networkCartHeading(line)}
              onIncrease={() => updateCartItem(line.lineId, line.quantity + 1)}
              onDecrease={() => updateCartItem(line.lineId, line.quantity - 1)}
              increaseDisabled={managedNetworkProduct.blocked || menuCartCount >= 100 || line.status !== "CURRENT"} />
          </article>)}
        </div></div>
      </section></div> : null}
    </main>
  );
}

function ProductQuickViewModal({data,language,
  product,
  showPrices,
  startingAtLabel,
  onClose
}: {
  product: PublicProduct;
  showPrices: boolean;
  startingAtLabel: string;
  onClose: () => void;
  data:PublicMenuData;language:PublicLanguage;
}) {
  const gallery = productImages(product);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const activeImage = gallery[activeImageIndex] ?? gallery[0];

  useEffect(() => {
    setActiveImageIndex(0);
  }, [product.slug]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const previousPosition = document.body.style.position;
    const previousTop = document.body.style.top;
    const previousWidth = document.body.style.width;
    const scrollY = window.scrollY;

    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.width = "100%";

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.position = previousPosition;
      document.body.style.top = previousTop;
      document.body.style.width = previousWidth;
      window.scrollTo(0, scrollY);
    };
  }, []);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  function moveImage(direction: -1 | 1) {
    if (gallery.length <= 1) return;
    setActiveImageIndex((current) => (current + direction + gallery.length) % gallery.length);
  }

  return (
    <div className="product-quick-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <article className="product-quick-modal" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="product-quick-close" onClick={onClose} aria-label="إغلاق">
          <X size={14} />
        </button>
        <div className="product-quick-photo">
          <ProductImageMedia product={product} image={activeImage} fetchPriority="high" />
          {gallery.length ? <span>{activeImageIndex + 1}/{gallery.length}</span> : null}
          {gallery.length > 1 ? (
            <>
              <button type="button" className="prev" onClick={() => moveImage(-1)} aria-label="الصورة السابقة">
                <ChevronLeft size={18} />
              </button>
              <button type="button" className="next" onClick={() => moveImage(1)} aria-label="الصورة التالية">
                <ChevronRight size={18} />
              </button>
            </>
          ) : null}
        </div>
        <div className="product-quick-body">
          <div className="product-quick-title-row">
            <h2>{product.name}</h2>
            {showPrices ? <ProductPrice price={productPrice(product)} currency={product.currency} priceFirst startingAt={product.productConfiguration?.priceDisplay === "STARTING_AT"} startingAtLabel={startingAtLabel} /> : null}
          </div>
          {product.blocked && <AvailabilityNotice product={product} data={data} ar={language==="ar"}/>}
          <p>{product.description}</p>
        </div>
      </article>
    </div>
  );
}

function CardBadge({product}:{product:PublicProduct}) {
  return <AvailabilityBadge product={product} ar={useContext(MenuLanguageContext)==="ar"}/>;
}

function ProductPrice({
  price,
  currency,
  className = "",
  priceFirst = false,
  startingAt = false,
  startingAtLabel = "ابتداءً من"
}: {
  price: number | string | null;
  currency: string;
  className?: string;
  priceFirst?: boolean;
  startingAt?: boolean;
  startingAtLabel?: string;
}) {
  const locale = useContext(MenuLanguageContext);
  if (price === null) {
    return <strong className={`product-price ${className}`.trim()}><span>غير متاح</span></strong>;
  }
  const formatted = displayCurrencyAmount(price, currency, locale);
  const label = currencyDisplayLabel(currency, locale);
  const currencySuffix = ` ${label}`;
  const hasCurrency = formatted.endsWith(currencySuffix);
  const amount = hasCurrency ? formatted.slice(0, -currencySuffix.length) : formatted;
  return (
    <strong className={`product-price ${className}`.trim()} dir={startingAt ? /[\u0600-\u06ff]/.test(startingAtLabel) ? "rtl" : "ltr" : undefined}>
      {startingAt ? <em>{startingAtLabel}</em> : null}
      {priceFirst || startingAt ? (
        <>
          <span dir="ltr">{amount}</span>
          {hasCurrency ? <small>{label}</small> : null}
        </>
      ) : (
        <>
          {hasCurrency ? <small>{label}</small> : null}
          <span>{amount}</span>
        </>
      )}
    </strong>
  );
}

function QuantityControl({
  quantity,
  onDecrease,
  onIncrease,
  label,
  compactIcons = false,
  increaseSlug,
  className = "",
  increaseDisabled = false
}: {
  quantity: number;
  onDecrease: () => void;
  onIncrease: () => void;
  label: string;
  compactIcons?: boolean;
  increaseSlug?: string;
  className?: string;
  increaseDisabled?: boolean;
}) {
  return (
    <div className={`quantity-control ${className}`.trim()}>
      <button type="button" data-menu-increase={increaseSlug} onClick={onIncrease} disabled={increaseDisabled} aria-label={`+ ${label}`}>
        {!compactIcons && <Plus size={14} />}
      </button>
      <strong>{quantity}</strong>
      <button type="button" onClick={onDecrease} disabled={quantity <= 0} aria-label={`- ${label}`}>
        {!compactIcons && <Minus size={14} />}
      </button>
    </div>
  );
}

function CartView({
  data,
  cart,
  updateCartItem,
  updateCartNote,
  removeCartItem,
  addToCart,
  sendWhatsappOrder,
  orderSubmitting,
  orderMessage,
  whatsappOrderingEnabled,
  networkWhatsappCheckoutEnabled,
  language,
  acceptLegacyPrice,
  acceptNetworkPrice,
  retryNetworkLine,
  saveNetworkEdit,
  t,
  showPrices,
  useSubdomainRoutes
}: {
  data: PublicMenuData;
  cart: CartItem[];
  updateCartItem: (slug: string, quantity: number) => void;
  updateCartNote: (lineId: string, note: string) => void;
  removeCartItem: (slug: string) => void;
  addToCart: (product: PublicProduct) => void;
  sendWhatsappOrder: (details?: CheckoutDetails) => void;
  orderSubmitting: boolean;
  orderMessage: string | null;
  whatsappOrderingEnabled: boolean;
  networkWhatsappCheckoutEnabled: boolean;
  language: PublicLanguage;
  acceptLegacyPrice: (lineId: string) => void;
  acceptNetworkPrice: (lineId: string) => Promise<NetworkCartItem | null>;
  retryNetworkLine: (lineId: string) => Promise<NetworkCartItem | null>;
  saveNetworkEdit: (product: PublicProduct, quote: PublicProductQuoteResponse, lineId: string, quantity: number, note: string) => boolean;
  t: PublicTranslations;
  showPrices: boolean;
  useSubdomainRoutes: boolean;
}) {
  const [cartStep, setCartStep] = useState<"review" | "confirm">("review");
  const checkoutShell = useRestaurantShell();
  useEffect(() => checkoutShell?.holdSnapshot(), [checkoutShell?.holdSnapshot]);
  const [fulfillment, setFulfillment] = useState<FulfillmentType>("pickup");
  const [deliveryArea, setDeliveryArea] = useState("");
  const [deliveryNear, setDeliveryNear] = useState("");
  const [orderNote, setOrderNote] = useState("");
  const [pickupTime, setPickupTime] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [checkoutDraftSlug, setCheckoutDraftSlug] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [previewCopied, setPreviewCopied] = useState(false);
  const [expandedNetworkLines, setExpandedNetworkLines] = useState<Set<string>>(() => new Set());
  const [editingNetworkLineId, setEditingNetworkLineId] = useState<string | null>(null);
  const [editingNetworkNote, setEditingNetworkNote] = useState("");
  const [invoiceExpanded, setInvoiceExpanded] = useState(false);
  const [invoiceDragActive, setInvoiceDragActive] = useState(false);
  const [invoiceClearance, setInvoiceClearance] = useState(300);
  const invoiceCardRef = useRef<HTMLElement | null>(null);
  const invoiceCollapsedHeight = useRef(0);
  const invoiceSnapTimer = useRef<number | null>(null);
  const invoiceDrag = useRef<{ pointerId: number; startY: number; lastY: number; startHeight: number;
    expandedHeight: number; lastMoveAt: number; velocity: number; wasExpanded: boolean; onHandle: boolean;
    mode: "pending" | "sheet" | "scroll"; scrollElement: HTMLElement | null } | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewedLineIds, setReviewedLineIds] = useState<Set<string>>(() => new Set());
  const [reviewModalLineIds, setReviewModalLineIds] = useState<string[] | null>(null);
  const [checkoutLineErrors, setCheckoutLineErrors] = useState<PublicWhatsappLineError[]>([]);
  const [checkoutPriceChanges, setCheckoutPriceChanges] = useState<PublicWhatsappPriceChange[]>([]);
  const [checkoutReviewOpen, setCheckoutReviewOpen] = useState(false);
  const [pendingEditedLineId, setPendingEditedLineId] = useState<string | null>(null);
  useEffect(() => {
    const present = new Set(cart.map((item) => item.lineId));
    setCheckoutLineErrors((current) => current.filter((issue) => present.has(issue.lineId)));
    setReviewedLineIds((current) => new Set([...current].filter((lineId) => present.has(lineId))));
  }, [cart]);
  const networkEditorRef = useRef<HTMLElement | null>(null);
  const productBySlug = useMemo(() => new Map(data.products.map((product) => [product.slug, product])), [data.products]);
  const cartSlugs = useMemo(() => new Set(cart.map((item) => item.slug)), [cart]);
  // The original rail has no candidates when every Demo product is already in the cart.
  // In that case offer the same real menu products for another quantity/configuration.
  const eligible = data.products.filter(canRecommend);
  const outsideCart = eligible.filter((product) => !cartSlugs.has(product.slug));
  const related = (outsideCart.length ? outsideCart : eligible).slice(0, 8);
  const networkItems = cart.filter((item): item is NetworkCartItem => item.mode === "NETWORK");
  const catalogReview = useMemo(() => cartCatalogReview(cart, data.products), [cart, data.products]);
  useEffect(()=>{
    if (catalogReview.size && cartStep==="confirm") setCartStep("review");
  },[catalogReview,cartStep,setCartStep]);
  const staleLegacyNetwork = cart.some((item) => {
    const product = productBySlug.get(item.slug);
    return item.mode === "LEGACY" && Boolean(product && isNetworkProduct(product));
  });
  const hasNetwork = cartNeedsPreviewGate(cart, data.products);
  // Preserve the existing persisted Legacy order flow even when Network checkout is enabled.
  const useTrustedNetworkCheckout = shouldUseTrustedWhatsappCheckout(cart, networkWhatsappCheckoutEnabled);
  const subtotal = cart.filter((item): item is LegacyCartItem => item.mode === "LEGACY")
    .map((item) => multiplyMoney(item.priceText ?? String(item.price), item.quantity));
  const legacySubtotal = sumMoney(subtotal);
  const deliveryFee = fulfillment === "delivery" ? data.restaurant.deliveryFee ?? null : null;
  const total = fulfillment === "delivery" && deliveryFee === null ? null
    : sumMoney([legacySubtotal, deliveryFee ?? "0"]);
  const trustedTotal = cartDisplayedTotal(cart);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const editingNetworkItem = cart.find((item): item is NetworkCartItem => item.mode === "NETWORK" && item.lineId === editingNetworkLineId);
  const editingNetworkProduct = editingNetworkItem ? data.products.find((product) => product.id === editingNetworkItem.productId) : undefined;

  useEffect(() => {
    setFulfillment("pickup");
    setCustomerName("");
    setCustomerPhone("");
    setDeliveryArea("");
    setDeliveryNear("");
    setOrderNote("");
    setPickupTime("");
    try {
      const prefix = `ordersawa:checkout-draft:${data.restaurant.slug}`;
      const target = `${prefix}:${data.selectedBranchId ?? "main"}`;
      const previousKeys = data.selectedBranchId
        ? data.restaurant.branches?.length === 1 ? [prefix + ":main", prefix] : []
        : [prefix];
      const saved = readScopedStorage(window.sessionStorage, target, previousKeys);
      const draft = saved ? JSON.parse(saved) as Record<string, unknown> : null;
      if (draft?.version === 1) {
        if (draft.fulfillment === "pickup" || draft.fulfillment === "delivery") setFulfillment(draft.fulfillment);
        const restore = (key: string, max: number) => typeof draft[key] === "string" ? draft[key].slice(0, max) : "";
        setCustomerName(restore("customerName", 120));
        setCustomerPhone(restore("customerPhone", 40));
        setDeliveryArea(restore("deliveryArea", 200));
        setDeliveryNear(restore("deliveryNear", 200));
        setOrderNote(restore("orderNote", 500));
        setPickupTime(restore("pickupTime", 120));
      }
    } catch { /* Storage may be disabled; in-memory draft still works. */ }
    setCheckoutDraftSlug(data.restaurant.slug);
  }, [data.restaurant.slug]);

  useEffect(() => {
    if (checkoutDraftSlug !== data.restaurant.slug) return;
    try {
      window.sessionStorage.setItem(`ordersawa:checkout-draft:${data.restaurant.slug}:${data.selectedBranchId ?? "main"}`, JSON.stringify({
        version: 1, fulfillment, customerName, customerPhone, deliveryArea, deliveryNear, orderNote, pickupTime
      }));
    } catch { /* Storage may be disabled; in-memory draft still works. */ }
  }, [checkoutDraftSlug, data.restaurant.slug, fulfillment, customerName, customerPhone,
    deliveryArea, deliveryNear, orderNote, pickupTime]);

  useLayoutEffect(() => {
    const card = invoiceCardRef.current;
    if (!card || invoiceDragActive || invoiceExpanded) return;
    const measure = () => {
      const height = card.getBoundingClientRect().height;
      invoiceCollapsedHeight.current = height;
      setInvoiceClearance((current) => Math.abs(current - height) > 1 ? height : current);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    return () => observer.disconnect();
  }, [invoiceDragActive, invoiceExpanded, cart.length, cartStep, fulfillment, deliveryFee]);

  useLayoutEffect(() => {
    const card = invoiceCardRef.current;
    const drag = invoiceDrag.current;
    if (!invoiceDragActive || !card || !drag) return;
    const clone = card.cloneNode(true) as HTMLElement;
    clone.classList.add("invoice-expanded");
    clone.classList.remove("invoice-dragging");
    clone.style.height = "auto";
    clone.style.maxHeight = "min(76dvh, 680px)";
    clone.style.overflow = "hidden";
    clone.style.left = "-10000px";
    clone.style.bottom = "auto";
    clone.style.top = "0";
    clone.style.transition = "none";
    card.parentElement?.appendChild(clone);
    drag.expandedHeight = Math.max(drag.startHeight, Math.min(clone.getBoundingClientRect().height, window.innerHeight * 0.76, 680));
    clone.remove();
  }, [invoiceDragActive]);

  useEffect(() => () => { if (invoiceSnapTimer.current !== null) window.clearTimeout(invoiceSnapTimer.current); }, []);

  function snapInvoiceCard(card: HTMLElement, expandedHeight: number, wasExpanded: boolean,
    velocity: number, moved: boolean, cancelled: boolean) {
    const collapsed = invoiceCollapsedHeight.current || card.getBoundingClientRect().height;
    const currentHeight = card.getBoundingClientRect().height;
    const open = shouldExpandInvoice({ collapsed, expanded: expandedHeight, current: currentHeight,
      wasExpanded, velocity, moved, cancelled });
    setInvoiceExpanded(open);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.style.transition = reduced ? "none" : "height 180ms ease-out";
    card.style.height = `${open ? expandedHeight : collapsed}px`;
    invoiceSnapTimer.current = window.setTimeout(() => {
      card.style.height = "";
      card.style.overflow = "";
      card.style.transition = "";
      setInvoiceDragActive(false);
      invoiceSnapTimer.current = null;
    }, reduced ? 0 : 190);
  }

  // Let the browser own touch scrolling only after the sheet has snapped open.
  // At the top of that native list, a downward touch can hand control back to the sheet.
  useEffect(() => {
    if (!invoiceExpanded) return;
    const card = invoiceCardRef.current;
    const scroll = card?.querySelector<HTMLElement>(".cart-invoice-scroll");
    if (!card || !scroll) return;
    let touch: { id: number; startY: number; lastY: number; lastMoveAt: number;
      velocity: number; dragging: boolean; startHeight: number } | null = null;
    const onStart = (event: globalThis.TouchEvent) => {
      if (event.touches.length !== 1 || invoiceSnapTimer.current !== null) return;
      const point = event.touches[0];
      touch = { id: point.identifier, startY: point.clientY, lastY: point.clientY,
        lastMoveAt: performance.now(), velocity: 0, dragging: false, startHeight: 0 };
    };
    const onMove = (event: globalThis.TouchEvent) => {
      if (!touch || event.touches.length !== 1 || event.touches[0].identifier !== touch.id) return;
      const y = event.touches[0].clientY;
      const now = performance.now();
      const delta = y - touch.lastY;
      if (!touch.dragging) {
        if (scroll.scrollTop > 0 || y - touch.startY <= 6 || !event.cancelable) {
          touch.lastY = y;
          touch.lastMoveAt = now;
          if (scroll.scrollTop > 0 || y < touch.startY) touch.startY = y;
          return;
        }
        touch.dragging = true;
        touch.startY = y;
        touch.startHeight = card.getBoundingClientRect().height;
        card.style.height = `${touch.startHeight}px`;
        card.style.overflow = "hidden";
        card.style.transition = "none";
        setInvoiceDragActive(true);
      }
      event.preventDefault();
      touch.velocity = -delta / Math.max(1, now - touch.lastMoveAt);
      touch.lastY = y;
      touch.lastMoveAt = now;
      const collapsed = invoiceCollapsedHeight.current || touch.startHeight;
      card.style.height = `${invoiceDragHeight(collapsed, touch.startHeight, touch.startHeight, touch.startY, y)}px`;
    };
    const onEnd = (event: globalThis.TouchEvent) => {
      if (!touch || !Array.from(event.changedTouches).some((point) => point.identifier === touch?.id)) return;
      if (touch.dragging) snapInvoiceCard(card, touch.startHeight, true, touch.velocity,
        Math.abs(touch.startY - touch.lastY) > 20, event.type === "touchcancel");
      touch = null;
    };
    scroll.addEventListener("touchstart", onStart, { passive: true });
    scroll.addEventListener("touchmove", onMove, { passive: false });
    scroll.addEventListener("touchend", onEnd);
    scroll.addEventListener("touchcancel", onEnd);
    return () => {
      scroll.removeEventListener("touchstart", onStart);
      scroll.removeEventListener("touchmove", onMove);
      scroll.removeEventListener("touchend", onEnd);
      scroll.removeEventListener("touchcancel", onEnd);
    };
  }, [invoiceExpanded]);

  function startInvoiceDrag(event: PointerEvent<HTMLElement>) {
    const card = invoiceCardRef.current;
    if (!card || invoiceSnapTimer.current !== null || !event.isPrimary) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const handle = target.closest(".cart-invoice-handle");
    if (!handle && target.closest("button, a, input, textarea, select, [contenteditable='true']")) return;
    if (invoiceExpanded && event.pointerType === "touch" && target.closest(".cart-invoice-scroll")) return;
    // Desktop text remains selectable; touch can drag from the invoice rows.
    if (event.pointerType === "mouse" && !handle && target.closest("dt, dd")) return;
    const height = card.getBoundingClientRect().height;
    invoiceDrag.current = { pointerId: event.pointerId, startY: event.clientY, lastY: event.clientY,
      startHeight: height, expandedHeight: height, lastMoveAt: performance.now(), velocity: 0, wasExpanded: invoiceExpanded,
      onHandle: Boolean(handle), mode: "pending", scrollElement: target.closest<HTMLElement>(".cart-invoice-scroll") };
    card.style.height = `${height}px`;
    card.style.overflow = "hidden";
    card.style.transition = "none";
    card.setPointerCapture(event.pointerId);
    setInvoiceDragActive(true);
  }

  function moveInvoiceDrag(event: PointerEvent<HTMLElement>) {
    const drag = invoiceDrag.current;
    const card = invoiceCardRef.current;
    if (!drag || !card || event.pointerId !== drag.pointerId) return;
    const delta = event.clientY - drag.lastY;
    const now = performance.now();
    if (delta) drag.velocity = -delta / Math.max(1, now - drag.lastMoveAt);
    drag.lastMoveAt = now;
    if (drag.mode === "pending" && Math.abs(event.clientY - drag.startY) > 4) {
      drag.mode = drag.wasExpanded && drag.scrollElement
        && (delta < 0 || drag.scrollElement.scrollTop > 0) ? "scroll" : "sheet";
    }
    if (drag.mode === "scroll" && drag.scrollElement) {
      if (delta > 0 && drag.scrollElement.scrollTop <= 0) {
        drag.mode = "sheet";
        drag.startY = event.clientY;
        drag.startHeight = card.getBoundingClientRect().height;
        drag.velocity = 0;
      } else {
        drag.scrollElement.scrollTop -= delta;
        drag.lastY = event.clientY;
        return;
      }
    }
    drag.lastY = event.clientY;
    if (drag.mode !== "sheet") return;
    const collapsed = invoiceCollapsedHeight.current || drag.startHeight;
    const height = invoiceDragHeight(collapsed, drag.expandedHeight, drag.startHeight, drag.startY, event.clientY);
    card.style.height = `${height}px`;
  }

  function finishInvoiceDrag(event: PointerEvent<HTMLElement>, cancelled = false) {
    const drag = invoiceDrag.current;
    const card = invoiceCardRef.current;
    if (!drag || !card || event.pointerId !== drag.pointerId) return;
    invoiceDrag.current = null;
    if (drag.mode !== "sheet") {
      card.style.height = "";
      card.style.overflow = "";
      card.style.transition = "";
      setInvoiceDragActive(false);
      if (drag.mode === "pending" && drag.onHandle && !cancelled) setInvoiceExpanded((current) => !current);
      return;
    }
    snapInvoiceCard(card, drag.expandedHeight, drag.wasExpanded, drag.velocity,
      Math.abs(drag.startY - drag.lastY) > 20, cancelled);
  }

  useEffect(() => {
    if (!editingNetworkLineId) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => networkEditorRef.current?.querySelector<HTMLButtonElement>("header button")?.focus());
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, [editingNetworkLineId]);
  const trustedDisabledReason = !showPrices && hasNetwork
    ? language === "ar" ? "أسعار هذه القائمة مخفية؛ لا يمكن طلب أصناف الشبكة." : "Prices are hidden for this menu; Network products cannot be ordered."
    : staleLegacyNetwork
      ? language === "ar" ? "هذا الصنف تغيّر إلى شبكة خيارات. احذفه وأضفه مجددًا." : "A product changed to Network configuration. Remove and add it again."
      : networkItems.some((item) => item.status === "CHECKING" || item.status === "INVALID" || item.status === "OFFLINE")
        ? language === "ar" ? "راجع خيارات الأصناف المتغيرة قبل إتمام الطلب." : "Review changed configurations before checkout."
        : undefined;
  const trusted = useTrustedWhatsappCheckout({
    cart,
    restaurantSlug: data.restaurant.slug,
    branchSlug: data.restaurant.branches?.find(
      branch => branch.id === data.selectedBranchId
    )?.slug,
    locale: language,
    details: { customerName, customerPhone, fulfillmentType: fulfillment, deliveryArea, deliveryNear,
      pickupTime, orderNote }, disabledReason: trustedDisabledReason, displayedFee: deliveryFee });
  useEffect(() => {
    if (cartStep === "review" && !trusted.reviewIssue) trusted.clearFailure();
  }, [cartStep]);
  useEffect(() => {
    if (!trusted.reviewIssue) return;
    const matching = trusted.reviewIssue.lineErrors.filter((issue) => cart.some((line) => line.lineId === issue.lineId));
    if (!matching.length) return;
    setCheckoutLineErrors(matching);
    setCheckoutPriceChanges(trusted.reviewIssue.priceChanges);
    setCheckoutReviewOpen(true);
    setReviewedLineIds(new Set(matching.map((issue) => issue.lineId)));
    setCartStep("review");
  }, [trusted.reviewIssue]);

  useEffect(() => {
    if (!pendingEditedLineId) return;
    const lineId = pendingEditedLineId;
    setPendingEditedLineId(null);
    void retryNetworkLine(lineId).then((result) => {
      if (result?.status === "CURRENT" || result?.status === "CHANGED" || result?.status === "OFFLINE") {
        setCheckoutLineErrors((current) => current.filter((issue) => issue.lineId !== lineId));
        setReviewedLineIds((current) => { const next = new Set(current); next.delete(lineId); return next; });
      }
      if (result?.status === "INVALID") {
        setCheckoutLineErrors((current) => current.map((issue) => issue.lineId === lineId
          ? { lineId, code: result.issues[0]?.code ?? "INVALID_QUOTE_SELECTION", issues: result.issues }
          : issue));
      }
      if (result?.status === "CHANGED" || result?.status === "INVALID" || result?.status === "OFFLINE") {
        setReviewModalLineIds([lineId]);
      }
    });
  }, [cart, pendingEditedLineId]);
  const displayedFee = deliveryFee;
  const displayedItemsSubtotal = useTrustedNetworkCheckout && cartStep === "confirm"
    ? trustedTotal
    : useTrustedNetworkCheckout ? trustedTotal : legacySubtotal;
  const displayedOrderTotal = useTrustedNetworkCheckout
    ? fulfillment === "delivery" && deliveryFee === null ? null : sumMoney([trustedTotal, deliveryFee ?? "0"])
    : total;
  useEffect(() => {
    function restoreReviewStep() {
      setCartStep("review");
    }

    window.addEventListener("popstate", restoreReviewStep);
    return () => window.removeEventListener("popstate", restoreReviewStep);
  }, []);

  useEffect(() => {
    if (hasNetwork && (!useTrustedNetworkCheckout || !showPrices || !whatsappOrderingEnabled)) setCartStep("review");
  }, [hasNetwork, useTrustedNetworkCheckout, showPrices, whatsappOrderingEnabled]);

  function goToConfirmStep() {
    if ((hasNetwork && (!useTrustedNetworkCheckout || !showPrices)) || !whatsappOrderingEnabled) return;
    trusted.clearFailure();
    window.history.pushState({ cartStep: "confirm" }, "", window.location.href);
    setCartStep("confirm");
  }

  async function handleCheckoutAction() {
    if (catalogReview.size) {
      setCartStep("review");
      setCheckoutError(language === "ar" ? "بعض الأصناف تغيرت أو لم تعد متوفرة. احذف الأصناف الموضحة وأضفها مجددًا قبل متابعة الطلب." : "Some items changed or are no longer available. Remove and add the marked items again before continuing.");
      return;
    }
    if ((hasNetwork && (!useTrustedNetworkCheckout || !showPrices)) || !whatsappOrderingEnabled) {
      setCheckoutError(language === "ar" ? "إرسال هذا الطلب غير متاح حاليًا." : "This checkout is currently unavailable.");
      return;
    }
    if (cartStep === "review") {
      if (reviewBusy) return;
      if (checkoutLineErrors.some((issue) => cart.some((item) => item.mode === "LEGACY" && item.lineId === issue.lineId))) {
        setCheckoutReviewOpen(true);
        return;
      }
      if (networkItems.length) {
        setReviewBusy(true);
        const reviewed = await Promise.all(networkItems.map((item) => retryNetworkLine(item.lineId)));
        setReviewBusy(false);
        if (reviewed.some((item) => item === null)) {
          setCheckoutError(language === "ar" ? "انتظر انتهاء التحقق ثم حاول مجددًا." : "Wait for verification and try again.");
          return;
        }
        const problems = reviewed.filter((item): item is NetworkCartItem => item !== null && item.status !== "CURRENT");
        if (problems.length) {
          setReviewedLineIds(new Set(problems.filter((item) => item.status === "INVALID").map((item) => item.lineId)));
          setReviewModalLineIds(problems.map((item) => item.lineId));
          setCheckoutError(null);
          return;
        }
      }
      setReviewedLineIds(new Set());
      setCheckoutLineErrors([]);
      setCheckoutPriceChanges([]);
      setCheckoutReviewOpen(false);
      setCheckoutError(null);
      goToConfirmStep();
      return;
    }

    if (fulfillment === "delivery") {
      if (!deliveryArea.trim() || !deliveryNear.trim()) {
        setCheckoutError(language === "ar" ? "يرجى تعبئة المنطقة وقريب من قبل إرسال الطلب." : "Enter the delivery area and nearby landmark before sending.");
        return;
      }
    }

    setCheckoutError(null);
    if (useTrustedNetworkCheckout) {
      void trusted.submit(trustedTotal);
      return;
    }
    sendWhatsappOrder(
      fulfillment === "delivery"
        ? {
            fulfillmentType: fulfillment,
            deliveryArea,
            deliveryNear,
            orderNote
          }
        : {
            fulfillmentType: fulfillment,
            orderNote,
            pickupTime
          }
    );
  }

  function toggleNetworkDetails(lineId: string) {
    setExpandedNetworkLines((current) => {
      const next = new Set(current);
      if (next.has(lineId)) next.delete(lineId); else next.add(lineId);
      return next;
    });
  }

  async function acceptReviewedPrices() {
    if (!reviewModalLineIds || reviewBusy) return;
    const changed = reviewModalLineIds.flatMap((lineId) => {
      const item = cart.find((candidate): candidate is NetworkCartItem => candidate.mode === "NETWORK" && candidate.lineId === lineId);
      return item?.status === "CHANGED" && item.proposedQuote ? [item] : [];
    });
    setReviewBusy(true);
    const results = await Promise.all(changed.map((item) => acceptNetworkPrice(item.lineId)));
    setReviewBusy(false);
    const remaining = reviewModalLineIds.filter((lineId) => {
      const result = results.find((item) => item?.lineId === lineId);
      if (result) return result.status !== "CURRENT";
      return cart.some((item) => item.mode === "NETWORK" && item.lineId === lineId && item.status !== "CURRENT");
    });
    setReviewedLineIds(new Set(remaining.filter((lineId) => {
      const result = results.find((item) => item?.lineId === lineId);
      const current = result ?? cart.find((item): item is NetworkCartItem => item.mode === "NETWORK" && item.lineId === lineId);
      return current?.status === "INVALID";
    })));
    setReviewModalLineIds(remaining.length ? remaining : null);
  }

  const reviewModalItems = reviewModalLineIds?.flatMap((lineId) => {
    const item = cart.find((candidate): candidate is NetworkCartItem => candidate.mode === "NETWORK" && candidate.lineId === lineId);
    return item ? [item] : [];
  }) ?? [];
  const detailsInvalid = trusted.failureCode === "INVALID_NETWORK_ORDER_DETAILS";
  const deliveryMissing = cartStep === "confirm" && fulfillment === "delivery" && Boolean(checkoutError || detailsInvalid);

  return (
    <main className={`cart-page ${showPrices ? "" : "prices-hidden"} ${invoiceExpanded ? "invoice-expanded-page" : ""} ${whatsappOrderingEnabled && !(hasNetwork && (!useTrustedNetworkCheckout || !showPrices)) ? "has-invoice" : ""}`}
      style={{ "--cart-invoice-clearance": `${invoiceClearance}px` } as CSSProperties}>
      <CheckoutSteps active={cartStep} />

      {cartStep === "review" ? (
        <>
          {cart.length ? (
            <section className="cart-page-list">
              {cart.map((item) => {
                const product = productBySlug.get(item.slug);
                const imageUrl = item.imageUrl ?? (product ? productImage(product) : null);
                const ingredientNames = product
                  ? productIngredients(product).map((ingredient) => ingredient.name).filter(Boolean).join(" - ")
                  : "";
                const choiceLabels = item.mode === "NETWORK" ? networkCartChoiceLabels(item.acceptedQuote.priceBreakdown) : [];
                const hasSizeChoice = item.mode === "NETWORK" && item.acceptedQuote.priceBreakdown.some((line) => line.kind === "SIZE");

                return (
                  <article key={item.lineId} className={`cart-page-item ${item.mode === "NETWORK" ? "network-cart-item" : ""} ${item.mode === "NETWORK" && (choiceLabels.length || hasSizeChoice || reviewedLineIds.has(item.lineId)) ? "has-network-details" : ""} ${reviewedLineIds.has(item.lineId) && (item.mode === "LEGACY" || item.status !== "OFFLINE") ? "network-cart-needs-review" : ""}`}>
                    {imageUrl ? <PublicImage src={imageUrl} alt={item.name} sizes="110px" /> : (
                      <span className="product-image-placeholder" role="img" aria-label={item.name}>
                        <ImageIcon size={24} />
                      </span>
                    )}
                    {catalogReview.has(item.lineId) ? <p role="alert" className="network-cart-status status-invalid availability-review">
                      {catalogReview.get(item.lineId)==="UNAVAILABLE" ?
                        <AvailabilityBadge product={product ?? {blocked:true}} ar={language==="ar"}/> :
                      catalogReview.get(item.lineId) === "PRICE_CHANGED" ? <>
                        {language === "ar" ? "تغيّر سعر الصنف إلى " : "The item price changed to "}
                        <ProductPrice price={data.products.find(p => p.id === item.productId)!.basePriceExact ?? String(data.products.find(p => p.id === item.productId)!.basePrice)} currency={item.currency} />
                        <button type="button" onClick={() => acceptLegacyPrice(item.lineId)}>{language === "ar" ? "قبول السعر الجديد" : "Accept new price"}</button>
                      </> : language === "ar" ? "تم تحديث هذا الصنف أو لم يعد متوفرًا. يرجى حذفه وإضافته مجددًا." : "This item changed or is no longer available. Remove and add it again."}
                      <button type="button" onClick={() => updateCartItem(item.lineId, 0)}>{language === "ar" ? "حذف الصنف" : "Remove item"}</button>
                    </p> : null}
                    <div className="cart-page-copy">
                      <b dir="auto">{item.mode === "NETWORK" ? networkCartHeading(item) : item.name}</b>
                      {item.mode === "NETWORK" ? <>
                        {showPrices ? <ProductPrice price={multiplyMoney(item.acceptedQuote.total, item.quantity)} currency={item.currency} /> : null}
                      </> : <>
                        {ingredientNames ? <p dir="auto" title={ingredientNames}>{ingredientNames}</p> : null}
                        {showPrices ? <ProductPrice price={multiplyMoney(item.priceText ?? String(item.price), item.quantity)} currency={item.currency} /> : null}
                      </>}
                    </div>
                    <div className="cart-page-stepper" aria-label={item.name}>
                      <button type="button" onClick={() => updateCartItem(item.lineId, item.quantity + 1)} disabled={catalogReview.has(item.lineId) || (hasNetwork && cartCount >= 100)} aria-label={`+ ${item.name}`}>
                        <Plus size={14} />
                      </button>
                      <strong>{item.quantity}</strong>
                      <button type="button" onClick={() => updateCartItem(item.lineId, item.quantity - 1)} aria-label={`- ${item.name}`}>
                        <Minus size={14} />
                      </button>
                    </div>
                    <button
                      type="button"
                      className="cart-page-remove"
                      onClick={() => removeCartItem(item.lineId)}
                      aria-label={`${t.removeItem} ${item.name}`}
                    >
                      <Trash2 size={15} />
                    </button>
                    {item.mode === "NETWORK" && (choiceLabels.length || hasSizeChoice || reviewedLineIds.has(item.lineId)) ? <div className="cart-card-configuration">
                      {choiceLabels.length || hasSizeChoice || reviewedLineIds.has(item.lineId) ? <div className="network-cart-tools">
                        {data.products.some((candidate) => candidate.id === item.productId) ? <button type="button" className="network-cart-edit"
                          onClick={() => { setEditingNetworkLineId(item.lineId); setEditingNetworkNote(item.note ?? ""); }}
                          aria-label={language === "ar" ? `تعديل تكوين ${item.name}` : `Edit ${item.name} choices`}><Pencil size={15} />{language === "ar" ? "تعديل" : "Edit"}</button> : null}
                        {choiceLabels.length ? <span className="network-cart-choice-summary" dir="auto">{choiceLabels.slice(0, 2).map((choice) => choice.label).join(" • ")}</span> : null}
                        {choiceLabels.length ? <button type="button" className="network-cart-expand"
                          onClick={() => toggleNetworkDetails(item.lineId)} aria-expanded={expandedNetworkLines.has(item.lineId)}
                          aria-controls={`network-cart-details-${item.lineId}`}
                          aria-label={language === "ar" ? `${expandedNetworkLines.has(item.lineId) ? "إخفاء" : "عرض"} تفاصيل ${item.name}` : `${expandedNetworkLines.has(item.lineId) ? "Hide" : "Show"} ${item.name} choices`}>
                          <ChevronDown size={18} /></button> : null}
                      </div> : null}
                      <NetworkCartDetails item={item} language={language}
                        expanded={expandedNetworkLines.has(item.lineId)} reviewed={reviewedLineIds.has(item.lineId)}
                        serverRejected={checkoutLineErrors.some((issue) => issue.lineId === item.lineId)} />
                    </div> : null}
                    <label className="cart-item-note cart-card-note">
                      <MessageCircle size={18} aria-hidden="true" />
                      <input value={item.note ?? ""} maxLength={500} onChange={(event) => updateCartNote(item.lineId, event.target.value)}
                        placeholder={language === "ar" ? "إضافة ملاحظة" : "Add a note"}
                        aria-label={language === "ar" ? `ملاحظة ${item.name}` : `Note for ${item.name}`} />
                    </label>
                    {item.mode === "LEGACY" && checkoutLineErrors.some((issue) => issue.lineId === item.lineId)
                      ? <p className="network-cart-status status-invalid" role="alert">
                        {language === "ar" ? "راجع هذا الصنف" : "Review this item"}</p> : null}
                  </article>
                );
              })}
            </section>
          ) : (
            <section className="cart-empty">
              <ShoppingBag size={34} />
              <b>{t.emptyCart}</b>
              <Link href={restaurantPath(data.restaurant.slug, "/menu", useSubdomainRoutes)}>{t.menu}</Link>
            </section>
          )}

          <ProductRail
            title={t.youMayLike}
            recommendation
            products={related}
            restaurantSlug={data.restaurant.slug}
            t={t}
            fillPlaceholders={false}
            showPrices={showPrices}
            showViewAll={false}
            returnHref={restaurantPath(data.restaurant.slug, "/cart", useSubdomainRoutes)}
            useSubdomainRoutes={useSubdomainRoutes}
          />
        </>
      ) : (
        <section className={`cart-confirm-form ${fulfillment === "pickup" ? "pickup-mode" : "delivery-mode"}`}>
          {useTrustedNetworkCheckout ? <>
            <label><span>{language === "ar" ? "اسم الزبون (اختياري)" : "Customer name (optional)"}</span>
              <input value={customerName} maxLength={120} onChange={(event) => setCustomerName(event.target.value)} />
              {trusted.failureField === "customerName" ? <small className="cart-field-error" role="alert">{language === "ar" ? "راجع اسم الزبون." : "Review the customer name."}</small> : null}</label>
            <label><span>{language === "ar" ? "الهاتف" : "Phone"}</span>
              <input value={customerPhone} maxLength={40} onChange={(event) => setCustomerPhone(event.target.value)} />
              {trusted.failureField === "customerPhone" ? <small className="cart-field-error" role="alert">{language === "ar" ? "راجع رقم الهاتف." : "Review the phone number."}</small> : null}</label>
          </> : null}
          <div className="fulfillment-toggle">
            <button type="button" className={fulfillment === "delivery" ? "active" : ""} onClick={() => setFulfillment("delivery")}>
              <Truck size={18} />
              {useTrustedNetworkCheckout && language === "en" ? "Delivery" : "توصيل دليفري"}
            </button>
            <button type="button" className={fulfillment === "pickup" ? "active" : ""} onClick={() => setFulfillment("pickup")}>
              <ShoppingBag size={18} />
              {useTrustedNetworkCheckout && language === "en" ? "Pickup from restaurant" : "استلام من المطعم"}
            </button>
          </div>
          {cartStep === "confirm" && fulfillment === "delivery" ? (
            <>
              <label>
                <span>{useTrustedNetworkCheckout && language === "en" ? "Area" : "المنطقة"}</span>
                <input value={deliveryArea} onChange={(event) => setDeliveryArea(event.target.value)} />
                {(trusted.failureField === "deliveryArea" || (deliveryMissing && !deliveryArea.trim()))
                  ? <small className="cart-field-error" role="alert">{language === "ar" ? "أدخل منطقة توصيل صالحة." : "Enter a valid delivery area."}</small> : null}
              </label>
              <label>
                <span>{useTrustedNetworkCheckout && language === "en" ? "Near" : "قريب من"}</span>
                <input value={deliveryNear} onChange={(event) => setDeliveryNear(event.target.value)} />
                {(trusted.failureField === "deliveryNear" || (deliveryMissing && !deliveryNear.trim()))
                  ? <small className="cart-field-error" role="alert">{language === "ar" ? "أدخل معلمًا قريبًا صالحًا." : "Enter a valid nearby landmark."}</small> : null}
              </label>
              <label>
                <span>{useTrustedNetworkCheckout && language === "en" ? "Order note" : "ملاحظة للطلب"}</span>
                <input value={orderNote} onChange={(event) => setOrderNote(event.target.value)} />
                {trusted.failureField === "orderNote" ? <small className="cart-field-error" role="alert">{language === "ar" ? "راجع ملاحظة الطلب." : "Review the order note."}</small> : null}
              </label>
            </>
          ) : (
            <>
              <label>
                <span>{useTrustedNetworkCheckout && language === "en" ? "Order note" : "ملاحظة"}</span>
                <input value={orderNote} onChange={(event) => setOrderNote(event.target.value)} />
                {trusted.failureField === "orderNote" ? <small className="cart-field-error" role="alert">{language === "ar" ? "راجع ملاحظة الطلب." : "Review the order note."}</small> : null}
              </label>
              <label>
                <span>{useTrustedNetworkCheckout && language === "en" ? "Pickup time" : "وقت الاستلام"}</span>
                <input value={pickupTime} onChange={(event) => setPickupTime(event.target.value)} />
                {trusted.failureField === "pickupTime" ? <small className="cart-field-error" role="alert">{language === "ar" ? "راجع موعد الاستلام." : "Review the pickup time."}</small> : null}
              </label>
            </>
          )}

        </section>
      )}

      {hasNetwork && (!useTrustedNetworkCheckout || !showPrices) ? <section className="network-cart-gate" role="status">
        <b>{language === "ar" ? "سلة الشبكة للمعاينة فقط" : "Network cart is preview-only"}</b>
        {staleLegacyNetwork ? <p>{language === "ar" ? "يوجد صنف محفوظ بصيغة السلة القديمة وأصبح يستخدم الشبكة. لم نحوله تلقائيًا؛ احذفه وأضفه بتكوين جديد قبل أي طلب." : "A saved legacy line now uses Network configuration. It was not converted; remove it and add a newly configured line."}</p> : null}
        {!showPrices ? <p>{trustedDisabledReason}</p> : null}
        {reviewedLineIds.size && networkItems.some((item) => item.status !== "CURRENT") ? <p>{language === "ar" ? "توجد عناصر تحتاج مراجعة أو اتصالًا بالخادم؛ لم تُعدل اختياراتك تلقائيًا." : "Some items need review or server access; selections were not changed automatically."}</p> : null}
      </section> : whatsappOrderingEnabled ? <section ref={invoiceCardRef} className={`cart-checkout-card ${invoiceExpanded ? "invoice-expanded" : ""} ${invoiceDragActive ? "invoice-dragging" : ""}`}
        onPointerDown={startInvoiceDrag} onPointerMove={moveInvoiceDrag}
        onPointerUp={finishInvoiceDrag} onPointerCancel={(event) => finishInvoiceDrag(event, true)}
        onLostPointerCapture={(event) => finishInvoiceDrag(event, true)}>
        <button type="button" className="cart-invoice-handle" aria-label={language === "ar" ? invoiceExpanded ? "تصغير ملخص الفاتورة" : "توسيع ملخص الفاتورة" : invoiceExpanded ? "Collapse invoice" : "Expand invoice"}
          aria-expanded={invoiceExpanded}
          onClick={(event) => { if (event.detail === 0) setInvoiceExpanded((current) => !current); }}>
          <span /><ChevronDown size={13} aria-hidden="true" />
        </button>
        <div className="cart-invoice-scroll" aria-label={language === "ar" ? "تفاصيل الفاتورة" : "Invoice details"}>
        {invoiceExpanded || invoiceDragActive ? <dl className="cart-invoice-lines">
          {cart.map((item) => {
            const heading = item.mode === "NETWORK" ? networkCartHeading(item) : item.name;
            const matching = cart.filter((line) => line.mode === "NETWORK" && networkCartHeading(line) === heading);
            const suffix = item.mode === "NETWORK" && matching.length > 1
              ? ` (${language === "ar" ? "تكوين" : "configuration"} ${matching.findIndex((line) => line.lineId === item.lineId) + 1})` : "";
            const amount = item.mode === "NETWORK" ? multiplyMoney(item.acceptedQuote.total, item.quantity)
              : multiplyMoney(item.priceText ?? String(item.price), item.quantity);
            return <div key={item.lineId} className="cart-invoice-line"><dt dir="auto">{item.quantity} × {heading}{suffix}</dt>
              <dd>{displayCurrencyAmount(amount, item.currency, language)}</dd></div>;
          })}
        </dl> : null}
        <dl className="cart-invoice-totals">
          <div>
            <dt>{t.subtotal}</dt>
            <dd>{displayCurrencyAmount(displayedItemsSubtotal, data.restaurant.currency ?? "ل.س", language)}</dd>
          </div>
          <div>
              <dt>{t.deliveryFee}</dt>
              <dd>{cartStep === "review" ? language === "ar" ? "تُحدَّد في الخطوة التالية" : "Determined in the next step"
                : fulfillment === "pickup" ? language === "ar" ? "لا يوجد" : "None"
                : displayedFee === null ? language === "ar" ? "تُحدّد حسب المنطقة" : "Determined by area"
                : displayedFee === "0" ? language === "ar" ? "مجاني" : "Free"
                : displayCurrencyAmount(displayedFee, data.restaurant.currency ?? "ل.س", language)}</dd>
          </div>
          <div>
            <dt>{t.total}</dt>
            <dd className={cartStep === "confirm" && displayedOrderTotal === null ? "cart-total-pending" : undefined}>{cartStep === "review" ? displayCurrencyAmount(displayedItemsSubtotal, data.restaurant.currency ?? "ل.س", language)
              : displayedOrderTotal === null
              ? language === "ar" ? "يُحدّد بعد رسوم التوصيل" : "Pending delivery fee"
              : displayCurrencyAmount(displayedOrderTotal, data.restaurant.currency ?? "ل.س", language)}</dd>
          </div>
        </dl>
        </div>
        {checkoutError ? <p className="cart-message">{checkoutError}</p> : null}
        {useTrustedNetworkCheckout && trustedDisabledReason && !networkItems.some((item) => item.status !== "CURRENT") ? <p className="cart-message">{trustedDisabledReason}</p> : null}
        {useTrustedNetworkCheckout && cartStep === "confirm" && trusted.error && !trusted.reviewIssue ? <p className="cart-message" role="alert">{trusted.error}</p> : null}
        {orderMessage ? <p className="cart-message">{orderMessage}</p> : null}
        <button
          type="button"
          className="cart-whatsapp"
          onClick={(event) => { if (useTrustedNetworkCheckout || event.detail <= 1) void handleCheckoutAction(); }}
          disabled={!cart.length || catalogReview.size>0 || orderSubmitting || trusted.busy || reviewBusy || (useTrustedNetworkCheckout && Boolean(trustedDisabledReason) && cartStep !== "review")}
        >
          {orderSubmitting || trusted.busy || reviewBusy ? <Loader2 size={18} className="spin" /> : <ShoppingBag size={18} />}
          {orderSubmitting || trusted.busy || reviewBusy ? t.preparingOrder : cartStep === "review" ? "التالي" : t.sendViaWhatsapp}
        </button>
      </section> : <section className="network-cart-gate" role="status">{language === "ar" ? "إرسال الطلب غير متاح لهذه القائمة حاليًا." : "Ordering is unavailable for this menu."}</section>}
      {checkoutReviewOpen && checkoutLineErrors.length ? <div className="network-review-backdrop" role="presentation">
        <section className="network-review-dialog" role="dialog" aria-modal="true" aria-labelledby="checkout-line-review-title" dir={language === "ar" ? "rtl" : "ltr"}>
          <h2 id="checkout-line-review-title">{language === "ar" ? "أصناف تحتاج مراجعة" : "Items needing review"}</h2>
          <p>{language === "ar" ? "تحققنا من الطلب، ووجدنا المشكلات التالية. بقيت السلة وبيانات الطلب كما هي." : "The order check found these issues. Your cart and order details are unchanged."}</p>
          <ul>{checkoutLineErrors.map((issue) => {
            const item = cart.find((line) => line.lineId === issue.lineId);
            if (!item) return null;
            return <li key={issue.lineId}>
              <b dir="auto">{item.name}</b>
              <p>{networkReviewIssueLabel(issue.issues[0]?.code ?? issue.code, language)}</p>
              {item.mode === "NETWORK" && data.products.some((product) => product.id === item.productId)
                ? <button type="button" onClick={() => { setEditingNetworkLineId(item.lineId); setEditingNetworkNote(item.note ?? ""); setCheckoutReviewOpen(false); }}>
                  {language === "ar" ? "تعديل هذا الصنف" : "Edit this item"}</button>
                : <button type="button" onClick={() => removeCartItem(item.lineId)}>
                  {language === "ar" ? "إزالة الصنف من السلة" : "Remove item from cart"}</button>}
            </li>;
          })}</ul>
          {checkoutPriceChanges.length ? <p>{language === "ar" ? "تغيّرت أيضًا أسعار أصناف صالحة؛ سنعرضها للموافقة بعد إصلاح الأصناف أعلاه." : "Prices of valid items also changed; review them after fixing the items above."}</p> : null}
          <div className="network-review-actions"><button type="button" onClick={() => setCheckoutReviewOpen(false)}>{language === "ar" ? "العودة للسلة" : "Back to cart"}</button></div>
        </section>
      </div> : null}
      {reviewModalLineIds && reviewModalItems.length ? <div className="network-review-backdrop" role="presentation">
        <section className="network-review-dialog" role="dialog" aria-modal="true" aria-labelledby="network-review-title" dir={language === "ar" ? "rtl" : "ltr"}>
          <h2 id="network-review-title">{language === "ar" ? "مراجعة الأصناف" : "Review items"}</h2>
          <p>{language === "ar" ? "تغيّرت بعض الأصناف. راجعها قبل المتابعة؛ لم نغيّر اختياراتك تلقائيًا." : "Some items changed. Review them before continuing; your choices were not changed automatically."}</p>
          <ul>{reviewModalItems.map((item) => <li key={item.lineId}>
            <b dir="auto">{item.name}</b>
            {item.status === "CHANGED" && item.proposedQuote ? <p>{language === "ar" ? "السعر السابق" : "Previous price"}: {displayCurrencyAmount(multiplyMoney(item.acceptedQuote.total, item.quantity), item.currency, language)}<br />
              {language === "ar" ? "السعر الحالي" : "Current price"}: {displayCurrencyAmount(multiplyMoney(item.proposedQuote.total, item.quantity), item.currency, language)}</p>
              : <p>{item.status === "OFFLINE"
                ? language === "ar" ? "تعذر الاتصال بالخادم؛ حاول مجددًا." : "Could not reach the server; try again."
                : networkReviewIssueLabel(item.issues[0]?.code, language)}</p>}
            {item.status === "INVALID" && data.products.some((product) => product.id === item.productId) ? <button type="button" onClick={() => {
              setEditingNetworkLineId(item.lineId); setEditingNetworkNote(item.note ?? ""); setReviewModalLineIds(null);
            }}>{language === "ar" ? "تعديل الصنف" : "Edit item"}</button> : null}
          </li>)}</ul>
          <div className="network-review-actions">
            <button type="button" onClick={() => setReviewModalLineIds(null)}>{language === "ar" ? "العودة للسلة" : "Back to cart"}</button>
            {reviewModalItems.some((item) => item.status === "CHANGED" && item.proposedQuote) ? <button type="button" disabled={reviewBusy} onClick={() => void acceptReviewedPrices()}>
              {language === "ar" ? "أوافق على الأسعار الحالية" : "Accept current prices"}</button> : null}
          </div>
        </section>
      </div> : null}
      {trusted.previewMessage ? <div className="whatsapp-preview-backdrop" role="presentation" onMouseDown={(event) => {
        if (event.target === event.currentTarget) trusted.closePreview();
      }}><section className="whatsapp-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="whatsapp-preview-title"
        dir={language === "ar" ? "rtl" : "ltr"} onKeyDown={(event) => { if (event.key === "Escape") trusted.closePreview(); }}>
        <header><h2 id="whatsapp-preview-title">{language === "ar" ? "معاينة رسالة WhatsApp" : "WhatsApp message preview"}</h2>
          <button type="button" onClick={trusted.closePreview} aria-label={language === "ar" ? "إغلاق المعاينة" : "Close preview"}><X size={20} /></button></header>
        {trusted.previewPriceChanged ? <p role="alert">{language === "ar" ? "تغير السعر. هذه معاينة للسعر الحالي فقط؛ يلزم قبول السعر الجديد قبل الإرسال." : "The price changed. This previews the current price only; you must accept it before sending."}</p> : null}
        <p>{language === "ar" ? "هذه رسالة نصية فقط. المعاينة لا تنشئ طلبًا ولا تفتح WhatsApp." : "Plain text only. Preview does not create an order or open WhatsApp."}</p>
        <pre dir={language === "ar" ? "rtl" : "ltr"}>{trusted.previewMessage}</pre>
        <button type="button" onClick={() => { void navigator.clipboard.writeText(trusted.previewMessage ?? "").then(() => setPreviewCopied(true)); }}>
          {previewCopied ? language === "ar" ? "تم النسخ" : "Copied" : language === "ar" ? "نسخ النص" : "Copy text"}
        </button>
      </section></div> : null}
      {trusted.pendingPrice ? <div className="price-update-backdrop" role="presentation">
        <div className="price-update-dialog" role="dialog" aria-modal="true" aria-labelledby="price-update-title" dir={language === "ar" ? "rtl" : "ltr"}
          onKeyDown={(event) => { if (event.key === "Escape") { trusted.dismissUpdatedPrice(); setCartStep("review"); } }}>
          <h2 id="price-update-title">{language === "ar" ? "تم تحديث الأسعار" : "Prices have been updated"}</h2>
          <p>{language === "ar" ? "راجع الإجمالي الجديد قبل المتابعة." : "Review the new total before continuing."}</p>
          <ul>{trusted.pendingPrice.draft.items.map((line) => {
            const requested = trusted.pendingPrice!.request.items.find((item) => item.lineId === line.lineId);
            const previous = requested?.expectedUnitPrice;
            const priceChanged = previous !== undefined && compareMoney(previous, line.unitPrice) !== 0;
            return <li key={line.lineId}><span dir="auto">{line.productName} × {line.quantity}</span>
              <b>{priceChanged ? <><s>{displayCurrencyAmount(multiplyMoney(previous, line.quantity), trusted.pendingPrice!.draft.currency, language)}</s><br /></> : null}
                {displayCurrencyAmount(line.lineTotal, trusted.pendingPrice!.draft.currency, language)}</b></li>;
          })}</ul>
          <strong>{language === "ar" ? "الإجمالي الجديد" : "New total"}: {trusted.pendingPrice.draft.totalAmount === null
            ? language === "ar" ? "يُحدّد بعد رسوم التوصيل" : "Pending delivery fee"
            : displayCurrencyAmount(trusted.pendingPrice.draft.totalAmount, trusted.pendingPrice.draft.currency, language)}</strong>
          <div className="price-update-actions">
            <button type="button" autoFocus onClick={() => { trusted.dismissUpdatedPrice(); setCartStep("review"); }}>{language === "ar" ? "العودة لمراجعة السلة" : "Review cart"}</button>
            <button type="button" disabled={trusted.busy} onClick={() => void trusted.acceptUpdatedPrice()}>{language === "ar" ? "أوافق وأفتح WhatsApp" : "Accept and open WhatsApp"}</button>
          </div>
        </div>
      </div> : null}
      {editingNetworkItem && editingNetworkProduct ? <div className="network-cart-editor-backdrop" onMouseDown={(event) => {
        if (event.target === event.currentTarget) setEditingNetworkLineId(null);
      }}>
        <section ref={networkEditorRef} role="dialog" aria-modal="true" aria-labelledby="network-cart-editor-title" className="network-cart-editor"
          dir={language === "ar" ? "rtl" : "ltr"} onKeyDown={(event) => {
            if (event.key === "Escape") { setEditingNetworkLineId(null); return; }
            if (event.key !== "Tab") return;
            const buttons = Array.from(networkEditorRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), a[href]") ?? []);
            if (!buttons.length) return;
            if (event.shiftKey && document.activeElement === buttons[0]) { event.preventDefault(); buttons.at(-1)?.focus(); }
            else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
          }}>
          <header><h2 id="network-cart-editor-title" dir="auto">{editingNetworkItem.name}</h2>
            <button type="button" onClick={() => setEditingNetworkLineId(null)} aria-label={language === "ar" ? "إلغاء التعديل" : "Cancel editing"}><X size={20} /></button></header>
          <label className="cart-item-note"><span>{language === "ar" ? "ملاحظة الصنف" : "Item note"}</span>
            <input value={editingNetworkNote} maxLength={500} onChange={(event) => setEditingNetworkNote(event.target.value)} /></label>
          <ProductConfigurator key={editingNetworkItem.lineId} menuProduct={editingNetworkProduct} menuData={data} restaurantSlug={data.restaurant.slug}
            productId={editingNetworkItem.productId} currency={editingNetworkItem.currency}
            initialSelection={editingNetworkItem.selection} editingLineId={editingNetworkItem.lineId}
            initialQuantity={editingNetworkItem.quantity} maxQuantity={Math.max(0, 100 - cartCount + editingNetworkItem.quantity)}
            onNetworkQuote={(quote, lineId, quantity) => {
              if (!lineId || !quantity) return false;
              const saved = saveNetworkEdit(editingNetworkProduct, quote, lineId, quantity, editingNetworkNote);
              if (saved) {
                setReviewModalLineIds(null);
                setEditingNetworkLineId(null);
                setPendingEditedLineId(lineId);
              }
              return saved;
            }} checkoutEnabled={networkWhatsappCheckoutEnabled} orderingEnabled={whatsappOrderingEnabled && networkWhatsappCheckoutEnabled && showPrices}
            showPrices={showPrices} locale={language} />
        </section>
      </div> : null}
    </main>
  );
}

function networkReviewIssueLabel(code: string | undefined, language: PublicLanguage) {
  const ar = language === "ar";
  switch (code) {
    case "CONFIGURATION_REVISION_CHANGED":
    case "LINKED_CONFIGURATION_REVISION_CHANGED":
    case "STALE_CONFIGURATION_REVISION": return ar ? "تغيّر تكوين الصنف؛ حدّث اختياراته." : "The product configuration changed; update its choices.";
    case "INVALID_WHATSAPP_SELECTION":
    case "INVALID_QUOTE_SELECTION": return ar ? "اختيارات الصنف غير صالحة؛ أعد تكوينه." : "The item choices are invalid; configure it again.";
    case "OPTION_UNAVAILABLE": return ar ? "أحد الخيارات المختارة لم يعد متاحًا." : "A selected option is no longer available.";
    case "LINKED_PRODUCT_UNAVAILABLE": return ar ? "أحد الأصناف المرتبطة لم يعد متاحًا." : "A linked product is no longer available.";
    case "GROUP_MIN_NOT_MET": return ar ? "أكمل الخيارات المطلوبة." : "Complete the required choices.";
    case "OPTION_MAX_EXCEEDED": return ar ? "قلّل كمية أحد الخيارات." : "Reduce an option quantity.";
    case "PRODUCT_UNAVAILABLE":
    case "WHATSAPP_PRODUCT_UNAVAILABLE": return ar ? "الصنف غير متاح حاليًا." : "The product is currently unavailable.";
    case "WHATSAPP_PRODUCT_TYPE_CHANGED": return ar ? "تغيّر نوع الصنف؛ أعد إضافته من القائمة." : "This item type changed; add it again from the menu.";
    case "WHATSAPP_CURRENCY_MISMATCH": return ar ? "عملة الصنف لا تطابق عملة القائمة." : "The item currency does not match this menu.";
    case "WHATSAPP_SNAPSHOT_PRICE_MISMATCH": return ar ? "تغيّر سعر التكوين أثناء التحقق؛ أعد مراجعة الصنف." : "The configured price changed during verification; review the item again.";
    case "INVALID_CURRENCY_PRICE": return ar ? "سعر الصنف غير صالح حاليًا." : "The item price is currently invalid.";
    default: return ar ? "راجع اختيارات هذا الصنف." : "Review this product's choices.";
  }
}

function NetworkCartDetails({
  item, language, expanded, reviewed, serverRejected
}: {
  item: NetworkCartItem;
  language: PublicLanguage;
  expanded: boolean;
  reviewed: boolean;
  serverRejected: boolean;
}) {
  const ar = language === "ar";
  const lines = item.acceptedQuote.priceBreakdown;
  return <div className="network-cart-details" dir={ar ? "rtl" : "ltr"}>
    <div id={`network-cart-details-${item.lineId}`} className="network-cart-expanded" hidden={!expanded}>
    <ul className="network-cart-selections">
      {networkCartChoiceLabels(lines).map((line, index) => <li key={`${line.label}-${index}`} className={line.nested ? "network-cart-nested-choice" : undefined}>
        <span dir="auto">{line.label}</span>
      </li>)}
    </ul>
    </div>
    {reviewed && (item.status === "INVALID" || serverRejected) ? <p className="network-cart-status status-invalid" role="alert">
      {ar ? "راجع اختيارات هذا الصنف" : "Review this product's choices"}
    </p> : null}
  </div>;
}

function CheckoutSteps({ active }: { active: "review" | "confirm" }) {
  const steps = [
    { number: 1, label: "تفقد السلة" },
    { number: 2, label: "التحقق" }
  ];
  const activeNumber = active === "review" ? 1 : 2;

  return (
    <section className="checkout-steps" aria-label="خطوات الطلب">
      {steps.map((step) => (
        <div key={step.number} className={step.number <= activeNumber ? "active" : ""}>
          <b>{step.number}</b>
          <span>{step.label}</span>
        </div>
      ))}
    </section>
  );
}

function ProductView({
  data,
  product,
  addToCart,
  setProductQuantity,
  getCartQuantity,
  cartCount,
  cart,
  onNetworkQuote,
  t,
  language,
  showPrices,
  whatsappOrderingEnabled,
  networkWhatsappCheckoutEnabled,
  navigateTo,
  useSubdomainRoutes
}: {
  data: PublicMenuData;
  product: PublicProduct;
  addToCart: (product: PublicProduct) => void;
  setProductQuantity: (product: PublicProduct, quantity: number) => void;
  getCartQuantity: (slug: string) => number;
  cartCount: number;
  cart: CartItem[];
  onNetworkQuote: (quote: PublicProductQuoteResponse, editingLineId?: string, quantity?: number) => boolean;
  t: PublicTranslations;
  language: PublicLanguage;
  showPrices: boolean;
  whatsappOrderingEnabled: boolean;
  networkWhatsappCheckoutEnabled: boolean;
  navigateTo: (href: string) => void;
  useSubdomainRoutes: boolean;
}) {
  const searchParams = useSearchParams();
  const editingLineId = searchParams.get("editCart") ?? undefined;
  const productRouter = useRouter();
  const productShell = useRestaurantShell();
  const backRouter = {
    back: () => productRouter.back(),
    replace: (href: string) => { if (!productShell?.navigate(href, true)) productRouter.replace(href); }
  };
  const editingItem = editingLineId
    ? cart.find((item): item is NetworkCartItem => item.mode === "NETWORK" && item.lineId === editingLineId && item.productId === product.id)
    : undefined;
  const related = getRelatedProducts(data.products, product);
  const isVertigo = publicTemplate(data) === "vertigo";
  const hasOrderBar = whatsappOrderingEnabled && !isVertigo && (isNetworkProduct(product)
    ? !!product.id && networkWhatsappCheckoutEnabled && showPrices : legacyProductPrice(product) !== null);
  const notice = product.blocked ? <AvailabilityNotice product={product} data={data} ar={language==="ar"}/> : null;
  const ingredients = productIngredients(product);
  const mealDetails = productMealDetails(product.nutrition, t);
  const model3dUrl = product.media?.model3dUrl ?? null;
  const model3dFormat = product.media?.model3dFormat?.toUpperCase() ?? null;
  const canRenderModel = Boolean(model3dUrl && model3dFormat !== "USDZ");
  const gallery = productImages(product);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [mediaMode, setMediaMode] = useState<ProductMediaMode>("image");
  const activeImage = gallery[activeImageIndex] ?? gallery[0];
  const sourceReturnHref = safeInternalHref(searchParams.get("from"));
  const productReturnHref = sourceReturnHref ?? restaurantPath(data.restaurant.slug, "/", useSubdomainRoutes);
  const currentProductHref = productHref(data.restaurant.slug, product, productReturnHref, useSubdomainRoutes);
  const touchStartX = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const quantity = getCartQuantity(product.slug);

  useEffect(() => {
    setActiveImageIndex(0);
    setMediaMode("image");
  }, [product.slug]);

  useEffect(() => {
    if (!model3dUrl || !canRenderModel || document.querySelector("script[data-model-viewer]")) {
      return;
    }

    const script = document.createElement("script");
    script.type = "module";
    script.src = "https://unpkg.com/@google/model-viewer@4.4.0/dist/model-viewer.min.js";
    script.integrity = "sha512-sqFFZexm5fGN74m4exdj9LnS8kwJf+MQDSIUOF2GLXaWRcKFg0t0OEjojfuSgzQ10wqLXRgnFiJk9C77r60UMg==";
    script.crossOrigin = "anonymous";
    script.dataset.modelViewer = "true";
    document.head.appendChild(script);
  }, [canRenderModel, model3dUrl]);

  async function trackMediaOpen() {
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5000"}/public/menus/${data.restaurant.slug}/track`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "THREE_D_VIEW_OPENED",
          path: `/m/${data.restaurant.slug}/product/${product.slug}`,
          metadata: { productSlug: product.slug }
        })
      });
    } catch {
      // Tracking must not interrupt the public menu.
    }
  }

  function moveImage(direction: -1 | 1) {
    if (gallery.length <= 1) return;
    setMediaMode("image");
    setActiveImageIndex((current) => (current + direction + gallery.length) % gallery.length);
  }

  function handleGalleryTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (gallery.length <= 1 || mediaMode !== "image" || (event.target as HTMLElement).closest("button,a")) return;
    touchStartX.current = event.touches[0]?.clientX ?? null;
    touchStartY.current = event.touches[0]?.clientY ?? null;
  }

  function handleGalleryTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (touchStartX.current === null || mediaMode !== "image") return;
    const endX = event.changedTouches[0]?.clientX ?? touchStartX.current;
    const deltaX = endX - touchStartX.current;
    const deltaY = (event.changedTouches[0]?.clientY ?? touchStartY.current ?? 0) - (touchStartY.current ?? 0);
    touchStartX.current = null; touchStartY.current = null;
    if (Math.abs(deltaX) < 40 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.25) return;
    moveImage((deltaX > 0) === (language === "ar") ? 1 : -1);
  }

  function openAr() {
    setMediaMode("3d");
    void trackMediaOpen();
    window.requestAnimationFrame(() => {
      const viewer = document.querySelector(".product-model-stage model-viewer") as (HTMLElement & { activateAR?: () => void }) | null;
      viewer?.activateAR?.();
    });
  }

  return (
    <main className={`product-detail ${isVertigo ? "vertigo-product-detail" : ""}`.trim()}>
      {isVertigo ? (
        <div className="vertigo-product-header">
          <p dir="auto">{data.restaurant.name}</p>
          <PublicBackButton locale={language} onClick={() => returnFromPublicProduct(data.restaurant.slug, productReturnHref, backRouter)} />
        </div>
      ) : null}
      <div className="product-photo" onTouchStart={handleGalleryTouchStart} onTouchEnd={handleGalleryTouchEnd}
        onTouchCancel={() => {touchStartX.current=null;touchStartY.current=null;}}
        tabIndex={mediaMode === "image" && gallery.length > 1 ? 0 : undefined}
        role={gallery.length > 1 ? "group" : undefined} aria-label={gallery.length > 1 ? t.photos : undefined}
        onKeyDown={event => {
          if (mediaMode !== "image" || gallery.length <= 1 || (event.target !== event.currentTarget && !(event.target as HTMLElement).closest(".product-gallery-dots"))) return;
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {event.preventDefault();moveImage((event.key === "ArrowRight") === (language === "ar") ? -1 : 1);}
          else if (event.key === "Home" || event.key === "End") {event.preventDefault();setActiveImageIndex(event.key === "Home" ? 0 : gallery.length-1);}
        }}>
        {model3dUrl ? (
          <div className="product-media-tabs" role="group" aria-label={t.photos}>
            {!isVertigo ? (
              <button
                type="button"
                className={mediaMode === "image" ? "active" : ""}
                onClick={() => setMediaMode("image")}
              >
                <ImageIcon size={16} />
                {t.photo}
              </button>
            ) : null}
            {model3dUrl ? (
              <button
                type="button"
                className={mediaMode === "3d" ? "active" : ""}
                onClick={() => {
                  setMediaMode("3d");
                  void trackMediaOpen();
                }}
              >
                <Rotate3D size={16} />
                3D
              </button>
            ) : null}
            {model3dUrl && canRenderModel ? (
              <button type="button" className="product-ar-tab" onClick={openAr}>
                AR
              </button>
            ) : null}
          </div>
        ) : null}
        {mediaMode === "3d" && model3dUrl ? (
          canRenderModel ? (
            <div className="product-model-stage">
              {createElement("model-viewer", {
                src: model3dUrl,
                ar: true,
                "ar-modes": "quick-look scene-viewer webxr",
                "camera-controls": true,
                "auto-rotate": true,
                "camera-orbit": "0deg 72deg auto",
                "min-camera-orbit": "auto 18deg auto",
                "max-camera-orbit": "auto 92deg auto",
                "interaction-prompt": "auto",
                "shadow-intensity": "1",
                loading: "lazy",
                style: { width: "100%", height: "100%", display: "block" }
              })}
            </div>
          ) : (
            <div className="product-model-stage product-model-fallback">
              <ProductImageMedia product={product} image={activeImage} />
              <a href={model3dUrl} rel="ar">
                {activeImage ? <PublicImage src={activeImage.url} alt="" decorative /> : null}
                فتح 3D على الآيفون
              </a>
            </div>
          )
        ) : (
          <ProductImageMedia product={product} image={activeImage} fetchPriority="high" />
        )}
        {!isVertigo && <PublicBackButton locale={language} onClick={() => returnFromPublicProduct(data.restaurant.slug, productReturnHref, backRouter)} />}
        {mediaMode === "image" && gallery.length > 1 ? (
          <>
            <button type="button" className="product-gallery-arrow product-gallery-prev" onClick={() => moveImage(-1)} aria-label={language === "ar" ? "الصورة السابقة" : "Previous image"}>
              <ChevronLeft size={18} />
            </button>
            <button type="button" className="product-gallery-arrow product-gallery-next" onClick={() => moveImage(1)} aria-label={language === "ar" ? "الصورة التالية" : "Next image"}>
              <ChevronRight size={18} />
            </button>
          </>
        ) : null}
        {mediaMode === "image" && gallery.length > 1 ? <div className="product-gallery-dots" aria-label={t.photos}>
          {gallery.map((image,index)=><button key={`${image.url}-${index}`} type="button" className={index===activeImageIndex?"active":""}
            aria-current={index===activeImageIndex?"true":undefined} aria-label={`${t.photo} ${index+1}`} onClick={()=>setActiveImageIndex(index)} />)}
        </div> : null}
      </div>
      <section className="product-sheet" data-restriction={notice ? hasOrderBar ? "footer" : "inline" : undefined}>
        <div className="product-title-row">
          <h1>{product.name}</h1>
          {showPrices ? <ProductPrice price={productPrice(product)} currency={product.currency} priceFirst startingAt={product.productConfiguration?.priceDisplay === "STARTING_AT"} startingAtLabel={t.startingAt} /> : null}
        </div>
        {!hasOrderBar && notice}
        <p className="product-description" title={product.description ?? undefined}>{product.description}</p>

        {ingredients.length ? (
          <>
            <h2>
              {isVertigo ? null : <Flame size={18} />}
              {t.mealIncludes}
            </h2>
            <div className="ingredients-row">
              {ingredients.map((ingredient, index) => (
                <span className={`ingredient-chip ${ingredient.imageUrl ? "has-image" : "text-only"}`} key={`${ingredient.name}-${index}`}>
                  <div className="ingredient-image-card">
                    {ingredient.imageUrl ? <PublicImage src={ingredient.imageUrl} alt={ingredient.name} sizes="64px" loading="lazy" /> : null}
                  </div>
                  <b>{ingredient.name}</b>
                </span>
              ))}
            </div>
          </>
        ) : null}

        {mealDetails.length ? (
          <>
            <h2>
              {isVertigo ? null : <Flame size={18} />}
              {t.mealDetails}
            </h2>
            <div className="nutrition-card">
              {mealDetails.map((detail, index) => {
                const DetailIcon = mealDetailIcon(detail.icon);

                return (
                  <span key={detail.label + "-" + index}>
                    <i aria-hidden="true">
                      {detail.iconUrl ? <PublicImage src={detail.iconUrl} alt="" decorative sizes="32px" loading="lazy" /> : <DetailIcon size={19} />}
                    </i>
                    <small>{detail.label}</small>
                    <b>{detail.value}</b>
                  </span>
                );
              })}
            </div>
          </>
        ) : null}

        {isNetworkProduct(product) && product.id ? (
          <ProductConfigurator
            restaurantSlug={data.restaurant.slug}
            productId={product.id} menuProduct={product} menuData={data}
            currency={product.currency}
            cartHref={restaurantPath(data.restaurant.slug, "/cart", useSubdomainRoutes)}
            initialSelection={editingItem?.selection}
            editingLineId={editingItem?.lineId}
            initialQuantity={editingItem?.quantity}
            maxQuantity={Math.max(0, 100 - cartCount + (editingItem?.quantity ?? 0))}
            cartCount={cartCount}
            onNetworkQuote={onNetworkQuote}
            checkoutEnabled={networkWhatsappCheckoutEnabled}
            orderingEnabled={whatsappOrderingEnabled && networkWhatsappCheckoutEnabled && showPrices}
            showPrices={showPrices}
            locale={language}
            externalAvailability
            showBottomBar={!isVertigo}
          />
        ) : null}

        {isVertigo ? (
          <VertigoRelatedProducts
            title={t.youMayLike}
            startingAtLabel={t.startingAt}
            products={related}
            restaurantSlug={data.restaurant.slug}
            showPrices={showPrices}
            returnHref={currentProductHref}
            useSubdomainRoutes={useSubdomainRoutes}
          />
        ) : (
          <ProductRail
            title={t.youMayLike}
            recommendation
            products={related}
            restaurantSlug={data.restaurant.slug}
            t={t}
            fillPlaceholders={false}
            showPrices={showPrices}
            showViewAll={false}
            returnHref={currentProductHref}
            useSubdomainRoutes={useSubdomainRoutes}
          />
        )}
      </section>
      {notice ?
        hasOrderBar && <div className="product-bottom-cart availability-footer">{notice}</div> :
        whatsappOrderingEnabled && !isVertigo && hasLegacyOrderPrice(product) ? (
        <div className="product-bottom-cart">
          <QuantityControl
            quantity={quantity}
            onDecrease={() => setProductQuantity(product, quantity - 1)}
            onIncrease={() => addToCart(product)}
            label={product.name}
          />
          <Link href={restaurantPath(data.restaurant.slug, "/cart", useSubdomainRoutes)} className="product-cart-link">
            <ShoppingBag size={20} />
            <span>{t.viewCart}</span>
            <b>{cartCount}</b>
          </Link>
        </div>
      ) : null}
    </main>
  );
}

function VertigoRelatedProducts({
  title,
  startingAtLabel,
  products,
  restaurantSlug,
  showPrices,
  returnHref,
  useSubdomainRoutes
}: {
  title: string;
  startingAtLabel: string;
  products: PublicProduct[];
  restaurantSlug: string;
  showPrices: boolean;
  returnHref?: string;
  useSubdomainRoutes: boolean;
}) {
  if (!products.length) {
    return null;
  }

  return (
    <section className="vertigo-related-products">
      <h2>{title}</h2>
      <div className="vertigo-related-list">
        {products.map((product) => (
          <Link
            key={`${product.id}-${product.slug}`}
            data-blocked={product.blocked} className="vertigo-related-card"
            href={productHref(restaurantSlug, product, returnHref, useSubdomainRoutes)}
            scroll
            onClick={() => window.scrollTo(0, 0)}
          >
            <div className="vertigo-related-image">
              <ProductImageMedia product={product} sizes="160px" loading="lazy" />
            </div>
            <div className="vertigo-related-copy">
              <b className="vertigo-related-name" dir="auto">{product.name}</b>
              {product.description ? (
                <p className="vertigo-related-description" dir="auto">{product.description}</p>
              ) : null}
              {showPrices ? <ProductPrice price={productPrice(product)} currency={product.currency} className="vertigo-related-price" priceFirst startingAt={product.productConfiguration?.priceDisplay === "STARTING_AT"} startingAtLabel={startingAtLabel} /> : null}{product.blocked && <CardBadge product={product}/>}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function ProductRail({
  active = true,
  title,
  recommendation = false,
  products,
  restaurantSlug,
  t,
  badgeLabel,
  fillPlaceholders = true,
  showPrices,
  onAddToCart,
  networkConfigureEnabled = false,
  showViewAll = true,
  viewAllHref,
  returnHref,
  useSubdomainRoutes
}: {
  active?: boolean;
  title: string;
  recommendation?: boolean;
  products: PublicProduct[];
  restaurantSlug: string;
  t: PublicTranslations;
  badgeLabel?: string;
  fillPlaceholders?: boolean;
  showPrices: boolean;
  onAddToCart?: (product: PublicProduct) => void;
  networkConfigureEnabled?: boolean;
  showViewAll?: boolean;
  viewAllHref?: string;
  returnHref?: string;
  useSubdomainRoutes: boolean;
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const railPointerId = useRef<number | null>(null);
  const railPointerX = useRef(0);
  const railStartScrollLeft = useRef(0);
  const railDragMoved = useRef(false);
  const railRtlScrollType = useRef<"negative" | "reverse" | null>(null);
  const railDragThreshold = 8;
  const railProductSignature = products.map((product) => product.slug).join("|");
  const railSlots = fillPlaceholders ? Array.from({ length: Math.max(3, products.length) }) : products;
  const maxRailScroll = (rail: HTMLDivElement) => Math.max(0, rail.scrollWidth - rail.clientWidth);
  const getRailRtlScrollType = (rail: HTMLDivElement) => {
    if (railRtlScrollType.current) return railRtlScrollType.current;

    const previous = rail.scrollLeft;
    rail.scrollLeft = 1;
    railRtlScrollType.current = rail.scrollLeft === 0 ? "negative" : "reverse";
    rail.scrollLeft = previous;
    return railRtlScrollType.current;
  };
  const getRailScrollPosition = (rail: HTMLDivElement) => {
    const max = maxRailScroll(rail);
    if (window.getComputedStyle(rail).direction !== "rtl") {
      return rail.scrollLeft;
    }

    return getRailRtlScrollType(rail) === "negative" ? -rail.scrollLeft : max - rail.scrollLeft;
  };
  const setRailScrollPosition = (rail: HTMLDivElement, value: number) => {
    const max = maxRailScroll(rail);
    const next = Math.max(0, Math.min(max, value));

    if (window.getComputedStyle(rail).direction !== "rtl") {
      rail.scrollLeft = next;
      return;
    }

    rail.scrollLeft = getRailRtlScrollType(rail) === "negative" ? -next : max - next;
  };

  useEffect(() => {
    const rail = railRef.current;
    if (!active || !rail) return;

    const frame = window.requestAnimationFrame(() => {
      setRailScrollPosition(rail, 0);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [active, railProductSignature]);

  if (!products.length && !fillPlaceholders) {
    return null;
  }

  const handleRailPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest("a, button")) return;
    if (maxRailScroll(event.currentTarget) <= 1) return;

    railPointerId.current = event.pointerId;
    railPointerX.current = event.clientX;
    railStartScrollLeft.current = getRailScrollPosition(event.currentTarget);
    railDragMoved.current = false;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const handleRailPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const rail = railRef.current;
    if (!rail || railPointerId.current !== event.pointerId) return;

    const deltaX = event.clientX - railPointerX.current;
    if (Math.abs(deltaX) > railDragThreshold) {
      railDragMoved.current = true;
    }

    if (deltaX) {
      setRailScrollPosition(rail, railStartScrollLeft.current - deltaX);
    }
  };

  const handleRailPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (railPointerId.current !== event.pointerId) return;

    railPointerId.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (railDragMoved.current) {
      window.setTimeout(() => {
        railDragMoved.current = false;
      }, 80);
    }
  };

  return (
    <section className={`product-rail${recommendation ? " recommendation-rail" : ""}`}>
      <div className="rail-head">
        <h2>
          <Flame size={18} />
          {title}
        </h2>
        {showViewAll ? <Link href={viewAllHref ?? restaurantPath(restaurantSlug, "/menu", useSubdomainRoutes)}>{t.viewAll}</Link> : null}
      </div>
      <div
        className="rail-scroll"
        ref={railRef}
        onPointerCancel={handleRailPointerEnd}
        onPointerDown={handleRailPointerDown}
        onPointerMove={handleRailPointerMove}
        onPointerUp={handleRailPointerEnd}
        onDragStart={(event) => event.preventDefault()}
      >
        <span className="rail-scroll-gutter" aria-hidden="true" />
        {railSlots.map((_, index) => {
          const product = products[index];
          return product ? (
          <article key={`${product.id}-${product.slug}`} data-blocked={product.blocked} data-home-slot={"rail:" + product.slug} className={`rail-product ${onAddToCart || networkConfigureEnabled ? "rail-product-cartable" : ""}`}>
            {badgeLabel ? <span className="rail-product-badge">{badgeLabel}</span> : null}
            <Link
              href={productHref(restaurantSlug, product, returnHref, useSubdomainRoutes)}
              scroll
              onClick={(event) => {
                if (railDragMoved.current) {
                  railDragMoved.current = false;
                  event.preventDefault();
                  event.stopPropagation();
                  return;
                }

                window.scrollTo(0, 0);
              }}
            >
              <ProductImageMedia product={product} sizes="126px" loading="lazy" />
        {showPrices ? <ProductPrice price={productPrice(product)} currency={product.currency} className="rail-price" priceFirst startingAt={product.productConfiguration?.priceDisplay === "STARTING_AT"} startingAtLabel={t.startingAt} /> : null}
        <b>{product.name}</b>{product.blocked && <CardBadge product={product}/>}
            </Link>
            {onAddToCart && hasLegacyOrderPrice(product) ? (
              <button type="button" onClick={() => onAddToCart(product)} aria-label={`${t.addToCart} ${product.name}`}>
                <ShoppingCart size={14} />
              </button>
            ) : networkConfigureEnabled && isNetworkProduct(product) && product.productConfiguration?.orderable ? (
              <Link className="rail-network-configure" href={productHref(restaurantSlug, product, returnHref, useSubdomainRoutes)}
                aria-label={`${t.addToCart} ${product.name}`} title={t.addToCart}><ShoppingCart size={14} /></Link>
            ) : null}
          </article>
          ) : (
            <article key={`rail-placeholder-${index}`} className="rail-product rail-product-placeholder" aria-hidden="true" />
          );
        })}
        <span className="rail-scroll-gutter" aria-hidden="true" />
      </div>
    </section>
  );
}

export function DrawerSocialLinks({
  links,
  onNavigate
}: {
  links: Array<{ key: string; label: string; href: string }>;
  onNavigate: () => void;
}) {
  if (!links.length) {
    return null;
  }

  return (
    <nav className="drawer-social-links" aria-label="Social links">
      {links.map((link) => (
        <a
          key={link.key}
          className={`social-link social-${link.key}`}
          href={link.href}
          target="_blank"
          rel="noreferrer"
          aria-label={link.label}
          title={link.label}
          onClick={onNavigate}
        >
          <SocialIcon type={link.key} size={20} />
        </a>
      ))}
    </nav>
  );
}

function BottomNav({
  slug,
  active,
  t,
  showHome,
  showMenu,
  useSubdomainRoutes
}: {
  slug: string;
  active: "home" | "menu" | "product" | "cart";
  t: PublicTranslations;
  showHome: boolean;
  showMenu: boolean;
  useSubdomainRoutes: boolean;
}) {
  const itemCount = [showHome, showMenu].filter(Boolean).length;

  if (itemCount <= 1) {
    return null;
  }

  return (
    <nav className="public-bottom-nav" style={{ "--bottom-nav-count": itemCount } as React.CSSProperties}>
      {showHome ? <Link href={restaurantPath(slug, "/", useSubdomainRoutes)} className={active === "home" ? "active" : ""}>
        <Home size={20} />
        {t.home}
      </Link> : null}
      {showMenu ? <Link href={restaurantPath(slug, "/menu", useSubdomainRoutes)} className={active === "menu" || active === "product" ? "active" : ""}>
        <Utensils size={20} />
        {t.menu}
      </Link> : null}
    </nav>
  );
}
