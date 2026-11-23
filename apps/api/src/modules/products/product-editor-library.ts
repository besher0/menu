import { productEditorFingerprint, type ProductEditorFields } from "@menu/shared";

type Ingredient = ProductEditorFields["ingredients"][number];
type Detail = ProductEditorFields["mealDetails"][number];
type Fields = Ingredient | Detail;
type Entry<T> = { field: T; stored: unknown };
export type LibraryView<T = Fields> = {
  entries: Entry<T>[];
  opaque: boolean;
  legacy: boolean;
};

const obj = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const scalar = (value: unknown) =>
  typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : "";

export function storedLibraryRows(value: unknown): unknown[] {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  const row = obj(value);
  for (const key of ["items", "data", "values"]) {
    if (Array.isArray(row[key])) return row[key] as unknown[];
  }
  return [value];
}

const wrappers = ["items", "data", "values"];
const ingredientKeys = ["libraryId", "adminName", "displayName", "name", "imageUrl", "label", "title", "value"];
const detailKeys = ["libraryId", "adminName", "displayName", "name", "label", "title", "value", "amount", "icon", "iconUrl", "imageUrl", "valueType"];

function project<T extends Fields>(source: unknown, keys: string[], parse: (raw: unknown) => T | undefined): LibraryView<T> {
  const wrapped = wrappers.some(key => Array.isArray(obj(source)[key]));
  const view: LibraryView<T> = { entries: [], legacy: source != null && !Array.isArray(source),
    opaque: wrapped && Object.keys(obj(source)).length !== 1 };
  for (const raw of storedLibraryRows(source)) {
    const row = obj(raw);
    if (Object.keys(row).some(key => !keys.includes(key) || (row[key] != null && typeof row[key] === "object"))
      || (row.libraryId !== undefined && (typeof row.libraryId !== "string" || !row.libraryId.trim()))) view.opaque = true;
    const field = parse(raw);
    if (field) view.entries.push({ field, stored: raw });
    else view.opaque = true;
  }
  return view;
}

function identity(row: Record<string, unknown>) {
  return {
    ...(typeof row.libraryId === "string" && row.libraryId ? { libraryId: row.libraryId } : {}),
    ...(typeof row.displayName === "string" ? { displayName: row.displayName } : {}),
    ...(typeof row.adminName === "string" ? { adminName: row.adminName } : {})
  };
}

export function ingredientView(source: unknown): LibraryView<Ingredient> {
  const view = project(source, ingredientKeys, raw => {
    const row = obj(raw);
    const name = typeof raw === "string" ? raw : scalar(row.name) || scalar(row.displayName) ||
      scalar(row.label) || scalar(row.title) || scalar(row.value) || scalar(row.adminName);
    return name.trim() ? { ...identity(row), name, imageUrl: scalar(row.imageUrl) } : undefined;
  });
  if (view.entries.some(e => typeof e.stored !== "string" && typeof obj(e.stored).name !== "string")) view.legacy = true;
  return view;
}

const oldDetails = [
  ["weight", "الوزن التقريبي", "scale"], ["protein", "نوع البروتين", "drumstick"],
  ["breadType", "نوع الخبز", "wheat"], ["spice", "مستوى الحدة", "flame"]
];

export function detailView(nutrition: unknown): LibraryView<Detail> {
  const root = obj(nutrition);
  let source: unknown = nutrition;
  let legacy = Array.isArray(nutrition);
  if (nutrition && typeof nutrition === "object" && !Array.isArray(nutrition)) {
    if (root.details !== undefined) source = root.details;
    else if (root.items !== undefined) { source = root.items; legacy = true; }
    else {
      const entries = oldDetails.flatMap(([key, label, icon]) => {
        const value = scalar(root[key]);
        if (value && typeof root[key] !== "string") legacy = true;
        const field = { label, value, icon };
        return value.trim() ? [{ field, stored: field }] : [];
      });
      return { entries, legacy, opaque: oldDetails.some(([key]) => root[key] != null && typeof root[key] === "object") };
    }
  }
  const view = project<Detail>(source, detailKeys, raw => {
    const row = obj(raw);
    const label = scalar(row.label) || scalar(row.displayName) || scalar(row.name) || scalar(row.title) || scalar(row.adminName);
    if (!label.trim()) return undefined;
    return { ...identity(row), label, value: scalar(row.value) || scalar(row.amount), icon: scalar(row.icon) || "utensils",
      iconUrl: scalar(row.iconUrl) || scalar(row.imageUrl),
      ...(row.valueType === "PRESENCE" || row.valueType === "VALUE" ? { valueType: row.valueType } : {}) };
  });
  // Two competing lists can be displayed by different historical consumers.
  if (root.details !== undefined && root.items !== undefined) view.opaque = true;
  view.legacy ||= legacy || view.entries.some(e => typeof obj(e.stored).label !== "string" || typeof obj(e.stored).value !== "string" || (!e.field.libraryId && !e.field.value.trim()));
  return view;
}

// The editor omits administrative labels and empty optional URLs when submitting a card.
export function sameSelection(a: Fields, b: Fields) {
  const editable = (row: Fields) => "label" in row
    ? [row.libraryId, row.label, row.value, row.icon, row.iconUrl ?? "", row.valueType]
    : [row.libraryId, row.name, row.imageUrl ?? ""];
  return productEditorFingerprint(editable(a)) === productEditorFingerprint(editable(b));
}
