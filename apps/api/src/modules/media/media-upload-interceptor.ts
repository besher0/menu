import { BadRequestException } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { randomUUID } from "node:crypto";
import { diskStorage } from "multer";
import { getUploadsDirectory } from "../../common/uploads-directory";
import { uploadMaxBytes, validateUploadFile } from "./media-storage.service";

export function mediaUploadInterceptor(rasterOnly = false) {
  return FileInterceptor("file", {
      storage: diskStorage({
        destination: getUploadsDirectory(),
        filename: (_request, file, callback) => {
          callback(null, `.pending-${randomUUID()}`);
        }
      }),
      fileFilter: (_request, file, callback) => {
        try {
          validateUploadFile(file);
          if (rasterOnly && !/\.(?:png|webp|gif|jpe?g)$/i.test(file.originalname)) throw new BadRequestException("صورة الأيقونة غير صالحة.");
          callback(null, true);
        } catch (error) {
          callback(error instanceof BadRequestException ? error : new BadRequestException("Unsupported upload type"), false);
        }
      },
      limits: { fileSize: uploadMaxBytes, files: 1 }
    });
}
