import type { IngredientLibraryItem, MealDetailLibraryItem } from "@prisma/client";

// The caller supplies the authorized query. Empty selections do not issue a query.
export async function definitionsById<T extends { id: string }>(
  ids: readonly (string | undefined)[], find: (ids: string[]) => Promise<T[]>
): Promise<Map<string, T>> {
  const keys = [...new Set(ids.filter((id): id is string => Boolean(id)))];
  return new Map(keys.length ? (await find(keys)).map(item => [item.id, item]) : []);
}

export function ingredientFields(item: Pick<IngredientLibraryItem, "id" | "adminName" | "displayName" | "imageUrl">) {
  return { libraryId: item.id, adminName: item.adminName, displayName: item.displayName,
    name: item.displayName, imageUrl: item.imageUrl ?? "" };
}

export function detailFields(item: Pick<MealDetailLibraryItem, "id" | "adminName" | "displayName" | "valueType" | "icon" | "iconUrl">, productValue: string) {
  return { libraryId: item.id, adminName: item.adminName, displayName: item.displayName,
    label: item.displayName, value: item.valueType === "PRESENCE" ? "" : productValue,
    valueType: item.valueType, icon: item.icon, iconUrl: item.iconUrl ?? "" };
}
