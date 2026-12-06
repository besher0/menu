import { libraryIconOffsetLimit, type LibraryIconTransform } from "@menu/shared";

type Axis = {
  origin: number;
  size: number;
  artSize: number;
  artCenter: number;
  clipStart: number;
  clipEnd: number;
};

function visibleOffset(axis: Axis, scale: number) {
  const center = axis.origin + axis.artCenter * scale;
  const radius = axis.artSize * scale / 2;
  const edge = Math.min(3, radius);
  return {
    min: (axis.clipStart + edge - center - radius) / axis.size,
    max: (axis.clipEnd - edge - center + radius) / axis.size
  };
}

export function readLibraryIconGeometry(stage: HTMLElement, painted: LibraryIconTransform) {
  const geometries: { x: Axis; y: Axis }[] = [];
  for (const image of Array.from(stage.querySelectorAll<HTMLImageElement>("img"))) {
    const clip = image.closest(".menu-category-icon,.category-banner-visual,.mood-chip")?.getBoundingClientRect();
    const box = image.getBoundingClientRect();
    if (!clip?.width || !box.width || !box.height || !image.naturalHeight) continue;
    const width = box.width / painted.scale;
    const height = box.height / painted.scale;
    const ratio = image.naturalWidth / image.naturalHeight;
    const artWidth = Math.min(width, height * ratio);
    const artHeight = Math.min(height, width / ratio);
    const [objectX, objectY] = getComputedStyle(image).objectPosition.split(" ").map(value => parseFloat(value) / 100);
    const mirror = image.closest(".mood-chip") ? 1 : -1;
    geometries.push({
      x: { origin: box.x + box.width / 2 - painted.offsetX * width, size: width, artSize: artWidth,
        artCenter: mirror * (objectX - 0.5) * (width - artWidth), clipStart: clip.left, clipEnd: clip.right },
      y: { origin: box.y + box.height / 2 - painted.offsetY * height, size: height, artSize: artHeight,
        artCenter: (objectY - 0.5) * (height - artHeight), clipStart: clip.top, clipEnd: clip.bottom }
    });
  }
  return geometries;
}

export function keepLibraryIconVisible(geometry: ReturnType<typeof readLibraryIconGeometry>, next: LibraryIconTransform, previous: LibraryIconTransform) {
  const x = { min: -libraryIconOffsetLimit, max: libraryIconOffsetLimit };
  const y = { ...x };
  for (const frame of geometry) {
    const boundsX = visibleOffset(frame.x, next.scale);
    const boundsY = visibleOffset(frame.y, next.scale);
    x.min = Math.max(x.min, boundsX.min);
    x.max = Math.min(x.max, boundsX.max);
    y.min = Math.max(y.min, boundsY.min);
    y.max = Math.min(y.max, boundsY.max);
  }
  if (x.min > x.max || y.min > y.max) return previous;
  return { scale: next.scale, offsetX: Math.max(x.min, Math.min(x.max, next.offsetX)), offsetY: Math.max(y.min, Math.min(y.max, next.offsetY)) };
}
