import { renderRestaurantEntry, restaurantEntryMetadata, type EntryPageProps } from "@/components/public/restaurant-entry";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export function generateMetadata(props: EntryPageProps) {
  return restaurantEntryMetadata(props, "product");
}

export default function Page(props: EntryPageProps) {
  return renderRestaurantEntry(props, "product");
}
