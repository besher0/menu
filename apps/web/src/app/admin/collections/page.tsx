import { AdminShell } from "@/components/admin/admin-shell";
import { CollectionsClient } from "@/components/admin/collections-client";

export default function CollectionsPage() {
  return <AdminShell active="/admin/collections"><CollectionsClient /></AdminShell>;
}
