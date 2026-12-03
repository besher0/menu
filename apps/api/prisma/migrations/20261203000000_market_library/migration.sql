BEGIN;
-- Existing restaurants and definitions are unassigned until explicitly reviewed.
CREATE TABLE "Market" ("id" TEXT PRIMARY KEY, "code" TEXT NOT NULL UNIQUE, "name" TEXT NOT NULL);
ALTER TABLE "Restaurant" ADD COLUMN "marketId" TEXT REFERENCES "Market"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Restaurant_marketId_idx" ON "Restaurant"("marketId");
ALTER TABLE "IngredientLibraryItem" ADD COLUMN "marketId" TEXT REFERENCES "Market"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
DROP INDEX "IngredientLibraryItem_adminNameNormalized_key";
DROP INDEX "IngredientLibraryItem_isActive_idx";
CREATE UNIQUE INDEX "IngredientLibraryItem_marketId_adminNameNormalized_key" ON "IngredientLibraryItem"("marketId","adminNameNormalized");
CREATE INDEX "IngredientLibraryItem_marketId_isActive_adminName_idx" ON "IngredientLibraryItem"("marketId","isActive","adminName");
ALTER TABLE "MealDetailLibraryItem" ADD COLUMN "marketId" TEXT REFERENCES "Market"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
DROP INDEX "MealDetailLibraryItem_adminNameNormalized_key";
DROP INDEX "MealDetailLibraryItem_isActive_idx";
CREATE UNIQUE INDEX "MealDetailLibraryItem_marketId_adminNameNormalized_key" ON "MealDetailLibraryItem"("marketId","adminNameNormalized");
CREATE INDEX "MealDetailLibraryItem_marketId_isActive_adminName_idx" ON "MealDetailLibraryItem"("marketId","isActive","adminName");
COMMIT;
