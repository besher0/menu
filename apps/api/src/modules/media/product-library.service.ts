import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { UpsertIngredientLibraryItemDto } from "./dto/upsert-ingredient-library-item.dto";
import { UpsertMealDetailLibraryItemDto } from "./dto/upsert-meal-detail-library-item.dto";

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

  async listIngredients(options: { includeInactive?: boolean } = {}) {
    try {
      const data = await this.prisma.ingredientLibraryItem.findMany({
        where: options.includeInactive ? undefined : { isActive: true },
        orderBy: [{ isActive: "desc" }, { adminName: "asc" }]
      });
      return { data };
    } catch (error) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  async createIngredient(dto: UpsertIngredientLibraryItemDto) {
    const adminName = this.adminName(dto.adminName);
    const displayName = this.requiredName(dto.displayName ?? dto.adminName, "Display name is required");

    await this.validateImage(dto.imageUrl);
    try {
      return await this.prisma.ingredientLibraryItem.create({
        data: {
          adminName,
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

  async updateIngredient(id: string, dto: UpsertIngredientLibraryItemDto) {
    try {
      const current = await this.findIngredient(id);
      const version = this.updateVersion(current.updatedAt, dto.expectedUpdatedAt);
      const adminName = dto.adminName !== undefined && dto.adminName !== current.adminName ? this.adminName(dto.adminName) : undefined;
      const displayName = dto.displayName !== undefined ? this.requiredName(dto.displayName, "Display name is required") : undefined;

      if (dto.imageUrl !== undefined && dto.imageUrl !== current.imageUrl) await this.validateImage(dto.imageUrl);
      return await this.prisma.ingredientLibraryItem.update({
        where: { id, updatedAt: current.updatedAt },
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

  async deleteIngredient(id: string) {
    try {
      await this.findIngredient(id);
      await this.prisma.ingredientLibraryItem.update({
        where: { id },
        data: { isActive: false }
      });
      return { deleted: true };
    } catch (error) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  async listMealDetails(options: { includeInactive?: boolean } = {}) {
    try {
      const data = await this.prisma.mealDetailLibraryItem.findMany({
        where: options.includeInactive ? undefined : { isActive: true },
        orderBy: [{ isActive: "desc" }, { adminName: "asc" }]
      });
      return { data };
    } catch (error) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  async createMealDetail(dto: UpsertMealDetailLibraryItemDto) {
    const adminName = this.adminName(dto.adminName);
    const displayName = this.requiredName(dto.displayName ?? dto.adminName, "Display name is required");

    await this.validateImage(dto.iconUrl);
    if (this.cleanOptional(dto.value)) throw new BadRequestException("تُحدّد قيمة التفصيل لكل صنف.");
    try {
      return await this.prisma.mealDetailLibraryItem.create({
        data: {
          adminName,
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

  async updateMealDetail(id: string, dto: UpsertMealDetailLibraryItemDto) {
    try {
      const current = await this.findMealDetail(id);
      const version = this.updateVersion(current.updatedAt, dto.expectedUpdatedAt);
      if (dto.valueType !== undefined && dto.valueType !== current.valueType)
        throw new BadRequestException("نوع التفصيل ثابت بعد الإنشاء. أنشئ تعريفاً جديداً لتغيير النوع.");
      if (dto.value !== undefined && this.cleanOptional(dto.value) !== current.value)
        throw new BadRequestException("تُحدّد قيمة التفصيل لكل صنف.");
      const adminName = dto.adminName !== undefined && dto.adminName !== current.adminName ? this.adminName(dto.adminName) : undefined;
      const displayName = dto.displayName !== undefined ? this.requiredName(dto.displayName, "Display name is required") : undefined;

      if (dto.iconUrl !== undefined && dto.iconUrl !== current.iconUrl) await this.validateImage(dto.iconUrl);
      return await this.prisma.mealDetailLibraryItem.update({
        where: { id, updatedAt: current.updatedAt },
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

  async deleteMealDetail(id: string) {
    try {
      await this.findMealDetail(id);
      await this.prisma.mealDetailLibraryItem.update({
        where: { id },
        data: { isActive: false }
      });
      return { deleted: true };
    } catch (error) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  async resolveIngredientSnapshots(adminNames: string[]) {
    const uniqueNames = this.uniqueNames(adminNames);
    if (!uniqueNames.length) return { snapshots: [] as IngredientSnapshot[], unknown: [] as string[] };

    const items = await this.prisma.ingredientLibraryItem.findMany({
      where: {
        isActive: true,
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

  async resolveMealDetailSnapshots(adminNames: string[]) {
    const uniqueNames = this.uniqueNames(adminNames);
    if (!uniqueNames.length) return { snapshots: [] as MealDetailSnapshot[], unknown: [] as string[] };

    const items = await this.prisma.mealDetailLibraryItem.findMany({
      where: {
        isActive: true,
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
    return {
      libraryId: item.id,
      adminName: item.adminName,
      displayName: item.displayName,
      name: item.displayName,
      imageUrl: item.imageUrl ?? ""
    };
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
    return {
      libraryId: item.id,
      adminName: item.adminName,
      displayName: item.displayName,
      label: item.displayName,
      // A definition cannot supply a product-specific value, including historical defaults.
      value: "",
      ...(item.valueType === "PRESENCE" || item.valueType === "VALUE" ? { valueType: item.valueType } : {}),
      icon: item.icon || "utensils",
      iconUrl: item.iconUrl ?? ""
    };
  }

  private async findIngredient(id: string) {
    const item = await this.prisma.ingredientLibraryItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException("Ingredient library item not found");
    return item;
  }

  private async findMealDetail(id: string) {
    const item = await this.prisma.mealDetailLibraryItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException("Meal detail library item not found");
    return item;
  }

  private adminName(value?: string) {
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

  private async validateImage(raw?: string | null) {
    const url = raw?.trim();
    if (!url) return;
    if (/^\/assets\/(?:public|brand)\/(?:[\w-]+\/)*[\w-]+\.(png|jpe?g|webp|gif)$/i.test(url)) return;
    if (!/^\/uploads\/[\w.-]+$/.test(url) && !/^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?\/uploads\/[\w.-]+$/i.test(url) && !/^https:\/\//i.test(url))
      throw new BadRequestException("رابط الصورة غير صالح.");
    const asset = await this.prisma.mediaAsset.findFirst({ where: { url, type: { in: ["IMAGE", "PNG_ICON"] },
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
