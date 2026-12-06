import { createHash } from "node:crypto";
import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

type Kind = "ingredient" | "detail";
type Json = Prisma.JsonValue;
type ProductReference = {
  id: string;
  marketId: string | null;
  editVersion: number;
  ingredients: Json;
  nutrition: Json;
  configurationTree: Json;
};

const ingredientKeys = new Set(["libraryId", "adminName", "displayName", "name", "imageUrl", "label", "title", "value"]);
const detailKeys = new Set(["libraryId", "adminName", "displayName", "name", "label", "title", "value", "amount", "icon", "iconUrl", "imageUrl", "valueType"]);
const wrappers = ["items", "data", "values"];

function isObject(value: Json | undefined): value is Prisma.JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function containsReference(value: Json | undefined, id: string): boolean {
  if (Array.isArray(value)) return value.some(child => containsReference(child, id));
  if (!isObject(value)) return false;
  return value.libraryId === id || Object.values(value).some(child => containsReference(child, id));
}

// Keep the same recognized rows and wrappers as the A2 cleanup. Unknown structures
// are checked for remaining references before any write, not rewritten as library rows.
function removeFromList(value: Json, id: string, keys: Set<string>): Json {
  function isTarget(row: Json): boolean {
    return isObject(row) && row.libraryId === id &&
      Object.entries(row).every(([key, child]) => keys.has(key) && (child === null || typeof child !== "object"));
  }
  if (Array.isArray(value)) return value.filter(row => !isTarget(row));
  if (!isObject(value)) return value;
  if (isTarget(value)) return [];
  return Object.fromEntries(Object.entries(value).map(([key, child]) =>
    [key, Array.isArray(child) && wrappers.includes(key) ? removeFromList(child, id, keys) : child]));
}

function cleanedField(value: Json, kind: Kind, id: string): Json {
  if (kind === "ingredient") return removeFromList(value, id, ingredientKeys);
  if (isObject(value) && ("details" in value || "items" in value)) {
    return Object.fromEntries(Object.entries(value).map(([key, child]) =>
      [key, (key === "details" || key === "items") && child !== undefined
        ? removeFromList(child, id, detailKeys) : child]));
  }
  return removeFromList(value, id, detailKeys);
}

async function deletionPlan(tx: Prisma.TransactionClient, marketId: string, kind: Kind, id: string) {
  const where = { id, marketId };
  const select = { displayName: true, updatedAt: true } as const;
  const item = kind === "ingredient"
    ? await tx.ingredientLibraryItem.findUnique({ where, select })
    : await tx.mealDetailLibraryItem.findUnique({ where, select });
  if (!item) throw new NotFoundException("العنصر غير موجود في المكتبة.");

  // Include inactive and logically deleted products. Check other markets and the
  // configuration payload for anomalous references, but never modify those.
  const products = await tx.$queryRaw<ProductReference[]>`
    SELECT p.id, r."marketId", p."editVersion", p.ingredients, p.nutrition, p."configurationTree"
    FROM "Product" p JOIN "Restaurant" r ON r.id = p."restaurantId"
    WHERE jsonb_path_exists(p.ingredients, 'lax $.**.libraryId ? (@ == $id)', jsonb_build_object('id', ${id}::text))
       OR jsonb_path_exists(p.nutrition, 'lax $.**.libraryId ? (@ == $id)', jsonb_build_object('id', ${id}::text))
       OR jsonb_path_exists(p."configurationTree", 'lax $.**.libraryId ? (@ == $id)', jsonb_build_object('id', ${id}::text))
    ORDER BY p.id`;

  const field = kind === "ingredient" ? "ingredients" : "nutrition";
  const other = kind === "ingredient" ? "nutrition" : "ingredients";
  const changes = products.flatMap(product => {
    if (!containsReference(product[field], id) && !containsReference(product[other], id)
      && !containsReference(product.configurationTree, id)) return [];
    const clean = cleanedField(product[field], kind, id);
    if (product.marketId !== marketId || containsReference(clean, id) || containsReference(product[other], id)
      || containsReference(product.configurationTree, id)) {
      throw new ConflictException("يوجد ارتباط خارج النطاق أو بتنسيق غير مدعوم. راجع الارتباط قبل الحذف.");
    }
    return [{
      id: product.id,
      editVersion: product.editVersion,
      before: product[field],
      data: { [field]: clean as Prisma.InputJsonValue, editVersion: { increment: 1 } },
    }];
  });
  const token = createHash("sha256").update(JSON.stringify([
    marketId, kind, id, item.updatedAt, changes.map(row => [row.id, row.editVersion, row.before]),
  ])).digest("hex");
  return { changes, preview: { name: item.displayName, linkedProductCount: changes.length, token } };
}

export async function permanentLibraryDelete(
  prisma: PrismaService, expectedMarket: string, kind: Kind, id: string, confirmation?: { token: unknown },
) {
  const marketId = process.env.ORDERSAWA_LIBRARY_MARKET_ID?.trim();
  if (!marketId) throw new ServiceUnavailableException("المكتبة غير مهيأة.");
  if (expectedMarket !== marketId) throw new ConflictException("تغيّر سياق المكتبة. أعد فتح الصفحة.");
  if (confirmation && (typeof confirmation.token !== "string" || !/^[a-f0-9]{64}$/.test(confirmation.token)))
    throw new BadRequestException("عاين ارتباطات العنصر قبل تأكيد الحذف.");

  try {
    return await prisma.$transaction(async tx => {
      const { changes, preview } = await deletionPlan(tx, marketId, kind, id);
      if (!confirmation) return preview;
      if (preview.token !== confirmation.token)
        throw new ConflictException("تغيّرت الارتباطات. راجع العدد الحالي وأكّد الحذف مجددًا.");
      for (const change of changes) {
        await tx.product.update({
          where: { id: change.id, editVersion: change.editVersion, restaurant: { marketId } },
          data: change.data,
        });
      }
      if (kind === "ingredient") await tx.ingredientLibraryItem.delete({ where: { id, marketId } });
      else await tx.mealDetailLibraryItem.delete({ where: { id, marketId } });
      return { deleted: true };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2025"].includes(error.code))
      throw new ConflictException("تغيّرت الارتباطات. راجع العدد الحالي وأكّد الحذف مجددًا.");
    throw error;
  }
}
