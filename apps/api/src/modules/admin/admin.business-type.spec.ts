import { describe, expect, it, vi } from "vitest";
import { AdminService } from "./admin.service";
import { BUSINESS_TYPES, templateForBusinessType, defaultThemeForTemplate } from "@menu/shared";

describe("restaurant type design isolation", () => {
  const request = { name: "Synthetic", slug: "synthetic", ownerName: "Owner", ownerEmail: "owner@example.test", ownerPassword: "synthetic-password" };
  it.each(BUSINESS_TYPES)("rejects an incompatible template for %s", async businessType => {
    const prisma = { $transaction: vi.fn() };
    const service = new AdminService(prisma as any);
    const templateKey = businessType === "FAST_FOOD" ? "vertigo" : "default";
    await expect(service.createRestaurant({ ...request, businessType, templateKey })).rejects.toThrow("القالب لا يتوافق");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it.each(BUSINESS_TYPES)("rejects a source of a different type for %s before writing", async businessType => {
    const other = businessType === "CAFE" ? "RESTAURANT" : "CAFE";
    const prisma = { restaurant: { findFirst: vi.fn().mockResolvedValue({ businessType: other }) }, $transaction: vi.fn() };
    await expect(new AdminService(prisma as any).createRestaurant({ ...request, businessType, copyFromRestaurantId: "source" })).rejects.toThrow("نفس النوع");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it.each(BUSINESS_TYPES)("preserves appearance and copy sanitization for %s", businessType => {
    const template = templateForBusinessType(businessType);
    const service = new AdminService({} as any) as any;
    const source = { ...defaultThemeForTemplate(template), colors: { primary: "#123456" }, dashboardSettings: { phone: "private", showPrices: false } };
    expect(service.sanitizeCopiedThemeSettings(source, template)).toMatchObject({ colors: { primary: "#123456" }, publicUi: { template }, dashboardSettings: { showPrices: false } });
    expect(service.sanitizeCopiedThemeSettings(source, template).dashboardSettings.phone).toBeUndefined();
    expect(source.dashboardSettings.phone).toBe("private");
  });
  it("creates a cafe without a separate home-page or category landing", () => {
    const service = new AdminService({} as any) as any;
    const sections = service.defaultMenuSections("page", "Cafe", undefined, "cafe");
    expect(sections.map((section: any) => section.type)).toEqual(["CATEGORY_GRID", "PRODUCT_LIST"]);
    expect(sections[0].settings.showLandingCategories).toBe(false);
  });
});
