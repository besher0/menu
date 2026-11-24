import { Prisma } from "@prisma/client";
import { ProductLibraryService } from "../../media/product-library.service";
import { detailView, ingredientView } from "../product-editor-library";
import type { ProductImportParsedRow } from "./product-import-parser";

type Ingredient = ReturnType<ProductLibraryService["ingredientSnapshot"]>;
type Detail = ReturnType<ProductLibraryService["mealDetailSnapshot"]>;
type Definition = { snapshot: Ingredient | Detail; active: boolean };
export type Catalog = Map<string, Definition>;

export function linkedSelections(ingredients: unknown, nutrition: unknown, catalog: Catalog, detail: boolean) {
  const view = detail ? detailView(nutrition) : ingredientView(ingredients);
  return view.entries.flatMap(entry => {
    const id = entry.field.libraryId;
    const definition = id && catalog.get(id);
    if (!definition) return [];
    const kind = "label" in definition.snapshot ? definition.snapshot.valueType : "INGREDIENT";
    if (!kind) return [];
    return [{ id: id!, kind, name: definition.snapshot.adminName,
      value: "value" in entry.field ? entry.field.value : "", stored: entry.stored }];
  });
}

// Omitted selections preserve the column. Explicit Library replaces only linked, representable entries.
export function planSelections(row: ProductImportParsedRow, catalog: Catalog, detail: boolean,
  ingredients: unknown, nutrition: unknown, errors: string[]) {
  const names = detail ? row.mealDetailNames : row.ingredientNames;
  const records = row.selections.filter(s => detail ? s.kind !== "INGREDIENT" : s.kind === "INGREDIENT");
  const explicit = detail ? row.detailSheet : row.ingredientSheet;
  if (!records.length && !names.length && !explicit) return undefined;
  const previous = linkedSelections(ingredients, nutrition, catalog, detail);
  const byId = new Map(previous.map(item => [item.id, item]));
  if (records.length && names.length) errors.push("استعمل Selections أو أسماء الإدارة في العمود، لا الاثنين معاً.");
  const byName = new Map<string, Definition | null>();
  if (names.length) for (const definition of catalog.values()) {
    const key = definition.snapshot.adminName.trim().toLowerCase();
    byName.set(key, byName.has(key) ? null : definition);
  }
  const selections = [...records, ...names.map(name => {
    const match = byName.get(name.trim().toLowerCase());
    if (match === null) errors.push(`اسم الإدارة "${name}" مكرر. استخدم معرّف المكتبة في Selections.`);
    const definition = match?.snapshot;
    return { id: definition?.libraryId ?? "", kind: detail && definition && "label" in definition ? definition.valueType : "INGREDIENT",
      value: "", line: 0, name };
  })];
  const seen = new Set<string>();
  const chosen = selections.flatMap(selection => {
    const definition = catalog.get(selection.id);
    const old = byId.get(selection.id);
    const label = definition?.snapshot.adminName ?? ("name" in selection ? selection.name : selection.id);
    const where = selection.line ? `Selections • ${selection.line}` : `Products • ${row.rowNumber}`;
    if (!definition || (!definition.active && !old)) {
      errors.push(`${where}: "${label}" غير موجود أو مؤرشف ولا يمكن اختياره.`);
      return [];
    }
    const snapshot = definition.snapshot;
    const kind = "label" in snapshot ? snapshot.valueType : "INGREDIENT";
    if (kind !== selection.kind || !kind) errors.push(`${where}: نوع "${label}" غير مطابق لتعريف المكتبة.`);
    if (seen.has(selection.id)) errors.push(`${where}: "${label}" مكرر.`);
    seen.add(selection.id);
    if (kind === "VALUE" && (!selection.value.trim() || selection.value.length > 500))
      errors.push(`${where}: التفصيل "${label}" يحتاج قيمة خاصة بالصنف (حتى 500 حرف) في Selections.`);
    if (kind !== "VALUE" && selection.value) errors.push(`${where}: "${label}" لا يقبل قيمة.`);
    const stored = old?.stored as Record<string, Prisma.JsonValue> | undefined;
    if (old && old.value === selection.value) return [stored!];
    return [stored ? { ...stored, value: selection.value } :
      ("label" in snapshot ? { ...snapshot, value: selection.value } : { ...snapshot })];
  });
  if (previous.length === chosen.length && previous.every((entry,i) => entry.stored === chosen[i])) return undefined;
  const view = detail ? detailView(nutrition) : ingredientView(ingredients);
  if (view.opaque) {
    errors.push("يتضمن هذا الصنف بيانات محلية مركبة. عدّل اختيار المكتبة من محرر الصنف.");
    return undefined;
  }
  // Keep local records at their relative positions, including records without a surviving definition.
  const oldSlots = new Set(previous.map(entry => entry.stored));
  let index = 0;
  const result = view.entries.flatMap(entry => oldSlots.has(entry.stored)
    ? (index < chosen.length ? [chosen[index++]] : []) : [entry.stored]);
  const combined = [...result, ...chosen.slice(index)] as Prisma.InputJsonValue[];
  if (combined.length > 100) errors.push("الحد الأقصى 100 اختيار لكل قائمة في الصنف.");
  return combined;
}
