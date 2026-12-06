import type { CSSProperties } from "react";
import type { PublicCategory } from "@/lib/api";
import { libraryIconTransformForFrame, type LibraryIconFrameKind } from "@menu/shared";

type Background = Pick<PublicCategory, "backgroundType" | "backgroundValue" | "backgroundCss" | "color">;
type CategoryVisual = Background & Pick<PublicCategory, "imagePosition" | "imageWidth" | "imageHeight" | "backgroundOverlay" | "libraryImageTransform">;
type MoodVisual = Background & Pick<PublicCategory, "libraryImageTransform"> & { iconX?: number; iconY?: number; iconWidth?: number; iconHeight?: number };

export function libraryIconTransformStyle(value: unknown, frame: LibraryIconFrameKind) {
  const transform = libraryIconTransformForFrame(value, frame);
  return transform ? {
    "--library-icon-scale": String(transform.scale),
    "--library-icon-pan": `translate(${transform.offsetX * 100}%, ${transform.offsetY * 100}%)`
  } : undefined;
}

export function libraryIconImageStyle(frame: "mood" | "category" | "dashboard"): CSSProperties {
  const placement = { mood: "", category: "translateY(-50%) scaleX(-1)", dashboard: "translate(-50%, -50%)" }[frame];
  return { transform: `var(--library-icon-pan, translate(0)) ${placement} scale(var(--library-icon-scale, 1))` };
}

function parseIconPosition(value?: string | null) {
  if (!value || ["start", "end", "top", "bottom"].includes(value)) {
    return { x: 78, y: 50 };
  }

  const [rawX = "78", rawY = "50"] = value.split(",");
  return {
    x: Math.min(100, Math.max(0, Number(rawX) || 78)),
    y: Math.min(100, Math.max(0, Number(rawY) || 50))
  };
}

function visualBackgroundStyle(input: Background): CSSProperties {
  const value = input.backgroundValue ?? input.color ?? "#e51f2a";

  if (input.backgroundCss) {
    return { background: input.backgroundCss };
  }

  if (input.backgroundType === "IMAGE" || input.backgroundType === "TEXTURE") {
    return { backgroundImage: `url(${value})`, backgroundSize: "cover", backgroundPosition: "center" };
  }

  if (input.backgroundType === "GRADIENT" || input.backgroundType === "PATTERN") {
    return { background: value };
  }

  return { backgroundColor: value };
}

export function categoryCardStyle(category: CategoryVisual, layout: "strip" | "banner"): CSSProperties {
  const position = parseIconPosition(category.imagePosition);
  const banner = layout === "banner";
  return {
    ...visualBackgroundStyle(category),
    ...libraryIconTransformStyle(category.libraryImageTransform, layout),
    ...(banner && { "--category-overlay": category.backgroundOverlay ?? undefined }),
    "--category-image-x": `${position.x}%`,
    "--category-image-y": `${position.y}%`,
    "--category-icon-width": `${category.imageWidth ?? (banner ? 144 : 66)}px`,
    "--category-icon-height": `${category.imageHeight ?? (banner ? 144 : 56)}px`
  } as CSSProperties;
}

export function moodCardStyle(item: MoodVisual): CSSProperties {
  return {
    ...visualBackgroundStyle(item),
    ...libraryIconTransformStyle(item.libraryImageTransform, "mood"),
    "--icon-x": `${item.iconX ?? 78}%`,
    "--icon-y": `${item.iconY ?? 50}%`,
    "--icon-width": `${item.iconWidth ?? 34}px`,
    "--icon-height": `${item.iconHeight ?? 34}px`
  } as CSSProperties;
}
