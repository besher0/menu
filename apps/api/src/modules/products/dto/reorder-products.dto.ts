import { Type } from "class-transformer";
import { IsArray, IsIn, IsInt, IsOptional, IsString, Max, Min, ValidateNested } from "class-validator";

export class ReorderProductItemDto {
  @IsString()
  id: string;

  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  sortOrder: number;

  @IsOptional()
  @IsInt()
  expectedSortOrder?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  expectedEditVersion?: number;
}

export class ReorderProductsDto {
  @IsOptional()
  @IsIn(["ack"])
  response?: "ack";

  @IsOptional()
  @IsString()
  categoryId?: string | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReorderProductItemDto)
  items: ReorderProductItemDto[];
}
