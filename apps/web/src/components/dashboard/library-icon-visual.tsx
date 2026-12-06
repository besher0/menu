import { categoryCardStyle, moodCardStyle } from "../public/menu-card-style";
import styles from "./media-library.module.css";

export type IconKind = "icons/category" | "icons/mood";
export function isIconKind(kind: string): kind is IconKind {
  return kind === "icons/category" || kind === "icons/mood";
}

export function LibraryIconVisual({kind,src,name}: {kind:IconKind;src?:string|null;name:string}) {
  const img = src ? <img src={src} alt="" /> : null;
  return <div className={styles.iconVisual} aria-hidden="true">
    {kind === "icons/mood" ? <div className="mood-chip" style={moodCardStyle({color:"#3d7a7c"})}>{img}<span>{name}</span></div> : <>
      <svg viewBox="0 0 358 112" width="100%" aria-hidden="true">
        <foreignObject width="358" height="112">
          <div className="category-banner-list category-landing-list"><a style={{...categoryCardStyle({color:"#3d7a7c"},"banner"),height:112}}>
            <span className="category-banner-visual">{img}</span><div className="category-banner-copy"><span>{name}</span></div>
          </a></div>
        </foreignObject>
      </svg>
      <div className="menu-category-chip active"><div className="menu-category-icon" style={categoryCardStyle({color:"#3d7a7c"},"strip")}>{img}</div></div>
    </>}
  </div>;
}
