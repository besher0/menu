export type LibraryIconTransform = {
  scale: number;
  offsetX: number;
  offsetY: number;
};
export type LibraryIconFrameKind = "strip" | "banner" | "mood";
export type CategoryLibraryIconTransform = Record<"strip" | "banner", LibraryIconTransform>;
export type LibraryIconImageTransform = LibraryIconTransform | CategoryLibraryIconTransform;

export const defaultLibraryIconTransform: LibraryIconTransform = { scale: 1, offsetX: 0, offsetY: 0 };
export const libraryIconScale = { min: 0.65, max: 2.5 };
export const libraryIconOffsetLimit = 0.4;

export function isLibraryIconTransform(value: unknown): value is LibraryIconTransform {
  if (!value || typeof value !== "object") return false;
  const { scale, offsetX, offsetY } = value as Partial<LibraryIconTransform>;
  return typeof scale === "number" && scale >= libraryIconScale.min && scale <= libraryIconScale.max
    && typeof offsetX === "number" && Math.abs(offsetX) <= libraryIconOffsetLimit
    && typeof offsetY === "number" && Math.abs(offsetY) <= libraryIconOffsetLimit;
}

function isCategoryLibraryIconTransform(value: unknown): value is CategoryLibraryIconTransform {
  if (!value || typeof value !== "object") return false;
  const { strip, banner } = value as Partial<CategoryLibraryIconTransform>;
  return isLibraryIconTransform(strip) && isLibraryIconTransform(banner);
}

export function isLibraryIconImageTransform(value: unknown, category: boolean): value is LibraryIconImageTransform {
  return isLibraryIconTransform(value) || (category && isCategoryLibraryIconTransform(value));
}

export function libraryIconTransformForFrame(value: unknown, frame: LibraryIconFrameKind): LibraryIconTransform | undefined {
  if (frame !== "mood" && isCategoryLibraryIconTransform(value)) return value[frame];
  return isLibraryIconTransform(value) ? value : undefined;
}
