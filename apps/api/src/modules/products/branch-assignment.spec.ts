import { BadRequestException } from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { ProductsService } from "./products.service";

function setup(count: number) {
  const prisma = {
    restaurant: {
      findUnique: vi.fn().mockResolvedValue({ currency: "SYP" })
    },
    product: { count: vi.fn().mockResolvedValue(0), findFirst: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({ id: "p", slug: "tea", name: "Tea", basePrice: 10, allBranches: true }) },
    branch: { count: vi.fn().mockResolvedValue(count) }
  };
  const service = new ProductsService(prisma as never, { getFeatureLimit: vi.fn().mockResolvedValue(null) } as never, {} as never, {} as never);
  return { service, prisma };
}

describe("product branch assignment", () => {
  it("rejects foreign or deleted branches", async () => {
    const { service, prisma } = setup(0);
    await expect(service.create("restaurant-a", { name: "Tea", basePrice: 10, allBranches: false, branchIds: ["foreign"] })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.branch.count).toHaveBeenCalledWith({ where: { restaurantId: "restaurant-a", deletedAt: null, id: { in: ["foreign"] } } });
    expect(prisma.product.create).not.toHaveBeenCalled();
  });
  it("rejects an empty restricted assignment", async () => {
    const { service, prisma } = setup(0);
    await expect(service.create("restaurant-a", { name: "Tea", basePrice: 10, allBranches: false, branchIds: [] })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.create).not.toHaveBeenCalled();
  });
});
