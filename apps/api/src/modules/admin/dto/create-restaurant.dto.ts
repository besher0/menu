import { IsEmail, IsIn, IsOptional, IsString, MinLength } from "class-validator";
import { BUSINESS_TYPES, BusinessType, PUBLIC_TEMPLATE_KEYS, PublicTemplateKey } from "@menu/shared";

export class CreateRestaurantDto {
  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsIn(BUSINESS_TYPES)
  businessType?: BusinessType;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  whatsappPhone?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string;

  @IsOptional()
  @IsString()
  heroImageUrl?: string;

  @IsOptional()
  @IsString()
  planKey?: string;

  @IsOptional()
  @IsString()
  copyFromRestaurantId?: string;

  @IsOptional()
  @IsIn(PUBLIC_TEMPLATE_KEYS)
  templateKey?: PublicTemplateKey;

  @IsEmail()
  ownerEmail: string;

  @IsString()
  @MinLength(2)
  ownerName: string;

  @IsString()
  @MinLength(12)
  ownerPassword: string;
}
