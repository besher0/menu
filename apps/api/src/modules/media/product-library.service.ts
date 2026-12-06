import { LibraryIconKind } from "@prisma/client";
import { LibraryIconDto } from "./dto/library-icon.dto";
import { inspectOrDeleteIcon } from "./library-icon-deletion";
import { ingredientFields, detailFields } from "../products/linked-library-definition";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { UpsertIngredientLibraryItemDto } from "./dto/upsert-ingredient-library-item.dto";
import { UpsertMealDetailLibraryItemDto } from "./dto/upsert-meal-detail-library-item.dto";
import { permanentLibraryDelete } from "./library-permanent-delete";
import { isLibraryIconImageTransform, isLibraryIconTransform, type LibraryIconTransform } from "@menu/shared";

function iconTransformJson({scale, offsetX, offsetY}: LibraryIconTransform): Prisma.InputJsonObject {
  return {scale, offsetX, offsetY};
}

const libraryNames = new Intl.Collator(["ar", "en"], { sensitivity: "accent", numeric: true });

function compareLibraryIds(a: {id: string}, b: {id: string}) {
  return a.id === b.id ? 0 : a.id < b.id ? -1 : 1;
}

export type IngredientSnapshot = {
  libraryId: string;
  adminName: string;
  displayName: string;
  name: string;
  imageUrl: string;
};

export type MealDetailSnapshot = {
  libraryId: string;
  adminName: string;
  displayName: string;
  label: string;
  value: string;
  valueType?: "VALUE" | "PRESENCE";
  icon: string;
  iconUrl: string;
};

@Injectable()
export class ProductLibraryService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  normalizeAdminName(value: string) {
    return value.trim().toLocaleLowerCase();
  }

  listMarkets() { return this.prisma.market.findMany({orderBy:{code:"asc"}}); }

  async createMarket(code: unknown, name: unknown) {
    if (typeof code !== "string" || !/^[A-Z0-9][A-Z0-9_-]{0,31}$/.test(code) ||
        typeof name !== "string" || !name.trim() || name.trim().length > 100)
      throw new BadRequestException("رمز السوق أو اسمه غير صالح.");
    try { return await this.prisma.market.create({data:{code,name:name.trim()}}); }
    catch (error) { this.handleUniqueError(error,"رمز السوق مستخدم."); throw error; }
  }

  async assignMarket(restaurantId: string, marketId: unknown, expected: unknown) {
    if ((marketId !== null && (typeof marketId !== "string" || !marketId.trim())) ||
        (expected !== null && typeof expected !== "string")) throw new BadRequestException("تعيين السوق غير صالح.");
    try {
      return await this.prisma.$transaction(async tx => {
        const restaurant = await tx.restaurant.findFirst({where:{id:restaurantId,deletedAt:null},select:{marketId:true}});
        if (!restaurant) throw new NotFoundException("المطعم غير موجود.");
        if (restaurant.marketId !== expected) throw new ConflictException("تغيّر سوق المطعم. حدّث القائمة.");
        if (restaurant.marketId === marketId) return restaurant;
        if (marketId && !await tx.market.findUnique({where:{id:marketId}})) throw new NotFoundException("السوق غير موجود.");
        const linked = await tx.$queryRaw<{present:boolean}[]>`SELECT EXISTS (SELECT 1 FROM "Product" WHERE "restaurantId" = ${restaurantId}
          AND (ingredients @? 'strict $.**.libraryId' OR nutrition @? 'strict $.**.libraryId')) OR EXISTS (SELECT 1 FROM "LibraryIconUsage" WHERE "restaurantId" = ${restaurantId}) AS present`;
        if (linked[0].present) throw new ConflictException("للمطعم ارتباطات مكتبة قائمة. راجعها قبل تغيير السوق.");
        return tx.restaurant.update({where:{id:restaurantId,marketId:restaurant.marketId},data:{marketId},select:{marketId:true}});
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034","P2025"].includes(error.code))
        throw new ConflictException("تغيّر المطعم أثناء تعيين السوق. حدّث القائمة.");
      throw error;
    }
  }

  private iconScope(expected: string) {
    const configured = process.env.ORDERSAWA_LIBRARY_MARKET_ID?.trim();
    if (!configured) throw new ServiceUnavailableException("المكتبة غير مهيأة.");
    if (expected !== configured) throw new ConflictException("سوق المكتبة غير مطابق.");
    return configured;
  }

  private iconKind(kind: string): LibraryIconKind {
    if (kind === "category") return "CATEGORY";
    if (kind === "mood") return "MOOD";
    throw new BadRequestException("نوع الأيقونة غير صالح.");
  }

  async listIcons(marketId: string | null, kind: string, admin = false) {
    const scope = admin ? this.iconScope(marketId ?? "") : marketId;
    if (!scope) return [];
    const icons = await this.prisma.libraryIcon.findMany({where:{marketId:scope,kind:this.iconKind(kind),...(!admin && {isActive:true})},
      select:{id:true,name:true,imageUrl:true,imageTransform:true,isActive:true,updatedAt:true}});
    return icons.sort((a,b) => libraryNames.compare(a.name, b.name) || compareLibraryIds(a,b));
  }

  async saveIcon(expectedMarket: string, type: string, dto: LibraryIconDto, id?: string, uploadedUrl?:string) {
    const marketId = this.iconScope(expectedMarket), kind = this.iconKind(type);
    const name = dto.name === undefined ? undefined : this.requiredName(dto.name,"اسم الأيقونة مطلوب.");
    const normalizedName = name && this.normalizeAdminName(name.normalize("NFKC"));
    const imageUrl = uploadedUrl ?? (dto.imageUrl === undefined ? undefined : this.requiredName(dto.imageUrl,"صورة الأيقونة مطلوبة."));
    let imageTransform: Prisma.InputJsonObject | undefined;
    if (dto.imageTransform !== undefined) {
      if (!isLibraryIconImageTransform(dto.imageTransform, kind === "CATEGORY"))
        throw new BadRequestException("موضع الأيقونة أو مقياسها غير صالح.");
      const transform = dto.imageTransform;
      imageTransform = isLibraryIconTransform(transform)
        ? iconTransformJson(transform)
        : {strip: iconTransformJson(transform.strip), banner: iconTransformJson(transform.banner)};
    }
    try {
      if (!id) {
        if (!name || !normalizedName || !imageUrl) throw new BadRequestException("الاسم والصورة مطلوبان.");
        if (!uploadedUrl) await this.validateImage(imageUrl,marketId);
        return await this.prisma.libraryIcon.create({data:{marketId,kind,name,normalizedName,imageUrl,imageTransform}});
      }
      const item = await this.prisma.libraryIcon.findFirst({where:{id,marketId,kind}});
      if (!item) throw new NotFoundException("الأيقونة غير موجودة.");
      if (imageUrl && !uploadedUrl && imageUrl !== item.imageUrl) await this.validateImage(imageUrl,marketId);
      return await this.prisma.libraryIcon.update({where:{id,marketId,kind,updatedAt:item.updatedAt},
        data:{name,normalizedName,imageUrl,imageTransform,isActive:dto.isActive,updatedAt:this.updateVersion(item.updatedAt,dto.expectedUpdatedAt)}});
    } catch (error) {
      this.handleUniqueError(error,"اسم الأيقونة مستخدم في هذه المكتبة.");
      this.handleDatabaseError(error);
      throw error;
    }
  }

  iconDeletion(market: string, kind: string, id: string, confirmation?: {token:unknown}) {
    return inspectOrDeleteIcon(this.prisma,this.iconScope(market),this.iconKind(kind),id,confirmation);
  }

  private scope(marketId: string) {
    if (typeof marketId !== "string" || !marketId.trim()) throw new BadRequestException("اختر السوق.");
    return marketId;
  }

  async restaurantMarket(restaurantId: string) {
    return (await this.prisma.restaurant.findUniqueOrThrow({where:{id:restaurantId},select:{marketId:true}})).marketId;
  }

  async listIngredients(marketId: string | null, options: { includeInactive?: boolean } = {}) {
    if (!marketId) return {data:[]};
    try {
      const data = await this.prisma.ingredientLibraryItem.findMany({
        where: {marketId, ...(options.includeInactive ? {} : {isActive:true})}
      });
      data.sort((a,b) => libraryNames.compare(a.displayName,b.displayName)
        || libraryNames.compare(a.adminName,b.adminName) || compareLibraryIds(a,b));
      return { data };
    } catch (error) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  async createIngredient(marketId: string, dto: UpsertIngredientLibraryItemDto) {
    const adminName = this.adminName(dto.adminName);
    const displayName = this.requiredName(dto.displayName ?? dto.adminName, "Display name is required");

    await this.validateImage(dto.imageUrl);
    try {
      return await this.prisma.ingredientLibraryItem.create({
        data: {
          marketId:this.scope(marketId), adminName,
          adminNameNormalized: this.normalizeAdminName(adminName),
          displayName,
          imageUrl: this.cleanOptional(dto.imageUrl),
          isActive: dto.isActive ?? true
        }
      });
    } catch (error) {
      this.handleDatabaseError(error);
      this.handleUniqueError(error, "الاسم الإداري مستخدم لمكوّن آخر.");
      throw error;
    }
  }

  async updateIngredient(marketId: string, id: string, dto: UpsertIngredientLibraryItemDto) {
    try {
      const current = await this.findIngredient(marketId, id);
      const version = this.updateVersion(current.updatedAt, dto.expectedUpdatedAt);
      const adminName = dto.adminName !== undefined && dto.adminName !== current.adminName ? this.adminName(dto.adminName) : undefined;
      const displayName = dto.displayName !== undefined ? this.requiredName(dto.displayName, "Display name is required") : undefined;

      if (dto.imageUrl !== undefined && dto.imageUrl !== current.imageUrl) await this.validateImage(dto.imageUrl);
      return await this.prisma.ingredientLibraryItem.update({
        where: { id, marketId:this.scope(marketId), updatedAt: current.updatedAt },
        data: {
          updatedAt: version,
          ...(adminName ? { adminName, adminNameNormalized: this.normalizeAdminName(adminName) } : {}),
          ...(displayName ? { displayName } : {}),
          ...(dto.imageUrl !== undefined ? { imageUrl: this.cleanOptional(dto.imageUrl) } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {})
        }
      });
    } catch (error) {
      this.handleDatabaseError(error);
      this.handleUniqueError(error, "الاسم الإداري مستخدم لمكوّن آخر.");
      throw error;
    }
  }

  async deleteIngredient(marketId: string, id: string) {
    try {
      await this.findIngredient(marketId, id);
      await this.prisma.ingredientLibraryItem.update({
        where: { id, marketId:this.scope(marketId) },
        data: { isActive: false }
      });
      return { deleted: true };
    } catch (error) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  async listMealDetails(marketId: string | null, options: { includeInactive?: boolean } = {}) {
    if (!marketId) return {data:[]};
    try {
      const data = await this.prisma.mealDetailLibraryItem.findMany({
        where: {marketId, ...(options.includeInactive ? {} : {isActive:true})}
      });
      data.sort((a,b) => libraryNames.compare(a.displayName,b.displayName) || compareLibraryIds(a,b));
      return { data: options.includeInactive ? data : data.map(item => ({...item,value:null})) };
    } catch (error) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  async createMealDetail(marketId: string, dto: UpsertMealDetailLibraryItemDto) {
    const adminName = this.adminName(dto.adminName);
    const displayName = this.requiredName(dto.displayName ?? dto.adminName, "Display name is required");

    await this.validateImage(dto.iconUrl);
    if (this.cleanOptional(dto.value)) throw new BadRequestException("تُحدّد قيمة التفصيل لكل صنف.");
    try {
      return await this.prisma.mealDetailLibraryItem.create({
        data: {
          marketId:this.scope(marketId), adminName,
          adminNameNormalized: this.normalizeAdminName(adminName),
          displayName,
          value: null,
          valueType: dto.valueType ?? "VALUE",
          icon: this.cleanOptional(dto.icon) ?? "utensils",
          iconUrl: this.cleanOptional(dto.iconUrl),
          isActive: dto.isActive ?? true
        }
      });
    } catch (error) {
      this.handleDatabaseError(error);
      this.handleUniqueError(error, "اسم التفصيل مستخدم بالفعل.");
      throw error;
    }
  }

  async updateMealDetail(marketId: string, id: string, dto: UpsertMealDetailLibraryItemDto) {
    try {
      const current = await this.findMealDetail(marketId, id);
      const version = this.updateVersion(current.updatedAt, dto.expectedUpdatedAt);
      if (dto.valueType !== undefined && dto.valueType !== current.valueType)
        throw new BadRequestException("نوع التفصيل ثابت بعد الإنشاء. أنشئ تعريفاً جديداً لتغيير النوع.");
      if (dto.value !== undefined && this.cleanOptional(dto.value) !== current.value)
        throw new BadRequestException("تُحدّد قيمة التفصيل لكل صنف.");
      const adminName = dto.adminName !== undefined && dto.adminName !== current.adminName ? this.adminName(dto.adminName) : undefined;
      const displayName = dto.displayName !== undefined ? this.requiredName(dto.displayName, "Display name is required") : undefined;

      if (dto.iconUrl !== undefined && dto.iconUrl !== current.iconUrl) await this.validateImage(dto.iconUrl);
      return await this.prisma.mealDetailLibraryItem.update({
        where: { id, marketId:this.scope(marketId), updatedAt: current.updatedAt },
        data: {
          updatedAt: version,
          ...(adminName ? { adminName, adminNameNormalized: this.normalizeAdminName(adminName) } : {}),
          ...(displayName ? { displayName } : {}),
          ...(dto.icon !== undefined ? { icon: this.cleanOptional(dto.icon) ?? "utensils" } : {}),
          ...(dto.iconUrl !== undefined ? { iconUrl: this.cleanOptional(dto.iconUrl) } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {})
        }
      });
    } catch (error) {
      this.handleDatabaseError(error);
      this.handleUniqueError(error, "اسم التفصيل مستخدم بالفعل.");
      throw error;
    }
  }

  async deleteMealDetail(marketId: string, id: string) {
    try {
      await this.findMealDetail(marketId, id);
      await this.prisma.mealDetailLibraryItem.update({
        where: { id, marketId:this.scope(marketId) },
        data: { isActive: false }
      });
      return { deleted: true };
    } catch (error) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  previewPermanentDeletion(marketId: string, kind: "ingredient" | "detail", id: string) {
    return permanentLibraryDelete(this.prisma, marketId, kind, id);
  }

  permanentlyDelete(marketId: string, kind: "ingredient" | "detail", id: string, token: unknown) {
    return permanentLibraryDelete(this.prisma, marketId, kind, id, { token });
  }

  async resolveIngredientSnapshots(marketId: string, adminNames: string[]) {
    const uniqueNames = this.uniqueNames(adminNames);
    if (!uniqueNames.length) return { snapshots: [] as IngredientSnapshot[], unknown: [] as string[] };

    const items = await this.prisma.ingredientLibraryItem.findMany({
      where: {
        marketId:this.scope(marketId), isActive: true,
        adminNameNormalized: { in: uniqueNames.map((name) => this.normalizeAdminName(name)) }
      }
    });
    const byName = new Map(items.map((item) => [item.adminNameNormalized, item]));
    const snapshots: IngredientSnapshot[] = [];
    const unknown: string[] = [];

    for (const name of uniqueNames) {
      const item = byName.get(this.normalizeAdminName(name));
      if (!item) {
        unknown.push(name);
      } else {
        snapshots.push(this.ingredientSnapshot(item));
      }
    }

    return { snapshots, unknown };
  }

  async resolveMealDetailSnapshots(marketId: string, adminNames: string[]) {
    const uniqueNames = this.uniqueNames(adminNames);
    if (!uniqueNames.length) return { snapshots: [] as MealDetailSnapshot[], unknown: [] as string[] };

    const items = await this.prisma.mealDetailLibraryItem.findMany({
      where: {
        marketId:this.scope(marketId), isActive: true,
        adminNameNormalized: { in: uniqueNames.map((name) => this.normalizeAdminName(name)) }
      }
    });
    const byName = new Map(items.map((item) => [item.adminNameNormalized, item]));
    const snapshots: MealDetailSnapshot[] = [];
    const unknown: string[] = [];

    for (const name of uniqueNames) {
      const item = byName.get(this.normalizeAdminName(name));
      if (!item) {
        unknown.push(name);
      } else {
        snapshots.push(this.mealDetailSnapshot(item));
      }
    }

    return { snapshots, unknown };
  }

  ingredientSnapshot(item: {
    id: string;
    adminName: string;
    displayName: string;
    imageUrl: string | null;
  }): IngredientSnapshot {
    return ingredientFields(item);
  }

  mealDetailSnapshot(item: {
    id: string;
    adminName: string;
    displayName: string;
    value: string | null;
    valueType?: string;
    icon: string;
    iconUrl: string | null;
  }): MealDetailSnapshot {
    const {valueType, ...fields} = detailFields({
      ...item, valueType: item.valueType ?? "", icon: item.icon || "utensils"
    }, "");
    return { ...fields, ...(valueType === "VALUE" || valueType === "PRESENCE" ? {valueType} : {}) };
  }

  private async findIngredient(marketId: string, id: string) {
    const item = await this.prisma.ingredientLibraryItem.findUnique({ where: { id, marketId:this.scope(marketId) } });
    if (!item) throw new NotFoundException("Ingredient library item not found");
    return item;
  }

  private async findMealDetail(marketId: string, id: string) {
    const item = await this.prisma.mealDetailLibraryItem.findUnique({ where: { id, marketId:this.scope(marketId) } });
    if (!item) throw new NotFoundException("Meal detail library item not found");
    return item;
  }

  adminName(value?: string) {
    const name = this.requiredName(value, "الاسم الإداري مطلوب");
    if (![...name].some(char => /\p{Script=Arabic}/u.test(char) && /\p{Letter}/u.test(char)))
      throw new BadRequestException("يجب أن يتضمن الاسم الإداري حرفاً عربياً.");
    return name;
  }

  private updateVersion(current: Date, expected?: string) {
    if (expected !== undefined && current.getTime() !== Date.parse(expected))
      throw new ConflictException("تغيّر التعريف في جلسة أخرى. أعد فتحه قبل الحفظ.");
    return new Date(Math.max(Date.now(), current.getTime() + 1));
  }

  private async validateImage(raw?: string | null, marketId?: string) {
    const url = raw?.trim();
    if (!url) return;
    if (/^\/assets\/(?:public|brand)\/(?:[\w-]+\/)*[\w-]+\.(png|jpe?g|webp|gif)$/i.test(url)) return;
    if (!/^\/uploads\/[\w.-]+$/.test(url) && !/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/uploads\/[\w.-]+$/i.test(url) && !/^https:\/\//i.test(url))
      throw new BadRequestException("رابط الصورة غير صالح.");
    const asset = await this.prisma.mediaAsset.findFirst({ where: { url, ...(marketId && {restaurant:{marketId}}), type: { in: ["IMAGE", "PNG_ICON"] },
      size: { gt: 0 }, mimeType: { in: ["image/png", "image/jpeg", "image/webp", "image/gif"] } }, select: { id: true } });
    if (!asset) throw new BadRequestException("اختر صورة مرفوعة إلى المكتبة.");
  }

  private uniqueNames(names: string[]) {
    const seen = new Set<string>();
    return names
      .map((name) => name.trim())
      .filter((name) => {
        const normalized = this.normalizeAdminName(name);
        if (!normalized || seen.has(normalized)) return false;
        seen.add(normalized);
        return true;
      });
  }

  private requiredName(value: string | undefined | null, message: string) {
    const cleaned = value?.trim() ?? "";
    if (!cleaned) {
      throw new BadRequestException(message);
    }
    return cleaned;
  }

  private cleanOptional(value: string | null | undefined) {
    const cleaned = value?.trim() ?? "";
    return cleaned || null;
  }

  private handleUniqueError(error: unknown, message: string) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new ConflictException(message);
    }
  }

  private handleDatabaseError(error: unknown) {
    const maybeError = error as { code?: string; name?: string; message?: string };
    if (maybeError.code === "P2003") throw new NotFoundException("السوق غير موجود.");
    if (maybeError.code === "P2025") throw new ConflictException("تغيّر التعريف في جلسة أخرى. أعد فتحه قبل الحفظ.");
    if (
      maybeError.code === "P1001" ||
      maybeError.name === "PrismaClientInitializationError" ||
      maybeError.message?.includes("Can't reach database server")
    ) {
      throw new ServiceUnavailableException("تعذر الاتصال بقاعدة البيانات. تحقق من اتصال Neon ثم أعد المحاولة.");
    }
  }

}
