import { notFound } from "next/navigation";
import { cache } from "react";
import { getPublicCollection, getPublicBranches, type PublicBranchesData, getPublicMenu, isPublicMenuNotFoundError, type PublicMenuData } from "@/lib/api";

// React cache is scoped to one server render, not a cross-request/tenant cache.
// Primitive slug key avoids distinct metadata/page options breaking deduplication.
export const getPublicMenuOrNotFound = cache(async (slug: string, branchId?: string): Promise<PublicMenuData> => {
  try {
    return await getPublicMenu(slug, undefined, branchId);
  } catch (error) {
    if (isPublicMenuNotFoundError(error)) {
      notFound();
    }

    throw error;
  }
});

export const getPublicBranchesOrNotFound = cache(
  async (slug: string): Promise<PublicBranchesData> => {
    try {
      return await getPublicBranches(slug);
    } catch (error) {
      if (isPublicMenuNotFoundError(error)) notFound();
      throw error;
    }
  }
);

export const getPublicEntry = cache(async (slug: string) => {
  try {
    const menu = await getPublicMenu(slug);
    return { kind: "restaurant" as const, menu };
  } catch (error) {
    if (!isPublicMenuNotFoundError(error)) throw error;
  }

  try {
    const collection = await getPublicCollection(slug);
    return { kind: "collection" as const, collection };
  } catch (error) {
    if (isPublicMenuNotFoundError(error)) notFound();
    throw error;
  }
});
