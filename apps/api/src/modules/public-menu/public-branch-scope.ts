import type { Prisma } from "@prisma/client";

export function publicBranchProductFilter(
  branchId?: string
): Prisma.ProductWhereInput {
  if (!branchId) {
    return { allBranches: true };
  }

  return {
    OR: [
      { allBranches: true },
      { branchProducts: { some: { branchId } } }
    ]
  };
}
