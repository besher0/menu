import { notFound, redirect } from "next/navigation";
import { getPublicCollection, isPublicMenuNotFoundError } from "@/lib/api";
import { preferredCollectionUrl } from "@/lib/public-routes";

export const dynamic = "force-dynamic";
// Keep any earlier preview links working, but never advertise the path URL.
export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await getPublicCollection(slug).catch(error => {
    if (isPublicMenuNotFoundError(error)) notFound();
    throw error;
  });
  redirect(preferredCollectionUrl(slug));
}
