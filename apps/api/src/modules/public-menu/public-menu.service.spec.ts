import { BadRequestException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { PublicMenuService } from "./public-menu.service";

function createService(analyticsEvent: { create: ReturnType<typeof vi.fn> }) {
  const prisma = {
    restaurant: {
      findFirst: vi.fn().mockResolvedValue({ id: "restaurant-1", slug: "pizza-lab" })
    },
    analyticsEvent
  };

  return {
    service: new PublicMenuService(prisma as never, { listFeatures: vi.fn() } as never, {} as never),
    prisma
  };
}

describe("PublicMenuService analytics", () => {
  it("rejects menu views without a client id", async () => {
    const { service, prisma } = createService({ create: vi.fn() });

    await expect(service.track("pizza-lab", { type: "MENU_VIEWED" }, "browser", "127.0.0.1"))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.analyticsEvent.create).not.toHaveBeenCalled();
  });

  it("turns a duplicate menu view into a successful no-op", async () => {
    const create = vi.fn().mockRejectedValue(new Prisma.PrismaClientKnownRequestError("Unique", {
      code: "P2002",
      clientVersion: "test"
    }));
    const { service } = createService({ create });

    await expect(service.track(
      "pizza-lab",
      { type: "MENU_VIEWED", metadata: { clientId: "12345678-1234-1234-1234-123456789abc" } },
      "browser",
      "127.0.0.1"
    )).resolves.toEqual({ id: null, deduplicated: true });
  });
});

describe("PublicMenuService branch discovery", () => {
  it("loads only active branches and no products for the new QR selector", async () => {
    const { service, prisma } = createService({ create: vi.fn() });
    prisma.restaurant.findFirst.mockResolvedValue({
      slug: "pizza-lab",
      name: "Pizza Lab",
      logoUrl: null,
      branches: [{ id: "branch-1", slug: "hamdaniyeh", name: "الحمدانية" }]
    });

    const result = await service.branchOptions("pizza-lab");

    expect(result.restaurant.branches).toHaveLength(1);
    expect(prisma.restaurant.findFirst).toHaveBeenCalledWith({
      where: { slug: "pizza-lab", isActive: true, deletedAt: null },
      select: {
        slug: true,
        name: true,
        logoUrl: true,
        heroImageUrl: true,
        branches: {
          where: { isActive: true, deletedAt: null },
          orderBy: { createdAt: "asc" },
          select: { id: true, slug: true, name: true, address: true, city: true, imageUrl: true }
        }
      }
    });
  });

  it("does not reveal branch names of inactive restaurants", async () => {
    const { service, prisma } = createService({ create: vi.fn() });
    prisma.restaurant.findFirst.mockResolvedValue(null);

    await expect(service.branchOptions("disabled")).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe("branch-specific product visibility", () => {
  function branchService(branch: unknown = { id: "branch-a" }) {
    const prisma = {
      branch: { findFirst: vi.fn().mockResolvedValue(branch) },
      restaurant: { findFirst: vi.fn().mockResolvedValue({ id: "r", products: [] }) },
      product: { findMany: vi.fn().mockResolvedValue([]) }
    };
    const service = new PublicMenuService(prisma as never, { listFeatures: vi.fn().mockResolvedValue({}), assertFeature: vi.fn() } as never, {} as never);
    return { service, prisma };
  }

  it("queries only shared and assigned products for the chosen branch", async () => {
    const { service, prisma } = branchService();
    await expect(service.products("pizza-lab", "branch-a")).resolves.toEqual([]);
    expect(prisma.branch.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: "branch-a", isActive: true, deletedAt: null, restaurant: { slug: "pizza-lab", isActive: true, deletedAt: null } }) }));
    expect(prisma.restaurant.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({ products: expect.objectContaining({ where: expect.objectContaining({
        OR: [{ allBranches: true }, { branchProducts: { some: { branchId: "branch-a" } } }]
      }) }) })
    }));
  });

  it("does not return branch-exclusive products without a selected branch", async () => {
    const { service, prisma } = branchService();
    await service.products("pizza-lab");
    expect(prisma.restaurant.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({ products: expect.objectContaining({ where: expect.objectContaining({ allBranches: true }) }) })
    }));
  });

  it("rejects a branch from another restaurant or an inactive branch", async () => {
    const { service, prisma } = branchService(null);
    await expect(service.products("pizza-lab", "foreign-branch")).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.restaurant.findFirst).not.toHaveBeenCalled();
  });

  it("rejects orders for products unavailable in the selected branch", async () => {
    const { service, prisma } = branchService();
    prisma.restaurant.findFirst.mockResolvedValue({ id: "r", products: [], branches: [{ id: "branch-a", slug: "a", whatsappPhone: "123" }], whatsappPhone: "123" } as never);
    await expect(service.createWhatsappOrder("pizza-lab", { branchSlug: "a", items: [{ productSlug: "branch-b-only", quantity: 1 }] })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      restaurantId: "r", OR: [{ allBranches: true }, { branchProducts: { some: { branchId: "branch-a" } } }]
    }) }));
  });
});
