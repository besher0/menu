import { IsDateString, IsBoolean, IsOptional, IsString } from "class-validator";

export class UpsertIngredientLibraryItemDto {
  @IsOptional() @IsDateString()
  expectedUpdatedAt?: string;

  @IsOptional()
  @IsString()
  adminName?: string;

  @IsOptional()
  @IsString()
  displayName?: string;

  @IsOptional()
  @IsString()
  imageUrl?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
