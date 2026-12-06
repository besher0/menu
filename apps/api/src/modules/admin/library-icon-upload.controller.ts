import { BadRequestException, Body, Controller, Inject, Param, Post, Query, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { GlobalRoles } from "../../common/global-role.decorator";
import { GlobalRoleGuard } from "../../common/guards/global-role.guard";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { mediaUploadInterceptor } from "../media/media-upload-interceptor";
import { MediaStorageService } from "../media/media-storage.service";
import { ProductLibraryService } from "../media/product-library.service";
import { isLibraryIconImageTransform } from "@menu/shared";

@Controller("admin/library/icons")
@UseGuards(JwtAuthGuard, GlobalRoleGuard)
@GlobalRoles("SUPER_ADMIN")
export class LibraryIconUploadController {
  constructor(@Inject(ProductLibraryService) private readonly library:ProductLibraryService,
    @Inject(MediaStorageService) private readonly storage:MediaStorageService) {}

  @Post([":kind/with-image",":kind/with-image/:id"])
  @UseInterceptors(mediaUploadInterceptor(true))
  async save(@Query("marketId") market:string,@Param("kind") kind:string,@Param("id") id:string|undefined,
    @UploadedFile() file:Express.Multer.File,@Body() body:{name?:unknown;expectedUpdatedAt?:unknown;imageTransform?:unknown}) {
    if (!file) throw new BadRequestException("صورة الأيقونة مطلوبة.");
    if (typeof body.name !== "string" || body.name.length > 150 ||
        (body.expectedUpdatedAt !== undefined && typeof body.expectedUpdatedAt !== "string"))
      throw new BadRequestException("بيانات الأيقونة غير صالحة.");
    let imageTransform: unknown;
    if (body.imageTransform !== undefined) {
      try {
        if (typeof body.imageTransform !== "string" || body.imageTransform.length > 512) throw new Error();
        imageTransform = JSON.parse(body.imageTransform);
        if (!isLibraryIconImageTransform(imageTransform, kind === "category")) throw new Error();
      } catch {
        throw new BadRequestException("موضع الأيقونة أو مقياسها غير صالح.");
      }
    }
    const image = await this.storage.storeUploadedFile(file,"IMAGE");
    try {
      return await this.library.saveIcon(market,kind,{name:body.name,expectedUpdatedAt:body.expectedUpdatedAt,imageTransform},id,image.url);
    } catch (error) {
      await this.storage.cleanupStoredUpload(image);
      throw error;
    }
  }
}
