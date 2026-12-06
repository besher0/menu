import { describe, expect, it } from "vitest";
import { publicBranchProductFilter } from "./public-branch-scope";

describe("Public branch product visibility", () => {
  it("only exposes shared products without a selected branch", () => {
    expect(publicBranchProductFilter()).toEqual({
      allBranches: true
    });
  });

  it("includes shared products and assignments for the selected branch", () => {
    expect(publicBranchProductFilter("branch-a")).toEqual({
      OR: [
        { allBranches: true },
        {
          branchProducts: {
            some: { branchId: "branch-a" }
          }
        }
      ]
    });
  });

  it("isolates product filters between branches", () => {
    expect(publicBranchProductFilter("branch-a"))
      .not.toEqual(publicBranchProductFilter("branch-b"));
  });
});
