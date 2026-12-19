-- Existing tenants remain unclassified; their current theme determines the effective type.
CREATE TYPE "BusinessType" AS ENUM ('CAFE', 'FAST_FOOD', 'RESTAURANT');
ALTER TABLE "Restaurant" ADD COLUMN "businessType" "BusinessType";
