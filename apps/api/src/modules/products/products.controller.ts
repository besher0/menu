import { requireRestaurantPermission } from "../../common/restaurant-permission";
import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Inject, Param, Patch, Post, Put, Query, Req, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { roleHasPermission } from "@menu/shared";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { AppRequest } from "../../common/app-request";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RestaurantContextGuard } from "../../common/guards/restaurant-context.guard";
import { PRODUCT_IMPORT_LIMITS } from "./import/product-import-parser";
import { CreateProductDto } from "./dto/create-product.dto";
import { ListProductsQueryDto } from "./dto/list-products-query.dto";
import { ReorderProductsDto } from "./dto/reorder-products.dto";
import { UpdateProductPriceDto } from "./dto/update-product-price.dto";
import { UpdateProductConfigurationDto } from "./dto/update-product-configuration.dto";
import { UpdateProductSortDto } from "./dto/update-product-sort.dto";
import { ProductsImportService } from "./products-import.service";
import { ProductsService } from "./products.service";
import { ProductConfigurationService } from "./product-configuration.service";
import { ProductEditorService } from "./product-editor.service";
import { SaveProductEditorDto } from "./dto/save-product-editor.dto";

const excelUploadOptions = () => ({
  storage: memoryStorage(),
  fileFilter: (_request: unknown, file: Express.Multer.File, callback: (error: Error | null, acceptFile: boolean) => void) => {
    if (!file.originalname.toLocaleLowerCase().endsWith(".xlsx")) {
      callback(new BadRequestException("الملف يجب أن يكون بصيغة .xlsx"), false);
      return;
    }

    callback(null, true);
  },
  limits: { fileSize: PRODUCT_IMPORT_LIMITS.maxFileBytes, files: 1 }
});

@Controller("dashboard/products")
@UseGuards(JwtAuthGuard, RestaurantContextGuard)
export class ProductsController {
  constructor(
    @Inject(ProductsService) private readonly productsService: ProductsService,
    @Inject(ProductsImportService) private readonly productsImportService: ProductsImportService,
    @Inject(ProductConfigurationService) private readonly productConfigurationService: ProductConfigurationService,
    @Inject(ProductEditorService) private readonly productEditorService?: ProductEditorService
  ) {}

  @Get()
  list(@Req() request: AppRequest, @Query() query: ListProductsQueryDto) {
    if (query.view === "order") return this.productsService.orderPage(request.restaurant!.id, query);
    if (query.view === "choices") return this.productsService.choices(request.restaurant!.id, query);
    return this.productsService.list(request.restaurant!.id, query);
  }

  @Post()
  create(@Req() request: AppRequest, @Body() dto: CreateProductDto) {
    if (dto.configurationIntent === "NETWORK_SETUP") this.assertCanManageConfiguration(request);
    requireRestaurantPermission(request, "product.create");
    return this.productsService.create(request.restaurant!.id, dto, request.user?.role === "SUPER_ADMIN");
  }

  @Get("import/template")
  importTemplate(@Req() request: AppRequest) {
    this.assertCanUseExcel(request);
    return this.productsImportService.template(request.restaurant!.id);
  }

  @Get("export")
  exportProducts(@Req() request: AppRequest) {
    this.assertCanUseExcel(request);
    return this.productsImportService.exportProducts(request.restaurant!.id);
  }

  @Post("import/preview")
  @UseInterceptors(FileInterceptor("file", excelUploadOptions()))
  importPreview(@Req() request: AppRequest, @UploadedFile() file: Express.Multer.File) {
    this.assertCanUseExcel(request);
    return this.productsImportService.preview(request.restaurant!.id, file);
  }

  @Post("import")
  @UseInterceptors(FileInterceptor("file", excelUploadOptions()))
  importProducts(@Req() request: AppRequest, @UploadedFile() file: Express.Multer.File) {
    this.assertCanUseExcel(request);
    return this.productsImportService.import(request.restaurant!.id, request.user?.sub, file);
  }

  @Patch("reorder")
  reorder(@Req() request: AppRequest, @Body() dto: ReorderProductsDto) {
    if (request.user?.role !== "SUPER_ADMIN" && request.restaurant?.role !== "OWNER") throw new ForbiddenException();
    return this.productsService.reorder(request.restaurant!.id, dto.items, dto);
  }

  @Get("ingredients")
  ingredients(@Req() request: AppRequest) {
    return this.productsService.ingredients(request.restaurant!.id);
  }

  @Get("meal-details")
  mealDetails(@Req() request: AppRequest) {
    return this.productsService.mealDetails(request.restaurant!.id);
  }

  @Get(":id")
  findOne(@Req() request: AppRequest, @Param("id") id: string) {
    return this.productsService.findOne(request.restaurant!.id, id);
  }

  @Get(":id/configuration")
  configuration(@Req() request: AppRequest, @Param("id") id: string) {
    return this.productConfigurationService.get(request.restaurant!.id, id);
  }

  @Get(":id/editor")
  editor(@Req() request: AppRequest, @Param("id") id: string) {
    requireRestaurantPermission(request, "product.update");
    return this.productEditorService!.read(request.restaurant!.id, id);
  }

  @Put(":id/editor")
  saveEditor(@Req() request: AppRequest, @Param("id") id: string, @Body() dto: SaveProductEditorDto) {
    requireRestaurantPermission(request, dto.create ? "product.create" : "product.update");
    if (dto.configuration !== undefined) this.assertCanManageConfiguration(request);
    return this.productEditorService!.save(request.restaurant!.id, id, dto, request.user?.role === "SUPER_ADMIN");
  }

  @Put(":id/configuration")
  saveConfiguration(
    @Req() request: AppRequest,
    @Param("id") id: string,
    @Body() dto: UpdateProductConfigurationDto
  ) {
    this.assertCanManageConfiguration(request);
    return this.productConfigurationService.save(request.restaurant!.id, id, dto);
  }

  @Patch(":id")
  update(@Req() request: AppRequest, @Param("id") id: string, @Body() dto: CreateProductDto) {
    requireRestaurantPermission(request, "product.update");
    return this.productsService.update(request.restaurant!.id, id, dto, request.user?.role === "SUPER_ADMIN");
  }

  @Patch(":id/toggle-availability")
  toggleAvailability(@Req() request: AppRequest, @Param("id") id: string) {
    requireRestaurantPermission(request, "product.update");
    return this.productsService.toggleAvailability(request.restaurant!.id, id);
  }

  @Patch(":id/price")
  updatePrice(@Req() request: AppRequest, @Param("id") id: string, @Body() dto: UpdateProductPriceDto) {
    requireRestaurantPermission(request, "product.update");
    return this.productsService.updatePrice(request.restaurant!.id, id, dto.basePrice, dto.expectedProductVersion);
  }

  @Patch(":id/sort-order")
  updateSortOrder(@Req() request: AppRequest, @Param("id") id: string, @Body() dto: UpdateProductSortDto) {
    if (request.user?.role !== "SUPER_ADMIN" && request.restaurant?.role !== "OWNER") throw new ForbiddenException();
    return this.productsService.updateSortOrder(request.restaurant!.id, id, dto.sortOrder);
  }

  @Delete(":id")
  delete(@Req() request: AppRequest, @Param("id") id: string) {
    requireRestaurantPermission(request, "product.create");
    return this.productsService.delete(request.restaurant!.id, id);
  }

  private assertCanUseExcel(request: AppRequest) {
    if (request.user?.role !== "SUPER_ADMIN" && request.restaurant?.role !== "OWNER") {
      throw new ForbiddenException("Product Excel access requires restaurant ownership");
    }
  }

  private assertCanManageConfiguration(request: AppRequest) {
    const role = request.restaurant?.role;
    if (!role || !roleHasPermission(role, "product.configuration.manage")) {
      throw new ForbiddenException({
        statusCode: 403,
        error: "PRODUCT_CONFIGURATION_PERMISSION_DENIED",
        message: "The current restaurant role cannot manage product configuration."
      });
    }
  }
}
