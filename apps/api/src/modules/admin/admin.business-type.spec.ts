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

describe("super admin classification", () => {
  function fixture(businessType: "CAFE" | "FAST_FOOD" | "RESTAURANT" | null = null) {
    const source = { id: "legacy", name: "Synthetic cafe", type: "كافيه", businessType, heroImageUrl: null,
      themeSettings: { settings: { ...defaultThemeForTemplate("default"), colors: { primary: "#abc123" }, dashboardSettings: { showPrices: false, phone: "keep" } } } };
    const db = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: source.id }]),
      restaurant: { findFirst: vi.fn().mockResolvedValue(source), update: vi.fn().mockResolvedValue({ id: source.id, businessType: "CAFE", type: "كافيه" }) },
      restaurantThemeSettings: { upsert: vi.fn().mockResolvedValue({}) },
      menuPage: { findMany: vi.fn().mockResolvedValue([]) },
      menuSection: { create: vi.fn().mockResolvedValue({}) }
    };
    const prisma = { ...db, $transaction: vi.fn((fn: any) => fn(db)) };
    return { source, db, prisma, service: new AdminService(prisma as any) };
  }
  it("does not claim that a legacy tenant is fast food", async () => {
    const service = new AdminService({ restaurant: { findMany: vi.fn().mockResolvedValue([{ id: "old", businessType: null, type: "كافيه" }]) } } as any);
    expect(await service.restaurants()).toMatchObject([{ businessType: null, type: "كافيه" }]);
  });
  it("refuses a copy from an unclassified tenant even if its old template matches", async () => {
    const prisma = { restaurant: { findFirst: vi.fn().mockResolvedValue({ businessType: null, themeSettings: { settings: defaultThemeForTemplate("default") } }) }, $transaction: vi.fn() };
    await expect(new AdminService(prisma as any).createRestaurant({ name: "Test", slug: "test", ownerName: "Owner",
      ownerEmail: "owner@example.test", ownerPassword: "synthetic-password", businessType: "FAST_FOOD", copyFromRestaurantId: "old" })).rejects.toThrow("نفس النوع");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("classifies an existing tenant and preserves custom appearance and dashboard settings", async () => {
    const { db, service } = fixture();
    await expect(service.updateRestaurantBusinessType("legacy", "CAFE")).resolves.toMatchObject({ businessType: "CAFE" });
    expect(db.restaurant.update).toHaveBeenCalledWith({ where: { id: "legacy" }, data: { businessType: "CAFE", type: "كافيه" }, select: { id: true, businessType: true, type: true } });
    expect(db.restaurantThemeSettings.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: { settings: expect.objectContaining({
      colors: { primary: "#abc123" }, dashboardSettings: { showPrices: false, phone: "keep" },
      publicUi: expect.objectContaining({ template: "cafe" }) }) } }));
    expect(db.menuSection.create).not.toHaveBeenCalled();
  });
  it("adds a home hero when changing a single-page cafe to a restaurant without home sections", async () => {
    const { db, service } = fixture("CAFE");
    db.menuPage.findMany.mockResolvedValue([{ id: "page", isHome: true, sections: [{ type: "PRODUCT_LIST", isActive: true, sortOrder: 0 }] }]);
    await service.updateRestaurantBusinessType("legacy", "RESTAURANT");
    expect(db.menuSection.create).toHaveBeenCalledWith({ data: { pageId: "page", type: "HERO", sortOrder: -1, settings: { title: "Synthetic cafe" } } });
  });
  it("rejects invalid types before opening a transaction", async () => {
    const { prisma, service } = fixture();
    await expect(service.updateRestaurantBusinessType("legacy", "INVALID")).rejects.toThrow("اختر نوع منشأة");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("does not rewrite an already selected type or the custom theme", async () => {
    const { db, service } = fixture("CAFE");
    await service.updateRestaurantBusinessType("legacy", "CAFE");
    expect(db.restaurant.update).not.toHaveBeenCalled();
    expect(db.restaurantThemeSettings.upsert).not.toHaveBeenCalled();
  });
});
