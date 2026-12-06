import { Module } from "@nestjs/common";
import { MediaModule } from "../media/media.module";
import { LibraryIconUploadController } from "./library-icon-upload.controller";
import { AdminController } from "./admin.controller";
import { IngredientImportController } from "./ingredient-import.controller";
import { IngredientImportService } from "../media/ingredient-import.service";
import { AdminService } from "./admin.service";

@Module({
  imports: [MediaModule],
  controllers: [AdminController, IngredientImportController, LibraryIconUploadController],
  providers: [AdminService, IngredientImportService]
})
export class AdminModule {}
