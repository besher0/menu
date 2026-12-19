import { INestApplication, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, PrismaClient } from "@prisma/client";
import { NestFactory } from "@nestjs/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FeatureFlagsService } from "../feature-flags/feature-flags.service";
import { PrismaService } from "../prisma/prisma.service";
import { PublicMenuController } from "./public-menu.controller";
import { PublicWhatsappCheckoutService } from "./public-whatsapp-checkout.service";
import { PublicMenuService } from "./public-menu.service";

import { DashboardService } from "../dashboard/dashboard.service";

const databaseUrl = process.env.PUBLIC_MENU_RACE_TEST_DATABASE_URL;
const expectedDatabase = "ordersawa_stage3_stage6d3c1_public";
const ownedPort = process.env.ORDERING_TEST_PORT;
const ownedDirectory = process.env.ORDERING_TEST_DATA_DIRECTORY;
const expectedPort = ownedPort ?? "55440";
if (databaseUrl && (ownedPort !== undefined || ownedDirectory !== undefined) &&
    (!ownedPort || !ownedDirectory || !/^[1-9]\d{0,4}$/.test(ownedPort) || Number(ownedPort) > 65535)) {
  throw new Error("Owned ordering test cluster port and data directory required");
}
if (databaseUrl) {
  const parsed = new URL(databaseUrl);
  if (parsed.hostname !== "127.0.0.1" || parsed.port !== expectedPort || parsed.pathname !== `/${expectedDatabase}`) {
    throw new Error("Stage 6D.3C1 tests refuse a non-disposable database URL");
  }
}
const integration = databaseUrl ? describe : describe.skip;

integration("Stage 6D.3C1 Public Menu all-category HTTP regression", () => {
  const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const firstRestaurant = "s6d3c1-first";
  const secondRestaurant = "s6d3c1-second";
  const productId = "s6d3c1-legacy-product";
  let app: INestApplication;
  let dashboard: DashboardService;
  let origin: string;
  let race: { expected: number; reads: number; wait: Promise<void>; release: () => void } | null = null;
  let injectForeignKeyFailure = false;
  let injectUnrelatedUniqueFailure = false;
  let actualCreateFailureCode: string | undefined;

  function armRace(expected: number) {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    race = { expected, reads: 0, wait, release };
  }

  async function menu(restaurant = "s6d3c1-a") {
    const response = await fetch(`${origin}/public/menus/${restaurant}?track=0`);
    return { status: response.status, body: await response.json() as Record<string, any> };
  }

  async function all(restaurantId = firstRestaurant) {
    return prisma.category.findUnique({ where: { restaurantId_slug: { restaurantId, slug: "all" } } });
  }

  beforeAll(async () => {
    await prisma.$connect();
    const [target] = await prisma.$queryRaw<{ name: string; address: string | null; port: number | null; directory: string }[]>`
      SELECT current_database() AS name, host(inet_server_addr()) AS address, inet_server_port() AS port, current_setting('data_directory') AS directory
    `;
    if (target?.name !== expectedDatabase || target.address !== "127.0.0.1" || target.port !== Number(expectedPort) ||
        (ownedDirectory && target.directory.replaceAll("\\", "/") !== ownedDirectory.replaceAll("\\", "/"))) {
      throw new Error("Stage 6D.3C1 requires its dedicated disposable PostgreSQL database");
    }
    // Only the dedicated disposable database is touched, after verifying its actual identity.
    await prisma.product.deleteMany({ where: { restaurantId: { in: [firstRestaurant, secondRestaurant] } } });
    await prisma.category.deleteMany({ where: { restaurantId: { in: [firstRestaurant, secondRestaurant] } } });
    await prisma.restaurant.deleteMany({ where: { id: { in: [firstRestaurant, secondRestaurant] } } });
    await prisma.restaurant.createMany({ data: [
      { id: firstRestaurant, slug: "s6d3c1-a", name: "First disposable restaurant", currency: "EGP" },
      { id: secondRestaurant, slug: "s6d3c1-b", name: "Second disposable restaurant", currency: "EGP" }
    ] });
    await prisma.category.create({ data: { id: "s6d3c1-regular", restaurantId: firstRestaurant,
      slug: "pizza", name: "Pizza", sortOrder: 1 } });
    await prisma.product.create({ data: { id: productId, restaurantId: firstRestaurant,
      categoryId: "s6d3c1-regular", slug: "legacy-pizza", name: "Legacy Pizza",
      currency: "EGP", basePrice: "12" } });

    const category = {
      count: (args: Parameters<typeof prisma.category.count>[0]) => prisma.category.count(args),
      findMany: (args: Parameters<typeof prisma.category.findMany>[0]) => prisma.category.findMany(args),
      findUnique: async (args: Parameters<typeof prisma.category.findUnique>[0]) => {
        const result = await prisma.category.findUnique(args);
        if (race && race.reads < race.expected && args.where?.restaurantId_slug?.slug === "all") {
          const gate = race;
          gate.reads += 1;
          if (gate.reads === gate.expected) gate.release();
          await gate.wait; // Force all HTTP requests to observe the absent row before INSERT.
        }
        return result;
      },
      create: async (args: Parameters<typeof prisma.category.create>[0]) => {
        try {
          if (injectForeignKeyFailure) {
            return await prisma.category.create({
              data: { ...(args.data as Prisma.CategoryUncheckedCreateInput), restaurantId: "s6d3c1-missing" }
            });
          }
          if (injectUnrelatedUniqueFailure) {
            return await prisma.category.create({
              data: { ...(args.data as Prisma.CategoryUncheckedCreateInput), id: "s6d3c1-regular" }
            });
          }
          return await prisma.category.create(args);
        } catch (error) {
          actualCreateFailureCode = (error as { code?: string }).code;
          throw error;
        }
      },
      update: (args: Parameters<typeof prisma.category.update>[0]) => prisma.category.update(args)
    };
    const db = new Proxy(prisma, {
      get(target, key) { return key === "category" ? category : Reflect.get(target, key, target); }
    });
    @Module({ controllers: [PublicMenuController], providers: [PublicMenuService, PublicWhatsappCheckoutService, FeatureFlagsService,
      { provide: PrismaService, useValue: db }, { provide: ConfigService, useValue: { get: () => undefined } }] })
    class TestModule {}
    app = await NestFactory.create(TestModule, { logger: false });
    await app.listen(0, "127.0.0.1");
    origin = await app.getUrl();
    dashboard = new DashboardService(db as unknown as PrismaService, app.get(FeatureFlagsService));
  });

  beforeEach(async () => {
    race = null;
    injectForeignKeyFailure = false;
    injectUnrelatedUniqueFailure = false;
    actualCreateFailureCode = undefined;
    await prisma.product.update({ where: { id: productId }, data: { categoryId: "s6d3c1-regular" } });
    await prisma.category.deleteMany({ where: { slug: "all", restaurantId: { in: [firstRestaurant, secondRestaurant] } } });
  });

  afterAll(async () => {
    if (app) await app.close();
    await prisma.$disconnect();
  });

  it("creates all on the first HTTP menu request and keeps the legacy menu usable", async () => {
    const response = await menu();
    expect(response.status).toBe(200);
    expect(response.body.categories.map((entry: { slug: string }) => entry.slug)).toContain("all");
    expect(response.body.products.some((entry: { id: string }) => entry.id === productId)).toBe(true);
    expect(await prisma.category.count({ where: { restaurantId: firstRestaurant, slug: "all" } })).toBe(1);
    expect(await all()).toMatchObject({ name: "الكل", sortOrder: 0, isActive: true, deletedAt: null });
  });

  it("serves both simultaneous first HTTP requests after both observe no all row", async () => {
    armRace(2);
    const responses = await Promise.all([menu(), menu()]);
    expect(race?.reads).toBe(2);
    expect(responses.map((response) => response.status)).toEqual([200, 200]);
    expect(await prisma.category.count({ where: { restaurantId: firstRestaurant, slug: "all" } })).toBe(1);
  });

  it("serves eight simultaneous first HTTP requests with one category row", async () => {
    armRace(8);
    const responses = await Promise.all(Array.from({ length: 8 }, () => menu()));
    expect(race?.reads).toBe(8);
    expect(responses.every((response) => response.status === 200)).toBe(true);
    expect(await prisma.category.count({ where: { restaurantId: firstRestaurant, slug: "all" } })).toBe(1);
  });

  it("leaves an existing healthy all row and its presentation fields intact", async () => {
    const existing = await prisma.category.create({ data: { restaurantId: firstRestaurant,
      slug: "all", name: "الكل", sortOrder: 0, isActive: true, color: "#112233", description: "Saved style" } });
    expect((await menu()).status).toBe(200);
    expect(await all()).toMatchObject({ id: existing.id, color: "#112233", description: "Saved style" });
    expect(await prisma.category.count({ where: { restaurantId: firstRestaurant, slug: "all" } })).toBe(1);
  });

  it("restores a soft-deleted all row, preserving ID, product relation, and style", async () => {
    const existing = await prisma.category.create({ data: { restaurantId: firstRestaurant,
      slug: "all", name: "Old", sortOrder: 7, isActive: false, deletedAt: new Date(),
      color: "#123456", description: "Historic presentation" } });
    await prisma.product.update({ where: { id: productId }, data: { categoryId: existing.id } });
    const response = await menu();
    expect(response.status).toBe(200);
    expect(await all()).toMatchObject({ id: existing.id, name: "الكل", sortOrder: 0,
      isActive: true, deletedAt: null, color: "#123456", description: "Historic presentation" });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).categoryId).toBe(existing.id);
    expect(response.body.categories.some((entry: { id: string }) => entry.id === existing.id)).toBe(true);
    expect(await prisma.category.count({ where: { restaurantId: firstRestaurant, slug: "all" } })).toBe(1);
  });

  it("does not create an all row for another restaurant while serving the first", async () => {
    expect((await menu()).status).toBe(200);
    expect(await all(firstRestaurant)).not.toBeNull();
    expect(await all(secondRestaurant)).toBeNull();
    expect((await menu("s6d3c1-b")).status).toBe(200);
    expect((await all(secondRestaurant))?.id).not.toBe((await all(firstRestaurant))?.id);
    expect(await prisma.category.count({ where: { slug: "all" } })).toBe(2);
  });

  it("does not swallow an unrelated PostgreSQL foreign-key error", async () => {
    injectForeignKeyFailure = true;
    const response = await menu();
    expect(actualCreateFailureCode).toBe("P2003");
    expect(response.status).toBe(500);
    expect(await all()).toBeNull();
  });

  it("does not swallow an unrelated PostgreSQL primary-key uniqueness error", async () => {
    injectUnrelatedUniqueFailure = true;
    const response = await menu();
    expect(actualCreateFailureCode).toBe("P2002");
    expect(response.status).toBe(500);
    expect(await all()).toBeNull();
  });
  it("dashboard creates one all row and repeated category listing preserves its identity", async () => {
    await dashboard.categories(firstRestaurant);
    const row = await all();
    expect(row).toMatchObject({ restaurantId: firstRestaurant, slug: "all", name: "الكل", sortOrder: 0 });
    await dashboard.categories(firstRestaurant);
    expect((await all())?.id).toBe(row?.id);
    expect(await prisma.category.count({ where: { restaurantId: firstRestaurant, slug: "all" } })).toBe(1);
  });

  it("dashboard leaves a healthy all row and saved presentation unchanged", async () => {
    const row = await prisma.category.create({ data: { restaurantId: firstRestaurant, slug: "all", name: "الكل", sortOrder: 0, color: "#123456", description: "Saved" } });
    await dashboard.categories(firstRestaurant);
    expect(await all()).toMatchObject({ id: row.id, color: "#123456", description: "Saved" });
  });

  async function deletedAll() {
    const row = await prisma.category.create({ data: { restaurantId: firstRestaurant, slug: "all", name: "Historic", sortOrder: 7, isActive: false, deletedAt: new Date(), color: "#123456", description: "Historic" } });
    await prisma.product.update({ where: { id: productId }, data: { categoryId: row.id } });
    return row;
  }

  it("dashboard restores a deleted all preserving the product relation, ID and styling", async () => {
    const row = await deletedAll();
    await dashboard.categories(firstRestaurant);
    expect(await all()).toMatchObject({ id: row.id, deletedAt: null, isActive: true, name: "الكل", sortOrder: 0, color: "#123456", description: "Historic" });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).categoryId).toBe(row.id);
  });

  it("two concurrent dashboard requests create only one all row", async () => {
    armRace(2);
    const responses = await Promise.all([dashboard.categories(firstRestaurant), dashboard.categories(firstRestaurant)]);
    expect(responses.every(r => r.data.some(c => c.slug === "all"))).toBe(true);
    expect(await prisma.category.count({ where: { restaurantId: firstRestaurant, slug: "all" } })).toBe(1);
  });

  it("two concurrent dashboard requests restore the same deleted all row", async () => {
    const row = await deletedAll();
    armRace(2);
    await Promise.all([dashboard.categories(firstRestaurant), dashboard.categories(firstRestaurant)]);
    expect(await all()).toMatchObject({ id: row.id, deletedAt: null, isActive: true });
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).categoryId).toBe(row.id);
  });

  it("dashboard propagates a real unrelated primary-key P2002", async () => {
    injectUnrelatedUniqueFailure = true;
    await expect(dashboard.categories(firstRestaurant)).rejects.toMatchObject({ code: "P2002", meta: { target: ["id"] } });
    expect(await all()).toBeNull();
  });

  it("dashboard propagates a real foreign-key failure", async () => {
    injectForeignKeyFailure = true;
    await expect(dashboard.categories(firstRestaurant)).rejects.toMatchObject({ code: "P2003" });
    expect(await all()).toBeNull();
  });

  it("dashboard scopes all categories independently for two restaurants", async () => {
    await Promise.all([dashboard.categories(firstRestaurant), dashboard.categories(secondRestaurant)]);
    const first = await all(firstRestaurant), second = await all(secondRestaurant);
    expect(first?.id).not.toBe(second?.id);
    expect(first?.restaurantId).toBe(firstRestaurant);
    expect(second?.restaurantId).toBe(secondRestaurant);
  });

  it("dashboard listing preserves the identity initialized first by the public menu", async () => {
    expect((await menu()).status).toBe(200);
    const row = await all();
    await dashboard.categories(firstRestaurant);
    expect((await all())?.id).toBe(row?.id);
  });

  it("public menu reads a restored dashboard all and its existing product relationship", async () => {
    const row = await deletedAll();
    await dashboard.categories(firstRestaurant);
    const response = await menu();
    expect(response.status).toBe(200);
    expect(response.body.categories.some((c: { id: string }) => c.id === row.id)).toBe(true);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).categoryId).toBe(row.id);
  });

});
