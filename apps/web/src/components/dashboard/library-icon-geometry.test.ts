import { describe, expect, it } from "vitest";
import { defaultLibraryIconTransform, isLibraryIconImageTransform, isLibraryIconTransform, libraryIconTransformForFrame } from "@menu/shared";
import { keepLibraryIconVisible } from "./library-icon-geometry";

describe("central icon transform", () => {
  const normal = { origin: 50, size: 100, artSize: 70, artCenter: 0, clipStart: 0, clipEnd: 100 };
  const shortArt = { ...normal, artSize: 10, artCenter: 45 };

  it("preserves a normal relative position", () => {
    const request = { scale: 1.4, offsetX: 0.1, offsetY: -0.2 };
    expect(keepLibraryIconVisible([{x: normal, y: normal}], request, defaultLibraryIconTransform)).toEqual(request);
  });

  it("keeps thin artwork visible in its preview", () => {
    const request = { scale: 1.3, offsetX: 0.2, offsetY: 0.4 };
    const result = keepLibraryIconVisible([
      {x: normal, y: shortArt}
    ], request, defaultLibraryIconTransform);
    expect(result.offsetX).toBe(request.offsetX);
    expect(result.offsetY).toBeLessThan(0);
    expect(result.scale).toBe(request.scale);
  });

  it("reads independent category transforms and falls back to one legacy transform", () => {
    const strip = {scale:1.2,offsetX:0.1,offsetY:-0.1};
    const banner = {scale:0.92,offsetX:-0.03,offsetY:0.05};
    const saved = {strip,banner};
    expect(isLibraryIconImageTransform(saved,true)).toBe(true);
    expect(isLibraryIconImageTransform(saved,false)).toBe(false);
    expect(isLibraryIconImageTransform({strip},true)).toBe(false);
    expect(isLibraryIconImageTransform({strip,banner:{...banner,scale:3}},true)).toBe(false);
    expect(libraryIconTransformForFrame(saved,"strip")).toBe(strip);
    expect(libraryIconTransformForFrame(saved,"banner")).toBe(banner);
    expect(libraryIconTransformForFrame(strip,"strip")).toBe(strip);
    expect(libraryIconTransformForFrame(strip,"banner")).toBe(strip);
  });

  it("rejects out-of-range or nonnumeric settings", () => {
    expect(isLibraryIconTransform(defaultLibraryIconTransform)).toBe(true);
    expect(isLibraryIconTransform({ ...defaultLibraryIconTransform, scale: "1" })).toBe(false);
    expect(isLibraryIconTransform({ ...defaultLibraryIconTransform, offsetY: NaN })).toBe(false);
    expect(isLibraryIconTransform({ ...defaultLibraryIconTransform, offsetX: 1 })).toBe(false);
  });
});
