import { Body, Controller, Header, HttpCode, Inject, Post, Req, UseGuards } from "@nestjs/common";
import { LoginDto } from "./dto/login.dto";
import { AuthService } from "./auth.service";

import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import type { AppRequest } from "../../common/app-request";

@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post("logout")
  @UseGuards(JwtAuthGuard)
  @HttpCode(204)
  @Header("Cache-Control", "private, no-store")
  async logout(@Req() request: AppRequest) {
    await this.authService.logout(request.user!.sub, request.session!);
  }

  @Post("login")
  @Header("Cache-Control", "private, no-store")
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }
}
