import { ConflictException, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { ProductLibraryService } from "./product-library.service";

function createService(prisma: Record<string, any>) {
  return new ProductLibraryService(prisma as any);
}

describe("ProductLibraryService market library", () => {
  it("lists only active ingredients for restaurant-facing reads", async () => {
    const prisma = {
      ingredientLibraryItem: {
        findMany: vi.fn().mockResolvedValue([])
      }
    };
    const service = createService(prisma);

    await service.listIngredients("market-a");

    expect(prisma.ingredientLibraryItem.findMany).toHaveBeenCalledWith({
      where: { marketId:"market-a", isActive: true }
    });
  });

  it("allows super admin reads to include inactive ingredients", async () => {
    const prisma = {
      ingredientLibraryItem: {
        findMany: vi.fn().mockResolvedValue([])
      }
    };
    const service = createService(prisma);

    await service.listIngredients("market-a", { includeInactive: true });

    expect(prisma.ingredientLibraryItem.findMany).toHaveBeenCalledWith({
      where: {marketId:"market-a"}
    });
  });

  it("groups ingredients by display name and sorts mixed names by admin name inside each group", async () => {
    const ingredient = (id: string, displayName: string, adminName: string, isActive = true) => ({id,displayName,adminName,isActive});
    const service = createService({ingredientLibraryItem:{findMany:vi.fn().mockResolvedValue([
      ingredient("p3","باستا","باستا spaghetti"),
      ingredient("p2","باستا","باستا penne",false),
      ingredient("t","تمر","Dried dates"),
      ingredient("p1","باستا","باستا Fettuccini"),
      ingredient("b","Apple 2","Sweet apple"),
      ingredient("a","apple 2","Sweet apple"),
      ingredient("c","apple 10","Tart apple")
    ])}});
    expect((await service.listIngredients("market-a",{includeInactive:true})).data.map(item=>item.id))
      .toEqual(["p1","p2","p3","t","a","b","c"]);
  });

  it.each(["category","mood"])("sorts %s icons by name and breaks ties by id", async kind => {
    const service = createService({libraryIcon:{findMany:vi.fn().mockResolvedValue([
      {id:"c",name:"zebra"}, {id:"b",name:"Apple"}, {id:"a",name:"apple"}, {id:"d",name:"بصل"}
    ])}});
    expect((await service.listIcons("market-a",kind)).map(item=>item.id)).toEqual(["d","a","b","c"]);
  });

  it("sorts meal details by their displayed name", async () => {
    const service = createService({mealDetailLibraryItem:{findMany:vi.fn().mockResolvedValue([
      {id:"b",displayName:"zebra",adminName:"a"}, {id:"a",displayName:"Apple",adminName:"z"}
    ])}});
    expect((await service.listMealDetails("market-a")).data.map(item=>item.id)).toEqual(["a","b"]);
  });

  it("creates an ingredient without restaurant ownership", async () => {
    const prisma = {
      ingredientLibraryItem: {
        create: vi.fn().mockResolvedValue({})
      }
    };
    const service = createService(prisma);

    await service.createIngredient("market-a", { adminName: "جبنة BBQ", displayName: "جبنة", imageUrl: "" });

    expect(prisma.ingredientLibraryItem.create).toHaveBeenCalledWith({
      data: {
        marketId:"market-a",
        adminName: "جبنة BBQ",
        adminNameNormalized: "جبنة bbq",
        displayName: "جبنة",
        imageUrl: null,
        isActive: true
      }
    });
  });

  it("maps duplicate market admin names to conflict errors", async () => {
    const prisma = {
      ingredientLibraryItem: {
        create: vi.fn().mockRejectedValue(new Prisma.PrismaClientKnownRequestError("Unique", {
          code: "P2002",
          clientVersion: "test"
        }))
      }
    };
    const service = createService(prisma);

    await expect(service.createIngredient("market-a", { adminName: "جبنة BBQ", displayName: "Cheese" })).rejects.toBeInstanceOf(ConflictException);
  });

  it("resolves ingredient snapshots from the market active library", async () => {
    const prisma = {
      ingredientLibraryItem: {
        findMany: vi.fn().mockResolvedValue([
          { id: "ingredient-1", adminName: "Cheese", adminNameNormalized: "cheese", displayName: "جبنة", imageUrl: "/cheese.png" }
        ])
      }
    };
    const service = createService(prisma);

    const result = await service.resolveIngredientSnapshots("market-a", ["Cheese", "Tomato"]);

    expect(prisma.ingredientLibraryItem.findMany).toHaveBeenCalledWith({
      where: {
        marketId:"market-a",
        isActive: true,
        adminNameNormalized: { in: ["cheese", "tomato"] }
      }
    });
    expect(result.snapshots).toEqual([
      { libraryId: "ingredient-1", adminName: "Cheese", displayName: "جبنة", name: "جبنة", imageUrl: "/cheese.png" }
    ]);
    expect(result.unknown).toEqual(["Tomato"]);
  });

  it("soft deletes meal details by id within the market", async () => {
    const prisma = {
      mealDetailLibraryItem: {
        findUnique: vi.fn().mockResolvedValue({ id: "detail-1" }),
        update: vi.fn().mockResolvedValue({})
      }
    };
    const service = createService(prisma);

    await service.deleteMealDetail("market-a", "detail-1");

    expect(prisma.mealDetailLibraryItem.findUnique).toHaveBeenCalledWith({ where: { id: "detail-1", marketId:"market-a" } });
    expect(prisma.mealDetailLibraryItem.update).toHaveBeenCalledWith({
      where: { id: "detail-1", marketId:"market-a" },
      data: { isActive: false }
    });
  });

  it("returns not found when deleting a missing scoped ingredient", async () => {
    const prisma = {
      ingredientLibraryItem: {
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn()
      }
    };
    const service = createService(prisma);

    await expect(service.deleteIngredient("market-a", "missing")).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.ingredientLibraryItem.update).not.toHaveBeenCalled();
  });
});
