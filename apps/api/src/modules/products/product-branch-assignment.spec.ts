import { describe, expect, it, vi } from "vitest";
import { BadRequestException } from "@nestjs/common";
import { resolveBranchAssignment } from "./product-branch-assignment";

describe("Product branch assignment", () => {
  function setup(count = 0) {
    const prisma = {
      branch: { count: vi.fn().mockResolvedValue(count) }
    };
    return { prisma, tx: prisma as never };
  }

  it("preserves existing assignment when omitted", async () => {
    const { prisma, tx } = setup();
    expect(await resolveBranchAssignment(tx, "r1", {}))
      .toBeUndefined();
    expect(prisma.branch.count).not.toHaveBeenCalled();
  });

  it("allows all branches", async () => {
    const { tx } = setup();
    expect(await resolveBranchAssignment(tx, "r1", {
      allBranches: true
    })).toEqual({ allBranches: true, branchIds: [] });
  });

  it("rejects foreign or deleted branches", async () => {
    const { tx } = setup(0);
    await expect(resolveBranchAssignment(tx, "r1", {
      allBranches: false,
      branchIds: ["foreign"]
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects empty restricted assignments", async () => {
    const { tx } = setup();
    await expect(resolveBranchAssignment(tx, "r1", {
      allBranches: false,
      branchIds: []
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it("checks branch ownership and removes duplicates", async () => {
    const { prisma, tx } = setup(1);

    expect(await resolveBranchAssignment(tx, "r1", {
      allBranches: false,
      branchIds: ["b1", "b1"]
    })).toEqual({
      allBranches: false,
      branchIds: ["b1"]
    });

    expect(prisma.branch.count).toHaveBeenCalledWith({
      where: {
        restaurantId: "r1",
        deletedAt: null,
        id: { in: ["b1"] }
      }
    });
  });
});
