import type { Metadata } from "next";
import { getPublicMenuForBranch, getPublicMenuOrNotFound, type BranchQuery } from "@/lib/public-menu-page";
import { preferredRestaurantUrl } from "@/lib/public-routes";
import { PublicMenuClient } from "@/components/public/public-menu-client";
import Link from "next/link";
import { networkOrderTestPageEnabled } from "@/lib/network-order-test-guard";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPublicMenuOrNotFound(slug, { track: false });
  const title = `${data.restaurant.name} | السلة`;
  const description = `مراجعة سلة ${data.restaurant.name} وإرسال الطلب عبر واتساب.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: preferredRestaurantUrl(slug, "/cart")
    },
    alternates: {
      canonical: preferredRestaurantUrl(slug, "/cart")
    }
  };
}

export default async function PublicCartPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<BranchQuery> }) {
  const { slug } = await params;
  const data = await getPublicMenuForBranch(slug, await searchParams, "/cart");

  const testEnabled = await networkOrderTestPageEnabled();

  return (
    <div className="public-page">
      <PublicMenuClient data={data} view="cart" initialUseSubdomainRoutes />
      {testEnabled ? <aside className="network-order-test-entry">
        <Link href={`/m/${encodeURIComponent(slug)}/network-order-test`}>تجربة الطلب المعزولة — دون إرسال WhatsApp</Link>
      </aside> : null}
    </div>
  );
}
