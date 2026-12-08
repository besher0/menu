"use client";

import Link from "./restaurant-link";
import { readScopedStorage } from "./branch-storage";
import { PublicImage } from "./public-image";
import { useRestaurantShell } from "./restaurant-shell-context";
import { type CSSProperties, type ReactNode, type PointerEvent, type TouchEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Image as ImageIcon, Loader2, MessageCircle, Minus, Pencil, Plus, ShoppingBag, Trash2, Truck, X } from "lucide-react";
import type {
  PublicMenuData, PublicProduct, PublicProductQuoteResponse, PublicWhatsappLineError, PublicWhatsappPriceChange
} from "@/lib/api";
import { compareMoney, multiplyMoney, sumMoney } from "@menu/shared";
import { displayCurrencyAmount } from "@/lib/currency-display";
import { restaurantPath } from "@/lib/public-routes";
import { ProductConfigurator } from "./lazy-product-configurator";
import { networkCartChoiceLabels, networkCartHeading } from "./cart-presentation";
import { cartNeedsPreviewGate, cartCatalogReview, shouldUseTrustedWhatsappCheckout, type CartItem, type LegacyCartItem, type NetworkCartItem } from "./cart-model";
import { cartDisplayedTotal, useTrustedWhatsappCheckout } from "./trusted-whatsapp-checkout";
import { invoiceDragHeight, shouldExpandInvoice } from "./invoice-sheet-motion";
import type { PublicLanguage, PublicTranslations, CheckoutDetails, FulfillmentType } from "./public-menu-client";
import { ProductPrice } from "./public-product-price";
import { isNetworkProduct, productImage, productIngredients } from "./menu-render-model";

export default function CartView({
  renderRecommendations,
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
  renderRecommendations: (products: PublicProduct[]) => ReactNode;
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
  const outsideCart = data.products.filter((product) => !cartSlugs.has(product.slug));
  const related = (outsideCart.length ? outsideCart : data.products).slice(0, 8);
  const networkItems = cart.filter((item): item is NetworkCartItem => item.mode === "NETWORK");
  const catalogReview = useMemo(() => cartCatalogReview(cart, data.products), [cart, data.products]);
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
                    {catalogReview.has(item.lineId) ? <p role="alert" className="network-cart-status status-invalid">
                      {catalogReview.get(item.lineId) === "PRICE_CHANGED" ? <>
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
                      <button type="button" onClick={() => updateCartItem(item.lineId, item.quantity + 1)} disabled={hasNetwork && cartCount >= 100} aria-label={`+ ${item.name}`}>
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

          {renderRecommendations(related)}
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
          disabled={!cart.length || orderSubmitting || trusted.busy || reviewBusy || (useTrustedNetworkCheckout && Boolean(trustedDisabledReason) && cartStep !== "review")}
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
          <ProductConfigurator key={editingNetworkItem.lineId} restaurantSlug={data.restaurant.slug}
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
