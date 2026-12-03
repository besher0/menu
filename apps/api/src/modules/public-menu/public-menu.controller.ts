import { Body, Controller, Get, Header, Inject, Param, Post, Query, Req } from "@nestjs/common";
import { Request } from "express";
import { CreateWhatsappOrderDto } from "./dto/create-whatsapp-order.dto";
import { PublicMenuService } from "./public-menu.service";

@Controller("public/menus")
export class PublicMenuController {
  constructor(@Inject(PublicMenuService) private readonly publicMenuService: PublicMenuService) {}

  @Get("by-host/current")
  @Header("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300")
  menuByHost(@Req() request: Request, @Query("track") track?: string, @Query("branchId") branchId?: string) {
    return this.publicMenuService.menuByHost(request.headers.host, request.headers["user-agent"], track === "1", branchId);
  }

  @Get(":restaurantSlug")
  @Header("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300")
  menu(@Param("restaurantSlug") restaurantSlug: string, @Req() request: Request, @Query("track") track?: string, @Query("branchId") branchId?: string) {
    return this.publicMenuService.menu(restaurantSlug, request.headers["user-agent"], track === "1", branchId);
  }

  @Get(":restaurantSlug/branches")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate")
  branchOptions(@Param("restaurantSlug") restaurantSlug: string) {
    return this.publicMenuService.branchOptions(restaurantSlug);
  }

  @Get(":restaurantSlug/products")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate")
  products(@Param("restaurantSlug") restaurantSlug: string, @Query("branchId") branchId?: string) {
    return this.publicMenuService.products(restaurantSlug, branchId);
  }

  @Get(":restaurantSlug/theme")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate")
  theme(@Param("restaurantSlug") restaurantSlug: string) {
    return this.publicMenuService.theme(restaurantSlug);
  }

  @Get(":restaurantSlug/orders/next-number")
  @Header("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate")
  nextWhatsappOrderNumber(@Param("restaurantSlug") restaurantSlug: string) {
    return this.publicMenuService.nextWhatsappOrderNumber(restaurantSlug);
  }

  @Post(":restaurantSlug/track")
  track(
    @Param("restaurantSlug") restaurantSlug: string,
    @Body() body: { type?: string; path?: string; metadata?: Record<string, unknown> },
    @Req() request: Request
  ) {
    return this.publicMenuService.track(restaurantSlug, body, request.headers["user-agent"], request.ip);
  }

  @Post(":restaurantSlug/orders/whatsapp")
  createWhatsappOrder(
    @Param("restaurantSlug") restaurantSlug: string,
    @Body() dto: CreateWhatsappOrderDto
  ) {
    return this.publicMenuService.createWhatsappOrder(restaurantSlug, dto);
  }
}

@Controller("public/collections")
export class PublicCollectionsController {
  constructor(@Inject(PublicMenuService) private readonly service: PublicMenuService) {}
  @Get(":slug")
  @Header("Cache-Control", "no-store")
  collection(@Param("slug") slug: string) { return this.service.collection(slug); }
}
