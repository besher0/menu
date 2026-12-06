import { IsBoolean, IsDateString, IsOptional, IsString, MaxLength } from "class-validator";

export class LibraryIconDto {
  @IsOptional() @IsString() @MaxLength(150)
  name?: string;
  @IsOptional() @IsString() @MaxLength(2048)
  imageUrl?: string;
  @IsOptional() @IsBoolean()
  isActive?: boolean;
  @IsOptional() @IsDateString()
  expectedUpdatedAt?: string;
}
