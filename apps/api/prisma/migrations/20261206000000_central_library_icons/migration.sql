-- CreateEnum
CREATE TYPE "LibraryIconKind" AS ENUM ('CATEGORY', 'MOOD');

-- CreateTable
CREATE TABLE "LibraryIcon" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "kind" "LibraryIconKind" NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryIcon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryIconUsage" (
    "id" TEXT NOT NULL,
    "iconId" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "kind" "LibraryIconKind" NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "categoryId" TEXT,
    "sectionId" TEXT,
    "moodItemKey" TEXT,

    CONSTRAINT "LibraryIconUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LibraryIcon_marketId_kind_normalizedName_key" ON "LibraryIcon"("marketId", "kind", "normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryIcon_id_marketId_kind_key" ON "LibraryIcon"("id", "marketId", "kind");

-- CreateIndex
CREATE INDEX "LibraryIconUsage_iconId_idx" ON "LibraryIconUsage"("iconId");

-- CreateIndex
CREATE INDEX "LibraryIconUsage_restaurantId_idx" ON "LibraryIconUsage"("restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryIconUsage_categoryId_key" ON "LibraryIconUsage"("categoryId");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryIconUsage_sectionId_moodItemKey_key" ON "LibraryIconUsage"("sectionId", "moodItemKey");

-- CreateIndex
CREATE UNIQUE INDEX "Restaurant_id_marketId_key" ON "Restaurant"("id", "marketId");

-- CreateIndex
CREATE UNIQUE INDEX "Category_id_restaurantId_key" ON "Category"("id", "restaurantId");

-- AddForeignKey
ALTER TABLE "LibraryIcon" ADD CONSTRAINT "LibraryIcon_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryIconUsage" ADD CONSTRAINT "LibraryIconUsage_iconId_marketId_kind_fkey" FOREIGN KEY ("iconId", "marketId", "kind") REFERENCES "LibraryIcon"("id", "marketId", "kind") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LibraryIconUsage" ADD CONSTRAINT "LibraryIconUsage_restaurantId_marketId_fkey" FOREIGN KEY ("restaurantId", "marketId") REFERENCES "Restaurant"("id", "marketId") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LibraryIconUsage" ADD CONSTRAINT "LibraryIconUsage_categoryId_restaurantId_fkey" FOREIGN KEY ("categoryId", "restaurantId") REFERENCES "Category"("id", "restaurantId") ON DELETE CASCADE ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "LibraryIconUsage" ADD CONSTRAINT "LibraryIconUsage_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "MenuSection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Each usage belongs to exactly one category or one stable card in a mood section.
ALTER TABLE "LibraryIconUsage" ADD CONSTRAINT "LibraryIconUsage_target_check" CHECK (
    (kind = 'CATEGORY' AND "categoryId" IS NOT NULL AND "sectionId" IS NULL AND "moodItemKey" IS NULL)
 OR (kind = 'MOOD' AND "categoryId" IS NULL AND "sectionId" IS NOT NULL AND "moodItemKey" IS NOT NULL AND length(trim("moodItemKey")) > 0)
);

CREATE FUNCTION check_library_icon_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.kind = 'MOOD' AND NOT EXISTS (
        SELECT 1 FROM "MenuSection" s
        JOIN "MenuPage" p ON p.id = s."pageId"
        JOIN "Menu" m ON m.id = p."menuId"
        WHERE s.id = NEW."sectionId" AND s.type = 'MOOD_STRIP' AND m."restaurantId" = NEW."restaurantId"
    ) THEN
        RAISE EXCEPTION 'Invalid mood section for icon assignment' USING ERRCODE = '23514';
    END IF;
    PERFORM 1 FROM "LibraryIcon"
    WHERE id = NEW."iconId" AND "isActive" AND "marketId" = NEW."marketId" AND kind = NEW.kind
    FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Icon unavailable for new assignment' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "LibraryIconUsage_check_assignment"
BEFORE INSERT OR UPDATE ON "LibraryIconUsage"
FOR EACH ROW EXECUTE FUNCTION check_library_icon_assignment();
