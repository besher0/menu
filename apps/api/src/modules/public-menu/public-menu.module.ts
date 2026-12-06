import { Module } from "@nestjs/common";
import { FeatureFlagsModule } from "../feature-flags/feature-flags.module";
import { PublicMenuController, PublicCollectionsController } from "./public-menu.controller";
import { PublicMenuService } from "./public-menu.service";
import { PublicWhatsappCheckoutService } from "./public-whatsapp-checkout.service";

@Module({
  imports: [FeatureFlagsModule],
  controllers: [PublicMenuController, PublicCollectionsController],
  providers: [PublicMenuService, PublicWhatsappCheckoutService]
})
export class PublicMenuModule {}
