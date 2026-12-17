import { BadRequestException, Inject, Injectable, StreamableFile } from "@nestjs/common";
import { linkedSelections, planSelections, type Catalog } from "./import/workbook-library";
import ExcelJS from "exceljs";
import { Prisma } from "@prisma/client";
import { validateCurrencyAmount } from "@menu/shared";
import { open } from "fs/promises";
import { extname, resolve } from "path";
import { getUploadsDirectory } from "../../common/uploads-directory";
import { FeatureFlagsService } from "../feature-flags/feature-flags.service";
import { MediaStorageService, StoredUpload } from "../media/media-storage.service";
import { ProductLibraryService } from "../media/product-library.service";
import { PrismaService } from "../prisma/prisma.service";
import {
  cellIssue, parseProductImportWorkbook,
  PRODUCT_V2_COLUMNS, SELECTION_COLUMNS, parseMoodSelection, workbookImageDigest,
  PRODUCT_IMPORT_LIMITS,
  ProductImportMoodOption,
  ProductImportParsedImage,
  ProductImportParsedRow
} from "./import/product-import-parser";
import { ProductsService } from "./products.service";

function revisionOf(product: { editVersion: number; updatedAt: Date }) {
  return `${product.editVersion}@${product.updatedAt.toISOString()}`;
}

type ImportContext = {
  restaurant: { id: string; currency: string };
  categories: Map<string, Array<{ id: string; name: string }>>;
  ingredients: Catalog;
  mealDetails: Catalog;
  moodOptions: Array<{ key: string; label: string }>;
  currentProductCount: number;
  productLimit: number | null;
  nextSortOrder: number;
};

type ValidatedImportRow = ProductImportParsedRow & {
  categoryId: string | null;
  ingredients?: Prisma.InputJsonValue[];
  details?: Prisma.InputJsonValue[];
  existingId?: string;
  expectedVersion?: { editVersion: number; updatedAt: Date };
  changes: Prisma.ProductUncheckedUpdateInput;
  isValid: boolean;
};

type ExportableWorkbookImage = {
  buffer: Buffer;
  extension: "jpeg" | "png";
};

@Injectable()
export class ProductsImportService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(FeatureFlagsService) private readonly featureFlags: FeatureFlagsService,
    @Inject(ProductLibraryService) private readonly productLibrary: ProductLibraryService,
    @Inject(MediaStorageService) private readonly storage: MediaStorageService,
    @Inject(ProductsService) private readonly productsService: ProductsService
  ) {}

  async template(restaurantId: string) {
    const context = await this.loadContext(restaurantId);
    const workbook = this.makeWorkbook(context);
    return this.download(workbook, "products-import-template.xlsx");
  }

  private makeWorkbook(context: ImportContext) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Menu Dashboard";
    workbook.created = new Date();

    const products = workbook.addWorksheet("Products", { views: [{ rightToLeft: true }] });
    products.addRow([...PRODUCT_V2_COLUMNS]);
    products.columns = [
      { width: 18 },
      { width: 28 },
      { width: 24 },
      { width: 14 },
      { width: 40 },
      { width: 16 },
      { width: 14 },
      { width: Math.max(22, context.moodOptions.length * 7) },
      { width: 36 },
      { width: 36 }, { width: 40 }, { width: 29 }
    ];
    products.getRow(1).font = { bold: true };
    const moodLabels = context.moodOptions.map((item) => item.label).join("، ");
    const moodPrompt = moodLabels
      ? `اكتب true,,true حسب الترتيب، أو اكتب أسماء الخيارات مفصولة بفواصل: ${moodLabels}`
      : "لا يوجد خيارات مزاج فعالة لهذا المطعم.";
    products.getCell("H2").note = moodPrompt;
    products.getCell("F2").note = "اكتب true أو false أو اتركها فارغة.";
    products.getCell("G2").note = "اكتب true أو false أو اتركها فارغة.";
    for (let rowNumber = 2; rowNumber <= 501; rowNumber += 1) {
      products.getCell(`H${rowNumber}`).dataValidation = {
        type: "textLength",
        operator: "greaterThanOrEqual",
        formulae: [0],
        showInputMessage: true,
        promptTitle: "شو مزاجك اليوم",
        prompt: moodPrompt.slice(0, 255)
      };
    }

    const instructions = workbook.addWorksheet("Instructions", { views: [{ rightToLeft: true }] });
    instructions.addRows([
      ["طريقة الاستخدام"],
      ["للإضافة املأ Products. اختر مفتاحاً فريداً مثل meal-1 إذا أردت ربط اختيارات مكتبة."],
      ["في Selections اكتب مفتاح الصنف ثم النوع والمعرّف من Catalog، والقيمة للصنف عند اختيار VALUE فقط."],
      ["رتّب اختيارات الصنف بترتيب صفوفها. احفظ صفاً مستقلاً لكل مكوّن أو تفصيل."],
      ["للتعديل صدّر الأصناف أولاً واترك مفتاح id: ونسخة التعديل كما هما."],
      ["في عمودي المكونات والتفاصيل تعني Library اعتماد قائمة Selections ولو كانت فارغة. الفراغ بلا اختيارات يحافظ على القائمة."],
      ["الصور المضمّنة في A متاحة للأصناف الجديدة. صور الأصناف الموجودة تُدار من محرر الصنف."],
      ["للأعلام استخدم true أو false. لا تغيّر سعر صنف الشبكة عبر Excel."],
      ["خيارات شو مزاجك اليوم المتاحة", moodLabels || "لا يوجد خيارات حالياً"],
      [],
      ["الأقسام المتاحة"],
      ...Array.from(context.categories.values()).flat().map((category) => [category.name]),
      [],
      ["ترتيب شو مزاجك اليوم"],
      ...context.moodOptions.map((item, index) => [`${index + 1}`, item.key, item.label])
    ]);
    instructions.columns = [{ width: 92 }, { width: 36 }, { width: 24 }];

    instructions.getColumn(1).alignment = { wrapText: true, vertical: "middle" };
    const mood = workbook.addWorksheet("Mood Options", { views: [{ rightToLeft: true }] });
    mood.addRow(["الترتيب", "اسم الإدارة / المفتاح", "الاسم الظاهر"]);
    context.moodOptions.forEach((item, index) => {
      mood.addRow([index + 1, item.key, item.label]);
    });
    mood.columns = [{ width: 14 }, { width: 32 }, { width: 32 }];
    mood.getRow(1).font = { bold: true };

    const selections = workbook.addWorksheet("Selections", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
    selections.addRow([...SELECTION_COLUMNS]);
    selections.columns = [38, 18, 38, 30, 32].map(width => ({ width }));
    selections.getRow(1).font = { bold: true };
    const catalog = workbook.addWorksheet("Catalog", { views: [{ rightToLeft: true }] });
    catalog.addRow(["النوع", "معرّف المكتبة", "اسم الإدارة", "اسم العرض"]);
    for (const { snapshot, active } of [...context.ingredients.values(), ...context.mealDetails.values()]) {
      if (active) catalog.addRow(["label" in snapshot ? snapshot.valueType : "INGREDIENT", snapshot.libraryId, snapshot.adminName, snapshot.displayName]);
    }
    catalog.columns = [18, 38, 36, 36].map(width => ({ width }));
    catalog.getRow(1).font = { bold: true };
    const meta = workbook.addWorksheet("__meta");
    meta.state = "hidden";
    meta.addRow(["templateVersion", "2"]);
    meta.addRow(["restaurant", context.restaurant.id]);
    context.moodOptions.forEach((item, index) => {
      meta.addRow(["mood", index + 1, item.key, item.label]);
    });

    return workbook;
  }

  private async download(workbook: ExcelJS.Workbook, filename: string) {
    const buffer = await workbook.xlsx.writeBuffer();
    return {
      __raw: true,
      value: new StreamableFile(Buffer.from(buffer), {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        disposition: `attachment; filename="${filename}"`
      })
    };
  }

  async exportProducts(restaurantId: string) {
    const context = await this.loadContext(restaurantId);
    const exportedProducts = await this.prisma.product.findMany({
      where: { restaurantId, deletedAt: null },
      select: {
        id: true, editVersion: true, updatedAt: true,
        name: true,
        description: true,
        basePrice: true,
        isPopular: true,
        isNew: true,
        moodKey: true,
        ingredients: true,
        nutrition: true,
        images: {
          where: { isActive: true },
          select: { url: true },
          orderBy: { sortOrder: "asc" }
        },
        category: { select: { name: true } }
      },
      orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }, { createdAt: "desc" }]
    });

    const workbook = this.makeWorkbook(context);
    const products = workbook.getWorksheet("Products")!;
    const selections = workbook.getWorksheet("Selections")!;
    let imageBudget = Math.floor(PRODUCT_IMPORT_LIMITS.maxFileBytes / 2);
    for (const [index, product] of exportedProducts.entries()) {
      const row = products.getRow(index + 2);
      row.values = [
        "",
        product.name,
        product.category?.name ?? "",
        product.basePrice?.toString() ?? "",
        product.description ?? "",
        product.isPopular ? "true" : "false",
        product.isNew ? "true" : "false",
        this.parseStoredMoodKeys(product.moodKey).join(", "),
        "Library", "Library", `id:${product.id}`, revisionOf(product)
      ];
      for (const selection of [
        ...linkedSelections(product.ingredients, product.nutrition, context.ingredients, false),
        ...linkedSelections(product.ingredients, product.nutrition, context.mealDetails, true)
      ]) selections.addRow([`id:${product.id}`, selection.kind, selection.id, selection.value, selection.name]);
      const images = await this.loadExportImages(restaurantId, product.images.map((image) => image.url), imageBudget);
      imageBudget -= images.reduce((total, item) => total + item.buffer.length, 0);
      if (images.length) {
        workbook.getWorksheet("__meta")!.addRow(["images", `id:${product.id}`, workbookImageDigest(images)]);
        row.height = 42;
        images.forEach((image, imageIndex) => {
          const imageId = workbook.addImage({ buffer: image.buffer as any, extension: image.extension });
          products.addImage(imageId, {
            tl: { col: imageIndex * 0.12, row: row.number - 1 },
            ext: { width: 42, height: 42 }
          });
        });
      }
    }

    return this.download(workbook, "products-export.xlsx");
  }

  async preview(restaurantId: string, file: Express.Multer.File) {
    this.assertExcelFile(file);
    const context = await this.loadContext(restaurantId);
    const parsed = await this.parseWorkbookOrThrow(file.buffer, context.moodOptions);
    const { rows: validatedRows, globalErrors, workbookIssues } = await this.plan(parsed, context, this.prisma);
    const validRows = validatedRows.filter(row => row.isValid).length;
    return {
      sheet: parsed.sheet,
      columns: parsed.columns,
      issues: [...workbookIssues, ...validatedRows.flatMap(row => row.issues)],
      summary: {
        totalRows: validatedRows.length,
        validRows,
        invalidRows: validatedRows.length - validRows,
        imagesCount: parsed.totalImages,
        wouldImport: globalErrors.length || validRows !== validatedRows.length ? 0 : validRows,
        maxProducts: context.productLimit,
        currentProducts: context.currentProductCount,
        remainingProducts: context.productLimit === null ? null : Math.max(0, context.productLimit - context.currentProductCount),
        pages: Math.max(1, Math.ceil(validatedRows.length / 10))
      },
      globalErrors,
      rows: validatedRows.map((row) => this.serializePreviewRow(row))
    };
  }

  async import(restaurantId: string, userId: string | undefined, file: Express.Multer.File) {
    this.assertExcelFile(file);
    const initial = await this.loadContext(restaurantId);
    const parsed = await this.parseWorkbookOrThrow(file.buffer, initial.moodOptions);
    const uploaded: StoredUpload[] = [];
    try {
      const byRow = new Map<number, StoredUpload[]>();
      if (parsed.rows.some(row => row.images.length && !row.key.startsWith("id:"))) {
        const valid = this.requireValid(await this.plan(parsed, initial, this.prisma));
        for (const row of valid) {
          if (!row.existingId && row.images.length)
            byRow.set(row.rowNumber, await this.uploadRowImages(row.images, row.name, uploaded));
        }
      }
      const count = await this.prisma.$transaction(async tx => {
        const context = await this.loadContext(restaurantId, tx);
        const rows = this.requireValid(await this.plan(parsed, context, tx));
        // The slug constraint covers soft-deleted products too. Keep this snapshot
        // inside the same serializable transaction as validation and inserts.
        const occupiedSlugs = new Set(rows.some(row => !row.existingId)
          ? (await tx.product.findMany({ where: { restaurantId }, select: { slug: true } })).map(product => product.slug)
          : []);
        let nextSortOrder = context.nextSortOrder;
        for (const row of rows) {
          if (row.existingId) {
            if (Object.keys(row.changes).length) {
              const result = await tx.product.updateMany({ where: { id: row.existingId, restaurantId,
                ...row.expectedVersion, deletedAt: null }, data: { ...row.changes, editVersion: { increment: 1 } } });
              if (result.count !== 1) throw new BadRequestException("تغيّر الصنف. أعد التصدير.");
            }
            continue;
          }
          const uploads = byRow.get(row.rowNumber) ?? [];
          const mediaAssets = await this.createMediaAssets(tx, restaurantId, userId, row, uploads);
          await this.productsService.createImportedProduct(tx, restaurantId, {
            categoryId: row.categoryId!,
            name: row.name,
            description: row.description || null,
            // Persist the validated workbook decimal, not the legacy numeric preview value.
            basePrice: row.basePriceRaw.replace(",", "."),
            currency: context.restaurant.currency,
            isPopular: row.isPopular,
            isNew: row.isNew,
            moodKeys: row.moodKeys,
            ingredients: row.ingredients ?? [],
            nutrition: { details: row.details ?? [] } as Prisma.InputJsonValue,
            images: mediaAssets.map((media, imageIndex) => ({
              mediaId: media.id,
              url: media.url,
              altText: `${row.name} ${imageIndex + 1}`
            })),
            sortOrder: nextSortOrder++
          }, { restaurant: context.restaurant, occupiedSlugs });
        }
        return rows.length;
      }, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 10000,
        timeout: 60000
      });

      return { importedCount: count };
    } catch (error) {
      await Promise.all(uploaded.map((upload) => this.storage.cleanupStoredUpload(upload)));
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")
        throw new BadRequestException("تغيّرت البيانات أثناء الاستيراد. أعد المعاينة.");
      throw error;
    }
  }

  private requireValid(plan: {rows: ValidatedImportRow[]; globalErrors: string[]}) {
    if (!plan.rows.length || plan.globalErrors.length || plan.rows.some(row => !row.isValid)) {
      throw new BadRequestException({ message: "تعذّر استيراد الملف. أعد المعاينة وصحّح الأخطاء.",
        preview: { globalErrors: plan.globalErrors, rows: plan.rows.map(row => this.serializePreviewRow(row)) } });
    }
    return plan.rows;
  }

  private async loadContext(restaurantId: string, db: Prisma.TransactionClient = this.prisma): Promise<ImportContext> {
    const restaurant = await db.restaurant.findUniqueOrThrow({where:{id:restaurantId}, select:{id:true,currency:true,marketId:true}});
    const { marketId } = restaurant;
    const [categories, ingredients, mealDetails, productCount, productLimit, maxSort, moodOptions] = await Promise.all([
      db.category.findMany({
        where: { restaurantId, deletedAt: null, isActive: true },
        select: { id: true, name: true },
        orderBy: { sortOrder: "asc" }
      }),
      marketId ? db.ingredientLibraryItem.findMany({where:{marketId},orderBy:{adminName:"asc"}}) : [],
      marketId ? db.mealDetailLibraryItem.findMany({where:{marketId},orderBy:{adminName:"asc"}}) : [],
      db.product.count({ where: { restaurantId, deletedAt: null } }),
      this.featureFlags.getFeatureLimit(restaurantId, "MAX_PRODUCTS", db),
      db.product.aggregate({ where: { restaurantId, deletedAt: null }, _max: { sortOrder: true } }),
      this.loadMoodOptions(restaurantId, db)
    ]);

    return {
      restaurant,
      categories: this.groupByNormalizedName(categories),
      ingredients: new Map(ingredients.map((item) => [item.id, { snapshot: this.productLibrary.ingredientSnapshot(item), active: item.isActive }])),
      mealDetails: new Map(mealDetails.map((item) => [item.id, { snapshot: this.productLibrary.mealDetailSnapshot(item), active: item.isActive }])),
      moodOptions,
      currentProductCount: productCount,
      productLimit,
      nextSortOrder: (maxSort._max.sortOrder ?? 0) + 1
    };
  }

  private async plan(parsed: Awaited<ReturnType<typeof parseProductImportWorkbook>>, context: ImportContext, db: Prisma.TransactionClient) {
    const { id: restaurantId } = context.restaurant;
    const globalErrors = [...parsed.globalErrors];
    const workbookIssues = [...parsed.issues];
    if (parsed.tenant && parsed.tenant !== restaurantId) {
      const message = "هذا الملف يخص مطعماً آخر.";
      globalErrors.push(message);
      workbookIssues.push(cellIssue("__meta", 2, "B", parsed.tenant, message, "استخدم تصدير المطعم الحالي."));
    }
    const ids = parsed.rows.filter(row => row.key.startsWith("id:")).map(row => row.key.slice(3));
    const products = await db.product.findMany({ where: { restaurantId, deletedAt: null, id: { in: ids } },
      select: { id: true, editVersion: true, updatedAt: true, name: true, categoryId: true, category: { select: { name: true } },
        ingredients: true, nutrition: true, basePrice: true, description: true, isPopular: true, isNew: true,
        moodKey: true, configurationVersion: true, configurationTree: true } });
    const byId = new Map(products.map(p => [p.id,p]));
    const nameKey = (category: string | null, name: string) => JSON.stringify([category,this.normalize(name)]);
    const names = parsed.rows.some(row => !row.key.startsWith("id:")) ? await db.product.findMany({
      where: { restaurantId, deletedAt: null }, select: { categoryId: true, name: true }
    }) : [];
    const existingNames = new Set(names.map(p => nameKey(p.categoryId,p.name)));
    const newNames = new Set<string>();
    const rows = parsed.rows.map((row): ValidatedImportRow => {
      const issues = [...row.issues];
      const problem = (col: string, message: string, fix: string) =>
        issues.push(cellIssue(row.sheet,row.rowNumber,col,row.cells[col.charCodeAt(0)-65],message,fix,row.rowNumber));
      const existing = row.key.startsWith("id:") ? byId.get(row.key.slice(3)) : undefined;
      if (row.key.startsWith("id:") && !existing) problem("K", "الصنف غير موجود في هذا المطعم.", "استخدم ملفًا مصدّرًا من المطعم الحالي.");
      const changes: Prisma.ProductUncheckedUpdateInput = {};
      if (row.name.length > 200 && row.name !== existing?.name) problem("B", "اسم الصنف يتجاوز 200 حرف.", "اختصر الاسم إلى 200 حرف.");
      if (row.description.length > 10000 && row.description !== existing?.description) problem("E", "الوصف يتجاوز 10000 حرف.", "اختصر الوصف إلى 10000 حرف.");
      if (row.basePrice !== null && row.basePriceRaw) {
        const currencyIssues = validateCurrencyAmount(row.basePriceRaw.replace(",", "."), context.restaurant.currency, "$row.basePrice");
        if (currencyIssues.length) problem("D", currencyIssues[0].code === "SYP_FRACTIONAL_PRICE"
          ? "أسعار الليرة السورية تتطلب مبلغًا صحيحًا."
          : "المبلغ غير صالح لعملة المطعم.", "أدخل مبلغًا بالدقة المعتمدة للعملة.");
      }
      const categoryMatches = context.categories.get(this.normalize(row.categoryName)) ?? [];
      const sameCategory = existing && (existing.category?.name ?? "") === row.categoryName;
      const categoryId = sameCategory ? existing.categoryId : categoryMatches.length === 1 ? categoryMatches[0].id : null;
      if (!sameCategory && !categoryId) problem("C", `القسم "${row.categoryName}" غير معروف أو مكرر.`, "انسخ اسم قسم نشط ومميز من الداشبورد.");
      const key = nameKey(categoryId, row.name);
      if (!existing && (newNames.has(key) || existingNames.has(key)))
        problem("B", "الصنف موجود أو مكرر. للتعديل استخدم الملف المصدّر بهوية الصنف.", "أزل التكرار أو عدّل صف الصنف في التصدير.");
      if (!existing) newNames.add(key);

      const ingredients = planSelections(row, context.ingredients, false, existing?.ingredients, existing?.nutrition, issues);
      const details = planSelections(row, context.mealDetails, true, existing?.ingredients, existing?.nutrition, issues);
      const mood = parseMoodSelection(row.moodText, context.moodOptions);
      const savedMood = this.parseStoredMoodKeys(existing?.moodKey ?? null);
      const sameMood = existing && row.moodText === savedMood.join(", ");
      if (!sameMood) mood.errors.filter(message => !issues.some(issue => issue.message === message)).forEach(message => problem("H", message, "اختر من خيارات المزاج في هذا المطعم."));
      if (existing) {
        if (ingredients) changes.ingredients = ingredients;
        if (details) {
          const root = existing.nutrition;
          const nutrition = root && typeof root === "object" && !Array.isArray(root) ? { ...root } : {};
          if (nutrition.details === undefined) delete nutrition.items;
          changes.nutrition = { ...nutrition, details } as Prisma.InputJsonObject;
        }
        if (!sameCategory) {
          changes.categoryId = categoryId;
          changes.sortOrder = context.nextSortOrder + row.rowNumber;
        }
        if (row.name !== existing.name) changes.name = row.name;
        if (row.description !== (existing.description ?? "")) changes.description = row.description || null;
        if (row.isNew !== existing.isNew) changes.isNew = row.isNew;
        if (row.isPopular !== existing.isPopular) changes.isPopular = row.isPopular;
        if (!sameMood) changes.moodKey = mood.keys.length > 1 ? JSON.stringify(mood.keys) : mood.keys[0] ?? null;
        if (row.basePriceRaw ? row.basePrice !== null && !existing.basePrice?.equals(row.basePriceRaw.replace(",", ".")) : existing.basePrice !== null) {
          if (existing.configurationTree || existing.configurationVersion) problem("D", "عدّل سعر الصنف المكوّن من محرر الصنف.", "أعد السعر المصدّر قبل الاستيراد.");
          else if (!row.basePriceRaw) problem("D", "السعر مطلوب.", "أدخل سعرًا غير سالب.");
          else changes.basePrice = row.basePriceRaw.replace(",", ".");
        }
        if (row.revision !== revisionOf(existing) && Object.keys(changes).length)
          problem("L", "تغيّر الصنف منذ التصدير. صدّر ملفاً حديثاً قبل التعديل.", "صدّر نسخة حديثة وأعد التعديل.");
      }
      const ingredientNames = [...row.ingredientNames];
      const mealDetailNames = [...row.mealDetailNames];
      for (const selection of row.selections) {
        const isIngredient = selection.kind === "INGREDIENT";
        const catalog = isIngredient ? context.ingredients : context.mealDetails;
        const label = catalog.get(selection.id)?.snapshot.adminName ?? selection.id;
        (isIngredient ? ingredientNames : mealDetailNames).push([label, selection.value].filter(Boolean).join(" · "));
      }
      const errors = issues.map(issue => issue.message);
      return { ...row, issues, ingredientNames, mealDetailNames, moodKeys: sameMood ? savedMood : mood.keys, errors, categoryId, ingredients, details,
        existingId: existing?.id, expectedVersion: existing && { editVersion: existing.editVersion, updatedAt: existing.updatedAt },
        changes, isValid: errors.length === 0 };
    });
    globalErrors.push(...this.limitErrors(context, rows.filter(row => !row.existingId && row.isValid).length));
    return { rows, globalErrors, workbookIssues };
  }

  private limitErrors(context: ImportContext, validRows: number) {
    if (validRows > 0 && context.productLimit !== null && context.currentProductCount + validRows > context.productLimit) {
      return [
        `عدد المنتجات يتجاوز حد الاشتراك MAX_PRODUCTS. الحالي ${context.currentProductCount}، الصالح للاستيراد ${validRows}، الحد ${context.productLimit}.`
      ];
    }

    return [];
  }

  private async uploadRowImages(images: ProductImportParsedImage[], productName: string, tracked: StoredUpload[]) {
    const uploads: StoredUpload[] = [];
    for (const [index, image] of images.entries()) {
      const upload = await this.storage.storeBuffer({
        buffer: image.buffer,
        originalFilename: `${productName || "product"}-${image.rowNumber}-${index + 1}.${image.extension}`,
        mimeType: image.mimeType,
        type: "IMAGE"
      });
      uploads.push(upload);
      tracked.push(upload);
    }

    return uploads;
  }

  private async createMediaAssets(
    tx: Prisma.TransactionClient,
    restaurantId: string,
    userId: string | undefined,
    row: ValidatedImportRow,
    uploads: StoredUpload[]
  ) {
    const mediaAssets: Array<{ id: string; url: string }> = [];
    for (const upload of uploads) {
      const media = await tx.mediaAsset.create({
        data: {
          restaurantId,
          createdById: userId,
          filename: upload.filename,
          originalFilename: upload.originalFilename,
          mimeType: upload.mimeType,
          url: upload.url,
          originalUrl: upload.url,
          type: "IMAGE",
          size: upload.size,
          altText: row.name,
          provider: upload.provider,
          blurDataUrl: `${upload.url}.blur.jpg`,
          metadata: {
            responsive: true,
            progressive: true,
            source: "excel-import-v1",
            ...(upload.metadata ?? {})
          }
        }
      });
      mediaAssets.push({ id: media.id, url: media.url });
    }

    return mediaAssets;
  }

  private serializePreviewRow(row: ValidatedImportRow) {
    return {
      cells: row.cells,
      rowNumber: row.rowNumber,
      name: row.name,
      category: row.categoryName,
      basePrice: row.basePrice,
      isPopular: row.isPopular,
      isNew: row.isNew,
      moodKeys: row.moodKeys,
      action: row.existingId ? "UPDATE" : "CREATE",
      ingredients: row.ingredientNames,
      mealDetails: row.mealDetailNames,
      imagesCount: row.images.length,
      isValid: row.isValid,
      errors: row.errors
    };
  }

  private async parseWorkbookOrThrow(buffer: Buffer, fallbackMoodOptions: ProductImportMoodOption[] = []) {
    try {
      return await parseProductImportWorkbook(buffer, fallbackMoodOptions);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : "ملف Excel غير صالح");
    }
  }

  private assertExcelFile(file: Express.Multer.File) {
    if (!file?.buffer?.length) {
      throw new BadRequestException("Excel file is required");
    }

    if (file.size > PRODUCT_IMPORT_LIMITS.maxFileBytes) {
      throw new BadRequestException(`حجم ملف Excel أكبر من الحد المسموح (${Math.round(PRODUCT_IMPORT_LIMITS.maxFileBytes / 1024 / 1024)}MB).`);
    }

    const name = file.originalname.toLocaleLowerCase();
    if (!name.endsWith(".xlsx")) {
      throw new BadRequestException("الملف يجب أن يكون بصيغة .xlsx");
    }
  }

  private groupByNormalizedName(items: Array<{ id: string; name: string }>) {
    const map = new Map<string, Array<{ id: string; name: string }>>();
    for (const item of items) {
      const key = this.normalize(item.name);
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }

  private async loadMoodOptions(restaurantId: string, db: Prisma.TransactionClient) {
    const sections = await db.menuSection.findMany({
      where: {
        isActive: true,
        page: { menu: { restaurantId } }
      },
      select: { type: true, settings: true, sortOrder: true },
      orderBy: { sortOrder: "asc" }
    });

    const section = sections.find((item) => item.type === "MOOD_STRIP" && this.extractMoodItems(item.settings).length)
      ?? sections.find((item) => this.extractMoodItems(item.settings).length);

    return this.extractMoodItems(section?.settings)
      .map((item) => {
        const label = this.moodItemText(item.label) || this.moodItemText(item.name) || this.moodItemText(item.title) || this.moodItemText(item.text);
        const key = this.moodItemText(item.key) || this.moodItemText(item.id) || this.moodItemText(item.value) || label;
        return label ? { key, label } : null;
      })
      .filter((item): item is { key: string; label: string } => Boolean(item));
  }

  private extractMoodItems(settings: Prisma.JsonValue | undefined) {
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return [];
    const record = settings as { moodItems?: unknown; items?: unknown };
    const items = Array.isArray(record.moodItems) ? record.moodItems : Array.isArray(record.items) ? record.items : [];
    return items.filter((item): item is Record<string, Prisma.JsonValue> => Boolean(item && typeof item === "object" && !Array.isArray(item)));
  }

  private moodItemText(value: Prisma.JsonValue | undefined) {
    return typeof value === "string" ? value.trim() : "";
  }

  private parseStoredMoodKeys(value: string | null) {
    if (!value?.trim()) return [];

    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) {
        return this.uniqueStrings(parsed.filter((item): item is string => typeof item === "string"));
      }
      if (typeof parsed === "string") {
        return this.uniqueStrings([parsed]);
      }
    } catch {
      return this.uniqueStrings([value]);
    }

    return [];
  }

  private async loadExportImages(restaurantId: string, urls: string[], budget: number) {
    const images: ExportableWorkbookImage[] = [];
    for (const url of urls.slice(0, PRODUCT_IMPORT_LIMITS.maxImagesPerProduct)) {
      const extension = this.workbookImageExtension(url);
      if (!extension) continue;

      if (budget <= 0) break;
      const asset = await this.prisma.mediaAsset.findFirst({
        where: { restaurantId, url, type: { in: ["IMAGE","VR_PANORAMA","PNG_ICON"] } }, select: {filename:true,provider:true}
      });
      if (!asset) continue;
      const buffer = await this.readImageBuffer(url, asset, Math.min(budget, PRODUCT_IMPORT_LIMITS.maxImageBytes)).catch(() => null);
      if (buffer?.length) {
        budget -= buffer.length;
        images.push({ buffer, extension });
      }
    }

    return images;
  }

  private workbookImageExtension(url: string): ExportableWorkbookImage["extension"] | null {
    const extension = extname(this.urlPathname(url)).toLocaleLowerCase();
    if (extension === ".png") return "png";
    if (extension === ".jpg" || extension === ".jpeg") return "jpeg";
    return null;
  }

  private async readImageBuffer(raw: string, asset: {provider: string; filename: string | null}, limit: number) {
    if (asset.provider === "LOCAL") {
      const name = asset.filename;
      if (!name || !/^[a-z0-9_-]+\.(?:png|jpe?g)$/i.test(name) || this.urlPathname(raw) !== "/uploads/" + name) return null;
      const file = await open(resolve(getUploadsDirectory(), name), "r");
      try {
        const size = (await file.stat()).size;
        if (!size || size > limit) return null;
        const bytes = Buffer.alloc(size);
        const {bytesRead} = await file.read(bytes, 0, size, 0);
        return bytesRead === size ? bytes : null;
      } finally { await file.close(); }
    }
    if (asset.provider !== "CLOUDINARY") return null;
    const url = new URL(raw);
    const account = process.env.CLOUDINARY_CLOUD_NAME;
    if (!account || url.origin !== "https://res.cloudinary.com" || url.username || url.password ||
        !url.pathname.startsWith("/" + account + "/image/upload/")) return null;
    const response = await fetch(url, {redirect:"error", signal:AbortSignal.timeout(5000)});
    if (!response.ok || !response.body || !/^image\/(?:png|jpeg)$/i.test(response.headers.get("content-type") ?? "")) {
      await response.body?.cancel();
      return null;
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) return Buffer.concat(chunks,size);
        size += part.value.length;
        if (size > limit) return null;
        chunks.push(part.value);
      }
    } finally { await reader.cancel(); }
  }

  private urlPathname(url: string) {
    if (url.startsWith("/")) return url;

    try {
      return new URL(url).pathname;
    } catch {
      return url;
    }
  }

  private uniqueStrings(values: string[]) {
    const seen = new Set<string>();
    return values
      .map((value) => value.trim())
      .filter((value) => {
        const key = value.toLocaleLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  private normalize(value: string) {
    return value.trim().toLocaleLowerCase();
  }
}
