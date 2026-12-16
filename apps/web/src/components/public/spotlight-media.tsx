"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Image as ImageIcon } from "lucide-react";

// Reserve the long pause for flings. Reading a card for half a second
// should still give the next image time to arrive.
export function isSpotlightBurst(intervalMs: number) {
  return intervalMs < 320;
}

type Frame = { key: string; media: ReactNode };

// Keep only the displayed frame and its immediate neighbours. Promoting a
// prepared frame reuses the actual image node and its responsive candidate.
export function SpotlightMedia({ current, next, previous, active }: {
  current: Frame; next?: Frame; previous?: Frame; active: boolean;
}) {
  const root = useRef<HTMLSpanElement>(null);
  const movement = useRef({ key: current.key, lastMove: -Infinity, rapid: false });
  const [prepared, setPrepared] = useState<string[]>([]);
  const currentKey = current.key, nextKey = next?.key, previousKey = previous?.key;
  const frames = [current, next, previous].filter((frame, i, all): frame is Frame =>
    !!frame && all.findIndex(other => other?.key === frame.key) === i &&
    (i === 0 || (active && prepared.includes(frame.key))));

  useEffect(() => {
    if (movement.current.key !== currentKey) {
      const now = performance.now();
      movement.current = { key: currentKey, lastMove: now, rapid: isSpotlightBurst(now - movement.current.lastMove) };
    }
    if (!active || !root.current) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? "")) return;
    const order = Array.from(new Set([currentKey, nextKey, ...(prepared.includes(previousKey ?? "") ? [previousKey] : [])].filter((key): key is string => !!key)));
    const element = root.current;
    let activeEffect = true;
    let timer: number;
    async function advance() {
      if (!activeEffect || document.visibilityState === "hidden") return;
      for (const key of order) {
        const frame = Array.from(element.children).find(child => (child as HTMLElement).dataset.frame === key);
        if (!frame) {
          setPrepared(old => [...old.filter(value => order.includes(value) && value !== key), key]);
          return;
        }
        const image = frame.querySelector("img");
        if (image && !image.complete) return;
        if (image?.naturalWidth) {
          try { await image.decode(); } catch { return; }
          if (!activeEffect) return;
        }
      }
    }
    function schedule() {
      window.clearTimeout(timer);
      // The first deliberate step keeps its forward neighbour. During a run
      // of fast steps, wait for the visible image to load and the user to pause.
      timer = window.setTimeout(() => void advance(), movement.current.rapid ? 1100 : 80);
    }
    // Remember the current frame for the next move, even at the section edge.
    setPrepared(old => {
      const keep = old.filter(value => order.includes(value));
      if (!keep.includes(currentKey)) keep.push(currentKey);
      return keep.length === old.length && keep.every((value, i) => value === old[i]) ? old : keep;
    });
    element.addEventListener("load", schedule, true);
    element.addEventListener("error", schedule, true);
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      activeEffect = false;
      window.clearTimeout(timer);
      element.removeEventListener("load", schedule, true);
      element.removeEventListener("error", schedule, true);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [active, currentKey, nextKey, previousKey, prepared]);

  return <span ref={root} className="spotlight-media">{frames.map(frame =>
    <span key={frame.key} data-frame={frame.key} hidden={frame.key !== currentKey} className="spotlight-frame"
      onLoadCapture={event => { if (event.target instanceof HTMLImageElement && event.target.naturalWidth) event.currentTarget.dataset.loaded = "1"; }}>
      <span className="product-image-placeholder spotlight-underlay" aria-hidden="true"><ImageIcon size={24} /></span>
      {frame.media}
    </span>
  )}</span>;
}
