import { ForbiddenException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

export function hasOrderingFeatures(features: ReadonlyArray<{key: string; enabled: boolean}>) {
  return ["CART_ORDERING", "WHATSAPP_ORDERING"].every(key => features.some(f => f.key === key && f.enabled));
}

export async function readOrderingPolicy(tx: Prisma.TransactionClient, restaurantId: string) {
  const subscriptions = await tx.$queryRaw<{ planId: string; status: string }[]>`
    SELECT "planId", "status" FROM "RestaurantSubscription" WHERE "restaurantId" = ${restaurantId} FOR SHARE
  `;
  const subscription = subscriptions[0];
  if (!subscription) throw new ForbiddenException({ error: "WHATSAPP_CAPABILITY_UNAVAILABLE" });
  const features = await tx.$queryRaw<{ key: string; enabled: boolean }[]>`
    SELECT "key", "enabled" FROM "SubscriptionFeature"
    WHERE "planId" = ${subscription.planId}
      AND "key" IN ('CART_ORDERING', 'WHATSAPP_ORDERING', 'PRODUCT_CONFIGURATION') FOR SHARE
  `;
  const enabled = (key: string) => features.some((feature) => feature.key === key && feature.enabled);
  if (!(["ACTIVE", "TRIALING"].includes(subscription.status) && hasOrderingFeatures(features))) {
    throw new ForbiddenException({ error: "WHATSAPP_CAPABILITY_UNAVAILABLE" });
  }
  const themeRows = await tx.$queryRaw<{ settings: unknown }[]>`
    SELECT "settings" FROM "RestaurantThemeSettings" WHERE "restaurantId" = ${restaurantId} FOR SHARE
  `;
  const settings = themeRows[0]?.settings;
  if (settings && typeof settings === "object" && !Array.isArray(settings)
    && (settings as { publicUi?: { whatsappOrderingEnabled?: unknown } }).publicUi?.whatsappOrderingEnabled === false) {
    throw new ForbiddenException({ error: "WHATSAPP_ORDERING_DISABLED", message: "WhatsApp ordering is disabled for this menu." });
  }
  return { settings, configurationEnabled: enabled("PRODUCT_CONFIGURATION") };
}
