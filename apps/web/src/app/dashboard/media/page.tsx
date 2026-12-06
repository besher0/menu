import { AdminShell } from "@/components/admin/admin-shell";
import { MediaLibraryClient } from "@/components/dashboard/media-library-client";

export const dynamic = "force-dynamic";

export default function DashboardMediaPage() {
  return (
    <AdminShell active="/dashboard/media">
      <MediaLibraryClient libraryMarketId={process.env.ORDERSAWA_LIBRARY_MARKET_ID?.trim() ?? ""} />
    </AdminShell>
  );
}
