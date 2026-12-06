import { IsArray, IsString, IsBoolean, IsInt, IsObject, IsOptional, Min } from "class-validator";

export class UpdateSectionDto {
  @IsOptional() @IsArray() @IsString({each:true})
  expectedMoodIconLinks?: string[];

  @IsOptional()
  @IsObject()
  settings?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  settingsPatch?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
