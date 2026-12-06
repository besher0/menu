import { notFound } from "next/navigation";
import { cache } from "react";
import { getMenuEntry, getPublicBranches, type PublicBranchesData, getPublicMenu, isPublicMenuNotFoundError, type PublicMenuData } from "@/lib/api";

// React cache is scoped to one server render, not a cross-request/tenant cache.
// Primitive slug key avoids distinct metadata/page options breaking deduplication.
export const getPublicMenuOrNotFound = cache(async (slug: string, branchId?: string): Promise<PublicMenuData> => {
  try {
    return await getPublicMenu(slug, undefined, undefined, undefined, branchId);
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

export const getPublicEntry = cache(async (slug: string, selected: string | undefined, legacy: string | undefined, home: boolean) => {
  try {
    return await getMenuEntry(slug, selected, legacy, home);
  } catch (error) {
    if (isPublicMenuNotFoundError(error)) notFound();
    throw error;
  }
});
