ALTER TABLE "Product" ADD COLUMN "allBranches" BOOLEAN NOT NULL DEFAULT true;
CREATE TABLE "BranchProduct" (
  "branchId" TEXT NOT NULL, "productId" TEXT NOT NULL,
  CONSTRAINT "BranchProduct_pkey" PRIMARY KEY ("branchId", "productId"),
  CONSTRAINT "BranchProduct_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BranchProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "BranchProduct_productId_idx" ON "BranchProduct"("productId");
CREATE TABLE "RestaurantCollection" (
  "id" TEXT NOT NULL, "slug" TEXT NOT NULL, "name" TEXT NOT NULL, "logoUrl" TEXT, "heroImageUrl" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "RestaurantCollection_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RestaurantCollection_slug_key" ON "RestaurantCollection"("slug");
CREATE TABLE "CollectionMember" (
  "collectionId" TEXT NOT NULL, "branchId" TEXT NOT NULL, "sortOrder" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "CollectionMember_pkey" PRIMARY KEY ("collectionId", "branchId"),
  CONSTRAINT "CollectionMember_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "RestaurantCollection"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CollectionMember_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "CollectionMember_branchId_idx" ON "CollectionMember"("branchId");
