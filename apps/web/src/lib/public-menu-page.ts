import { notFound, redirect } from "next/navigation";
import { headers } from "next/headers";
import { isRestaurantSubdomainHost, restaurantPath } from "@/lib/public-routes";
import { getPublicBranches, getPublicMenu, isPublicMenuNotFoundError, type PublicBranchesData, type PublicMenuData } from "@/lib/api";

export async function getPublicMenuOrNotFound(
  slug: string,
  options: { track?: boolean; branchId?: string } = {}
): Promise<PublicMenuData> {
  try {
    return await getPublicMenu(slug, options);
  } catch (error) {
    if (isPublicMenuNotFoundError(error)) {
      notFound();
    }

    throw error;
  }
}

export async function getPublicBranchesOrNotFound(slug: string): Promise<PublicBranchesData> {
  try {
    return await getPublicBranches(slug);
  } catch (error) {
    if (isPublicMenuNotFoundError(error)) notFound();
    throw error;
  }
}

export type BranchQuery = Record<string, string | string[] | undefined>;

// Resolve the branch on the server for every menu surface, including old printed QR links.
export async function getPublicMenuForBranch(slug: string, query: BranchQuery, pathname = "/", discovery?: PublicBranchesData) {
  const { restaurant } = discovery ?? await getPublicBranchesOrNotFound(slug);
  const branches = restaurant.branches ?? [];
  const selected = typeof query.selectedBranch === "string" ? query.selectedBranch : undefined;
  const legacy = typeof query.branch === "string" ? query.branch : undefined;
  const resolved = selected ? branches.find(branch => branch.id === selected) : legacy ? branches.find(branch => branch.slug === legacy) : branches.length === 1 ? branches[0] : undefined;
  if (resolved && selected === resolved.id) return getPublicMenuOrNotFound(slug, { track: false, branchId: resolved.id });
  if (!selected && !legacy && branches.length === 0) return getPublicMenuOrNotFound(slug, { track: false });
  const requestHeaders = await headers();
  const useSubdomainRoutes = isRestaurantSubdomainHost(requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host"), slug);
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "selectedBranch" || key === "branch") continue;
    if (typeof value === "string") params.set(key, value);
    else if (Array.isArray(value)) value.forEach(item => params.append(key, item));
  }
  if (resolved) params.set("selectedBranch", resolved.id);
  const path = restaurantPath(slug, resolved ? pathname : "/branches", useSubdomainRoutes);
  redirect(params.size ? path + "?" + params.toString() : path);
}
