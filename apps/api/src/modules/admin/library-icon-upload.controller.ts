import { BadRequestException, Body, Controller, Inject, Param, Post, Query, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { GlobalRoles } from "../../common/global-role.decorator";
import { GlobalRoleGuard } from "../../common/guards/global-role.guard";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { mediaUploadInterceptor } from "../media/media-upload-interceptor";
import { MediaStorageService } from "../media/media-storage.service";
import { ProductLibraryService } from "../media/product-library.service";

@Controller("admin/library/icons")
@UseGuards(JwtAuthGuard, GlobalRoleGuard)
@GlobalRoles("SUPER_ADMIN")
export class LibraryIconUploadController {
  constructor(@Inject(ProductLibraryService) private readonly library:ProductLibraryService,
    @Inject(MediaStorageService) private readonly storage:MediaStorageService) {}

  @Post([":kind/with-image",":kind/with-image/:id"])
  @UseInterceptors(mediaUploadInterceptor(true))
  async save(@Query("marketId") market:string,@Param("kind") kind:string,@Param("id") id:string|undefined,
    @UploadedFile() file:Express.Multer.File,@Body() body:{name?:unknown;expectedUpdatedAt?:unknown}) {
    if (!file) throw new BadRequestException("صورة الأيقونة مطلوبة.");
    const image = await this.storage.storeUploadedFile(file,"IMAGE");
    try {
      if (typeof body.name !== "string" || body.name.length>150 ||
          (body.expectedUpdatedAt !== undefined && typeof body.expectedUpdatedAt !== "string"))
        throw new BadRequestException("بيانات الأيقونة غير صالحة.");
      return await this.library.saveIcon(market,kind,{name:body.name,expectedUpdatedAt:body.expectedUpdatedAt as string|undefined},id,image.url);
    } catch (error) {
      await this.storage.cleanupStoredUpload(image);
      throw error;
    }
  }
}
