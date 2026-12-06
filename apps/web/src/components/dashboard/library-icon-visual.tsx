import type { LibraryIconFrameKind, LibraryIconImageTransform } from "@menu/shared";
import { categoryCardStyle, libraryIconImageStyle, libraryIconTransformStyle, moodCardStyle } from "../public/menu-card-style";
import type { CSSProperties } from "react";
import styles from "./media-library.module.css";

export type IconKind = "icons/category" | "icons/mood";
export function isIconKind(kind: string): kind is IconKind {
  return kind === "icons/category" || kind === "icons/mood";
}

export const libraryIconFrames = {
  mood: { width: 117, height: 58, label: "كارد شو مزاجك" },
  strip: { width: 66, height: 56, label: "كارد القسم" },
  banner: { width: 358, height: 112, label: "بانر القسم" }
} as const;
export function LibraryIconFrame({frame,src,name,imageTransform}: {frame:LibraryIconFrameKind;src?:string|null;name:string;imageTransform?:LibraryIconImageTransform|null}) {
  const image = src ? <img src={src} draggable={false} alt="" style={libraryIconImageStyle(frame === "mood" ? "mood" : "category")} /> : null;
  const color = "#3d7a7c";
  const transformStyle = libraryIconTransformStyle(imageTransform, frame);
  if (frame === "mood") return <div className="mood-chip" style={{...moodCardStyle({color}),...transformStyle} as CSSProperties}>{image}<span>{name}</span></div>;
  if (frame === "strip") return <div className="menu-category-chip active">
    <div className="menu-category-icon" style={{...categoryCardStyle({color}, "strip"),...transformStyle} as CSSProperties}>{image}</div>
  </div>;
  return <div className="category-banner-list category-landing-list">
    <a style={{...categoryCardStyle({color}, "banner"),...transformStyle,height:112} as CSSProperties}>
      <span className="category-banner-visual">{image}</span><div className="category-banner-copy"><span>{name}</span></div>
    </a>
  </div>;
}

export function LibraryIconVisual({kind,src,name,imageTransform}: {kind:IconKind;src?:string|null;name:string;imageTransform?:LibraryIconImageTransform|null}) {
  return <div className={styles.iconVisual} aria-hidden="true">
    {kind === "icons/mood" ? <LibraryIconFrame frame="mood" src={src} name={name} imageTransform={imageTransform}/> : <>
      <svg viewBox="0 0 358 112" width="100%" aria-hidden="true">
        <foreignObject width="358" height="112"><LibraryIconFrame frame="banner" src={src} name={name} imageTransform={imageTransform}/></foreignObject>
      </svg>
      <LibraryIconFrame frame="strip" src={src} name={name} imageTransform={imageTransform}/>
    </>}
  </div>;
}
