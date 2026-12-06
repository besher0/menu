"use client";

import { ImagePlus, RotateCcw, Upload, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import {
  defaultLibraryIconTransform, libraryIconOffsetLimit, libraryIconScale, type LibraryIconTransform
} from "@menu/shared";
import { libraryIconTransformStyle } from "../public/menu-card-style";
import { LibraryIconFrame, libraryIconFrames, type IconKind } from "./library-icon-visual";
import { keepLibraryIconVisible, readLibraryIconGeometry } from "./library-icon-geometry";
import dialogStyles from "./media-library.module.css";
import styles from "./library-icon-editor.module.css";

type Props = {
  kind: IconKind;
  initial?: {name: string; imageUrl?: string | null; imageTransform?: LibraryIconTransform | null};
  close: () => void;
  save: (name: string, file: File | null, transform: LibraryIconTransform) => Promise<void>;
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
  const transform = useRef(initial?.imageTransform ?? defaultLibraryIconTransform);
  const painted = useRef(transform.current);
  const dragging = useRef<{ id: number; x: number; y: number; width: number; height: number } | null>(null);
  const saving = useRef(false);
  const scheduledPaint = useRef(0);
  const frames = kind === "icons/category" ? ["strip", "banner"] as const : ["mood"] as const;
  const src = file ? (preview?.file === file ? preview.url : "") : source;

  function paint() {
    scheduledPaint.current = 0;
    if (previews.current && transform.current !== defaultLibraryIconTransform && painted.current !== transform.current) {
      const geometry = readLibraryIconGeometry(previews.current, painted.current);
      transform.current = keepLibraryIconVisible(geometry, transform.current, painted.current);
    }
    const rules = libraryIconTransformStyle(transform.current);
    if (rules) for (const [property, value] of Object.entries(rules)) previews.current?.style.setProperty(property, value);
    painted.current = transform.current;
  }

  function update(next: LibraryIconTransform) {
    transform.current = next;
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
      if (!event.shiftKey || event.ctrlKey || event.metaKey || saving.current || !src ||
          !(event.target instanceof Element) || !event.target.closest("[data-icon-edit-frame]")) return;
      const { deltaX, deltaY, deltaMode } = event;
      // Some Shift + wheel devices report the vertical movement on the horizontal axis.
      const delta = Math.abs(deltaY) >= Math.abs(deltaX) ? deltaY : deltaX;
      if (!delta) return;
      event.preventDefault();
      const unit = deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : deltaMode === WheelEvent.DOM_DELTA_PAGE ? 120 : 1;
      const step = Math.max(-120, Math.min(120, delta * unit));
      update({ ...transform.current, scale: clampScale(transform.current.scale * Math.exp(-step / 320)) });
    }
    stage.addEventListener("wheel", zoom, { passive: false });
    return () => stage.removeEventListener("wheel", zoom);
  }, [src]);

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!src || saving.current || dragging.current || event.button !== 0) return;
    const frame = event.currentTarget;
    const image = frame.querySelector("img");
    if (!image?.naturalWidth) return;
    // Measure the rendered, possibly enlarged preview without including the user's zoom.
    const box = image.getBoundingClientRect();
    const scale = Number(previews.current?.style.getPropertyValue("--library-icon-scale")) || transform.current.scale;
    if (!box.width || !box.height) return;
    event.preventDefault();
    frame.setPointerCapture(event.pointerId);
    frame.dataset.dragging = "true";
    dragging.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width: box.width / scale, height: box.height / scale };
  }

  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragging.current;
    if (!drag || drag.id !== event.pointerId) return;
    const offsetX = clampOffset(transform.current.offsetX + (event.clientX - drag.x) / drag.width);
    const offsetY = clampOffset(transform.current.offsetY + (event.clientY - drag.y) / drag.height);
    drag.x = event.clientX;
    drag.y = event.clientY;
    update({ ...transform.current, offsetX, offsetY });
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
    update(defaultLibraryIconTransform);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving.current || !name.trim() || !src) return;
    saving.current = true;
    setBusy(true);
    setError("");
    cancelAnimationFrame(scheduledPaint.current);
    paint();
    try { await save(name.trim(), file, transform.current); }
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
            <button type="button" onClick={() => update(defaultLibraryIconTransform)} disabled={!src}>
              <RotateCcw size={15}/> إعادة الضبط
            </button>
          </div>
          <div ref={previews} data-icon-previews className={styles.previews}>
            {frames.map(frame => {
              const { width, height, label } = libraryIconFrames[frame];
              return <figure key={frame} data-frame-kind={frame}>
                <div data-icon-edit-frame={frame} data-has-image={Boolean(src)} className={styles.frame} role="group" aria-label={label}
                  title={src ? "اسحب للتحريك · Shift + Scroll للتكبير والتصغير" : undefined}
                  onPointerDown={startDrag} onPointerMove={moveDrag} onLostPointerCapture={endDrag} onPointerCancel={endDrag}>
                  <svg viewBox={`0 0 ${width} ${height}`} width="100%" aria-hidden="true">
                    <foreignObject width={width} height={height}><LibraryIconFrame frame={frame} src={src} name={name}/></foreignObject>
                  </svg>
                  {!src && <ImagePlus className={styles.blank} size={22} aria-hidden="true"/>}
                </div>
                <figcaption>{label}</figcaption>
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
