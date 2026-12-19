import { Type } from "class-transformer";
import {
  ArrayMinSize,
  ArrayMaxSize,
  Max,
  MaxLength,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested
} from "class-validator";

export class PublicOrderItemDto {
  @IsString()
  @MaxLength(128)
  productSlug: string;

  @IsString()
  @MaxLength(128)
  productId: string;

  @IsString()
  expectedUnitPrice: string;

  @IsInt()
  @Min(1)
  @Max(100)
  quantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  options?: string[];
}

export class CreateWhatsappOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  branchSlug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  customerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  orderNote?: string;

  @IsOptional()
  @IsIn(["pickup", "delivery"])
  fulfillmentType?: "pickup" | "delivery";

  @IsOptional()
  @IsString()
  @MaxLength(160)
  deliveryArea?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  deliveryNear?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  deliveryBeside?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  pickupTime?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PublicOrderItemDto)
  items: PublicOrderItemDto[];
}
