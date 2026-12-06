import { BadRequestException, Controller, Inject, Post, Query, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { GlobalRoles } from "../../common/global-role.decorator";
import { GlobalRoleGuard } from "../../common/guards/global-role.guard";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { IngredientImportService } from "../media/ingredient-import.service";
import { PRODUCT_IMPORT_LIMITS } from "../products/import/product-import-parser";

@Controller("admin/library/ingredients/import")
@UseGuards(JwtAuthGuard, GlobalRoleGuard)
@GlobalRoles("SUPER_ADMIN")
@UseInterceptors(FileInterceptor("file",{limits:{files:1,fileSize:PRODUCT_IMPORT_LIMITS.maxFileBytes}}))
export class IngredientImportController {
  constructor(@Inject(IngredientImportService) private readonly importer: IngredientImportService) {}

  @Post("preview")
  preview(@Query("marketId") market:string,@UploadedFile() file?:Express.Multer.File) {
    if (!file?.buffer) throw new BadRequestException("اختر ملف Excel.");
    return this.importer.preview(file.buffer,market);
  }

  @Post()
  commit(@Query("marketId") market:string,@UploadedFile() file?:Express.Multer.File) {
    if (!file?.buffer) throw new BadRequestException("اختر ملف Excel.");
    return this.importer.commit(file.buffer,market);
  }
}
