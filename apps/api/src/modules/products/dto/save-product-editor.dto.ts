import { Equals, IsBoolean, IsInt, IsObject, IsOptional, Min } from "class-validator";
import type { SaveProductEditor } from "@menu/shared";

export class SaveProductEditorDto implements SaveProductEditor {
  @IsOptional() @IsObject()
  availability?: SaveProductEditor["availability"];

  @IsOptional() @Equals(1)
  libraryReadVersion?: 1;

  @IsBoolean()
  create: boolean;
  @IsInt() @Min(0)
  expectedProductVersion: number;
  @IsInt() @Min(0)
  expectedConfigurationVersion: number;
  @IsObject()
  product: SaveProductEditor["product"];
  @IsOptional() @IsObject()
  configuration?: SaveProductEditor["configuration"];
  @IsOptional() @IsObject()
  advancedMedia?: SaveProductEditor["advancedMedia"];
}
