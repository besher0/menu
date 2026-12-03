import { redirect } from "next/navigation";
import { getPublicMenuForBranch, type BranchQuery } from "@/lib/public-menu-page";
import { restaurantPath } from "@/lib/public-routes";

export const revalidate = 60;

export default async function ProductIndexPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<BranchQuery> }) {
  const { slug } = await params;
  const query = await searchParams;
  await getPublicMenuForBranch(slug, query, "/menu");
  const branch = typeof query.selectedBranch === "string" ? "?selectedBranch=" + encodeURIComponent(query.selectedBranch) : "";
  redirect(restaurantPath(slug, "/menu", true) + branch);
}
