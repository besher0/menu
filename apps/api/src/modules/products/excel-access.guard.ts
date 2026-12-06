import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { AppRequest } from "../../common/app-request";

@Injectable()
export class ExcelAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AppRequest>();
    if (!request.restaurant || request.user?.role !== "SUPER_ADMIN") {
      throw new ForbiddenException("Only admins can use product Excel import/export");
    }
    return true;
  }
}
