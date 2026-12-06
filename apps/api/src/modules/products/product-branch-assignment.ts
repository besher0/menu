import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

export async function resolveBranchAssignment(
  tx: Prisma.TransactionClient,
  restaurantId: string,
  input: { allBranches?: boolean; branchIds?: string[] }
) {
  if (input.allBranches === undefined && input.branchIds === undefined) {
    return undefined;
  }

  if (typeof input.allBranches !== "boolean") {
    throw new BadRequestException("allBranches must be a boolean");
  }

  const rawIds = input.branchIds === undefined ? [] : input.branchIds;

  if (!Array.isArray(rawIds) || rawIds.length > 100 ||
      rawIds.some(id => typeof id !== "string" ||
        !id.trim() || id.length > 128)) {
    throw new BadRequestException("Invalid branch IDs");
  }

  const branchIds = [...new Set(rawIds)];

  if (input.allBranches) {
    if (branchIds.length) {
      throw new BadRequestException("All-branch products must not have restricted assignments");
    }
    return { allBranches: true, branchIds: [] as string[] };
  }

  if (!branchIds.length) {
    throw new BadRequestException("Select at least one branch");
  }

  const count = await tx.branch.count({
    where: {
      restaurantId,
      deletedAt: null,
      id: { in: branchIds }
    }
  });

  if (count !== branchIds.length) {
    throw new BadRequestException("One or more branches are unavailable");
  }

  return { allBranches: false, branchIds };
}
