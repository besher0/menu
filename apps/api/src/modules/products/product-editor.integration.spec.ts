import assert from "node:assert/strict";
import { createServer as createHttpServer } from "node:http";
import { ingredientView, detailView } from "./product-editor-library";
import {libraryForProducts,projectLibrary} from "./market-library";
import "reflect-metadata";
import { mkdir, writeFile } from "node:fs/promises";
import ExcelJS from "exceljs";
import { PRODUCT_V2_COLUMNS, PRODUCT_IMPORT_COLUMNS } from "./import/product-import-parser";
import { randomBytes, randomUUID, randomInt } from "node:crypto";
import { createServer } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Module, ValidationPipe, type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { JwtModule, JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import type { SaveProductEditor, ProductConfigurationV2 } from "@menu/shared";
import { PrismaService } from "../prisma/prisma.service";
import { FeatureFlagsService } from "../feature-flags/feature-flags.service";
import { ProductEditorService } from "./product-editor.service";
import { ProductsService } from "./products.service";
import { AdminController } from "../admin/admin.controller";
import { AdminService } from "../admin/admin.service";
import { GlobalRoleGuard } from "../../common/guards/global-role.guard";
import { ProductsController } from "./products.controller";
import { ProductsImportService } from "./products-import.service";
import { ProductConfigurationService } from "./product-configuration.service";
import { MediaService } from "../media/media.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RestaurantContextGuard } from "../../common/guards/restaurant-context.guard";
import { credentialVersion } from "../../common/security/session-credential";
import { ApiResponseInterceptor } from "../../common/api-response.interceptor";
import { PublicMenuController } from "../public-menu/public-menu.controller";
import { PublicWhatsappCheckoutService } from "../public-menu/public-whatsapp-checkout.service";
import { PublicMenuService } from "../public-menu/public-menu.service";
import { DashboardController } from "../dashboard/dashboard.controller";
import { DashboardService } from "../dashboard/dashboard.service";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ConfigService } from "@nestjs/config";
import { static as staticFiles } from "express";
import { MediaController } from "../media/media.controller";
import { MediaStorageService } from "../media/media-storage.service";
import { ProductLibraryService } from "../media/product-library.service";
import { MediaWriteGuard } from "../media/media-write.guard";
import { BuilderController } from "../builder/builder.controller";
import { BuilderService } from "../builder/builder.service";
import { getUploadsDirectory } from "../../common/uploads-directory";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileTypeFromBuffer } from "file-type";

const url = process.env.UNIFIED_SAVE_TEST_DATABASE_URL;
describe.skipIf(!url)("Unified editor / disposable PostgreSQL + real authenticated HTTP", () => {
  const prisma = new PrismaClient({ datasourceUrl: url });
  const editor = new ProductEditorService(prisma as never);
  const flags = new FeatureFlagsService(prisma as never);
  const products = new ProductsService(prisma as never, flags, {} as never, { get: () => undefined } as never);
  const media = new MediaService(prisma as never, flags);
  let app: INestApplication, origin: string, owner: string, employee: string, admin: string;
  const config = (id: string, revision = 1): ProductConfigurationV2 => ({
    schemaVersion: 2, productId: id, revision, basePrice: "10", groups: []
  });
  const draft = (name = "Ordinary"): SaveProductEditor => ({
    create: true, expectedProductVersion: 0, expectedConfigurationVersion: 0,
    product: { name, description: "Test description", categoryId: "editor-c1", basePrice: "10",
      isNew: false, isFeatured: false, isPopular: true, moodKeys: ["happy"], images: [], ingredients: [], mealDetails: [] }
  });
  const existing = async (id: string): Promise<SaveProductEditor> => {
    const saved = await editor.read("editor-r1", id);
    return { create: false, expectedProductVersion: saved.editVersion,
      expectedConfigurationVersion: saved.configurationVersion, product: saved.product };
  };
  const put = (id: string, input: unknown, token = owner, tenant = "editor-r1") => fetch(origin + "/dashboard/products/" + id + "/editor", {
    method: "PUT", headers: { "Content-Type": "application/json", authorization: "Bearer " + token, "x-restaurant-id": tenant }, body: JSON.stringify(input)
  });

  beforeAll(async () => {
    if (!url) throw new Error("Explicit isolated database required");
    const parsed = new URL(url);
    if (parsed.hostname !== "127.0.0.1" || parsed.port !== process.env.UNIFIED_SAVE_TEST_PORT ||
      !/^\/unified_save_[a-f0-9]+$/.test(parsed.pathname)) throw new Error("Refusing non-disposable database");
    const directory = await prisma.$queryRawUnsafe<Array<{ data_directory: string }>>("SHOW data_directory");
    if (directory[0].data_directory.replaceAll("\\", "/").toLowerCase() !==
      process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY?.replaceAll("\\", "/").toLowerCase()) throw new Error("PostgreSQL identity mismatch");
    await prisma.market.createMany({data:[{id:"market-a",code:"AA",name:"السوق الأول"},{id:"market-b",code:"BB",name:"السوق الثاني"}]});
    await prisma.restaurant.createMany({ data: [
      { marketId:"market-a", id: "editor-r1", slug: "editor-r1", name: "Synthetic one", currency: "SYP" },
      { marketId:"market-b", id: "editor-r2", slug: "editor-r2", name: "Synthetic two", currency: "USD" }
    ] });
    await prisma.category.createMany({ data: [
      { id: "editor-c1", restaurantId: "editor-r1", name: "One", slug: "one" },
      { id: "editor-c2", restaurantId: "editor-r2", name: "Two", slug: "two" }
    ] });
    // Pre-existing rows deliberately exceed the new editor limit; this is not a new-gallery API bypass.
    for (const width of [1280, 1440, 430, 390, 360]) await prisma.product.create({ data: {
      id: "fields-existing-six-" + width, restaurantId: "editor-r1", categoryId: "editor-c1", name: "DEMO ست صور قديمة", slug: "fields-six-" + width,
      basePrice: "6000", currency: "SYP", images: { create: ["demo-pizza-cheese.jpg", "demo-pizza-margherita.jpg", "demo-pizza-slices.jpg",
        "menu-products.png", "product-detail.png", "categories-shawarma.png"].map((file, sortOrder) => ({ url: "/assets/public/" + file, sortOrder })) }
    } });
    await prisma.subscriptionPlan.create({ data: { id: "editor-plan", name: "Synthetic", key: "editor-test",
      features: { create: ["PRODUCT_CONFIGURATION", "PRODUCT_IMAGES", "PRODUCT_3D_VIEWER", "PRODUCT_VR_VIEWER", "CART_ORDERING", "WHATSAPP_ORDERING"].map(key => ({ key, enabled: true })) } } });
    await prisma.restaurantSubscription.create({ data: { restaurantId: "editor-r1", planId: "editor-plan", status: "ACTIVE", startsAt: new Date() } });
    await prisma.ingredientLibraryItem.create({ data: { marketId:"market-a", id: "editor-ingredient", adminName: "cheese", adminNameNormalized: "editor-cheese", displayName: "جبن" } });
    await prisma.mealDetailLibraryItem.createMany({ data: [
      { marketId:"market-a", id: "editor-detail", adminName: "weight", adminNameNormalized: "editor-weight", displayName: "Weight", valueType: "VALUE" },
      { marketId:"market-a", id: "editor-presence", adminName: "spicy", adminNameNormalized: "editor-spicy", displayName: "Spicy", valueType: "PRESENCE" }
    ] });
    await prisma.ingredientLibraryItem.create({ data: { marketId:"market-a", id: "editor-ingredient-bbq", adminName: "BBQ", adminNameNormalized: "editor-bbq", displayName: "صوص BBQ", imageUrl: "/assets/public/demo-pizza-slices.jpg" } });
    await prisma.mealDetailLibraryItem.createMany({ data: [
      { marketId:"market-a", id: "editor-value-demo", adminName: "DEMO weight", adminNameNormalized: "editor-demo-weight", displayName: "الوزن التقريبي", valueType: "VALUE", value: "قيمة مكتبة عامة", icon: "scale" },
      { marketId:"market-a", id: "editor-presence-demo", adminName: "DEMO vegetarian", adminNameNormalized: "editor-demo-vegetarian", displayName: "مناسب للنباتيين", valueType: "PRESENCE", icon: "heart" }
    ] });
    await prisma.menu.create({ data: { restaurantId: "editor-r1", name: "DEMO", slug: "editor-demo", pages: {
      create: { title: "DEMO", slug: "home", isHome: true, sections: { create: { type: "MOOD_STRIP", sortOrder: 0,
        settings: { moodItems: [{ key: "cheese-lovers", label: "عشاق الجبنة" }, { label: "وجبة اليوم" }, { label: "BBQ" }] } } } }
    } } });
    const hash = randomBytes(32).toString("hex");
    await prisma.user.createMany({ data: [
      { id: "editor-admin", email: "admin@editor.invalid", passwordHash: hash, role: "SUPER_ADMIN" },
      { id: "editor-owner", email: "owner@editor.invalid", passwordHash: hash },
      { id: "editor-employee", email: "employee@editor.invalid", passwordHash: hash }
    ] });
    await prisma.restaurantMember.createMany({ data: [
      { userId: "editor-owner", restaurantId: "editor-r1", role: "OWNER" },
      { userId: "editor-employee", restaurantId: "editor-r1", role: "EMPLOYEE" }
    ] });
    @Module({
      imports: [JwtModule.register({ secret: randomBytes(32).toString("hex"), signOptions: { expiresIn: "1h" } })],
      controllers: [PublicMenuController, AdminController, ProductsController, DashboardController, MediaController, BuilderController], providers: [
        GlobalRoleGuard, AdminService, JwtAuthGuard, RestaurantContextGuard, { provide: PrismaService, useValue: prisma },
        PublicMenuService, PublicWhatsappCheckoutService,
        DashboardService, { provide: FeatureFlagsService, useValue: flags },
        MediaWriteGuard, ProductLibraryService, BuilderService,
        { provide: MediaStorageService, inject: [ConfigService], useFactory: (config: ConfigService) => {
          const storage = new MediaStorageService(config);
          // Vitest's VM cannot execute the CJS runtime's new Function(import(...)) loader.
          // Use the ACTUAL file-type implementation here, retaining real MIME/content validation, not a mock result.
          Object.defineProperty(storage, "detectFileType", { value: fileTypeFromBuffer });
          return storage;
        } },
        { provide: MediaService, useValue: media }, { provide: ConfigService, useValue: { get: (key: string) => key === "API_ORIGIN" ? origin : undefined } },
        { provide: ProductEditorService, useValue: editor }, { provide: ProductsService, useValue: products },
        ProductsImportService, { provide: ProductConfigurationService, useValue: {} }
      ]
    }) class EditorHttpModule {}
    app = await NestFactory.create(EditorHttpModule, { logger: false });
    app.getHttpAdapter().getInstance().use("/uploads", staticFiles(getUploadsDirectory()));
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }));
    app.useGlobalInterceptors(new ApiResponseInterceptor());
    // Windows can allocate an ephemeral port reserved by Fetch (e.g. 6665-6669).
    // Reserve a free high port; do not relax Fetch's network restrictions.
    const reservation = createServer();
    let httpPort = 0;
    for (let attempt = 0; attempt < 20; attempt++) {
      try {
        const candidate = randomInt(20_000, 60_000);
        await new Promise<void>((resolve, reject) => {
          reservation.once("error", reject);
          reservation.listen(candidate, "127.0.0.1", resolve);
        });
        httpPort = (reservation.address() as { port: number }).port;
        await new Promise<void>(resolve => reservation.close(() => resolve()));
        break;
      } catch { reservation.removeAllListeners("error"); }
    }
    if (!httpPort) throw new Error("No available isolated HTTP port");
    await app.listen(httpPort, "127.0.0.1");
    origin = "http://127.0.0.1:" + app.getHttpServer().address().port;
    try {
      expect((await fetch(origin + "/dashboard/products/browser-probe/editor")).status).toBe(401);
    } catch (error) {
      throw new Error("Isolated HTTP readiness failed: " + origin + " " + String((error as { cause?: unknown }).cause ?? error));
    }
    const jwt = app.get(JwtService);
    owner = await jwt.signAsync({ sub: "editor-owner", cv: credentialVersion(hash) });
    employee = await jwt.signAsync({ sub: "editor-employee", cv: credentialVersion(hash) });
    admin = await jwt.signAsync({ sub: "editor-admin", cv: credentialVersion(hash) });
  }, 30_000);
  afterAll(async () => { await app?.close(); await prisma.$disconnect(); });

  it("meal data integrity through Dashboard save, reload, public serialization and clearing", async () => {
    const id = "meal-proof"; expect((await put(id, draft("Meal proof"))).status).toBe(200);
    await prisma.product.update({where:{id},data:{nutrition:{weight:"350 g"}}});
    const a = await existing(id);expect(a.product.mealDetails.map(d=>d.value)).toEqual(["350 g"]);
    await prisma.mealDetailLibraryItem.update({where:{id:"editor-presence"},data:{icon:"heart",iconUrl:"/assets/leaf.png"}});
    a.product.mealDetails=[{libraryId:"editor-presence",label:"old",value:"",icon:"heart"},
      {libraryId:"editor-detail",label:"old",value:"420 g",icon:"scale"}];
    expect((await put(id,a)).status).toBe(200);
    const b=await existing(id);expect(b.product.mealDetails.map(d=>d.value)).toEqual(["","420 g"]);
    const service=new PublicMenuService(prisma as never,flags,{get:()=>undefined} as never);
    const read=async()=>JSON.parse(JSON.stringify((await service.products("editor-r1")).find(p=>p.id===id)?.nutrition));
    let data=await read();expect(data.details[0]).toMatchObject({valueType:"PRESENCE",displayName:"Spicy",icon:"heart"});expect(data.details[0].iconUrl).toContain("/assets/leaf.png");expect(data.details[1].value).toBe("420 g");
    b.product.mealDetails=[];expect((await put(id,b)).status).toBe(200);
    expect((await existing(id)).product.mealDetails).toEqual([]);
    const row=await prisma.product.findUniqueOrThrow({where:{id}});expect(row.nutrition).toMatchObject({weight:"350 g",details:[]});
    expect((await read()).details).toEqual([]);
  });
  it("keeps private meal metadata in storage and projects only customer fields", async () => {
    const id = "meal-visibility";
    expect((await put(id, draft("Meal visibility"))).status).toBe(200);
    const service = new PublicMenuService(prisma as never, flags, { get: () => undefined } as never);
    const detail = { label: "Weight", value: "300 g", adminName: "internal", libraryId: "editor-detail" };
    const publicDetail = { label: "Weight", displayName: "Weight", value: "300 g", icon: "utensils", iconUrl:"" };
    for (const [nutrition, expected] of [
      [[detail], [publicDetail]],
      [{ calories: "200", details: [detail], otherMetadata: "private" }, { calories: "200", details: [publicDetail] }]
    ] as const) {
      await prisma.product.update({ where: { id }, data: { nutrition } });
      const products = await service.products("editor-r1");
      expect(products.find(p => p.id === id)?.nutrition).toEqual(expected);
      expect((await prisma.product.findUniqueOrThrow({ where: { id } })).nutrition).toEqual(nutrition);
    }
  });

  it("restores the complete owner Dashboard routes with real role-scoped API responses", async () => {
    const call=async(path:string,method="GET",body?:unknown,token=owner,tenant="editor-r1")=>fetch(origin+path,{method,headers:{authorization:"Bearer "+token,"x-restaurant-id":tenant,"content-type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
    for(const route of ["overview","products","categories","banners","settings","analytics","branches"]){
      expect((await call("/dashboard/"+route)).status,route).toBe(200);
      expect((await call("/dashboard/"+route,"GET",undefined,owner,"editor-r2")).status,route).toBe(403);
    }
    // Founder Preview had no branch, so there was no hours object for the UI to edit.
    expect((await (await call("/dashboard/settings")).json()).data.branch).toBeNull();
    const created=await call("/dashboard/branches","POST",{name:"Synthetic main",slug:"main"});expect(created.status).toBe(201);
    const settings=(await (await call("/dashboard/settings")).json()).data;
    expect(settings.branch.openingHours).toHaveLength(7);
    const hours=settings.branch.openingHours.map((h:any)=>({...h,opensAt:"10:30",closesAt:"21:45",isClosed:h.day===4}));
    expect((await call("/dashboard/settings","PATCH",{openingHours:hours},employee)).status).toBe(403);
    expect((await call("/dashboard/settings","PATCH",{openingHours:hours})).status).toBe(200);
    const persisted=(await (await call("/dashboard/settings")).json()).data.branch.openingHours;
    expect(persisted.map((h:any)=>({day:h.day,opensAt:h.opensAt,closesAt:h.closesAt,isClosed:h.isClosed}))).toEqual(hours.map((h:any)=>({day:h.day,opensAt:h.opensAt,closesAt:h.closesAt,isClosed:h.isClosed})));
    const categories=(await (await call("/dashboard/categories")).json()).data.data;
    const order=categories.map((c:any,i:number)=>({id:c.id,sortOrder:c.slug==="all"?0:i+1}));
    expect((await call("/dashboard/categories/reorder","PATCH",{items:order})).status).toBe(200);
    expect((await call("/dashboard/categories/reorder","PATCH",{items:order},employee)).status).toBe(403);
    // Creating/deleting categories remains an admin-only operation; this task does not expand permissions.
    expect((await call("/dashboard/categories","POST",{name:"Unauthorized",slug:"unauthorized"})).status).toBe(403);
    const banner=await call("/dashboard/banners","POST",{title:"Synthetic banner",imageUrl:"/assets/public/demo-pizza-cheese.jpg",isActive:true});expect(banner.status).toBe(201);
    const banners=(await banner.json()).data;const id=banners.find((x:any)=>x.title==="Synthetic banner").id;
    expect((await call("/dashboard/banners/"+id,"PATCH",{imageUrl:"/assets/public/demo-pizza-cheese.jpg",title:"Updated"})).status).toBe(200);
    expect((await call("/dashboard/banners/"+id,"DELETE")).status).toBe(200);
  });
  it("denies employee analytics and deletion over authenticated HTTP without changing data", async () => {
    const id = "employee-delete-boundary";
    await editor.save("editor-r1", id, draft());
    const headers = { authorization: "Bearer " + employee, "x-restaurant-id": "editor-r1" };
    expect((await fetch(origin + "/dashboard/overview", { headers })).status).toBe(403);
    expect((await fetch(origin + "/dashboard/products/" + id, { method: "DELETE", headers })).status).toBe(403);
    expect((await prisma.product.findUniqueOrThrow({ where: { id } })).deletedAt).toBeNull();
  });

  it("preserves pre-migration ordinary rows, media, details and metadata", async () => {
    const row = await prisma.product.findUniqueOrThrow({ where: { id: "migration-p" }, include: { images: true } });
    expect(row.editVersion).toBe(0);
    expect(row.images[0].mediaId).toBe("migration-media");
    expect(row.nutrition).toMatchObject({ otherMetadata: "keep" });
    expect((await prisma.mealDetailLibraryItem.findUniqueOrThrow({ where: { id: "migration-detail" } })).valueType).toBe("VALUE");
  });
  it("creates an ordinary product through authenticated unified HTTP", async () => {
    const response = await put("editor-ordinary", draft());
    expect(response.status).toBe(200);
    const result = (await response.json()).data;
    expect(result).toMatchObject({ id: "editor-ordinary", editVersion: 1, configurationVersion: 0, currency: "SYP" });
    expect(result.product.images).toEqual([]);
  });
  it("creates Network V2 without an externally saved shell", async () => {
    const input = draft("Network");
    input.configuration = config("editor-network");
    const response = await put("editor-network", input);
    expect(response.status).toBe(200);
    const result = (await response.json()).data;
    expect(result.configuration).toEqual(input.configuration);
    expect(result.configurationVersion).toBe(1);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: result.id } })).isAvailable).toBe(false);
  });
  it("updates metadata without increasing configuration revision", async () => {
    const input = await existing("editor-network");
    input.product.description = "New description";
    const saved = await editor.save("editor-r1", "editor-network", input);
    expect(saved.editVersion).toBe(2); expect(saved.configurationVersion).toBe(1);
  });
  it("updates product and Network price atomically with consistency constraints enabled", async () => {
    const input = await existing("editor-network");
    input.product.name = "Changed Network"; input.product.basePrice = "20";
    input.configuration = { ...config("editor-network", 2), basePrice: "20" };
    const saved = await editor.save("editor-r1", "editor-network", input);
    expect(saved.configurationVersion).toBe(2); expect(saved.product.basePrice).toBe("20");
  });
  it("rejects stale product and configuration revisions with 409", async () => {
    const input = await existing("editor-network");
    input.expectedConfigurationVersion--;
    expect((await put("editor-network", input)).status).toBe(409);
    input.expectedConfigurationVersion++; input.expectedProductVersion--;
    expect((await put("editor-network", input)).status).toBe(409);
  });
  it("serializes concurrent edits and accepts exactly one", async () => {
    const input = await existing("editor-ordinary");
    const results = await Promise.all([put("editor-ordinary", input), put("editor-ordinary", input)]);
    expect(results.map(x => x.status).sort()).toEqual([200, 409]);
  });
  it("rolls back name, price, configuration, versions, dependency edges and images when the final write fails", async () => {
    const before = await editor.read("editor-r1", "editor-network");
    await prisma.$executeRawUnsafe('CREATE FUNCTION editor_reject_image() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."altText" = \'FAIL_AFTER_WRITE\' THEN RAISE EXCEPTION \'synthetic final write failure\'; END IF; RETURN NEW; END $$');
    await prisma.$executeRawUnsafe('CREATE TRIGGER editor_reject_image BEFORE INSERT ON "ProductImage" FOR EACH ROW EXECUTE FUNCTION editor_reject_image()');
    try {
      const input = await existing("editor-network");
      input.product.name = "Must roll back"; input.product.basePrice = "30";
      input.configuration = { ...config("editor-network", 3), basePrice: "30", groups: [{
        type: "OPTIONS", id: "rollback-group", label: "Linked", min: 0, max: 1, includedQuantity: 0,
        options: [{ id: "rollback-option", label: "Source", price: "0", maxQuantity: 1,
          linkedProduct: { mode: "CUSTOM", sourceProductId: "editor-ordinary", customConfiguration: config("editor-ordinary") } }]
      }] };
      input.product.images = [{ url: "https://example.test/failure.jpg", altText: "FAIL_AFTER_WRITE" }];
      await expect(editor.save("editor-r1", "editor-network", input)).rejects.toThrow();
      expect(await editor.read("editor-r1", "editor-network")).toEqual(before);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER editor_reject_image ON "ProductImage"');
      await prisma.$executeRawUnsafe('DROP FUNCTION editor_reject_image()');
    }
  });
  it("rejects duplicate creation after a lost response without creating a second row", async () => {
    const id = randomUUID();
    const input = draft("Stable create");
    expect((await put(id, input)).status).toBe(200);
    expect((await put(id, input)).status).toBe(409);
    expect(await prisma.product.count({ where: { id } })).toBe(1);
  });
  it("rejects reused foreign identities and cross-tenant reads", async () => {
    await prisma.product.create({ data: { id: "editor-foreign", restaurantId: "editor-r2", slug: "foreign", name: "Foreign", basePrice: "1" } });
    expect((await put("editor-foreign", draft())).status).toBe(409);
    await expect(editor.read("editor-r1", "editor-foreign")).rejects.toMatchObject({ status: 404 });
    expect((await put("editor-new-forbidden", draft(), owner, "editor-r2")).status).toBe(403);
  });
  it("rejects categories from a different tenant", async () => {
    const input = draft(); input.product.categoryId = "editor-c2";
    expect((await put("editor-bad-category", input)).status).toBe(400);
    expect(await prisma.product.count({ where: { id: "editor-bad-category" } })).toBe(0);
  });
  it("resolves library names server-side, supports VALUE/PRESENCE and preserves selection order", async () => {
    const input = await existing("editor-ordinary");
    input.product.ingredients = [{ libraryId: "editor-ingredient", name: "forged" }];
    input.product.mealDetails = [
      { libraryId: "editor-presence", label: "forged", value: "ignored", icon: "bad" },
      { libraryId: "editor-detail", label: "forged", value: "250 mg", icon: "bad" }
    ];
    const saved = await editor.save("editor-r1", "editor-ordinary", input);
    expect(saved.product.ingredients[0].name).toBe("جبن");
    expect(saved.product.mealDetails.map(x => [x.libraryId, x.value])).toEqual([["editor-presence", ""], ["editor-detail", "250 mg"]]);
    expect((await prisma.mealDetailLibraryItem.findUniqueOrThrow({ where: { id: "editor-detail" } })).value).toBeNull();
  });
  it("rejects unavailable, unknown and duplicate library identities", async () => {
    for (const ids of [["missing"], ["editor-ingredient", "editor-ingredient"]]) {
      const input = draft(); input.product.ingredients = ids.map(libraryId => ({ libraryId, name: "x" }));
      expect((await put(randomUUID(), input)).status).toBe(400);
    }
    await prisma.ingredientLibraryItem.update({ where: { id: "editor-ingredient" }, data: { isActive: false } });
    const input = draft(); input.product.ingredients = [{ libraryId: "editor-ingredient", name: "x" }];
    expect((await put(randomUUID(), input)).status).toBe(400);
    await prisma.ingredientLibraryItem.update({ where: { id: "editor-ingredient" }, data: { isActive: true } });
  });
  it("preserves a missing definition only as the original product's trusted snapshot", async () => {
    const id = "lost-library-product";
    expect((await put(id, draft())).status).toBe(200);
    const orphan = { libraryId: "lost-library-id", name: "Original", imageUrl: "" };
    await prisma.product.update({where: {id}, data: {ingredients: [orphan]}});
    const input = await existing(id);
    input.product.description = "edited while linked definition is missing";
    expect((await put(id, input)).status).toBe(200);
    expect((await existing(id)).product.ingredients[0]).toMatchObject({libraryId:orphan.libraryId,name:"مكوّن غير متاح"});
    expect((await prisma.product.findUniqueOrThrow({where:{id}})).ingredients).toEqual([orphan]);
    const forged = await existing(id);
    forged.product.ingredients[0].name = "Replacement";
    expect((await put(id, forged)).status).toBe(400);
    const newProduct = draft();
    newProduct.product.ingredients = [orphan];
    expect((await put("other-orphan-product", newProduct)).status).toBe(400);
  });

  it("retains only this product's archived snapshots across saves, unlink and reactivation", async () => {
    const id = "archive-owner";
    const cheese = "archive-cheese";
    const duplicateName = "other-cheese";
    const detail = "archive-weight";
    for (const key of [cheese, duplicateName]) {
      await prisma.ingredientLibraryItem.create({ data: { marketId:"market-a", id: key, adminName: key, adminNameNormalized: key, displayName: "Mozzarella" } });
    }
    await prisma.mealDetailLibraryItem.create({ data: { marketId:"market-a", id: detail, adminName: detail, adminNameNormalized: detail, displayName: "Weight" } });
    const input = draft();
    input.product.ingredients = [cheese, duplicateName].map(libraryId => ({ libraryId, name: "untrusted" }));
    input.product.mealDetails = [{ libraryId: detail, label: "untrusted", icon: "scale", value: "300 g" }];
    expect((await put(id, input)).status).toBe(200);
    const before = await existing(id);
    await prisma.ingredientLibraryItem.update({ where: { id: cheese }, data: { isActive: false, displayName: "Edited after archive" } });
    await prisma.mealDetailLibraryItem.update({ where: { id: detail }, data: { isActive: false } });
    const edit = structuredClone(before);
    edit.product.name = "New name";
    edit.product.ingredients[0].name = "forged";
    edit.product.ingredients[0].imageUrl = "/forged.jpg";
    edit.product.mealDetails[0].label = "forged";
    edit.product.mealDetails[0].iconUrl = "/forged.svg";
    const race = await Promise.all([put(id, edit), put(id, edit)]);
    expect(race.map(r => r.status).sort()).toEqual([200, 409]);
    const saved = await existing(id);
    expect(saved.product.ingredients[0]).toMatchObject({libraryId:cheese,name:"Edited after archive",imageUrl:""});
    expect(saved.product.ingredients[1]).toEqual(before.product.ingredients[1]);
    expect(saved.product.mealDetails).toEqual(before.product.mealDetails);
    saved.product.basePrice = "1500";
    saved.product.mealDetails[0].value = "350 g";
    expect((await put(id, saved)).status).toBe(200);
    expect((await existing(id)).product).toMatchObject({ basePrice: "1500", mealDetails: [{ label: "Weight", value: "350 g" }] });
    expect((await put(id, await existing(id), owner, "editor-r2")).status).toBe(403);
    expect((await put("archive-other", input)).status).toBe(400);
    const other = draft();
    other.product.ingredients = [{ libraryId: duplicateName, name: "Mozzarella" }];
    expect((await put("archive-other", other)).status).toBe(200);
    const different = await existing("archive-other");
    different.product.ingredients = before.product.ingredients;
    expect((await put("archive-other", different)).status).toBe(400);
    const unlink = await existing(id);
    unlink.product.ingredients = [unlink.product.ingredients[1]];
    unlink.product.mealDetails = [];
    expect((await put(id, unlink)).status).toBe(200);
    const again = await existing(id);
    again.product.ingredients = before.product.ingredients;
    expect((await put(id, again)).status).toBe(400);
    await prisma.ingredientLibraryItem.update({ where: { id: cheese }, data: { isActive: true } });
    expect((await put(id, again)).status).toBe(200);
    expect((await existing(id)).product.ingredients[0].name).toBe("Edited after archive");
    const unknown = await existing(id);
    unknown.product.ingredients[0].libraryId = "unknown-same-name";
    expect((await put(id, unknown)).status).toBe(400);
  });

  it("changes a V2 configuration with an archived ingredient in the same versioned save", async () => {
    const id = "archive-network";
    const source = await prisma.ingredientLibraryItem.create({ data: { marketId:"market-a",  adminName: id, adminNameNormalized: id, displayName: "Herbs" } });
    const input = draft();
    input.configuration = config(id);
    input.product.ingredients = [{ libraryId: source.id, name: "Herbs" }];
    expect((await put(id, input)).status).toBe(200);
    await prisma.ingredientLibraryItem.update({ where: { id: source.id }, data: { isActive: false } });
    const changed = await existing(id);
    changed.configuration = { ...config(id, 2), groups: [{ type: "SIZE", id: "size", label: "Size",
      sizes: [{ id: "large", label: "Large", price: "1900", available: true }] }] };
    expect((await put(id, changed)).status).toBe(200);
    const reopened = await editor.read("editor-r1", id);
    expect(reopened.product.ingredients).toEqual(changed.product.ingredients);
    expect(reopened.configuration).toEqual(changed.configuration);
  });

  it.each([
      { ingredients: ["Herbs"], nutrition: [{ label: "Weight", value: 240 }], names: ["Herbs"], values: ["240"] },
      { ingredients: { items: [{ title: "Basil" }] }, nutrition: { items: [{ name: "Weight", amount: 0 }] }, names: ["Basil"], values: ["0"] },
      { ingredients: { data: [{ displayName: "Mint" }] }, nutrition: { details: { values: [{ label: "Vegan", valueType: "PRESENCE" }] } }, names: ["Mint"], values: [""] },
      { ingredients: { values: ["Salt"] }, nutrition: { weight: 175, protein: "beans" }, names: ["Salt"], values: ["175", "beans"] },
      { ingredients: { name: "Pepper" }, nutrition: { weight: 100, details: [] }, names: ["Pepper"], values: [] },
      { ingredients: [], nutrition: {}, names: [], values: [] },
      { ingredients: { opaque: ["private"] }, nutrition: [{ unknown: "preserve" }], names: [], values: [] },
      { ingredients: [], nutrition: { details: null, items: [{ label: "Old", value: "secret" }] }, names: [], values: [] }
  ].map((fixture, i) => ({ ...fixture, i })))("round trips Legacy shape $i on metadata save", async fixture => {
      const service = new PublicMenuService(prisma as never, flags, { get: () => undefined } as never);
      const i = fixture.i;
      const id = "legacy-shape-" + i;
      expect((await put(id, draft())).status).toBe(200);
      await prisma.product.update({ where: { id }, data: { ingredients: JSON.parse(JSON.stringify(fixture.ingredients)),
        nutrition: JSON.parse(JSON.stringify(fixture.nutrition)) } });
      const current = await existing(id);
      expect(current.product.ingredients.map(x => x.name)).toEqual(fixture.names);
      expect(current.product.mealDetails.map(x => x.value)).toEqual(fixture.values);
      current.product.description = "Edited separately";
      expect((await put(id, current)).status).toBe(200);
      const row = await prisma.product.findUniqueOrThrow({ where: { id } });
      expect(row.ingredients).toEqual(fixture.ingredients);
      expect(row.nutrition).toEqual(fixture.nutrition);
      const visible = (await service.products("editor-r1")).find(p => p.id === id)!;
      expect((visible.ingredients as { name: string }[]).map(x => x.name)).toEqual(fixture.names);
      if (i === 1) expect(visible.nutrition).toMatchObject({ details: [{ label: "Weight", value: "0" }] });
      if (i === 2) expect(visible.nutrition).toMatchObject({ details: [{ label: "Vegan", valueType: "PRESENCE" }] });
      if (i === 4 || i === 7) expect(visible.nutrition).toMatchObject({ details: [] });
      if (i === 6 || i === 7) {
        const unsafe = await existing(id);
        unsafe.libraryReadVersion = 1;
        unsafe.product.mealDetails = [{ label: "Weight", value: "123", icon: "scale" }];
        expect((await put(id, unsafe)).status).toBe(400);
        expect((await prisma.product.findUniqueOrThrow({ where: { id } })).nutrition).toEqual(fixture.nutrition);
      }
  });

  it("requires an informed replacement to clear a historical direct array", async () => {
    const id = "legacy-direct-clear";
    expect((await put(id, draft())).status).toBe(200);
    await prisma.product.update({ where: { id }, data: { nutrition: [{ label: "Weight", value: 240 }] } });
    const clear = await existing(id);
    clear.product.mealDetails = [];
    expect((await put(id, clear)).status).toBe(400);
    clear.libraryReadVersion = 1;
    expect((await put(id, clear)).status).toBe(200);
    expect((await existing(id)).product.mealDetails).toEqual([]);
  });

  it("rejects missing, unvalidated and foreign media", async () => {
    await prisma.mediaAsset.create({ data: { restaurantId: "editor-r2", url: "/uploads/foreign.jpg", type: "IMAGE" } });
    for (const url of ["/uploads/missing.jpg", "/uploads/foreign.jpg", "javascript:alert(1)", "https://example.test/active.svg"]) {
      const input = draft(); input.product.images = [{ url, altText: "x" }];
      expect((await put(randomUUID(), input)).status).toBe(400);
    }
    const fakeIdentity = draft();
    fakeIdentity.product.images = [{ id: "another-product-image", url: "https://example.test/approved.jpg", altText: "x" }];
    expect((await put(randomUUID(), fakeIdentity)).status).toBe(400);
  });
  it("preserves ordered image references and media IDs across reopening without deleting assets", async () => {
    const asset = await prisma.mediaAsset.create({ data: { restaurantId: "editor-r1", url: "/uploads/editor-one.jpg", type: "IMAGE" } });
    const input = await existing("editor-ordinary");
    input.product.images = [{ url: "https://example.test/two.jpg", altText: "two" }, { url: asset.url, altText: "one" }];
    const saved = await editor.save("editor-r1", "editor-ordinary", input);
    expect(saved.product.images.map(({ url, altText }) => ({ url, altText }))).toEqual(input.product.images);
    expect(saved.primaryImageId).toBe(saved.product.images[0].id);
    const reordered = await existing(saved.id);
    reordered.product.images.reverse();
    const reopened = await editor.save("editor-r1", saved.id, reordered);
    expect(reopened.primaryImageId).toBe(saved.product.images[1].id);
    expect(reopened.product.images.map(x => x.id)).toEqual(saved.product.images.map(x => x.id).reverse());
    expect((await prisma.productImage.findMany({ where: { productId: saved.id }, orderBy: { sortOrder: "asc" } }))[0].mediaId).toBe(asset.id);
    const removal = await existing(saved.id); removal.product.images = [];
    await editor.save("editor-r1", saved.id, removal);
    expect(await prisma.mediaAsset.count({ where: { id: asset.id } })).toBe(1);
  });
  it("rejects missing and foreign linked sources", async () => {
    for (const sourceProductId of ["missing", "editor-foreign"]) {
      const id = randomUUID(), input = draft();
      input.configuration = { ...config(id), groups: [{ type: "OPTIONS", id: "group", label: "Group", min: 0, max: 1,
        includedQuantity: 0, options: [{ id: "link", label: "Link", price: "0", maxQuantity: 1,
          linkedProduct: { sourceProductId, mode: "CUSTOM", customConfiguration: config(sourceProductId) } }] }] };
      expect((await put(id, input)).status).toBe(409);
      expect(await prisma.product.count({ where: { id } })).toBe(0);
    }
  });
  it("does not allow the ordinary price endpoint to bypass editVersion", async () => {
    const before = await editor.read("editor-r1", "editor-ordinary");
    await products.updatePrice("editor-r1", before.id, 15, before.editVersion);
    await expect(editor.save("editor-r1", before.id, {
      create: false, expectedProductVersion: before.editVersion, expectedConfigurationVersion: 0, product: before.product
    })).rejects.toMatchObject({ status: 409 });
    await expect(products.updatePrice("editor-r1", before.id, 16)).rejects.toMatchObject({ status: 400 });
    expect((await editor.read("editor-r1", before.id)).editVersion).toBe(before.editVersion + 1);
  });
  it("requires a version on legacy metadata writes and uses the same aggregate transaction", async () => {
    await expect(products.update("editor-r1", "editor-ordinary", { name: "Bypass" })).rejects.toMatchObject({ status: 400 });
    const saved = await editor.read("editor-r1", "editor-ordinary");
    await products.update("editor-r1", saved.id, { name: "Old route", expectedProductVersion: saved.editVersion });
    await expect(products.update("editor-r1", saved.id, { name: "Stale route", expectedProductVersion: saved.editVersion })).rejects.toMatchObject({ status: 409 });
  });
  it("imports only new products with an initial edit version, never upserts existing products", async () => {
    const input = { categoryId: "editor-c1", name: "Imported", basePrice: "50", currency: "SYP", isPopular: false,
      isNew: false, moodKeys: [], ingredients: [], nutrition: {}, images: [], sortOrder: 0 };
    const row = await prisma.$transaction(tx => products.createImportedProduct(tx, "editor-r1", input));
    expect(row.editVersion).toBe(1);
    const saved = await existing(row.id);
    saved.product.description = "Changed after import";
    expect((await editor.save("editor-r1", row.id, saved)).editVersion).toBe(2);
  });
  it("preserves availability, existing advanced media and unrelated nutrition on a metadata save", async () => {
    await prisma.product.update({ where: { id: "migration-p" }, data: { isFeatured: true, isNew: false } });
    await prisma.product3DModel.create({ data: { productId: "migration-p", url: "https://example.test/existing.glb", format: "GLB" } });
    const input = await editor.read("migration-r", "migration-p");
    await products.toggleAvailability("migration-r", "migration-p");
    await editor.save("migration-r", input.id, { create: false, expectedProductVersion: input.editVersion,
      expectedConfigurationVersion: 0, product: { ...input.product, description: "Edited" } });
    const row = await prisma.product.findUniqueOrThrow({ where: { id: input.id }, include: { media3d: true } });
    expect(row.isAvailable).toBe(false); expect(row.media3d?.url).toContain("existing.glb");
    expect(row.isFeatured).toBe(true); expect(row.isNew).toBe(false);
    expect(row.nutrition).toMatchObject({ otherMetadata: "keep" });
  });
  it("version-controls image and advanced-media attachment writers", async () => {
    const saved = await editor.read("editor-r1", "editor-ordinary");
    await media.attachImage("editor-r1", saved.id, { url: "https://example.test/new.jpg", expectedProductVersion: saved.editVersion });
    expect((await editor.read("editor-r1", saved.id)).editVersion).toBe(saved.editVersion + 1);
    await expect(media.attachImage("editor-r1", saved.id, { url: "https://example.test/stale.jpg", expectedProductVersion: saved.editVersion })).rejects.toMatchObject({ status: 409 });
    const model = "/uploads/editor-model.glb";
    await prisma.mediaAsset.create({ data: { restaurantId: "editor-r1", url: model, type: "MODEL_3D", provider: "CLOUDINARY", validatedFormat: "GLB" } });
    await media.attach3d("editor-r1", saved.id, { url: model, expectedProductVersion: saved.editVersion + 1 });
    expect((await editor.read("editor-r1", saved.id)).advancedMedia.model3dUrl).toBe(model);
  });
  it("checks HTTP authentication, roles and advanced media privileges", async () => {
    expect((await put(randomUUID(), draft(), "")).status).toBe(401);
    expect((await put(randomUUID(), draft(), employee)).status).toBe(403);
    const input = await existing("editor-network");
    input.configuration = config("editor-network", input.expectedConfigurationVersion + 1);
    input.product.basePrice = "10";
    expect((await put("editor-network", input, employee)).status).toBe(403);
    const ordinary = await existing("editor-ordinary");
    ordinary.advancedMedia = { model3dUrl: "", model3dFormat: "GLB", vrUrl: "" };
    expect((await put("editor-ordinary", ordinary)).status).toBe(403);
  });
  it("rejects invalid price precision, client-owned tenant/currency and malformed V2 without writing", async () => {
    const network = await existing("editor-network");
    network.product.basePrice = "999";
    expect((await put("editor-network", network)).status).toBe(400);
    const input = draft(); input.product.basePrice = "1.5";
    expect((await put(randomUUID(), input)).status).toBe(400);
    input.product.basePrice = "10";
    expect((await put(randomUUID(), { ...input, product: { ...input.product, currency: "USD" } })).status).toBe(400);
    expect((await put(randomUUID(), { ...input, configuration: { schemaVersion: 1 } })).status).toBe(400);
    expect((await put(randomUUID(), { ...input, advancedMedia: null })).status).toBe(400);
  });
  it("renders ordinary products through the existing public-menu service", async () => {
    const service = new PublicMenuService(prisma as never, flags, { get: () => undefined } as never);
    const result = await service.menu("editor-r1");
    expect(result.products.some(x => x.id === "editor-ordinary")).toBe(true);
    const ordinary = result.products.find(x => x.id === "editor-ordinary")!;
    expect(ordinary.name).toBe("Old route");
    expect(ordinary.basePrice).toBe(15);
  });
  it("keeps ordinary WhatsApp checkout server-priced on synthetic data, without sending a message", async () => {
    await prisma.restaurant.update({ where: { id: "editor-r1" }, data: { whatsappPhone: "000000000000" } });
    const service = new PublicMenuService(prisma as never, flags, { get: () => undefined } as never);
    const row = await prisma.product.findUniqueOrThrow({ where: { id: "editor-ordinary" } });
    const request = { items: [{ productSlug: row.slug, productId: row.id, expectedUnitPrice: row.basePrice!.toString(), quantity: 2 }], idempotencyKey: randomUUID(), fulfillmentType: "pickup" as const };
    const saved = await service.createWhatsappOrder("editor-r1", request);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: saved.orderId } });
    expect(order.totalAmount.toString()).toBe("30");
    expect(saved.message).toContain("Old route");
    expect(saved.message).toContain("30");
    expect((await service.createWhatsappOrder("editor-r1", request)).orderId).toBe(saved.orderId);
  });
  it("rejects linked dependency cycles inside a single aggregate transaction", async () => {
    const group = (sourceProductId: string): ProductConfigurationV2["groups"] => [{
      type: "OPTIONS", id: "cycle-g", label: "Link", min: 0, max: 1, includedQuantity: 0,
      options: [{ id: "cycle-o", label: "Target", price: "0", maxQuantity: 1,
        linkedProduct: { sourceProductId, mode: "CUSTOM", customConfiguration: config(sourceProductId) } }]
    }];
    await editor.save("editor-r1", "cycle-b", { ...draft("Cycle B"), configuration: config("cycle-b") });
    await editor.save("editor-r1", "cycle-a", { ...draft("Cycle A"), configuration: { ...config("cycle-a"), groups: group("cycle-b") } });
    const before = await editor.read("editor-r1", "cycle-b");
    const input = await existing("cycle-b");
    input.configuration = { ...config("cycle-b", 2), groups: group("cycle-a") };
    await expect(editor.save("editor-r1", "cycle-b", input)).rejects.toMatchObject({ status: 409 });
    expect(await editor.read("editor-r1", "cycle-b")).toEqual(before);
  });
  it("revalidates ORIGINAL consumers against a changed live source and rolls it back", async () => {
    const source = config("original-source");
    source.groups = [{ type: "SIZE", id: "source-size", label: "Sizes",
      sizes: [{ id: "source-small", label: "Small", price: "10" }] }];
    await editor.save("editor-r1", source.productId, { ...draft("Source"), configuration: source });
    const parent = config("original-parent");
    parent.groups = [{ type: "OPTIONS", id: "original-g", label: "Original", min: 0, max: 1, includedQuantity: 0,
      options: [{ id: "original-o", label: "Linked source", price: "0", maxQuantity: 1,
        linkedProduct: { sourceProductId: source.productId, mode: "ORIGINAL", originalPriceOverrides: { "source-small": { price: "3" } } } }] }];
    const saved = await editor.save("editor-r1", parent.productId, { ...draft("Parent"), configuration: parent });
    expect(saved.dependencies[0].sourceProductId).toBe(source.productId);
    const before = await editor.read("editor-r1", source.productId);
    const input = await existing(source.productId);
    input.configuration = { ...source, revision: 2, groups: [] };
    await expect(editor.save("editor-r1", source.productId, input)).rejects.toMatchObject({ status: 400 });
    expect(await editor.read("editor-r1", source.productId)).toEqual(before);
  });
  it("persists null Base with Sizes directly while rejecting V1 and mismatched database shapes", async () => {
    const id = randomUUID(), input = draft();
    input.product.basePrice = null;
    input.configuration = { ...config(id), basePrice: null, groups: [{ type: "SIZE", id: "s", label: "Sizes",
      sizes: [{ id: "small", label: "Small", price: "12" }] }] };
    const saved = await editor.save("editor-r1", id, input);
    expect(saved.product.basePrice).toBeNull(); expect(saved.configurationVersion).toBe(1);
    await expect(prisma.product.update({ where: { id }, data: { basePrice: "4" } })).rejects.toThrow();
    await expect(prisma.product.update({ where: { id }, data: { configurationTree: { ...input.configuration, schemaVersion: 1 } } })).rejects.toThrow();
  });
  it("keeps the configuration revision on an unchanged tree and compares Base prices numerically after reopening", async () => {
    const before = await editor.read("editor-r1", "editor-network");
    const input = await existing(before.id);
    input.product.description = "Metadata with unchanged tree";
    input.product.basePrice = "20.00";
    input.configuration = { ...before.configuration!, revision: before.configurationVersion + 1 };
    const saved = await editor.save("editor-r1", before.id, input);
    expect(saved.configurationVersion).toBe(before.configurationVersion);
    expect(saved.product.basePrice).toBe("20");
    expect(saved.product.description).toBe(input.product.description);
  });
  it("serves authorized library choices without allowing product owners to rewrite definitions", async () => {
    const headers = { authorization: "Bearer " + owner, "x-restaurant-id": "editor-r1", "content-type": "application/json" };
    const restaurant = await fetch(origin + "/dashboard/restaurants/current", { headers });
    expect((await restaurant.json()).data.currency).toBe("SYP");
    const response = await fetch(origin + "/dashboard/media/meal-details", { headers });
    expect(response.status).toBe(200);
    expect(JSON.stringify(await response.json())).toContain("editor-value-demo");
    const before = await prisma.mealDetailLibraryItem.findUniqueOrThrow({ where: { id: "editor-value-demo" } });
    expect((await fetch(origin + "/dashboard/media/meal-details/editor-value-demo", { method: "PATCH", headers, body: JSON.stringify({ displayName: "forged" }) })).status).toBe(403);
    expect(await prisma.mealDetailLibraryItem.findUniqueOrThrow({ where: { id: before.id } })).toEqual(before);
  });
  it("keeps independent flags and product-specific VALUE/PRESENCE without altering library defaults", async () => {
    const input = draft("DEMO صوص BBQ"), id = randomUUID();
    input.product.isFeatured = true; input.product.isNew = false; input.product.isPopular = false;
    input.product.mealDetails = [{ libraryId: "editor-value-demo", label: "forged", value: "450 غ", icon: "bad" },
      { libraryId: "editor-presence-demo", label: "forged", value: "", icon: "bad" }];
    expect((await put(id, input)).status).toBe(200);
    const next = await existing(id);next.product.isNew = true;next.product.isPopular = true;
    expect((await put(id, next)).status).toBe(200);
    const result = await editor.read("editor-r1", id);
    expect(result.product).toMatchObject({ isNew: true, isPopular: true, isFeatured: true });
    expect(result.product.mealDetails.map(x => [x.libraryId, x.value])).toEqual([["editor-value-demo", "450 غ"], ["editor-presence-demo", ""]]);
    expect((await prisma.mealDetailLibraryItem.findUniqueOrThrow({ where: { id: "editor-value-demo" } })).value).toBe("قيمة مكتبة عامة");
  });
  it.each([
    { moods:["cheese-lovers"], isNew:false, isPopular:false },
    { moods:["cheese-lovers","BBQ"], isNew:false, isPopular:false },
    { moods:[], isNew:false, isPopular:false },
    { moods:[], isNew:true, isPopular:false },
    { moods:["cheese-lovers"], isNew:false, isPopular:true },
    { moods:["BBQ"], isNew:true, isPopular:false },
    { moods:["cheese-lovers","BBQ"], isNew:true, isPopular:true }
  ])("preserves independent Mood/New/Popular over real HTTP: %j", async ({moods,isNew,isPopular}) => {
    const id=randomUUID(),input=draft("Mood fixture");
    Object.assign(input.product,{moodKeys:moods,isNew,isPopular,isFeatured:false});
    expect((await put(id,input)).status).toBe(200);
    const result=await editor.read("editor-r1",id);
    expect(result.product).toMatchObject({moodKeys:moods,isNew,isPopular,isFeatured:false});
    const reopened=await existing(id);reopened.product.description="unrelated edit";
    expect((await put(id,reopened)).status).toBe(200);
    expect((await editor.read("editor-r1",id)).product).toMatchObject({moodKeys:moods,isNew,isPopular,isFeatured:false});
  });
  it("uploads a real image with ownership and rejects forged content without pending-file residue", async () => {
    const headers = { authorization: "Bearer " + owner, "x-restaurant-id": "editor-r1" };
    const jpeg = readFileSync(resolve(process.cwd(), "../web/public/assets/public/demo-pizza-cheese.jpg"));
    const data = new FormData();data.append("file", new Blob([jpeg], { type: "image/jpeg" }), "demo.jpg");data.append("type", "IMAGE");
    const response = await fetch(origin + "/dashboard/media/upload", { method: "POST", headers, body: data });
    const body = await response.json();expect(response.status, JSON.stringify(body)).toBe(201); const asset = body.data;
    expect(asset.restaurantId).toBe("editor-r1");expect((await fetch(asset.url)).status).toBe(200);
    const pending = readdirSync(getUploadsDirectory()).filter(x => x.startsWith(".pending-"));
    const bad = new FormData();bad.append("file", new Blob(["not an image"], { type: "image/png" }), "forged.png");bad.append("type", "IMAGE");
    expect((await fetch(origin + "/dashboard/media/upload", { method: "POST", headers, body: bad })).status).toBe(400);
    expect(readdirSync(getUploadsDirectory()).filter(x => x.startsWith(".pending-"))).toEqual(pending);
  });
  it("enforces five new images while preserving and safely editing pre-existing larger galleries", async () => {
    const tooMany = draft();tooMany.product.images = Array.from({ length: 6 }, (_, i) => ({ url: "https://example.test/new-" + i + ".jpg", altText: "x" }));
    expect((await put(randomUUID(), tooMany)).status).toBe(400);
    const id = "fields-existing-six-1280", input = await existing(id);input.product.name = "DEMO preserved six";input.product.images.reverse();
    expect((await put(id, input)).status).toBe(200);const before = await editor.read("editor-r1", id);expect(before.product.images).toHaveLength(6);
    const replace = await existing(id);replace.product.images[0] = { url: "https://example.test/new-over-limit.jpg", altText: "new" };
    expect((await put(id, replace)).status).toBe(400);expect(await editor.read("editor-r1", id)).toEqual(before);
  });
  it("preserves existing advanced media through authenticated admin metadata save",async()=>{
    const id="admin-model-fixture",input=draft("Admin model fixture");
    expect((await put(id,input)).status).toBe(200);
    await prisma.mediaAsset.create({data:{restaurantId:"editor-r1",url:"https://example.test/demo-approved.glb",type:"MODEL_3D",provider:"CLOUDINARY",validatedFormat:"GLB"}});
    const current=await existing(id);current.advancedMedia={model3dUrl:"https://example.test/demo-approved.glb",model3dFormat:"GLB",vrUrl:""};
    expect((await put(id,current,admin)).status).toBe(200);
    expect((await editor.read("editor-r1",id)).advancedMedia.model3dFormat).toBe("GLB");
  });
  it("provides isolated 50/120-product catalogs, paginated search beyond the first page, and tenant isolation",async()=>{
    await prisma.category.create({data:{id:"management-category",restaurantId:"editor-r1",name:"إدارة QA",slug:"management-qa",sortOrder:90}});
    await prisma.product.createMany({data:[50,120].flatMap(count=>Array.from({length:count},(_,i)=>({id:`management-${count}-${i}`,restaurantId:"editor-r1",categoryId:"management-category",name:`QA Catalog${count} ${String(i).padStart(3,"0")} عربي`,slug:`qa-catalog${count}-${i}`,basePrice:100+i,currency:"SYP",sortOrder:1000+count*10+i})))});
    await prisma.product.create({data:{id:"management-other-tenant",restaurantId:"editor-r2",categoryId:"editor-c2",name:"QA Catalog120 119 عربي",slug:"other-tenant-search",basePrice:8,currency:"USD"}});
    const get=async(q:string)=>{const response=await fetch(origin+"/dashboard/products?"+q,{headers:{authorization:"Bearer "+owner,"x-restaurant-id":"editor-r1"}});expect(response.status).toBe(200);return (await response.json()).data};
    const network=await get("limit=10&page=1&search=Changed%20Network");
    expect(network.data.find((p:any)=>p.id==="editor-network")?.configurationPrice).toEqual({minimumPrice:null,priceDisplay:"UNAVAILABLE"});
    const availability=()=>fetch(origin+"/dashboard/products/editor-network/toggle-availability",{method:"PATCH",headers:{authorization:"Bearer "+owner,"x-restaurant-id":"editor-r1"}});
    expect((await availability()).status).toBe(200);
    try {const available=await get("limit=10&page=1&search=Changed%20Network");expect(available.data.find((p:any)=>p.id==="editor-network")?.configurationPrice).toEqual({minimumPrice:"20",priceDisplay:"EXACT"});}
    finally {expect((await availability()).status).toBe(200);}
    const first=await get("limit=10&page=1&sort=sortOrder&search=QA%20Catalog120");const second=await get("limit=10&page=2&sort=sortOrder&search=QA%20Catalog120");
    expect(first.meta.total).toBe(120);expect(first.data).toHaveLength(10);expect(second.data).toHaveLength(10);expect(new Set([...first.data,...second.data].map((p:any)=>p.id)).size).toBe(20);
    const found=await get("limit=10&page=1&search=119%20عربي");expect(found.data.map((p:any)=>p.id)).toEqual(["management-120-119"]);
    const denied=await fetch(origin+"/dashboard/products?search=QA",{headers:{authorization:"Bearer "+owner,"x-restaurant-id":"editor-r2"}});expect(denied.status).toBe(403);
  });
  it("returns bounded picker pages with the same availability and modes as the legacy catalog", async () => {
    const headers = { authorization: "Bearer " + owner, "x-restaurant-id": "editor-r1" };
    const get = async (query: string) => fetch(origin + "/dashboard/products?" + query, { headers });
    const legacy = (await (await get("sort=sortOrder")).json()).data.data;
    expect(legacy.length).toBeGreaterThan(100);
    const first = (await (await get("view=choices&limit=100")).json()).data;
    expect(first.meta).toEqual({ page: 1, limit: 100, total: legacy.length, hasMore: true });
    const choices = [...first.data];
    for (let page = 2; choices.length < legacy.length; page++) {
      const result = (await (await get("view=choices&limit=100&page=" + page)).json()).data;
      expect(result.data.length).toBeGreaterThan(0);
      choices.push(...result.data);
    }
    expect(choices).toEqual(legacy.map(({ id, name, slug, isAvailable, configurationMode }: {
      id: string; name: string; slug: string; isAvailable: boolean; configurationMode: string;
    }) => ({ id, name, slug, isAvailable, configurationMode })));
    for (const view of ["page", "choices"]) {
      expect((await (await get("view=" + view)).json()).data.data).toHaveLength(20);
      expect((await get("view=" + view + "&limit=101")).status).toBe(400);
    }
  });
  it("preserves admin XLSX and grants scoped owner access while denying employees",async()=>{
    const headers=(jwt:string)=>({authorization:"Bearer "+jwt,"x-restaurant-id":"editor-r1"});
    const template=await fetch(origin+"/dashboard/products/import/template",{headers:headers(admin)});expect(template.status).toBe(200);
    const book=new ExcelJS.Workbook();await book.xlsx.load(Buffer.from(await template.arrayBuffer()) as never);const sheet=book.getWorksheet("Products")!;
    expect(sheet.getRow(1).values).toEqual([undefined,...PRODUCT_V2_COLUMNS]);sheet.getRow(2).values=["","QA Existing Import","One",450,"QA import",false,true,"","",""];
    const bytes=await book.xlsx.writeBuffer();const form=()=>{const value=new FormData();value.append("file",new Blob([bytes as never]),"isolated.xlsx");return value};
    const preview=await fetch(origin+"/dashboard/products/import/preview",{method:"POST",headers:headers(admin),body:form()});expect(preview.status,await preview.clone().text()).toBe(201);
    const imported=await fetch(origin+"/dashboard/products/import",{method:"POST",headers:headers(admin),body:form()});expect(imported.status,await imported.clone().text()).toBe(201);
    expect(await prisma.product.count({where:{restaurantId:"editor-r1",name:"QA Existing Import"}})).toBe(1);
    const exported=await fetch(origin+"/dashboard/products/export",{headers:headers(admin)});expect(exported.status).toBe(200);expect(exported.headers.get("content-type")).toContain("spreadsheetml");
    const output=new ExcelJS.Workbook();await output.xlsx.load(Buffer.from(await exported.arrayBuffer()) as never);expect(output.getWorksheet("Products")!.getRow(1).values).toEqual([undefined,...PRODUCT_V2_COLUMNS]);
    expect(JSON.stringify(output.getWorksheet("Products")!.getSheetValues())).toContain("QA Existing Import");
    expect((await fetch(origin+"/dashboard/products/export",{headers:headers(owner)})).status).toBe(403);
    expect((await fetch(origin+"/dashboard/products/import/preview",{method:"POST",headers:headers(employee),body:form()})).status).toBe(403);
  });
  it("exposes Base editability for empty/optional Network without changing pricing or tenant scoping",async()=>{
    for(const kind of ["empty","optional","size","original-size","custom-size"]){
      const id="table-"+kind,configuration=config(id);
      if(kind==="optional")configuration.groups=[{type:"OPTIONS",id:"extras",label:"إضافات",min:0,max:null,includedQuantity:1,options:[{id:"cheese",label:"جبن",price:"5",maxQuantity:null}]}];
      if(kind==="size")configuration.groups=[{type:"SIZE",id:"sizes",label:"الحجم",sizes:[{id:"small",label:"صغير",price:"20"}]}];
      if(kind==="original-size"||kind==="custom-size")configuration.groups=[{type:"OPTIONS",id:"linked",label:"مشروب",min:0,max:1,includedQuantity:0,options:[{id:"drink",label:"مشروب",price:"0",maxQuantity:1,linkedProduct:kind==="original-size"?{sourceProductId:"table-size",mode:"ORIGINAL"}:{sourceProductId:"table-size",mode:"CUSTOM",customConfiguration:{...config("table-size"),groups:[{type:"SIZE",id:"custom-sizes",label:"حجم",sizes:[{id:"c-small",label:"صغير",price:"30"}]}]}}}]}];
      const input=draft("QA Table "+kind);input.configuration=configuration;expect((await put(id,input)).status).toBe(200);
    }
    const response=await fetch(origin+"/dashboard/products?search=QA%20Table&limit=100",{headers:{authorization:"Bearer "+owner,"x-restaurant-id":"editor-r1"}});
    expect(response.status).toBe(200);const rows=(await response.json()).data.data;
    for(const row of rows)expect(row.basePriceEditable).toBe(["table-empty","table-optional"].includes(row.id));
    expect(rows).toHaveLength(5);
    for(const id of ["table-empty","table-optional"]){
      const current=await editor.read("editor-r1",id),input=await existing(id);
      input.product.basePrice="200";input.configuration={...current.configuration!,revision:current.configurationVersion+1,basePrice:"200"};
      expect((await put(id,input)).status).toBe(200);
      const after=await editor.read("editor-r1",id);expect(after.product.basePrice).toBe("200");expect(after.configuration?.basePrice).toBe("200");
      expect(after.configuration?.groups).toEqual(current.configuration?.groups);expect(after.configurationVersion).toBe(2);
      expect((await put(id,input)).status).toBe(409);
      await prisma.product.update({where:{id},data:{isActive:true,isAvailable:true}});
    }
    const after=await fetch(origin+"/dashboard/products?search=QA%20Table&limit=100",{headers:{authorization:"Bearer "+owner,"x-restaurant-id":"editor-r1"}});
    const changed=(await after.json()).data.data;
    for(const id of ["table-empty","table-optional"])expect(changed.find((p:any)=>p.id===id).configurationPrice.minimumPrice).toBe("200");
  });
  it("keeps complete-category reorder, tenant and role guards while accepting a category subset",async()=>{
    const records=await prisma.product.findMany({where:{restaurantId:"editor-r1",categoryId:"management-category",deletedAt:null},orderBy:[{sortOrder:"asc"},{id:"asc"}]});
    const other=await prisma.product.findMany({where:{restaurantId:"editor-r1",categoryId:"editor-c1"},select:{id:true,sortOrder:true},orderBy:{id:"asc"}});
    const items=records.map((p,index)=>({id:p.id,sortOrder:index}));[items[0].sortOrder,items[1].sortOrder]=[1,0];
    const move=(value:unknown,jwt=owner)=>fetch(origin+"/dashboard/products/reorder",{method:"PATCH",headers:{authorization:"Bearer "+jwt,"x-restaurant-id":"editor-r1","content-type":"application/json"},body:JSON.stringify({items:value})});
    expect((await move(items.slice(0,10))).status).toBe(400);
    expect((await move(items,employee)).status).toBe(403);
    expect((await move([...items.slice(0,-1),{id:"management-other-tenant",sortOrder:items.length-1}])).status).toBe(400);
    expect((await move(items)).status).toBe(200);
    expect(await prisma.product.findMany({where:{restaurantId:"editor-r1",categoryId:"editor-c1"},select:{id:true,sortOrder:true},orderBy:{id:"asc"}})).toEqual(other);
    const after=await prisma.product.findMany({where:{restaurantId:"editor-r1",categoryId:"management-category",deletedAt:null},orderBy:{sortOrder:"asc"}});
    expect(after.map(x=>x.id)).toEqual([records[1].id,records[0].id,...records.slice(2).map(x=>x.id)]);
  });
  it("commits only one conflicting reorder and rejects an outdated product version",async()=>{
    const categoryId="reorder-concurrency";
    await prisma.category.create({data:{id:categoryId,restaurantId:"editor-r1",name:"Race",slug:categoryId}});
    await prisma.product.createMany({data:[0,1,2].map(i=>({id:"race-order-"+i,restaurantId:"editor-r1",categoryId,slug:"race-order-"+i,name:"Race "+i,basePrice:10,sortOrder:i}))});
    const changes=(ranks:number[])=>ranks.map((sortOrder,i)=>({id:"race-order-"+i,sortOrder,expectedSortOrder:i,expectedEditVersion:0}));
    const send=(items:ReturnType<typeof changes>)=>fetch(origin+"/dashboard/products/reorder",{method:"PATCH",
      headers:{authorization:"Bearer "+owner,"x-restaurant-id":"editor-r1","content-type":"application/json"},
      body:JSON.stringify({response:"ack",categoryId,items})});
    const sorted=await fetch(origin+"/dashboard/products?view=order&categoryId="+categoryId,{
      headers:{authorization:"Bearer "+owner,"x-restaurant-id":"editor-r1"}});
    expect((await sorted.json()).data.data).toEqual([0,1,2].map(i=>({id:"race-order-"+i,sortOrder:i,editVersion:0})));
    const proposed=[changes([2,0,1]),changes([1,2,0])];
    const responses=await Promise.all(proposed.map(send));
    expect(responses.map(r=>r.status).sort()).toEqual([200,409]);
    const winner=responses.findIndex(r=>r.ok);
    expect((await responses[winner].json()).data).toEqual({updated:3});
    const current=()=>prisma.product.findMany({where:{categoryId},select:{id:true,sortOrder:true},orderBy:{id:"asc"}});
    const saved=await current();expect(saved.map(r=>r.sortOrder)).toEqual(proposed[winner].map(r=>r.sortOrder));
    const stale=saved.map((row,i)=>({...row,expectedSortOrder:row.sortOrder,sortOrder:i,expectedEditVersion:i===2?1:0}));
    expect((await send(stale)).status).toBe(409);expect(await current()).toEqual(saved);
  });
  it("preserves a concurrent library edit and a complete-category reorder",async()=>{
    const restaurantId="editor-r1",categoryId="i1-parallel";
    await prisma.category.create({data:{id:categoryId,restaurantId,name:"Parallel",slug:categoryId}});
    for(const id of ["i1-parallel-a","i1-parallel-b"]){
      const input=draft(id);input.product.categoryId=categoryId;
      expect((await put(id,input)).status).toBe(200);
    }
    const rows=()=>prisma.product.findMany({where:{restaurantId,categoryId},orderBy:{sortOrder:"asc"}});
    const old=await rows(), edit=await existing(old[0].id);
    edit.product.ingredients=[{libraryId:"editor-ingredient",name:"Cheese"}];
    const reorder=async()=>{
      const current=await rows();
      return fetch(origin+"/dashboard/products/reorder",{method:"PATCH",headers:{authorization:"Bearer "+owner,"x-restaurant-id":restaurantId,"content-type":"application/json"},
        body:JSON.stringify({response:"ack",categoryId,items:current.map((r,i)=>({id:r.id,sortOrder:old[1-i].sortOrder,expectedSortOrder:r.sortOrder,expectedEditVersion:r.editVersion}))})});
    };
    const [saved,moved]=await Promise.all([put(old[0].id,edit),reorder()]);
    expect([200,409]).toContain(saved.status);expect([200,409]).toContain(moved.status);
    if(saved.status===409){const again=await existing(old[0].id);again.product.ingredients=edit.product.ingredients;expect((await put(old[0].id,again)).status).toBe(200);}
    if(moved.status===409)expect((await reorder()).status).toBe(200);
    expect((await rows()).map(r=>r.id)).toEqual([old[1].id,old[0].id]);
    expect((await existing(old[0].id)).product.ingredients[0].libraryId).toBe("editor-ingredient");
  });

  it("records the offset gap after an equal-count insert and removal between reads",async()=>{
    const tenant="i1-offset";
    await prisma.restaurant.create({data:{id:tenant,slug:tenant,name:"Offset DEMO"}});
    await prisma.product.createMany({data:Array.from({length:42},(_,i)=>({id:tenant+i,restaurantId:tenant,slug:"p"+i,name:"P"+i,sortOrder:i,basePrice:10}))});
    const page=(i:number)=>products.list(tenant,{view:"page",page:i,limit:20,sort:"sortOrder"});
    const first=await page(1);
    await prisma.$transaction([prisma.product.update({where:{id:tenant+0},data:{deletedAt:new Date()}}),
      prisma.product.create({data:{id:tenant+42,restaurantId:tenant,slug:"p42",name:"P42",sortOrder:42,basePrice:10}})]);
    const second=await page(2),third=await page(3);
    const ids=[...first.data,...second.data,...third.data].map(r=>r.id);
    expect(new Set(ids).size).toBe(42);expect(ids).not.toContain(tenant+20);
    expect((await page(1)).data.map(r=>r.id)).toContain(tenant+20);
  });

  it("detects catalog membership and order changes even at equal counts and scopes the window to the restaurant",async()=>{
    const restaurantId="i2-window";
    const categoryId="i2-category";
    await prisma.restaurant.create({data:{id:restaurantId,slug:restaurantId,name:"Window DEMO",categories:{create:{id:categoryId,slug:"c",name:"C"}}}});
    await prisma.product.createMany({data:["a","b","c"].map((id,i)=>({restaurantId,categoryId,id:"i2-"+id,slug:id,name:id,basePrice:100,sortOrder:i}))});
    const page=(i:number,review?:"missingImage")=>products.list(restaurantId,{view:"page",consistency:"window",limit:1,page:i,review});
    const first=await page(1);
    expect(first.meta.windowSignature).toMatch(/^[a-f0-9]{32}$/);
    expect((await page(2)).meta.windowSignature).toBe(first.meta.windowSignature);
    await prisma.product.update({where:{id:"editor-ordinary"},data:{updatedAt:new Date()}});
    expect((await page(2)).meta.windowSignature).toBe(first.meta.windowSignature);
    await prisma.$transaction([prisma.product.update({where:{id:"i2-a"},data:{deletedAt:new Date()}}),
      prisma.product.create({data:{restaurantId,categoryId,id:"i2-d",slug:"d",name:"d",basePrice:100,sortOrder:9}})]);
    const next=await page(2);
    expect(next.meta.total).toBe(first.meta.total);
    expect(next.meta.windowSignature).not.toBe(first.meta.windowSignature);
    await prisma.category.update({where:{id:categoryId},data:{sortOrder:8}});
    expect((await page(1)).meta.windowSignature).not.toBe(next.meta.windowSignature);
    const missing=await page(1,"missingImage");
    await prisma.productImage.create({data:{productId:"i2-b",url:"/demo.png"}});
    expect((await page(1,"missingImage")).meta.windowSignature).not.toBe(missing.meta.windowSignature);
    expect((await products.list(restaurantId,{view:"page",limit:1})).meta).not.toHaveProperty("windowSignature");
  });

  it("appends new Legacy and V2 products after the destination tail, excluding deleted/foreign rows",async()=>{
    await prisma.category.createMany({data:[{id:"order-destination",restaurantId:"editor-r1",name:"QA Tail",slug:"order-destination",sortOrder:95},{id:"order-empty",restaurantId:"editor-r1",name:"QA Empty",slug:"order-empty",sortOrder:96}]});
    await prisma.product.createMany({data:[{id:"tail-a",restaurantId:"editor-r1",categoryId:"order-destination",slug:"tail-a",name:"QA Tail A",basePrice:10,currency:"SYP",sortOrder:4},{id:"tail-b",restaurantId:"editor-r1",categoryId:"order-destination",slug:"tail-b",name:"QA Tail B",basePrice:10,currency:"SYP",sortOrder:8},{id:"tail-deleted",restaurantId:"editor-r1",categoryId:"order-destination",slug:"tail-deleted",name:"Deleted",basePrice:10,currency:"SYP",sortOrder:999,deletedAt:new Date()}]});
    let expected=9;
    for(const kind of ["legacy","empty-network","sizes"]){
      const id="tail-"+kind,input=draft("QA Tail "+kind);input.product.categoryId="order-destination";
      if(kind!=="legacy"){input.configuration=config(id);if(kind==="sizes")input.configuration.groups=[{type:"SIZE",id:"tail-size",label:"حجم",sizes:[{id:"small",label:"صغير",price:"20"}]}]}
      expect((await put(id,input)).status).toBe(200);expect((await prisma.product.findUniqueOrThrow({where:{id}})).sortOrder).toBe(expected++);
    }
    const first=draft("QA Empty first");first.product.categoryId="order-empty";expect((await put("tail-first-empty",first)).status).toBe(200);
    expect((await prisma.product.findUniqueOrThrow({where:{id:"tail-first-empty"}})).sortOrder).toBe(0);
  });
  it("moves an existing product to the category tail and preserves rank on same-category metadata save",async()=>{
    const id="tail-first-empty",input=await existing(id);input.product.categoryId="order-destination";
    expect((await put(id,input)).status).toBe(200);expect((await prisma.product.findUniqueOrThrow({where:{id}})).sortOrder).toBe(12);
    const again=await existing(id);again.product.description="Metadata only";expect((await put(id,again)).status).toBe(200);
    expect((await prisma.product.findUniqueOrThrow({where:{id}})).sortOrder).toBe(12);
    const foreign=await existing(id);foreign.product.categoryId="editor-c2";expect((await put(id,foreign)).status).toBe(400);
    expect((await prisma.product.findUniqueOrThrow({where:{id}})).categoryId).toBe("order-destination");
  });
  it("serializes simultaneous creates and legacy POST at the destination tail",async()=>{
    const inputs=["tail-concurrent-a","tail-concurrent-b"].map(id=>{const input=draft("QA Tail "+id);input.product.categoryId="order-destination";return {id,input}});
    const responses=await Promise.all(inputs.map(({id,input})=>put(id,input)));expect(responses.map(x=>x.status)).toEqual([200,200]);
    const ranks=await prisma.product.findMany({where:{id:{in:inputs.map(x=>x.id)}},select:{sortOrder:true},orderBy:{sortOrder:"asc"}});
    expect(ranks.map(x=>x.sortOrder)).toEqual([13,14]);
    const response=await fetch(origin+"/dashboard/products",{method:"POST",headers:{authorization:"Bearer "+owner,"x-restaurant-id":"editor-r1","content-type":"application/json"},body:JSON.stringify({name:"QA Tail old API",categoryId:"order-destination",basePrice:10,currency:"SYP"})});
    expect(response.status,await response.clone().text()).toBe(201);expect((await response.json()).data.sortOrder).toBe(15);
  });
  it("keeps each append when pairs of editors repeatedly create different meals in one category",async()=>{
    const restaurantId="editor-r1",categoryId="i1-tail-stress";
    await prisma.category.create({data:{id:categoryId,restaurantId,name:"Append DEMO",slug:categoryId}});
    for(let i=0;i<8;i++){
      const saved=await Promise.all(["a","b"].map(suffix=>{
        const id=categoryId+i+suffix,input=draft(id);
        input.product.categoryId=categoryId;
        return put(id,input);
      }));
      for(const response of saved)expect(response.status,await response.text()).toBe(200);
    }
    const rows=await prisma.product.findMany({where:{restaurantId,categoryId},orderBy:{sortOrder:"asc"}});
    expect(rows.map(p=>p.sortOrder)).toEqual(Array.from({length:16},(_,i)=>i));
  });

  it("keeps live menu and editor projections consistent across overlapping definition and product saves",async()=>{
    const definition=await prisma.mealDetailLibraryItem.create({data:{marketId:"market-a",adminName:"وزن مركزي",
      adminNameNormalized:"وزن مركزي",displayName:"الوزن",icon:"scale",iconUrl:"/assets/public/demo-pizza-cheese.jpg"}});
    const id="a4-concurrent-projection";
    const input=draft();
    input.product.mealDetails=[{libraryId:definition.id,label:"الوزن",value:"200 g",icon:"scale"}];
    expect((await put(id,input)).status).toBe(200);
    const menu=new PublicMenuService(prisma as never,flags,{get:()=>undefined} as never);
    const read=async()=>JSON.parse(JSON.stringify((await menu.menu("editor-r1",undefined,false)).products.find(p=>p.id===id)));
    const before=await read();
    const update=await existing(id);
    update.product.mealDetails[0].value="350 g";
    const [response]=await Promise.all([put(id,update),prisma.mealDetailLibraryItem.update({
      where:{id:definition.id},data:{displayName:"وزن الحصة",icon:"heart",iconUrl:null}
    })]);
    if(response.status===409){
      const fresh=await existing(id); fresh.product.mealDetails[0].value="350 g";
      expect((await put(id,fresh)).status).toBe(200);
    }else expect(response.status).toBe(200);
    const after=await read();
    expect(before.nutrition.details[0]).toMatchObject({displayName:"الوزن",value:"200 g"});
    expect(after.nutrition.details[0]).toMatchObject({displayName:"وزن الحصة",value:"350 g",icon:"heart",iconUrl:""});
    expect(after.price).toEqual(before.price);
    expect((await existing(id)).product.mealDetails[0]).toMatchObject({label:"وزن الحصة",value:"350 g",iconUrl:""});
    const version=(await existing(id)).expectedProductVersion;
    await prisma.mealDetailLibraryItem.update({where:{id:definition.id},data:{displayName:"وزن الوجبة"}});
    const changed=await read();
    expect(changed.nutrition.details[0]).toMatchObject({displayName:"وزن الوجبة",value:"350 g"});
    expect(await read()).toEqual(changed);
    expect((await existing(id)).expectedProductVersion).toBe(version);
  });

  it("isolates owner and admin library operations and refuses reassignment with existing links", async () => {
    const call = (path:string,method="GET",body?:unknown,token=admin,tenant="editor-r1") => fetch(origin+path,{
      method,headers:{authorization:"Bearer "+token,"x-restaurant-id":tenant,"content-type":"application/json"},
      ...(body ? {body:JSON.stringify(body)} : {})});
    const foreign = await prisma.ingredientLibraryItem.create({data:{marketId:"market-b",adminName:"cheese",adminNameNormalized:"editor-cheese",displayName:"Foreign-only"}});
    const list = await call("/dashboard/media/ingredients?marketId=market-b","GET",undefined,owner);
    expect(list.status).toBe(200);
    expect(await list.text()).not.toContain(foreign.id);
    for(const action of ["PATCH","DELETE"])
      expect((await call("/admin/library/ingredients/"+foreign.id+"?marketId=market-a",action,action==="PATCH"?{displayName:"Overwritten"}:undefined)).status).toBe(404);
    const input=draft();
    input.product.ingredients=[{libraryId:foreign.id,name:"ignored"}];
    expect((await put("wrong-market",input)).status).toBe(400);
    const switchMarket = {expectedMarketId:"market-a",marketId:"market-b"};
    expect((await call("/admin/restaurants/editor-r1/market","PATCH",switchMarket,owner)).status).toBe(403);
    expect((await call("/admin/restaurants/editor-r1/market","PATCH",switchMarket)).status).toBe(409);
    expect((await prisma.restaurant.findUniqueOrThrow({where:{id:"editor-r1"}})).marketId).toBe("market-a");
    const id="a4-unassigned";
    await prisma.restaurant.create({data:{id,slug:id,name:"Unassigned",country:"AA",currency:"SYP",
      members:{create:{userId:"editor-owner",role:"OWNER"}}}});
    const plain=draft("Manual meal"); plain.product.categoryId=null; plain.product.ingredients=[{name:"Local herb"}];
    expect((await put("a4-manual",plain,owner,id)).status).toBe(200);
    expect(await (await call("/dashboard/media/ingredients?marketId=market-a","GET",undefined,owner,id)).text()).not.toContain("editor-ingredient");
    input.product.categoryId=null;
    expect((await put("unassigned-linked",input,owner,id)).status).toBe(400);
    const menu=new PublicMenuService(prisma as never,flags,{get:()=>undefined} as never);
    expect((await menu.products(id)).find(p=>p.id==="a4-manual")?.ingredients).toMatchObject([{name:"Local herb"}]);
    expect((await call("/admin/restaurants/"+id+"/market","PATCH",{expectedMarketId:null,marketId:"market-a"})).status).toBe(200);
    expect((await call("/admin/restaurants/"+id+"/market","PATCH",{expectedMarketId:null,marketId:"market-b"})).status).toBe(409);
    expect((await call("/admin/restaurants/"+id+"/market","PATCH",switchMarket)).status).toBe(200);
    const current=await call("/dashboard/media/ingredients","GET",undefined,owner,id);
    expect(await current.text()).toContain(foreign.id);
    const forged="corrupt-foreign-link";
    expect((await put(forged,draft())).status).toBe(200);
    await prisma.product.update({where:{id:forged},data:{ingredients:[{libraryId:foreign.id,name:"Foreign-only"},{name:"Local"}]}});
    const view=(await menu.products("editor-r1")).find(p=>p.id===forged)!;
    expect(view.ingredients).toMatchObject([{name:"Local"}]);
    expect(JSON.stringify((await existing(forged)).product.ingredients)).not.toContain("Foreign-only");
  });

  it("measures batched library projection on isolated catalogs with 50, 100 and 500 products", async () => {
    await measureLinkedLibraryReads();
    if (process.env.LIBRARY_A4_FULL_BENCHMARK === "1") {
      await promisify(execFile)(process.execPath,[resolve(__dirname,"../../../prisma/library-market-benchmark.cjs")],{timeout:120_000});
    }
  }, 90_000);

  it.skipIf(process.env.I1_OPERATIONS_BENCHMARK!=="1")("compares historical HTTP reads, reorders and a nested trusted quote",async()=>{
    await promisify(execFile)(process.execPath,[resolve(__dirname,"../../../prisma/i1-operations-benchmark.cjs")],{timeout:360_000,windowsHide:true});
  },370_000);

  it.skipIf(!process.env.UNIFIED_V62_BROWSER_SCRIPT)("runs the V62 browser lifecycle against this isolated authenticated API", async () => {
    const script = process.env.UNIFIED_V62_BROWSER_SCRIPT!;
    const result = await promisify(execFile)(process.execPath, [script], {
      env: { ...process.env, UNIFIED_V62_API_ORIGIN: origin, UNIFIED_V62_OWNER_TOKEN: owner, UNIFIED_V62_ADMIN_TOKEN: admin },
      timeout: (process.env.V62_REFERENCE_HTML ? 900_000 : 480_000) + Number(process.env.UNIFIED_EDITOR_DEMO_SECONDS ?? 0) * 1000, windowsHide: true, maxBuffer: 1024 * 1024
    });
    expect(result.stdout).toContain("V62_BROWSER_PASS");
  }, (process.env.V62_REFERENCE_HTML ? 920_000 : 490_000) + Number(process.env.UNIFIED_EDITOR_DEMO_SECONDS ?? 0) * 1000);
  it("manages central definitions with role checks, versioned saves and stable types", async () => {
    const call = (path: string, method: string, token: string, body?: object) =>
      fetch(origin + "/admin/library/" + path + "?marketId=market-a", {method, headers: {Authorization: "Bearer " + token,
        "Content-Type": "application/json"}, body: body && JSON.stringify(body)});
    const payload = {adminName: "صوص BBQ", displayName: "صوص البيت"};
    expect((await fetch(origin + "/admin/library/ingredients")).status).toBe(401);
    for (const [method,path] of [["POST","ingredients"],["PATCH","ingredients/editor-ingredient"],["DELETE","ingredients/editor-ingredient"]])
      expect((await call(path,method,owner,method === "DELETE" ? undefined : payload)).status).toBe(403);
    expect((await call("ingredients","POST",admin,{...payload,adminName:"BBQ"})).status).toBe(400);
    expect((await call("ingredients","POST",admin,{...payload,imageUrl:"/uploads/absent.png"})).status).toBe(400);
    const created=await call("ingredients","POST",admin,payload);
    expect(created.status).toBe(201);
    const item=(await created.json()).data;
    expect((await call("ingredients","POST",admin,payload)).status).toBe(409);
    const names=["صوص أول","صوص ثاني"];
    const saves=await Promise.all(names.map(displayName=>call("ingredients/"+item.id,"PATCH",admin,{displayName,expectedUpdatedAt:item.updatedAt})));
    expect(saves.map(r=>r.status).sort()).toEqual([200,409]);
    const latest=(await saves.find(r=>r.ok)!.json()).data;
    expect((await call("ingredients/"+item.id,"PATCH",admin,{expectedUpdatedAt:latest.updatedAt,isActive:false})).ok).toBe(true);
    expect((await app.get(ProductLibraryService).listIngredients("market-a")).data.some(x=>x.id===item.id)).toBe(false);
    expect((await call("ingredients/"+item.id,"PATCH",admin,{isActive:true})).ok).toBe(true);
    for(const type of ["VALUE","PRESENCE"]) {
      const res=await call("meal-details","POST",admin,{adminName:"تفصيل "+type, valueType:type});
      expect(res.status).toBe(201);
      const detail=(await res.json()).data;
      expect(detail).toMatchObject({value:null,valueType:type});
      expect((await call("meal-details/"+detail.id,"PATCH",admin,{valueType:type==="VALUE"?"PRESENCE":"VALUE"})).status).toBe(400);
      expect((await call("meal-details/"+detail.id,"PATCH",admin,{value:"500"})).status).toBe(400);
    }
  });

  it("previews old name-only Excel rows without borrowing a VALUE or promoting local names", async () => {
    await prisma.mealDetailLibraryItem.create({data:{ marketId:"market-a", id:"a2-old-weight",adminName:"وزن تاريخي",adminNameNormalized:"وزن تاريخي",displayName:"الوزن",value:"950 g",valueType:"VALUE"}});
    const book=new ExcelJS.Workbook(),sheet=book.addWorksheet("Products");
    sheet.addRow([...PRODUCT_IMPORT_COLUMNS]);
    sheet.addRow(["","Historical value","One",100,"",false,false,"","","وزن تاريخي"]);
    sheet.addRow(["","Presence row","One",100,"",false,false,"","","تفصيل PRESENCE"]);
    sheet.addRow(["","Unknown local","One",100,"",false,false,"","مكون محلي فقط",""]);
    const bytes=await book.xlsx.writeBuffer(),form=new FormData();
    form.append("file",new Blob([bytes as never]),"library-a2.xlsx");
    const before=await prisma.ingredientLibraryItem.count();
    const res=await fetch(origin+"/dashboard/products/import/preview",{method:"POST",headers:{Authorization:"Bearer "+admin,"x-restaurant-id":"editor-r1"},body:form});
    expect(res.status).toBe(201);
    const preview=(await res.json()).data;
    expect(preview.summary.invalidRows).toBe(2);
    expect(preview.summary.validRows).toBe(1);
    expect(JSON.stringify(preview.rows)).toContain("يحتاج قيمة خاصة بالصنف");
    expect(await prisma.ingredientLibraryItem.count()).toBe(before);
  });

  it("round-trips XLSX v2 through owner HTTP, PostgreSQL, editor and public projections", async () => {
    await verifyExcelRoundTrip(prisma, origin, admin, editor, new PublicMenuService(prisma as never, flags, { get: () => undefined } as never));
  }, 90000);

  it("permanently deletes only the confirmed library definition and its recognized links", async () => {
    const previousMarket = process.env.ORDERSAWA_LIBRARY_MARKET_ID;
    process.env.ORDERSAWA_LIBRARY_MARKET_ID = "market-a";
    try {
      const call = (path: string, method = "GET", token = admin, body?: object, market = "market-a") =>
        fetch(origin + "/admin/library/" + path + "?marketId=" + market, {
          method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
          body: body && JSON.stringify(body),
        });
      const preview = async (path: string, count: number) => {
        const response = await call(path);
        expect(response.status).toBe(200);
        const plan = (await response.json()).data;
        expect(plan.linkedProductCount).toBe(count);
        return { token: plan.token };
      };
      const add = async (kind: "ingredients" | "meal-details", name: string, extra: object = {}, market = "market-a") => {
        const response = await call(kind, "POST", admin, { adminName: name, displayName: name, ...extra }, market);
        expect(response.status).toBe(201);
        return (await response.json()).data.id as string;
      };
      const unused = await add("ingredients", "مكون بلا ارتباط");
      const unusedPath = "ingredients/" + unused + "/permanent";
      expect((await call(unusedPath, "GET", owner)).status).toBe(403);
      expect((await call(unusedPath, "DELETE", owner, {})).status).toBe(403);
      expect((await call(unusedPath, "DELETE", admin, {})).status).toBe(400);
      expect((await call(unusedPath, "GET", admin, undefined, "market-b")).status).toBe(409);
      expect((await call(unusedPath, "DELETE", admin, await preview(unusedPath, 0))).status).toBe(200);

      const name = "مكون اختبار الحذف";
      const imageUrl = "/assets/public/demo-pizza-cheese.jpg";
      const ingredient = await add("ingredients", name, { imageUrl });
      const foreign = await add("ingredients", name, { imageUrl }, "market-b");
      const keep = await add("ingredients", "مكون يبقى", { imageUrl });
      const value = await add("meal-details", "تفصيل للقيمة", { valueType: "VALUE", iconUrl: imageUrl });
      const presence = await add("meal-details", "تفصيل وجودي", { valueType: "PRESENCE" });
      const ingredientLink = { libraryId: ingredient, name };
      const keepLink = { libraryId: keep, name: "مكون يبقى" };
      const valueLink = { libraryId: value, label: "تفصيل للقيمة", value: "500", icon: "utensils" };
      const presenceLink = { libraryId: presence, label: "تفصيل وجودي", value: "", icon: "utensils" };
      const p1 = "fc05-linked-1", p2 = "fc05-linked-2", p3 = "fc05-foreign";
      await prisma.restaurant.create({ data: { id: "fc05-restaurant", slug: "fc05-restaurant", name: "Synthetic FC05", marketId: "market-a" } });
      await prisma.product.create({ data: {
        id: p1, restaurantId: "editor-r1", categoryId: "editor-c1", slug: p1, name: p1, description: "Preserved",
        basePrice: "10", configurationTree: config(p1), configurationVersion: 1,
        ingredients: { items: [ingredientLink, keepLink, ingredientLink], other: "keep" },
        nutrition: { details: [valueLink], items: [presenceLink], weight: 5 },
        images: { create: { url: imageUrl, sortOrder: 0 } },
      } });
      await prisma.product.createMany({ data: [
        { id: p2, restaurantId: "fc05-restaurant", slug: p2, name: p2, basePrice: "400", ingredients: [ingredientLink],
          nutrition: [valueLink], deletedAt: new Date() },
        { id: p3, restaurantId: "editor-r2", slug: p3, name: p3, basePrice: "400",
          ingredients: [{ libraryId: foreign, name }] },
      ] });
      const order = await prisma.order.create({ data: {
        restaurantId: "editor-r1", status: "SENT_TO_WHATSAPP", totalAmount: "10", currency: "SYP",
        whatsappMessage: "Historical order", cartSnapshot: { ingredients: [ingredientLink] },
      } });
      const readProduct = (id = p1) => prisma.product.findUniqueOrThrow({ where: { id }, include: { images: true } });
      const before = await readProduct();
      const beforeForeign = await readProduct(p3);
      const staleEditor = await existing(p1);
      const excelHeaders = { authorization: "Bearer " + admin, "x-restaurant-id": "editor-r1" };
      const template = await fetch(origin + "/dashboard/products/import/template", { headers: excelHeaders });
      expect(template.status).toBe(200);
      const oldWorkbook = new ExcelJS.Workbook();
      await oldWorkbook.xlsx.load(Buffer.from(await template.arrayBuffer()) as never);
      oldWorkbook.getWorksheet("Products")!.getRow(2).values = ["", "FC05 Excel ID", "One", 100, "", false, false, "", "", "", "old-id"];
      oldWorkbook.getWorksheet("Products")!.getRow(3).values = ["", "FC05 Excel name", "One", 100, "", false, false, "", name, "", "old-name"];
      oldWorkbook.getWorksheet("Selections")!.addRow(["old-id", "INGREDIENT", ingredient, ""]);
      const excelForm = new FormData();
      excelForm.append("file", new Blob([Buffer.from(await oldWorkbook.xlsx.writeBuffer()) as never]), "before-fc05.xlsx");
      const publicPath = origin + "/public/menus/editor-r1/products";
      const publicBefore = await fetch(publicPath);
      expect((await publicBefore.text())).toContain(name);
      const ingredientPath = "ingredients/" + ingredient + "/permanent";
      const oldPlan = await preview(ingredientPath, 2);
      expect(await readProduct()).toEqual(before);
      await prisma.product.update({ where: { id: p2 }, data: { ingredients: [] } });
      expect((await call(ingredientPath, "DELETE", admin, oldPlan)).status).toBe(409);
      const onePlan = await preview(ingredientPath, 1);
      await prisma.product.update({ where: { id: p2 }, data: { ingredients: [ingredientLink] } });
      expect((await call(ingredientPath, "DELETE", admin, onePlan)).status).toBe(409);
      const currentPlan = await preview(ingredientPath, 2);
      await prisma.$executeRawUnsafe(`CREATE FUNCTION fc05_fail_delete() RETURNS trigger LANGUAGE plpgsql AS
        $$ BEGIN RAISE EXCEPTION 'FC05 atomic rollback test'; END; $$`);
      await prisma.$executeRawUnsafe(`CREATE TRIGGER fc05_rollback BEFORE DELETE ON "IngredientLibraryItem"
        FOR EACH ROW WHEN (OLD.id IS NOT NULL) EXECUTE FUNCTION fc05_fail_delete()`);
      try {
        expect((await call(ingredientPath, "DELETE", admin, currentPlan)).status).toBe(500);
        expect(await readProduct()).toEqual(before);
        expect(await prisma.ingredientLibraryItem.count({ where: { id: ingredient } })).toBe(1);
      } finally {
        await prisma.$executeRawUnsafe('DROP TRIGGER fc05_rollback ON "IngredientLibraryItem"');
        await prisma.$executeRawUnsafe("DROP FUNCTION fc05_fail_delete()");
      }

      expect((await call(ingredientPath, "DELETE", admin, currentPlan)).status).toBe(200);
      expect((await put(p1, staleEditor)).status).toBe(409);
      const editorAfter = await editor.read("editor-r1", p1);
      expect(editorAfter.product.ingredients.map(row => row.libraryId)).toEqual([keep]);
      expect((await readProduct(p2)).ingredients).toEqual([]);
      expect(await readProduct(p3)).toEqual(beforeForeign);
      expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toEqual(order);
      const oldTag = publicBefore.headers.get("etag");
      expect(oldTag).toBeTruthy();
      const publicAfter = await fetch(publicPath, { headers: { "If-None-Match": oldTag! } });
      expect(publicAfter.status).toBe(200);
      expect(publicAfter.headers.get("etag")).not.toBe(oldTag);
      expect(await publicAfter.text()).not.toContain(name);
      const excelPreview = await fetch(origin + "/dashboard/products/import/preview", {
        method: "POST", headers: excelHeaders, body: excelForm,
      });
      expect(excelPreview.status).toBe(201);
      const excelIssues = (await excelPreview.json()).data.issues;
      expect(excelIssues).toEqual(expect.arrayContaining([
        expect.objectContaining({ sheet: "Selections", cell: "C2" }),
        expect.objectContaining({ sheet: "Products", cell: "I3" }),
      ]));

      const detailPath = "meal-details/" + value + "/permanent";
      expect((await call(detailPath, "DELETE", admin, await preview(detailPath, 2))).status).toBe(200);
      expect((await call("meal-details/" + presence, "PATCH", admin, { isActive: false })).ok).toBe(true);
      expect((await editor.read("editor-r1", p1)).product.mealDetails).toEqual([]);
      expect((await readProduct()).nutrition).toEqual({ details: [], items: [presenceLink], weight: 5 });
      expect((await call("meal-details/" + presence, "PATCH", admin, { isActive: true })).ok).toBe(true);
      expect((await call("meal-details/" + presence, "PATCH", admin, { isActive: false })).ok).toBe(true);
      const presencePath = "meal-details/" + presence + "/permanent";
      expect((await call(presencePath, "DELETE", admin, await preview(presencePath, 1))).status).toBe(200);
      const after = await readProduct();
      expect(after).toEqual({ ...before, updatedAt: after.updatedAt, editVersion: before.editVersion + 3,
        ingredients: { items: [keepLink], other: "keep" }, nutrition: { details: [], items: [], weight: 5 } });
      for (const id of [ingredient, value, presence]) {
        const refs = await prisma.$queryRaw<{ total: number }[]>`
          SELECT count(*)::int AS total FROM "Product" p
          WHERE jsonb_path_exists(to_jsonb(p), 'lax $.**.libraryId ? (@ == $id)', jsonb_build_object('id', ${id}::text))`;
        expect(refs[0].total).toBe(0);
      }
      expect(await add("ingredients", name)).not.toBe(ingredient);
      expect(await readProduct()).toEqual(after);

      const raceId = await add("ingredients", "مكون اختبار التزامن");
      const racePath = "ingredients/" + raceId + "/permanent";
      const racePlan = await preview(racePath, 0);
      const input = draft("FC05 concurrent product");
      input.product.ingredients = [{ libraryId: raceId, name: "مكون اختبار التزامن" }];
      const [remove, link] = await Promise.all([
        call(racePath, "DELETE", admin, racePlan),
        put("fc05-concurrent-product", input),
      ]);
      expect([200, 409]).toContain(remove.status);
      if (remove.ok) {
        expect(link.ok).toBe(false);
        expect(await prisma.product.count({ where: { id: "fc05-concurrent-product" } })).toBe(0);
      } else {
        expect(await prisma.ingredientLibraryItem.count({ where: { id: raceId } })).toBe(1);
      }
    } finally {
      if (previousMarket === undefined) delete process.env.ORDERSAWA_LIBRARY_MARKET_ID;
      else process.env.ORDERSAWA_LIBRARY_MARKET_ID = previousMarket;
    }
  }, 45_000);

  it("plans, removes, verifies and restores only proven links in a disposable database", async () => {
    const productId="cleanup-mixed";
    const lib=await prisma.ingredientLibraryItem.create({data:{ marketId:null, id:"a2-old-mint",adminName:"نعنع",adminNameNormalized:"نعنع",displayName:"نعنع"}});
    expect((await put(productId,draft())).ok).toBe(true);
    const kept={libraryId:"editor-ingredient",name:"جبن"};
    const scoped=()=>Promise.all([prisma.ingredientLibraryItem.findMany({where:{marketId:{not:null}},orderBy:{id:"asc"}}),
      prisma.mealDetailLibraryItem.findMany({where:{marketId:{not:null}},orderBy:{id:"asc"}})]);
    const protectedDefinitions=await scoped();
    expect(new Set(protectedDefinitions[0].map(x=>x.marketId)).size).toBeGreaterThan(1);
    const local={name:"نعنع",recipe:"local"};
    await prisma.product.update({where:{id:productId},data:{ingredients:{items:[local,kept,{libraryId:lib.id,name:"نعنع"}]},nutrition:{weight:250}}});
    const file=resolve(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY!, "..", "cleanup-manifest.json");
    const cli=(act:string,digest?:string,manifest=file)=>promisify(execFile)(process.execPath,[
      resolve(__dirname,"../../../prisma/library-cleanup.cjs"),act,manifest,...(digest?[digest]:[])]);
    const before=await prisma.product.findUniqueOrThrow({where:{id:productId}});
    const ambiguousFile=file+".ambiguous";
    await prisma.product.update({where:{id:productId},data:{ingredients:[{libraryId:lib.id,note:"independent"}]}});
    const ambiguous=JSON.parse((await cli("plan",undefined,ambiguousFile)).stdout);
    expect(ambiguous.blockers).toBeGreaterThan(0);
    await expect(cli("apply",ambiguous.digest,ambiguousFile)).rejects.toThrow();
    await prisma.product.update({where:{id:productId},data:{ingredients:before.ingredients as object}});
    const stale=JSON.parse((await cli("plan",undefined,file+".stale")).stdout);
    await prisma.ingredientLibraryItem.update({where:{id:lib.id},data:{marketId:"market-b"}});
    await expect(cli("apply",stale.digest,file+".stale")).rejects.toThrow();
    await prisma.ingredientLibraryItem.update({where:{id:lib.id},data:{marketId:null,updatedAt:lib.updatedAt}});
    const plan=JSON.parse((await cli("plan")).stdout);
    expect(plan.products).toBeGreaterThan(0);
    expect(plan.blockers).toBe(0);
    expect(await prisma.product.findUniqueOrThrow({where:{id:productId}})).toMatchObject({ingredients:before.ingredients,editVersion:before.editVersion});
    await expect(cli("apply","bad-digest")).rejects.toThrow();
    await cli("apply",plan.digest);
    await cli("apply",plan.digest);
    await cli("verify",plan.digest);
    const after=await prisma.product.findUniqueOrThrow({where:{id:productId}});
    expect(after).toMatchObject({ingredients:{items:[local,kept]},nutrition:before.nutrition,name:before.name,currency:before.currency,
      configurationTree:before.configurationTree,editVersion:before.editVersion+1});
    expect(after.basePrice?.toString()).toBe(before.basePrice?.toString());
    expect(await prisma.ingredientLibraryItem.count({where:{marketId:null}})).toBe(0);
    expect(await prisma.mealDetailLibraryItem.count({where:{marketId:null}})).toBe(0);
    const template=await fetch(origin+"/dashboard/products/import/template",{headers:{Authorization:"Bearer "+admin,"x-restaurant-id":"editor-r1"}});
    expect(template.ok).toBe(true);
    expect(await prisma.ingredientLibraryItem.count({where:{marketId:null}})).toBe(0);
    expect(await prisma.mealDetailLibraryItem.count({where:{marketId:null}})).toBe(0);
    expect(await scoped()).toEqual(protectedDefinitions);
    await cli("restore",plan.digest);
    await cli("restore",plan.digest);
    expect(await prisma.product.findUniqueOrThrow({where:{id:productId}})).toMatchObject({ingredients:before.ingredients,nutrition:before.nutrition});
    expect(await prisma.ingredientLibraryItem.findUniqueOrThrow({where:{id:lib.id}})).toEqual(lib);
  },60000);

});

async function verifyExcelRoundTrip(prisma: PrismaClient, origin: string, admin: string,
  editor: ProductEditorService, publicMenu: PublicMenuService) {
  const tenant = "excel-qa";
  const dir = join(dirname(process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY!), "xlsx");
  await mkdir(dir, { recursive: true });
  const headers = { authorization: "Bearer " + admin, "x-restaurant-id": tenant };
  await prisma.restaurant.create({ data: { marketId:"market-a", id: tenant, name: "Excel QA", slug: tenant, currency: "SYP",
    members: { create: { userId: "editor-owner", role: "OWNER" } },
    categories: { create: { id: "excel-cat", name: "وجبات", slug: "meals" } } } });
  await prisma.menu.create({data:{restaurantId:tenant,slug:"excel-menu",name:"Excel"}});
  for (const id of ["a","b","archived"]) await prisma.ingredientLibraryItem.create({data:{ marketId:"market-a",
    id:"excel-"+id, adminName:"excel-"+id,adminNameNormalized:"excel-"+id,displayName:"جبنة",isActive:id!=="archived"}});
  for (const [id,type] of [["weight","VALUE"],["salt","VALUE"],["halal","PRESENCE"]]) {
    await prisma.mealDetailLibraryItem.create({data:{ marketId:"market-a", id:"excel-"+id,adminName:"excel-"+id,
      adminNameNormalized:"excel-"+id,displayName:id,valueType:type as "VALUE"|"PRESENCE",value:"ignored"}});
  }
  const endpoint = origin+"/dashboard/products/";
  async function download(path: string, file?: string) {
    const response = await fetch(endpoint+path,{headers});
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (file) await writeFile(join(dir,file+".xlsx"),bytes);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(bytes as never);
    return book;
  }
  async function upload(book: ExcelJS.Workbook | Buffer, path="import/preview", filename?: string) {
    const bytes = Buffer.isBuffer(book) ? book : Buffer.from(await book.xlsx.writeBuffer());
    if(filename) await writeFile(join(dir,filename+".xlsx"),bytes);
    const form = new FormData();
    form.append("file",new Blob([bytes as never]),"menu.xlsx");
    const response = await fetch(endpoint+path,{method:"POST",headers,body:form});
    return {status:response.status,body:await response.json()};
  }
  async function accepted(book: ExcelJS.Workbook, path="import/preview", filename?: string) {
    const {status,body}=await upload(book,path,filename);
    expect(status,JSON.stringify(body)).toBe(201);
    if(path.endsWith("preview")) {
      expect(body.data.globalErrors).toEqual([]);
      expect(body.data.rows.filter((x:{isValid:boolean})=>!x.isValid)).toEqual([]);
    }
    return body.data;
  }
  const snapshot=()=>prisma.product.findMany({where:{restaurantId:tenant},orderBy:{id:"asc"},
    include:{images:true,configurationDependencies:true}});
  const definitions=()=>Promise.all([prisma.ingredientLibraryItem.count(),prisma.mealDetailLibraryItem.count()]);
  const wrongExcel = await prisma.ingredientLibraryItem.create({data:{marketId:"market-b",adminName:"excel-a",adminNameNormalized:"excel-a",displayName:"Foreign Excel"}});
  const beforeDefinitions=await definitions();
  const book=await download("import/template","01-template");
  expect(JSON.stringify(book.getWorksheet("Catalog")!.getSheetValues())).not.toContain(wrongExcel.id);
  expect((await accepted(book)).summary.totalRows).toBe(0);
  const products=book.getWorksheet("Products")!, selections=book.getWorksheet("Selections")!;
  for(const [i,key] of ["single","double","presence","plain"].entries()) {
    products.getRow(i+2).values=["","QA "+key,"وجبات",500,"=literal",false,false,"","","",key];
  }
  const photo = readFileSync(resolve(process.cwd(),"../web/public/assets/public/demo-pizza-cheese.jpg"));
  const imageId = book.addImage({buffer:photo as never,extension:"jpeg"});
  products.addImage(imageId,{tl:{col:0,row:1},ext:{width:42,height:42}});
  selections.addRows([["single","VALUE","excel-weight","200 غرام"],["single","VALUE","excel-salt",0],
    ["single","PRESENCE","excel-halal",""],["single","INGREDIENT","excel-b"],["single","INGREDIENT","excel-a"],
    ["double","VALUE","excel-weight","350 غرام"],["presence","PRESENCE","excel-halal"]]);
  expect((await accepted(book,"import/preview","02-values-presence")).summary.wouldImport).toBe(4);
  expect(await snapshot()).toEqual([]);
  await accepted(book,"import");
  expect((await upload(book,"import")).status).toBe(400);
  const rows=await snapshot(), single=rows.find(p=>p.name==="QA single")!,double=rows.find(p=>p.name==="QA double")!;
  expect(single.images).toHaveLength(1);
  const edited=(await editor.read(tenant,single.id)).product;
  expect(edited.mealDetails.map(x=>[x.libraryId,x.value,x.valueType])).toEqual([
    ["excel-weight","200 غرام","VALUE"],["excel-salt","0","VALUE"],["excel-halal","","PRESENCE"]]);
  expect(edited.ingredients.map(x=>x.libraryId)).toEqual(["excel-b","excel-a"]);
  expect((await editor.read(tenant,double.id)).product.mealDetails[0].value).toBe("350 غرام");
  const plain=rows.find(p=>p.name==="QA plain")!;
  await prisma.product.update({where:{id:plain.id},data:{ingredients:{items:["local"],vendor:{keep:true}},
    nutrition:{weight:"old",other:"keep"},images:{create:{url:"/assets/public/product-detail.png",sortOrder:0}},
    configurationVersion:1,configurationTree:{schemaVersion:2,productId:plain.id,revision:1,basePrice:"500",groups:[
      {type:"OPTIONS",id:"parent",label:"Main",min:0,max:1,includedQuantity:0,options:[
        {id:"op",label:"Extra",price:"25",maxQuantity:1,children:[{type:"SIZE",id:"size",label:"Size",sizes:[{id:"small",label:"Small",price:"500"}]}]}]}]}}});
  await prisma.ingredientLibraryItem.update({where:{id:"excel-b"},data:{isActive:false}});
  await prisma.productConfigurationDependency.create({data:{restaurantId:tenant,productId:plain.id,
    sourceProductId:double.id,optionId:"op",path:"groups.0.options.0",mode:"ORIGINAL",configurationVersion:1}});
  const before=await snapshot(), exported=await download("export","04-roundtrip");
  expect(exported.getWorksheet("Products")!.getCell("E2").type).toBe(ExcelJS.ValueType.String);
  expect(exported.getWorksheet("Selections")!.getSheetValues().flat()).toContain("350 غرام");
  await accepted(exported); await accepted(exported,"import"); await accepted(exported,"import");
  expect(await snapshot()).toEqual(before);
  const publicRows=(await publicMenu.menu(tenant)).products;
  for(const [p,value] of [[single,"200 غرام"],[double,"350 غرام"]] as const) {
    const nutrition=publicRows.find(x=>x.id===p.id)!.nutrition;
    expect(JSON.stringify(nutrition)).toContain(value);
  }
  expect(JSON.stringify(publicRows.find(x=>x.id===single.id)!.nutrition)).toContain("PRESENCE");
  const valueRow=exported.getWorksheet("Selections")!.getRows(2,10)!.find(r=>r.getCell(3).text==="excel-weight" && r.getCell(1).text==="id:"+single.id)!;
  valueRow.getCell(4).value="225 غرام";
  const table=exported.getWorksheet("Products")!;
  const plainRow=table.getRows(2,4)!.find(r=>r.getCell(11).text==="id:"+plain.id)!;
  plainRow.getCell(5).value="updated description";
  await accepted(exported,"import");
  expect((await editor.read(tenant,single.id)).product.mealDetails[0].value).toBe("225 غرام");
  expect((await snapshot()).find(p=>p.id===plain.id)).toMatchObject({configurationTree:before.find(p=>p.id===plain.id)!.configurationTree,
    ingredients:before.find(p=>p.id===plain.id)!.ingredients,nutrition:{other:"keep"},configurationDependencies:before.find(p=>p.id===plain.id)!.configurationDependencies,images:before.find(p=>p.id===plain.id)!.images});
  valueRow.getCell(4).value="stale";
  expect((await upload(exported,"import")).status).toBe(400);
  const legacy=new ExcelJS.Workbook(),sheet=legacy.addWorksheet("Products");
  sheet.addRow([...PRODUCT_IMPORT_COLUMNS]);sheet.addRow(["","Old row","وجبات",15,"",false,false,"","excel-a","excel-halal"]);
  await accepted(legacy,"import","03-legacy");
  sheet.getCell("J2").value="excel-weight";
  expect((await upload(legacy)).body.data.rows[0].errors.join(" ")).toContain("قيمة خاصة بالصنف");
  const invalid=await download("import/template");
  const ip=invalid.getWorksheet("Products")!, is=invalid.getWorksheet("Selections")!;
  ip.getRow(2).values=["","Invalid","وجبات",-1,"",false,false,"","","","bad"];
  ip.getRow(3).values=["","Invalid","وجبات",1,"",false,false,"","","","bad"];
  ip.getRow(4).values=["","Foreign","وجبات",1,"",false,false,"","","","id:editor-network",new Date().toISOString()];
  is.addRows([["bad","VALUE","excel-weight",""],["bad","INGREDIENT",wrongExcel.id],["bad","INGREDIENT","excel-archived"]]);
  const last=await snapshot(), bad=await upload(invalid,"import/preview","05-invalid");
  expect(bad.body.data.summary.wouldImport).toBe(0);
  expect(bad.body.data.summary.invalidRows).toBe(3);
  expect((await upload(invalid,"import")).status).toBe(400);
  expect(await snapshot()).toEqual(last);
  const candidate=await download("import/template");
  candidate.getWorksheet("Products")!.getRow(2).values=["","Concurrent archive","وجبات",10,"",false,false,"","","","current"];
  candidate.getWorksheet("Selections")!.addRow(["current","INGREDIENT","excel-a"]);
  await accepted(candidate);
  await prisma.ingredientLibraryItem.update({where:{id:"excel-a"},data:{isActive:false}});
  expect((await upload(candidate,"import")).status).toBe(400);
  expect(await snapshot()).toEqual(last);
  expect(await definitions()).toEqual(beforeDefinitions);
  expect((await upload(Buffer.from("not an xlsx"))).status).toBe(400);
  // Distinct names can normalize to the same URL. Even a retired row reserves its slug.
  await prisma.product.create({ data: { restaurantId: tenant, name: "Retired", slug: "fr1-slug",
    categoryId: "excel-cat", basePrice: 3, currency: "SYP", deletedAt: new Date() } });
  const collisions = new ExcelJS.Workbook();
  const collisionRows = collisions.addWorksheet("Products");
  collisionRows.addRows([[...PRODUCT_IMPORT_COLUMNS], ["", "FR1/Slug", "وجبات", 2], ["", "FR1+Slug", "وجبات", 2]]);
  await accepted(collisions, "import");
  expect(await prisma.product.findMany({ where: { restaurantId: tenant, slug: { startsWith: "fr1-slug" }, deletedAt: null },
    orderBy: { sortOrder: "asc" }, select: { slug: true } })).toEqual([{ slug: "fr1-slug-2" }, { slug: "fr1-slug-3" }]);
  expect((await upload(collisions, "import")).status).toBe(400);
  const bulk=new ExcelJS.Workbook(), bulkSheet=bulk.addWorksheet("Products");
  bulkSheet.addRow([...PRODUCT_IMPORT_COLUMNS]);
  for(let i=0;i<500;i++) bulkSheet.addRow(["","Bulk "+i,"وجبات",i]);
  expect((await accepted(bulk)).summary.wouldImport).toBe(500);
  const sampleMenu=async()=>{
    const samples=[];
    for(let i=0;i<6;i++){
      const response=await fetch(origin+"/public/menus/"+tenant+"?track=0");
      expect(response.status).toBe(200);
      const menu=(await response.json()).data;
      const visible=menu.products.filter((row:{name:string})=>row.name.startsWith("Bulk ")).length;
      expect([0,500]).toContain(visible);
      samples.push({visible}); // Atomic visibility only, outside the performance catalog sizes.
    }
    return samples;
  };
  const idle=await sampleMenu();
  const [,concurrent]=await Promise.all([accepted(bulk,"import"),sampleMenu()]);
  const committed=await sampleMenu();
  expect(committed.every(sample=>sample.visible===500)).toBe(true);
  await writeFile(join(dir,"menu-during-excel.json"),JSON.stringify({idle,concurrent,committed},null,2));
  expect(await prisma.product.count({where:{restaurantId:tenant,name:{startsWith:"Bulk "}}})).toBe(500);
}

async function measureLinkedLibraryReads() {
  const datasourceUrl = process.env.UNIFIED_SAVE_TEST_DATABASE_URL!;
  assert.match(datasourceUrl, /@127\.0\.0\.1:\d+\/unified_save_[a-f0-9]+$/);
  const db = new PrismaClient({datasourceUrl, log: [{level: "query", emit: "event"}]});
  let queries = 0, sqlMs = 0;
  db.$on("query", event => { queries++; sqlMs += event.duration; });
  const dir = process.env.UNIFIED_SAVE_TEST_DATA_DIRECTORY!;
  const owners = ["bench-alfa", "bench-bravo", "bench-charlie"];
  // Explicit synthetic memberships for the experiment only. No country or currency inference.
  const allowed = new Map(owners.map((owner, i) => [owner, i === 2 ? ["other"] : ["a","b","c","d"]]));
  const iid = (key: string) => "bench-ing-" + key;
  const did = (key: string) => "bench-detail-" + key;
  async function render(owner: string, take: number, live: boolean) {
    const marketId = owner === owners[2] ? "market-b" : "market-a";
    const products = await db.product.findMany({where: {restaurantId: owner}, orderBy: {slug:"asc"}, take,
      select: {id:true, ingredients:true, nutrition:true}});
    const defs = await libraryForProducts(db,marketId,live ? products : []);
    return products.map(p => {
      const ingredients = live ? projectLibrary(p.ingredients,defs,false,"public") : p.ingredients;
      const nutrition = live ? projectLibrary(p.nutrition,defs,true,"public") : p.nutrition;
      return {id:p.id,ingredients:ingredientView(ingredients ?? null).entries.map(({field:{name,imageUrl}})=>({name,imageUrl})),
        details:detailView(nutrition ?? null).entries.map(({field:{label,value,icon,iconUrl}})=>({label,value,icon,iconUrl}))};
    });
  }
  const server = createHttpServer(async (req,res)=>{
    try {
      const url = new URL(req.url!, "http://localhost");
      const data = await render(owners[0], Number(url.searchParams.get("n")), url.pathname==="/linked");
      res.end(JSON.stringify(data));
    } catch { res.statusCode=500; res.end(); }
  });
  const summary=[];
  try {
    await db.restaurant.createMany({data:owners.map((id,i)=>({id,slug:id,name:id,marketId:i===2?"market-b":"market-a"}))});
    for (const key of ["a","b","c","d","other"]) {
      await db.ingredientLibraryItem.create({data:{marketId:key==="other"?"market-b":"market-a",id:iid(key),adminName:iid(key),adminNameNormalized:iid(key),displayName:"Fresh",imageUrl:"/new.jpg",isActive:key!=="b"}});
      await db.mealDetailLibraryItem.create({data:{marketId:key==="other"?"market-b":"market-a",id:did(key),adminName:did(key),adminNameNormalized:did(key),displayName:"Weight",valueType:key==="d"?"PRESENCE":"VALUE",icon:"scale",iconUrl:"/scale.png"}});
    }
    for (const owner of owners) {
      const keys=allowed.get(owner)!;
      await db.product.createMany({data:Array.from({length:owner===owners[0]?500:2},(_,i)=>{
        const k=keys[i%keys.length];
        return {restaurantId:owner,name:"Fixture",slug:String(i).padStart(3,"0"),basePrice:100,
          ingredients:[{libraryId:iid(k),name:"Old",imageUrl:"/old.jpg"},{name:"Local"}],
          nutrition:{details:[{libraryId:did(k),label:"Old detail",value:k==="d"?"":(i%2?"350 g":"200 g"),icon:"old"}]}};
      })});
    }
    const original = await db.product.findFirstOrThrow({where:{restaurantId:owners[0],slug:"000"},
      select:{updatedAt:true,editVersion:true,ingredients:true,nutrition:true,basePrice:true}});
    await db.ingredientLibraryItem.update({where:{id:iid("a")},data:{displayName:"Updated",imageUrl:"/changed.jpg"}});
    for (const owner of owners.slice(0,2)) {
      const rendered=await render(owner,2,true);
      assert.deepEqual(rendered[0].ingredients[0],{name:"Updated",imageUrl:"/changed.jpg"});
      assert.equal(rendered[1].ingredients[0].name,"Fresh"); // archived
      assert.equal(rendered[0].ingredients[1].name,"Local");
      assert.deepEqual(rendered.map(p=>p.details[0].value),["200 g","350 g"]);
    }
    assert.equal((await render(owners[2],1,true))[0].ingredients[0].name,"Fresh");
    const presence = (await render(owners[0],4,true))[3].details[0];
    assert.deepEqual(presence, {label:"Weight",value:"",icon:"scale",iconUrl:"/scale.png"});
    const after = await db.product.findFirstOrThrow({where:{restaurantId:owners[0],slug:"000"},
      select:{updatedAt:true,editVersion:true,ingredients:true,nutrition:true,basePrice:true}});
    assert.deepEqual(after, original);
    await new Promise<void>(resolve=>server.listen(0,"127.0.0.1",resolve));
    const address=server.address(); assert(address && typeof address!=="string");
    for (const n of [50,100,500]) for (const mode of ["stored","linked"]) {
      const url: string="http://127.0.0.1:"+address.port+"/"+mode+"?n="+n;
      const warm: Response=await fetch(url); assert.equal(warm.status,200); await warm.arrayBuffer();
      const elapsed:number[]=[], counts:number[]=[], durations:number[]=[];
      let bytes=0;
      const cpu=process.cpuUsage();
      for(let i=0;i<20;i++) {
        queries=sqlMs=0;
        const start=performance.now();
        const response=await fetch(url); assert.equal(response.status,200);
        const body=await response.arrayBuffer();
        elapsed.push(performance.now()-start); bytes=body.byteLength;
        counts.push(queries); durations.push(sqlMs);
      }
      const used=process.cpuUsage(cpu);
      assert(counts.every(count=>count===(mode==="linked"?3:1)));
      elapsed.sort((a,b)=>a-b);
      summary.push({products:n,mode,samples:elapsed.length,queriesPerRequest:counts[0],
        meanSqlMs:durations.reduce((a,b)=>a+b)/durations.length,httpP50Ms:elapsed[9],httpP95Ms:elapsed[18],
        responseBytes:bytes,processCpuMsPerRequest:(used.user+used.system)/1000/elapsed.length});
    }
    await writeFile(join(dirname(dir),"library-performance.json"),JSON.stringify({scope:"Isolated HTTP projection probe over PostgreSQL; production market loader and projection; excludes unrelated public menu payload. CPU includes local HTTP client.",summary},null,2));
  } finally {
    if(server.listening) await new Promise<void>(resolve=>server.close(()=>resolve()));
    await db.$disconnect();
  }
}
