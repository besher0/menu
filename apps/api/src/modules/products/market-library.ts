import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { definitionsById, ingredientFields, detailFields } from "./linked-library-definition";

type Json = Prisma.JsonValue;
type ProductData = { ingredients?: Json; nutrition?: Json };

function visitLinks(value: Json | undefined, visit: (row: Prisma.JsonObject) => void) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    value.forEach(child => visitLinks(child, visit));
  } else if ("libraryId" in value) {
    visit(value);
  } else {
    Object.values(value).forEach(child => visitLinks(child, visit));
  }
}

function containsLink(value: Json | undefined): boolean {
  return Boolean(value && typeof value === "object" &&
    ("libraryId" in value || Object.values(value).some(containsLink)));
}

export function hasLibraryLinks(product: ProductData) {
  return containsLink(product.ingredients) || containsLink(product.nutrition);
}

export async function libraryForProducts(db: Prisma.TransactionClient, marketId: string | null, products: readonly ProductData[]) {
  const ingredients = new Set<string>();
  const details = new Set<string>();
  if (marketId) {
    for (const product of products) {
      visitLinks(product.ingredients, row => { if (typeof row.libraryId === "string") ingredients.add(row.libraryId); });
      visitLinks(product.nutrition, row => { if (typeof row.libraryId === "string") details.add(row.libraryId); });
    }
  }
  const [ingredientMap, detailMap] = await Promise.all([
    definitionsById([...ingredients], ids => db.ingredientLibraryItem.findMany({ where: { marketId, id: { in: ids } },
      select: {id:true,isActive:true,adminName:true,displayName:true,imageUrl:true} })),
    definitionsById([...details], ids => db.mealDetailLibraryItem.findMany({ where: { marketId, id: { in: ids } },
      select: {id:true,isActive:true,adminName:true,displayName:true,valueType:true,icon:true,iconUrl:true} }))
  ]);
  return { ingredientMap, detailMap };
}

type LibraryDefinitions = Awaited<ReturnType<typeof libraryForProducts>>;

export function projectLibrary(value: Json | undefined, definitions: LibraryDefinitions, detail: boolean,
  mode: "public" | "editor" | "create"): Json | undefined {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(item => projectLibrary(item, definitions, detail, mode) ?? null);
  if (!("libraryId" in value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) =>
      [key, projectLibrary(child, definitions, detail, mode)]));
  }
  const id = typeof value.libraryId === "string" ? value.libraryId : "";
  const definition = detail ? definitions.detailMap.get(id) : definitions.ingredientMap.get(id);
  if (!definition || (mode === "create" && !definition.isActive)) {
    if (mode === "create") throw new BadRequestException("تعريف المكتبة غير متاح لهذا المطعم.");
    if (mode === "public") return null;
    // The edit view preserves identity and local value. Historical bytes stay in storage.
    return detail ? { libraryId:id, label:"تفصيل غير متاح", value:String(value.value ?? value.amount ?? ""), icon:"utensils" }
      : { libraryId:id, name:"مكوّن غير متاح", imageUrl:"" };
  }
  if ("valueType" in definition) {
    const local = String(value.value ?? value.amount ?? "");
    if (mode === "create" && definition.valueType === "VALUE" && !local.trim()) {
      throw new BadRequestException("قيمة التفصيل مطلوبة.");
    }
    return detailFields(definition, local);
  }
  return ingredientFields(definition);
}
