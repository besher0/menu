import { requireRestaurantPermission } from "../../common/restaurant-permission";
import { Body, Controller, Get, Inject, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { AppRequest } from "../../common/app-request";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RestaurantContextGuard } from "../../common/guards/restaurant-context.guard";
import { CreateQrCodeDto } from "./dto/create-qr-code.dto";
import { UpdateQrCodeDto } from "./dto/update-qr-code.dto";
import { QrService } from "./qr.service";

@Controller("dashboard/qr")
@UseGuards(JwtAuthGuard, RestaurantContextGuard)
export class QrController {
  constructor(@Inject(QrService) private readonly qrService: QrService) {}

  @Get()
  list(@Req() request: AppRequest) {
    requireRestaurantPermission(request, "menu.publish");
    return this.qrService.list(request.restaurant!.id, request.restaurant!.slug);
  }

  @Post("branch-selector")
  createBranchSelector(@Req() request: AppRequest) {
    requireRestaurantPermission(request, "menu.publish");
    return this.qrService.createBranchSelector(
      request.restaurant!.id,
      request.restaurant!.slug
    );
  }

  @Post("branch-entry/:branchId")
  createBranchEntry(
    @Req() request: AppRequest,
    @Param("branchId") branchId: string
  ) {
    requireRestaurantPermission(request, "menu.publish");
    return this.qrService.createBranchEntry(
      request.restaurant!.id,
      request.restaurant!.slug,
      branchId
    );
  }

  @Post()
  create(@Req() request: AppRequest, @Body() dto: CreateQrCodeDto) {
    requireRestaurantPermission(request, "menu.publish");
    return this.qrService.create(request.restaurant!.id, request.restaurant!.slug, dto);
  }

  @Patch(":id")
  update(@Req() request: AppRequest, @Param("id") id: string, @Body() dto: UpdateQrCodeDto) {
    requireRestaurantPermission(request, "menu.publish");
    return this.qrService.update(request.restaurant!.id, request.restaurant!.slug, id, dto);
  }

  @Get(":id/svg")
  svg(@Req() request: AppRequest, @Param("id") id: string) {
    requireRestaurantPermission(request, "menu.publish");
    return this.qrService.svgForDashboard(request.restaurant!.id, id);
  }
}
