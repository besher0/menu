import type { PublicProduct } from "@/lib/api";
import type { CartItem } from "./cart-model";
export { indexPublicCatalog as indexMenuProducts } from "@menu/shared";

export function indexMenuQuantities(cart: readonly CartItem[]) {
  const legacy = new Map<string, number>();
  const network = new Map<string, number>();
  for (const line of cart) {
    if (line.mode === "NETWORK") network.set(line.productId, (network.get(line.productId) ?? 0) + line.quantity);
    // Keep the original Legacy find-first behavior, even for historical duplicates.
    else if (!legacy.has(line.slug)) legacy.set(line.slug, line.quantity);
  }
  return { legacy, network };
}

type NormalizedIngredient = { name: string; imageUrl?: string | null };

export function isNetworkProduct(product: PublicProduct) {
  return product.productConfiguration?.mode === "NETWORK";
}

export function productImage(product: Pick<PublicProduct, "imageUrl" | "images">) {
  return product.imageUrl ?? product.images?.find((image) => image.url)?.url ?? null;
}

export function productIngredients(product: PublicProduct): NormalizedIngredient[] {
  return (product.ingredients ?? [])
    .map((ingredient) =>
      typeof ingredient === "string"
        ? { name: ingredient.trim(), imageUrl: null }
        : { name: (ingredient.displayName || ingredient.name)?.trim() ?? "", imageUrl: ingredient.imageUrl ?? null }
    )
    .filter((ingredient) => ingredient.name || ingredient.imageUrl);
}
