import { ConflictException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { ProductsService } from "./products.service";

function createService(prisma: Record<string, any>) {
  prisma.restaurant ??= { findUnique: vi.fn().mockResolvedValue({ currency: "EGP" }) };
  return new ProductsService(
    prisma as any,
    { getFeatureLimit: vi.fn().mockResolvedValue(null) } as any,
    {} as any,
    { get: vi.fn() } as any
  );
}

describe("ProductsService product-configuration compatibility", () => {
  it("reserves Excel slugs using only the transaction snapshot, including name collisions", async () => {
    const tx = { product: { create: vi.fn(async ({ data }) => data), findFirst: vi.fn() },
      restaurant: { findUnique: vi.fn() } };
    const products = createService(tx);
    const batch = { restaurant: { id: "local", currency: "SYP" }, occupiedSlugs: new Set(["meal", "meal-2"]) };
    const insert = (name: string, restaurant = "local", basePrice = "25") =>
      products.createImportedProduct(tx as never, restaurant, { name, basePrice, currency: "SYP",
        categoryId: "c", isPopular: false, isNew: false, moodKeys: [], ingredients: [],
        nutrition: {}, images: [], sortOrder: 1 }, batch);
    expect((await insert("Meal")).slug).toBe("meal-3");
    expect((await insert("Meal!")).slug).toBe("meal-4");
    await expect(insert("Foreign", "other")).rejects.toMatchObject({ status: 404 });
    await expect(insert("Invalid", "local", "5.5")).rejects.toMatchObject({ status: 400 });
    expect(tx.product.create).toHaveBeenCalledTimes(2);
    expect(tx.product.findFirst).not.toHaveBeenCalled();
    expect(tx.restaurant.findUnique).not.toHaveBeenCalled();
  });

  it("rejects fractional SYP quick prices without mutating a legacy product", async () => {
    const prisma = { restaurant: { findUnique: vi.fn().mockResolvedValue({ currency: "SYP" }) },
      product: { findFirst: vi.fn().mockResolvedValue({ id: "legacy", configurationTree: null, configurationVersion: 0 }),
        update: vi.fn() } };
    await expect(createService(prisma).updatePrice("restaurant-1", "legacy", 12500.5, 0)).rejects.toMatchObject({
      response: expect.objectContaining({ error: "SYP_FRACTIONAL_PRICE" })
    });
    expect(prisma.product.update).not.toHaveBeenCalled();
  });
  it("blocks soft deletion when another configuration depends on the product", async () => {
    const prisma = {
      product: {
        findFirst: vi.fn().mockResolvedValue({ id: "source" }),
        update: vi.fn()
      },
      productConfigurationDependency: {
        findMany: vi.fn().mockResolvedValue([{
          productId: "owner",
          optionId: "combo-slot",
          path: "$configuration.groups[0].options[0]",
          owner: { name: "Combo" }
        }])
      },
      $transaction: vi.fn(async (callback: (transaction: unknown) => unknown) => callback(prisma))
    };

    await expect(createService(prisma).delete("restaurant-1", "source")).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it("blocks quick price changes while keeping operational availability independent", async () => {
    const product = {
      id: "configured",
      basePrice: null,
      configurationTree: { schemaVersion: 1 },
      configurationVersion: 1,
      isAvailable: false, editVersion: 3
    };
    const prisma = {
      product: {
        findFirst: vi.fn().mockResolvedValue(product),
        update: vi.fn().mockResolvedValue({ ...product, isAvailable: true })
      }
    };
    const service = createService(prisma);

    await expect(service.updatePrice("restaurant-1", "configured", 0, 0)).rejects.toBeInstanceOf(ConflictException);
    await service.toggleAvailability("restaurant-1", "configured");
    expect(prisma.product.update).toHaveBeenCalledWith({
      where: { id: "configured", restaurantId:"restaurant-1", deletedAt:null, editVersion:3, isAvailable:false, unavailableUntil:null },
      data: { isAvailable: true, unavailableUntil:null }
    });
  });

  it("keeps legacy quick pricing and preserves null instead of coercing it to zero", async () => {
    const prisma = {
      product: {
        findFirst: vi.fn()
          .mockResolvedValueOnce({ id: "legacy", configurationTree: null, configurationVersion: 0 })
          .mockResolvedValueOnce({ id: "legacy", name: "Legacy", slug: "legacy", basePrice: new Prisma.Decimal("9.5"),
            configurationTree: null, configurationVersion: 0, editVersion: 1, images: [], options: [] })
          .mockResolvedValueOnce({
            id: "network",
            slug: "network",
            name: "Network",
            basePrice: null,
            configurationTree: { schemaVersion: 1 },
            configurationVersion: 1,
            images: [],
            options: []
          }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({
          id: "legacy",
          slug: "legacy",
          name: "Legacy",
          basePrice: new Prisma.Decimal("9.500000"),
          configurationTree: null,
          configurationVersion: 0,
          images: [],
          options: []
        })
      }
    };
    const service = createService(prisma);

    await expect(service.updatePrice("restaurant-1", "legacy", 9.5, 0)).resolves.toMatchObject({
      basePrice: 9.5,
      configurationMode: "LEGACY"
    });
    await expect(service.findOne("restaurant-1", "network")).resolves.toMatchObject({
      basePrice: null,
      configurationMode: "NETWORK",
      configurationVersion: 1
    });
  });

  it("requires an expected version before any generic metadata or network-price write", async () => {
    const configured = {
      id: "configured",
      restaurantId: "restaurant-1",
      slug: "configured",
      name: "Configured",
      currency: "EGP",
      basePrice: new Prisma.Decimal("10.000000"),
      configurationTree: { schemaVersion: 1 },
      configurationVersion: 1,
      images: [],
      options: []
    };
    const prisma = {
      product: {
        findFirst: vi.fn().mockResolvedValue(configured),
        update: vi.fn()
      }
    };

    await expect(createService(prisma).update("restaurant-1", "configured", {
      name: "Configured",
      basePrice: 11
    })).rejects.toMatchObject({ status: 400 });
    expect(prisma.product.update).not.toHaveBeenCalled();
  });
});
