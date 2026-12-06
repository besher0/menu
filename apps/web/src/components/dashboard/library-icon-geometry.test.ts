import { describe, expect, it } from "vitest";
import { defaultLibraryIconTransform, isLibraryIconTransform } from "@menu/shared";
import { keepLibraryIconVisible } from "./library-icon-geometry";

describe("central icon transform", () => {
  const normal = { origin: 50, size: 100, artSize: 70, artCenter: 0, clipStart: 0, clipEnd: 100 };
  const shortArt = { ...normal, artSize: 10, artCenter: 45 };

  it("preserves a normal relative position", () => {
    const request = { scale: 1.4, offsetX: 0.1, offsetY: -0.2 };
    expect(keepLibraryIconVisible([{x: normal, y: normal}], request, defaultLibraryIconTransform)).toEqual(request);
  });

  it("keeps thin artwork visible in every preview", () => {
    const request = { scale: 1.3, offsetX: 0.2, offsetY: 0.4 };
    const result = keepLibraryIconVisible([
      {x: normal, y: normal}, {x: normal, y: shortArt}
    ], request, defaultLibraryIconTransform);
    expect(result.offsetX).toBe(request.offsetX);
    expect(result.offsetY).toBeLessThan(0);
    expect(result.scale).toBe(request.scale);
  });

  it("rejects out-of-range or nonnumeric settings", () => {
    expect(isLibraryIconTransform(defaultLibraryIconTransform)).toBe(true);
    expect(isLibraryIconTransform({ ...defaultLibraryIconTransform, scale: "1" })).toBe(false);
    expect(isLibraryIconTransform({ ...defaultLibraryIconTransform, offsetY: NaN })).toBe(false);
    expect(isLibraryIconTransform({ ...defaultLibraryIconTransform, offsetX: 1 })).toBe(false);
  });
});
