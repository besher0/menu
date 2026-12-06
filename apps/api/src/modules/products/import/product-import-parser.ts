import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { DEFAULT_ENGINE_LIMITS, validateMoneyString } from "@menu/shared";

export const PRODUCT_IMPORT_COLUMNS = [
  "الصور",
  "اسم الوجبة",
  "القسم",
  "السعر",
  "الوصف",
  "الأكثر طلباً",
  "جديدنا",
  "شو مزاجك اليوم",
  "المكونات",
  "تفاصيل الوجبة"
] as const;

export const PRODUCT_V2_COLUMNS = [...PRODUCT_IMPORT_COLUMNS, "مفتاح الصنف", "نسخة التعديل"] as const;
export const SELECTION_COLUMNS = ["مفتاح الصنف", "النوع", "معرّف المكتبة", "قيمة الصنف", "اسم التعريف"] as const;
export type CellIssue = { sheet: string; row: number; column: string; cell: string; value: string; message: string; fix: string; productRow?: number };
export function cellIssue(sheet: string, row: number, column: string, value: string, message: string, fix: string, productRow?: number): CellIssue {
  return { sheet, row, column, cell: column + row, value, message, fix, productRow };
}
export type WorkbookSelection = { cells: string[]; line: number; kind: string; id: string; value: string };

export const PRODUCT_IMPORT_LIMITS = {
  maxFileBytes: Number(process.env.PRODUCT_IMPORT_MAX_FILE_MB ?? 20) * 1024 * 1024,
  maxRows: Number(process.env.PRODUCT_IMPORT_MAX_ROWS ?? 500),
  maxImagesPerProduct: Number(process.env.PRODUCT_IMPORT_MAX_IMAGES_PER_PRODUCT ?? 8),
  maxImageBytes: Number(process.env.PRODUCT_IMPORT_MAX_IMAGE_MB ?? 8) * 1024 * 1024,
  maxTotalImages: Number(process.env.PRODUCT_IMPORT_MAX_TOTAL_IMAGES ?? 1000)
};

export function workbookImageDigest(images: { buffer: Buffer }[]) {
  return images.map(image => createHash("sha256").update(image.buffer).digest("hex")).join(",");
}

export type ProductImportParsedImage = {
  rowNumber: number;
  extension: string;
  mimeType: string;
  buffer: Buffer;
  size: number;
  order: number;
  left: number;
  top: number;
};

export type ProductImportParsedRow = {
  sheet: string;
  cells: string[];
  issues: CellIssue[];
  rowNumber: number;
  key: string;
  revision: string;
  selections: WorkbookSelection[];
  ingredientSheet: boolean;
  detailSheet: boolean;
  moodText: string;
  name: string;
  categoryName: string;
  basePrice: number | null;
  basePriceRaw: string;
  description: string;
  isPopular: boolean;
  isNew: boolean;
  moodKeys: string[];
  ingredientNames: string[];
  mealDetailNames: string[];
  images: ProductImportParsedImage[];
  errors: string[];
};

export type ProductImportParseResult = {
  sheet: string;
  columns: string[];
  issues: CellIssue[];
  tenant?: string;
  globalErrors: string[];
  rows: ProductImportParsedRow[];
  moodOptions: string[];
  totalImages: number;
};

export type ProductImportMoodOption = string | { key: string; label?: string };

type NormalizedMoodOption = {
  key: string;
  label: string;
};

export async function loadImportWorkbook(buffer: Buffer) {
  await checkWorkbookBudget(buffer);
  const workbook = new ExcelJS.Workbook();

  try {
    await workbook.xlsx.load(buffer as any);
  } catch {
    const repaired = await repairNamespacedXlsx(buffer);
    if (!repaired) {
      throw new Error("ملف Excel غير صالح أو تالف");
    }

    try {
      await workbook.xlsx.load(repaired as any);
    } catch {
      throw new Error("ملف Excel غير صالح أو تالف");
    }
  }

  return workbook;
}

export async function parseProductImportWorkbook(buffer: Buffer, fallbackMoodOptions: ProductImportMoodOption[] = []): Promise<ProductImportParseResult> {
  const globalErrors: string[] = [];
  const workbook = await loadImportWorkbook(buffer);
  const worksheet = workbook.getWorksheet("Products") ?? workbook.worksheets.find((sheet) => sheet.name !== "__meta");
  if (!worksheet) {
    return { sheet: "Products", columns: [], issues: [], globalErrors: ["لا يوجد sheet قابل للاستيراد داخل ملف Excel"], rows: [], moodOptions: [], totalImages: 0 };
  }

  const workbookMoodOptions = readMoodOptions(workbook);
  const fallbackMoodOptionRecords = normalizeMoodOptions(fallbackMoodOptions);
  const moodOptionRecords = fallbackMoodOptionRecords.length ? fallbackMoodOptionRecords : workbookMoodOptions;
  const moodOptions = moodOptionRecords.map((item) => item.key);
  const meta = workbook.getWorksheet("__meta");
  const version = meta?.getCell("B1").text || "1";
  const v2 = version === "2";
  const selections = workbook.getWorksheet("Selections");
  const issues: CellIssue[] = [];
  function reportCell(sheet: ExcelJS.Worksheet, address: string, message: string, fix: string) {
    const cell = sheet.getCell(address);
    issues.push(cellIssue(sheet.name, Number(cell.row), address.replace(/\d+$/, ""), previewValue(cell), message, fix));
    globalErrors.push(message);
  }
  const columns = [...(v2 ? PRODUCT_V2_COLUMNS : PRODUCT_IMPORT_COLUMNS)];
  if (!["1", "2"].includes(version) && meta) reportCell(meta, "B1", "إصدار نموذج Excel غير صالح.", "نزّل نموذجًا حديثًا.");
  if (!v2) {
    const hint = "استخدم نموذج V2 للربط والتحديث، أو أعمدة A–J لإنشاء أصناف يدوية.";
    for (const [address, label] of [["K1", PRODUCT_V2_COLUMNS[10]], ["L1", PRODUCT_V2_COLUMNS[11]]]) {
      if (worksheet.getCell(address).text === label) reportCell(worksheet, address, "توجد حقول متقدمة خارج نموذج الإصدار الثاني.", hint);
    }
    if (selections && selections !== worksheet) reportCell(selections, "A1", "ورقة Selections تتطلب نموذج الإصدار الثاني.", hint);
  }
  let tenant: string | undefined;
  if (v2) {
    tenant = meta?.getCell("B2").text;
    if (meta && (!tenant || meta.getCell("A2").text !== "restaurant"))
      reportCell(meta, tenant ? "A2" : "B2", "هوية المطعم مفقودة.", "نزّل نموذج المطعم مجددًا.");
    if (!selections) globalErrors.push("ورقة Selections مطلوبة لنموذج V2. استعد الورقة من القالب.");
    for (const [sheet, labels] of [[worksheet, PRODUCT_V2_COLUMNS], [selections, SELECTION_COLUMNS]] as const) {
      if (sheet) labels.forEach((label, i) => {
        const header = sheet.getRow(1).getCell(i+1);
        if (header.text !== label) reportCell(sheet, header.address, "عنوان العمود غير مطابق.", `اكتب «${label}» في رأس العمود.`);
      });
    }
  } else {
    validateHeaders(worksheet, (index, message) => reportCell(worksheet, worksheet.getRow(1).getCell(index).address, message,
      `راجع عنوان العمود «${PRODUCT_IMPORT_COLUMNS[index-1]}» وترتيبه.`));
  }
  const emptyMoodTemplate = !fallbackMoodOptionRecords.length && meta?.actualRowCount === 1
    && meta.getCell("A1").text === "templateVersion" && meta.getCell("B1").text === "1";
  if (!v2 && meta && !workbookMoodOptions.length && !emptyMoodTemplate) {
    globalErrors.push("بيانات المزاج داخل النموذج غير موجودة. حمّل النموذج من الداشبورد واستخدمه للاستيراد.");
  }

  const exportedImages = new Map<string,string>();
  if (v2) meta?.eachRow(row => {
    if (row.getCell(1).text === "images") exportedImages.set(row.getCell(2).text,row.getCell(3).text);
  });
  const imagesByRow = mapWorksheetImages(workbook, worksheet);
  const totalImages = Array.from(imagesByRow.values()).reduce((sum, images) => sum + images.length, 0);
  if (totalImages > PRODUCT_IMPORT_LIMITS.maxTotalImages) {
    globalErrors.push(`عدد الصور داخل الملف أكبر من الحد المسموح (${PRODUCT_IMPORT_LIMITS.maxTotalImages}).`);
  }

  const rows: ProductImportParsedRow[] = [];
  const lastRow = Math.max(worksheet.actualRowCount, worksheet.rowCount);

  for (let rowNumber = 2; rowNumber <= lastRow; rowNumber += 1) {
    const row = worksheet.getRow(rowNumber);
    if (isEmptyProductRow(row) && !(v2 && (row.getCell(11).text || row.getCell(12).text)) && !(imagesByRow.get(rowNumber)?.length)) {
      continue;
    }

    if (rows.length >= PRODUCT_IMPORT_LIMITS.maxRows) {
      globalErrors.push(`عدد الصفوف أكبر من الحد المسموح (${PRODUCT_IMPORT_LIMITS.maxRows}).`);
      break;
    }

    const cells = columns.map((_, i) => previewValue(row.getCell(i+1)));
    const rowIssues: CellIssue[] = [];
    const problem = (col: string, message: string, fix: string) =>
      rowIssues.push(cellIssue(worksheet.name, rowNumber, col, cells[col.charCodeAt(0)-65], message, fix, rowNumber));
    const key = v2 ? cellText(row.getCell(11)) : "";
    const revision = v2 ? cellText(row.getCell(12)) : "";
    const existing = key.startsWith("id:");
    const ingredientSheet = v2 && row.getCell(9).text.trim() === "Library";
    const detailSheet = v2 && row.getCell(10).text.trim() === "Library";
    if (existing !== Boolean(revision)) problem(existing ? "L" : "K", "هوية الصنف أو نسخة التعديل ناقصة.", "استعد المفتاح والنسخة من التصدير.");
    const name = v2 && typeof row.getCell(2).value === "string" ? String(row.getCell(2).value) : cellText(row.getCell(2));
    const categoryName = cellText(row.getCell(3));
    const basePriceRaw = cellText(row.getCell(4));
    const price = parsePrice(basePriceRaw);
    const popular = parseBoolean(cellText(row.getCell(6)), "الأكثر طلباً");
    const isNew = parseBoolean(cellText(row.getCell(7)), "جديدنا");
    const mood = parseMoodSelection(cellText(row.getCell(8)), moodOptionRecords);
    const images = imagesByRow.get(rowNumber) ?? [];

    if (!name.trim()) problem("B", "اسم الوجبة مطلوب", "أدخل اسم الصنف.");
    if (!categoryName && !existing) problem("C", "القسم مطلوب", "أدخل اسم قسم المطعم.");
    if (!price.valid && (!existing || basePriceRaw)) problem("D", price.error, "أدخل مبلغًا غير سالب بعملة المطعم.");
    if (!popular.valid) problem("F", popular.error, "اكتب TRUE أو FALSE أو اتركها فارغة.");
    if (!isNew.valid) problem("G", isNew.error, "اكتب TRUE أو FALSE أو اتركها فارغة.");
    if (!existing) mood.errors.forEach(message => problem("H", message, "استخدم خيارات المزاج المعتمدة للمطعم."));
    if (existing && workbookImageDigest(images) !== (exportedImages.get(key) ?? "")) {
      problem("A", "تغيّرت الصور المضمّنة.", "عدّل صور الصنف الموجود من محرر الصنف.");
    }
    validateImages(images).forEach(message => problem("A", message, "راجع الصور المضمّنة في العمود A."));

    rows.push({
      cells, sheet: worksheet.name, issues: rowIssues, rowNumber, key, revision, ingredientSheet, detailSheet, selections: [], moodText: cellText(row.getCell(8)),
      name,
      categoryName,
      basePrice: price.value,
      basePriceRaw,
      description: v2 && typeof row.getCell(5).value === "string" ? String(row.getCell(5).value) : cellText(row.getCell(5)),
      isPopular: popular.value,
      isNew: isNew.value,
      moodKeys: mood.keys,
      ingredientNames: ingredientSheet ? [] : splitNames(cellText(row.getCell(9))),
      mealDetailNames: detailSheet ? [] : splitNames(cellText(row.getCell(10))),
      images,
      errors: rowIssues.map(issue => issue.message)
    });
  }

  const ambiguous = new Set<string>();
  const keyed = new Map<string, ProductImportParsedRow>();
  for (const row of rows) {
    if (!row.key) continue;
    const duplicate = keyed.get(row.key);
    if (duplicate) {
      ambiguous.add(row.key);
      for (const item of [row, duplicate]) {
        if (item.errors.includes("مفتاح الصنف مكرر.")) continue;
        item.issues.push(cellIssue(item.sheet, item.rowNumber, "K", item.key, "مفتاح الصنف مكرر.", "اختر مفتاحًا مميزًا لكل صنف.", item.rowNumber));
        item.errors.push("مفتاح الصنف مكرر.");
      }
    }
    keyed.set(row.key, row);
  }
  if (v2 && selections) selections.eachRow((row, line) => {
    if (line === 1) return;
    const [key, kind, id, value] = [1,2,3,4].map(index => cellText(row.getCell(index)));
    const inputValue = row.getCell(4).value;
    const product = keyed.get(key);
    if (!product || ambiguous.has(key)) {
      const message = !product ? "مفتاح صنف غير موجود في Products." : "مفتاح الصنف يشير إلى صفوف متعددة.";
      reportCell(selections, "A"+line, message, "انسخ مفتاح صنف واحد من العمود K.");
    }
    else product.selections.push({ cells: SELECTION_COLUMNS.map((_,i) => previewValue(row.getCell(i+1))), line, kind, id, value: typeof inputValue === "string" ? inputValue : value });
  });
  return { sheet: worksheet.name, columns: columns.map((_, i) => previewValue(worksheet.getRow(1).getCell(i + 1))), issues, tenant, globalErrors, rows, moodOptions, totalImages };
}

export function parseBoolean(value: string, label = "القيمة") {
  const normalized = value.trim().toLocaleLowerCase();
  if (!normalized) return { valid: true, value: false, error: "" };
  if (["true", "yes", "y", "1", "نعم", "صح"].includes(normalized)) return { valid: true, value: true, error: "" };
  if (["false", "no", "n", "0", "لا", "غلط", "خطأ", "خطا"].includes(normalized)) return { valid: true, value: false, error: "" };
  return { valid: false, value: false, error: `${label} تقبل true أو false أو نعم/لا أو فراغ فقط` };
}

export function parseMoodSelection(value: string, moodOptions: ProductImportMoodOption[]) {
  const trimmed = value.trim();
  if (!trimmed) return { keys: [] as string[], errors: [] as string[] };

  const tokens = value.split(/[,،]/g);
  const errors: string[] = [];
  const keys: string[] = [];
  const normalizedOptions = normalizeMoodOptions(moodOptions);
  const positionalMode = tokens.every((token) => isBooleanToken(token));

  if (positionalMode) {
    tokens.forEach((token, index) => {
      const parsed = parseBoolean(token, `شو مزاجك اليوم - الخيار ${index + 1}`);
      if (!parsed.valid) {
        errors.push(parsed.error);
        return;
      }

      if (parsed.value) {
        const moodKey = normalizedOptions[index]?.key;
        if (moodKey) {
          keys.push(moodKey);
        } else {
          errors.push(`لا يوجد خيار مزاج بالترتيب ${index + 1}`);
        }
      }
    });

    return { keys: uniqueStrings(keys), errors };
  }

  const byName = new Map<string, string>();
  normalizedOptions.forEach((option) => {
    byName.set(normalizeLookupValue(option.key), option.key);
    byName.set(normalizeLookupValue(option.label), option.key);
  });

  splitNames(value).forEach((name) => {
    const moodKey = byName.get(normalizeLookupValue(name));
    if (moodKey) {
      keys.push(moodKey);
    } else {
      errors.push(`خيار المزاج "${name}" غير موجود`);
    }
  });

  return { keys: uniqueStrings(keys), errors };
}

export function splitNames(value: string) {
  const seen = new Set<string>();
  return value
    .split(/[\n;,،]+/g)
    .map((item) => item.trim())
    .filter((item) => {
      const key = item.toLocaleLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function normalizeMoodOptions(options: ProductImportMoodOption[]): NormalizedMoodOption[] {
  return options
    .map((option) => {
      if (typeof option === "string") {
        const key = option.trim();
        return key ? { key, label: key } : null;
      }

      const key = option.key.trim();
      const label = option.label?.trim() || key;
      return key ? { key, label } : null;
    })
    .filter((option): option is NormalizedMoodOption => Boolean(option));
}

function isBooleanToken(value: string) {
  const normalized = value.trim().toLocaleLowerCase();
  return !normalized || ["true", "yes", "y", "1", "نعم", "صح", "false", "no", "n", "0", "لا", "غلط", "خطأ", "خطا"].includes(normalized);
}

function normalizeLookupValue(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

function uniqueStrings(values: string[]) {
  const seen = new Set<string>();
  return values.filter((value) => {
    const key = normalizeLookupValue(value);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ExcelJS and the compatibility repair both expand entries in memory. Check actual
// decompressed bytes in a bounded stream before passing this buffer to either.
export async function checkWorkbookBudget(buffer: Buffer, maxBytes = 64 * 1024 * 1024) {
  if (buffer.length > PRODUCT_IMPORT_LIMITS.maxFileBytes) throw new Error("Workbook exceeds upload limit");
  const zip = await JSZip.loadAsync(buffer).catch(() => { throw new Error("ملف Excel غير صالح أو تالف"); });
  const entries = Object.values(zip.files);
  if (entries.length > 4096) throw new Error("Workbook contains too many entries");
  let total = 0;
  for (const entry of entries) {
    if (entry.dir) continue;
    await new Promise<void>((resolve, reject) => {
      const stream = entry.nodeStream();
      stream.on("data", (chunk: Uint8Array) => {
        total += chunk.byteLength;
        if (total > maxBytes) {
          stream.pause();
          reject(new Error("Workbook exceeds expansion limit"));
        }
      });
      stream.on("end", resolve);
      stream.on("error", reject);
      stream.resume();
    });
  }
}

async function repairNamespacedXlsx(buffer: Buffer) {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const xmlFiles = Object.keys(zip.files).filter((name) => name.endsWith(".xml") || name.endsWith(".rels"));
    let changed = false;

    for (const name of xmlFiles) {
      const file = zip.file(name);
      if (!file) continue;

      const current = await file.async("string");
      const next = current
        .replace(/^\uFEFF/, "")
        .replace(/<([/]?)([A-Za-z_][\w.-]*):/g, "<$1")
        .replace(/\sxmlns:([A-Za-z_][\w.-]*)=/g, " xmlns:$1=");

      if (next !== current) {
        zip.file(name, next);
        changed = true;
      }
    }

    return changed ? Buffer.from(await zip.generateAsync({ type: "nodebuffer" })) : null;
  } catch {
    return null;
  }
}

export function normalizeHeader(value: string) {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[؟?]/g, "")
    .toLocaleLowerCase();
}

function validateHeaders(worksheet: ExcelJS.Worksheet, report: (index: number, message: string) => void) {
  const firstRow = worksheet.getRow(1);
  const expected = PRODUCT_IMPORT_COLUMNS;
  const imageHeader = normalizeHeader(cellText(firstRow.getCell(1)));
  const nameHeader = normalizeHeader(cellText(firstRow.getCell(2)));
  const categoryHeader = normalizeHeader(cellText(firstRow.getCell(3)));
  const priceHeader = normalizeHeader(cellText(firstRow.getCell(4)));

  if (imageHeader && imageHeader !== normalizeHeader(expected[0]) && imageHeader !== normalizeHeader("الصورة")) {
    report(1, `العمود 1 يجب أن يكون "${expected[0]}" أو "الصورة"`);
  }

  if (nameHeader !== normalizeHeader(expected[1])) {
    report(2, `العمود 2 يجب أن يكون "${expected[1]}"`);
  }

  if (categoryHeader !== normalizeHeader(expected[2])) {
    report(3, `العمود 3 يجب أن يكون "${expected[2]}"`);
  }

  if (priceHeader !== normalizeHeader(expected[3])) {
    report(4, `العمود 4 يجب أن يكون "${expected[3]}"`);
  }

  for (let index = 5; index <= expected.length; index += 1) {
    const actual = normalizeHeader(cellText(firstRow.getCell(index)));
    if (actual && actual !== normalizeHeader(expected[index - 1])) {
      report(index, `العمود ${index} يجب أن يكون "${expected[index - 1]}" أو اتركه فارغاً`);
    }
  }

}

function readMoodOptions(workbook: ExcelJS.Workbook): NormalizedMoodOption[] {
  const meta = workbook.getWorksheet("__meta");
  if (!meta) return [];

  const moods: Array<{ index: number; key: string; label: string }> = [];
  meta.eachRow((row) => {
    const type = cellText(row.getCell(1));
    if (type !== "mood") return;

    const index = Number(cellText(row.getCell(2)));
    const key = cellText(row.getCell(3)) || cellText(row.getCell(4));
    const label = cellText(row.getCell(4)) || key;
    if (Number.isInteger(index) && index > 0 && key) {
      moods.push({ index, key, label });
    }
  });

  return moods.sort((left, right) => left.index - right.index).map((item) => ({ key: item.key, label: item.label }));
}

export function mapWorksheetImages(workbook: ExcelJS.Workbook, worksheet: ExcelJS.Worksheet) {
  const byRow = new Map<number, ProductImportParsedImage[]>();
  const worksheetWithImages = worksheet as ExcelJS.Worksheet & {
    getImages?: () => Array<{ imageId: number; range: any }>;
  };
  const images = worksheetWithImages.getImages?.() ?? [];

  images.forEach((image, drawingOrder) => {
    const topLeft = image.range?.tl ?? {};
    const nativeCol = Number(topLeft.nativeCol ?? topLeft.col ?? 0);
    const nativeRow = Number(topLeft.nativeRow ?? topLeft.row ?? 0);
    const rowNumber = Math.floor(nativeRow) + 1;
    const columnNumber = Math.floor(nativeCol) + 1;
    if (columnNumber !== 1 || rowNumber < 2) return;

    const workbookImage = workbook.getImage(Number(image.imageId)) as {
      extension?: string;
      buffer?: Buffer;
    } | undefined;
    if (!workbookImage?.buffer) return;

    const extension = (workbookImage.extension ?? "png").toLocaleLowerCase();
    const parsedImage: ProductImportParsedImage = {
      rowNumber,
      extension,
      mimeType: mimeFromExtension(extension),
      buffer: Buffer.from(workbookImage.buffer),
      size: workbookImage.buffer.length,
      order: drawingOrder,
      left: nativeCol,
      top: nativeRow
    };
    const current = byRow.get(rowNumber) ?? [];
    current.push(parsedImage);
    byRow.set(rowNumber, current);
  });

  for (const [rowNumber, rowImages] of byRow) {
    byRow.set(
      rowNumber,
      rowImages.sort((left, right) => left.left - right.left || left.top - right.top || left.order - right.order)
    );
  }

  return byRow;
}

function validateImages(images: ProductImportParsedImage[]) {
  const errors: string[] = [];
  if (images.length > PRODUCT_IMPORT_LIMITS.maxImagesPerProduct) {
    errors.push(`عدد صور المنتج أكبر من الحد المسموح (${PRODUCT_IMPORT_LIMITS.maxImagesPerProduct}).`);
  }

  images.forEach((image, index) => {
    const extension = `.${image.extension.replace(/^\./, "")}`.toLocaleLowerCase();
    if (![".jpg", ".jpeg", ".png", ".webp"].includes(extension)) {
      errors.push(`الصورة ${index + 1} بصيغة غير مدعومة. الصيغ المسموحة jpg/jpeg/png/webp.`);
    }

    if (image.size > PRODUCT_IMPORT_LIMITS.maxImageBytes) {
      errors.push(`الصورة ${index + 1} أكبر من الحد المسموح (${Math.round(PRODUCT_IMPORT_LIMITS.maxImageBytes / 1024 / 1024)}MB).`);
    }
  });

  return errors;
}

function parsePrice(value: string) {
  if (!value.trim()) return { valid: false, value: null, error: "السعر مطلوب" };

  const normalized = value.trim().replace(",", ".");
  if (validateMoneyString(normalized, "$import.basePrice", DEFAULT_ENGINE_LIMITS).length) {
    return { valid: false, value: null, error: "السعر يجب أن يكون رقم 0 أو أكبر" };
  }

  // The existing import DTO is numeric; monetary validity is decided on the exact text first.
  return { valid: true, value: Number(normalized), error: "" };
}

function isEmptyProductRow(row: ExcelJS.Row) {
  for (let index = 2; index <= PRODUCT_IMPORT_COLUMNS.length; index += 1) {
    if (cellText(row.getCell(index))) return false;
  }
  return true;
}

function previewValue(cell: ExcelJS.Cell) {
  if (cell.formula) return "=" + cell.formula;
  if (typeof cell.value === "boolean") return cell.value ? "TRUE" : "FALSE";
  return cell.text;
}

export function cellText(cell: ExcelJS.Cell) {
  const value = cell.value;
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    if ("text" in value && typeof value.text === "string") return value.text.trim();
    if ("result" in value && value.result !== undefined) return String(value.result).trim();
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((item: { text?: string }) => item.text ?? "").join("").trim();
    }
  }

  return String(value).trim();
}

function mimeFromExtension(extension: string) {
  const normalized = extension.replace(/^\./, "").toLocaleLowerCase();
  if (normalized === "png") return "image/png";
  if (normalized === "webp") return "image/webp";
  if (normalized === "gif") return "image/gif";
  return "image/jpeg";
}
