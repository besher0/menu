"use client";

import { ImagePlus, RotateCcw, Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import {
  defaultLibraryIconTransform, libraryIconOffsetLimit, libraryIconScale, libraryIconTransformForFrame,
  type LibraryIconFrameKind, type LibraryIconImageTransform, type LibraryIconTransform
} from "@menu/shared";
import { libraryIconTransformStyle } from "../public/menu-card-style";
import { LibraryIconFrame, libraryIconFrames, type IconKind } from "./library-icon-visual";
import { keepLibraryIconVisible, readLibraryIconGeometry } from "./library-icon-geometry";
import dialogStyles from "./media-library.module.css";
import styles from "./library-icon-editor.module.css";

type Props = {
  kind: IconKind;
  initial?: {name: string; imageUrl?: string | null; imageTransform?: LibraryIconImageTransform | null};
  close: () => void;
  save: (name: string, file: File | null, transform: LibraryIconImageTransform) => Promise<void>;
};

const clampOffset = (value: number) => Math.min(libraryIconOffsetLimit, Math.max(-libraryIconOffsetLimit, value));
const clampScale = (value: number) => Math.min(libraryIconScale.max, Math.max(libraryIconScale.min, value));

export function LibraryIconEditor({ kind, initial, close, save }: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [source, setSource] = useState(initial?.imageUrl ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<{ file: File; url: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const previews = useRef<HTMLDivElement>(null);
  const surfaces = useRef<Partial<Record<LibraryIconFrameKind, HTMLDivElement | null>>>({});
  const transforms = useRef({
    strip: libraryIconTransformForFrame(initial?.imageTransform, "strip") ?? defaultLibraryIconTransform,
    banner: libraryIconTransformForFrame(initial?.imageTransform, "banner") ?? defaultLibraryIconTransform,
    mood: libraryIconTransformForFrame(initial?.imageTransform, "mood") ?? defaultLibraryIconTransform
  });
  const painted = useRef<Partial<Record<LibraryIconFrameKind, LibraryIconTransform>>>({});
  const dragging = useRef<{ id: number; frame: LibraryIconFrameKind; x: number; y: number; width: number; height: number } | null>(null);
  const saving = useRef(false);
  const scheduledPaint = useRef(0);
  const frames = kind === "icons/category" ? ["strip", "banner"] as const : ["mood"] as const;
  const src = file ? (preview?.file === file ? preview.url : "") : source;

  function paint() {
    scheduledPaint.current = 0;
    for (const frame of frames) {
      const surface = surfaces.current[frame];
      let next = transforms.current[frame];
      const previous = painted.current[frame];
      if (!surface || previous === next) continue;
      if (previous && next !== defaultLibraryIconTransform) {
        next = keepLibraryIconVisible(readLibraryIconGeometry(surface, previous), next, previous);
      }
      const rules = libraryIconTransformStyle(next, frame);
      if (rules) for (const [property, value] of Object.entries(rules)) surface.style.setProperty(property, value);
      painted.current[frame] = next;
      transforms.current[frame] = next;
    }
  }

  function update(frame: LibraryIconFrameKind, next: LibraryIconTransform) {
    transforms.current[frame] = next;
    if (!scheduledPaint.current) scheduledPaint.current = requestAnimationFrame(paint);
  }

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    paint();
    return () => {
      cancelAnimationFrame(scheduledPaint.current);
      scheduledPaint.current = 0;
      node.close();
    };
  }, []);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const stage = previews.current!;
    function zoom(event: WheelEvent) {
      if (!event.shiftKey || event.ctrlKey || event.metaKey || saving.current || !src || !(event.target instanceof Element)) return;
      const surface = event.target.closest("[data-icon-edit-frame]");
      const frame = frames.find(candidate => surfaces.current[candidate] === surface);
      if (!frame) return;
      const { deltaMode, deltaX, deltaY } = event;
      // Some Shift + wheel devices report the vertical movement on the horizontal axis.
      const delta = Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX;
      if (!delta) return;
      event.preventDefault();
      const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : deltaMode === WheelEvent.DOM_DELTA_PAGE ? 120 : 1;
      const step = Math.max(-64, Math.min(64, delta * unit));
      const current = transforms.current[frame];
      update(frame, { ...current, scale: clampScale(current.scale * Math.exp(-step / 1400)) });
    }
    stage.addEventListener("wheel", zoom, { passive: false });
    return () => stage.removeEventListener("wheel", zoom);
  }, [src, kind]);

  function startDrag(event: PointerEvent<HTMLDivElement>, frame: LibraryIconFrameKind) {
    if (!src || saving.current || dragging.current || event.button !== 0) return;
    const surface = event.currentTarget;
    const image = surface.querySelector("img");
    if (!image?.naturalWidth) return;
    // Measure the rendered, possibly enlarged preview without including the user's zoom.
    const box = image.getBoundingClientRect();
    const scale = painted.current[frame]?.scale ?? transforms.current[frame].scale;
    if (!box.width || !box.height) return;
    event.preventDefault();
    surface.setPointerCapture(event.pointerId);
    surface.dataset.dragging = "true";
    dragging.current = { id: event.pointerId, frame, x: event.clientX, y: event.clientY, width: box.width / scale, height: box.height / scale };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragging.current;
    if (!drag || drag.id !== event.pointerId) return;
    const current = transforms.current[drag.frame];
    const offsetX = clampOffset(current.offsetX + (event.clientX - drag.x) / drag.width);
    const offsetY = clampOffset(current.offsetY + (event.clientY - drag.y) / drag.height);
    drag.x = event.clientX;
    drag.y = event.clientY;
    update(drag.frame, { ...current, offsetX, offsetY });
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragging.current?.id !== event.pointerId) return;
    dragging.current = null;
    delete event.currentTarget.dataset.dragging;
  }

  function removeImage() {
    setFile(null);
    setSource("");
    if (input.current) input.current.value = "";
    for (const frame of frames) update(frame, defaultLibraryIconTransform);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || !name.trim() || !src) return;
    saving.current = true;
    setBusy(true);
    setError("");
    cancelAnimationFrame(scheduledPaint.current);
    paint();
    const { mood, banner, strip } = transforms.current;
    try { await save(name.trim(), file, kind === "icons/category" ? {strip, banner} : mood); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "تعذّر حفظ الأيقونة."); }
    finally { saving.current = false; setBusy(false); }
  }

  return <dialog ref={dialog} data-icon-editor className={`${dialogStyles.dialog} ${styles.editor}`} dir="rtl"
    aria-labelledby="library-icon-editor-title" onCancel={event => { event.preventDefault(); if (!saving.current) close(); }}>
    <form onSubmit={submit}>
      <header className={styles.header}>
        <h2 id="library-icon-editor-title">{initial ? "تعديل أيقونة" : "إضافة أيقونة"} · {kind === "icons/category" ? "الأقسام" : "شو مزاجك"}</h2>
        <button type="button" className={styles.close} disabled={busy} onClick={close} aria-label="إغلاق"><X size={18}/></button>
      </header>
      <fieldset disabled={busy} className={styles.body}>
        <label>اسم الأيقونة<input value={name} onChange={event => setName(event.target.value)} required maxLength={150} /></label>
        <section className={styles.workspace} aria-labelledby="icon-preview-title">
          <div className={styles.previewHeader}>
            <h3 id="icon-preview-title">معاينة الأيقونة</h3>
          </div>
          <div ref={previews} data-icon-previews className={styles.previews}>
            {frames.map(frame => {
              const { width, height, label } = libraryIconFrames[frame];
              return <figure key={frame} data-frame-kind={frame}>
                <div ref={surface => { surfaces.current[frame] = surface; }} data-icon-edit-frame={frame}
                  data-has-image={Boolean(src)} className={styles.frame} role="group" aria-label={label}
                  title={src ? "اسحب للتحريك · Shift + Scroll للتكبير والتصغير" : undefined}
                  onPointerDown={event => startDrag(event, frame)} onPointerMove={moveDrag}
                  onLostPointerCapture={endDrag} onPointerCancel={endDrag}>
                  <svg viewBox={`0 0 ${width} ${height}`} width="100%" aria-hidden="true">
                    <foreignObject width={width} height={height}><LibraryIconFrame frame={frame} src={src} name={name}/></foreignObject>
                  </svg>
                  {!src && <ImagePlus className={styles.blank} size={22} aria-hidden="true"/>}
                </div>
                <figcaption>
                  {label}
                  <button type="button" className={styles.reset} aria-label={`إعادة ضبط ${label}`}
                    onClick={() => update(frame, defaultLibraryIconTransform)} disabled={!src}>
                    <RotateCcw size={14} aria-hidden="true"/> إعادة الضبط
                  </button>
                </figcaption>
              </figure>;
            })}
          </div>
        </section>
        <div className={styles.fileActions}>
          <input ref={input} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={event => {
            const selected = event.target.files?.[0];
            if (selected) { setFile(selected); setError(""); }
          }}/>
          <button type="button" onClick={() => input.current?.click()}><Upload size={16}/> {src ? "استبدال الصورة" : "اختيار صورة"}</button>
          {file && <bdi className={styles.fileName}>{file.name}</bdi>}
          {src && <button className={styles.remove} type="button" onClick={removeImage}>إزالة الصورة</button>}
        </div>
        {error && <p role="alert">{error}</p>}
        <footer className={styles.footer}>
          <button type="button" onClick={close}>إلغاء</button>
          <button type="submit" disabled={!src || !name.trim()}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button>
        </footer>
      </fieldset>
    </form>
  </dialog>;
}
