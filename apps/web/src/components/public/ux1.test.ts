import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { splashRuntime } from "./splash-runtime";
import { isSpotlightBurst } from "./spotlight-media";

type PointerHandler = (event: { pointerId: number }) => void;

function openSplash() {
  vi.useFakeTimers();
  const button = {
    querySelector: () => null, setPointerCapture: vi.fn(),
    onpointerdown: vi.fn() as PointerHandler, onpointerup: vi.fn() as PointerHandler,
    onpointercancel: vi.fn() as PointerHandler, onclick: (_e: object) => {}
  };
  const dialog = {
    open: false, querySelector: () => button, classList: new Set<string>(),
    showModal() { this.open = true; }, close() { this.open = false; }
  };
  class Element {
    dataset = { sessionKey: "splash:fixture" };
    isConnected = true;
    querySelector() { return { ...dialog, classList: {
      contains: (name: string) => dialog.classList.has(name),
      add: (name: string) => dialog.classList.add(name)
    }, showModal: () => dialog.showModal(), close: () => dialog.close() }; }
  }
  let tag!: { connectedCallback(): void; disconnectedCallback(): void };
  runInNewContext(splashRuntime, {
    HTMLElement: Element, customElements: {
      get: () => undefined,
      define: (_: string, Tag: new () => typeof tag) => { tag = new Tag(); }
    },
    sessionStorage: { getItem: () => null, setItem: vi.fn() },
    queueMicrotask: (fn: () => void) => fn(), setTimeout, clearTimeout
  });
  tag.connectedCallback();
  const click = () => {
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    button.onclick(event);
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(event.stopPropagation).toHaveBeenCalledOnce();
  };
  return { button, dialog, tag, click };
}

afterEach(() => { vi.useRealTimers(); });

describe("restaurant splash before hydration", () => {
  const pointer = { pointerId: 1 };
  it.each([false, true])("consumes a delayed click after timeout or dismissal (manual=%s)", manual => {
    const { button, dialog, click } = openSplash();
    if (manual) click();
    button.onpointerdown(pointer);
    vi.advanceTimersByTime(manual ? 200 : 3100);
    expect(dialog.open).toBe(true);
    button.onpointerup(pointer);
    vi.advanceTimersByTime(35);
    expect(dialog.open).toBe(true);
    click();
    expect(dialog.open).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps the modal if expiry lands between pointerup and click", () => {
    const { button, dialog, click } = openSplash();
    button.onpointerdown(pointer);
    vi.advanceTimersByTime(2995);
    button.onpointerup(pointer);
    vi.advanceTimersByTime(20);
    expect(dialog.open).toBe(true);
    click();
    expect(dialog.open).toBe(false);
  });

  it("releases a cancelled contact independently and bounds a drag without click", () => {
    const { button, dialog } = openSplash();
    button.onpointerdown(pointer);
    button.onpointerdown({ pointerId: 2 });
    vi.advanceTimersByTime(3000);
    button.onpointercancel(pointer);
    expect(dialog.open).toBe(true);
    button.onpointerup({ pointerId: 2 });
    vi.advanceTimersByTime(180);
    expect(dialog.open).toBe(false);
  });

  it("cleans up both timers on removal", () => {
    const { button, tag } = openSplash();
    button.onpointerdown(pointer);
    button.onpointerup(pointer);
    tag.disconnectedCallback();
    expect(vi.getTimerCount()).toBe(0);
  });
});

it("reserves the long preparation pause for a burst of fast swipes", () => {
  expect(isSpotlightBurst(125)).toBe(true);
  expect(isSpotlightBurst(500)).toBe(false);
  expect(isSpotlightBurst(1200)).toBe(false);
});

it("keeps the splash hit surface block-level and the viewport lock conditional", () => {
  const css = readFileSync("src/app/globals.css", "utf8");
  expect(css).toMatch(/\.public-splash > button\s*\{[^}]*display: block/);
  expect(css).toMatch(/html:has\(\.public-splash\[open\]\)\s*\{[^}]*overflow: hidden/);
  expect(css).toMatch(/\.public-page\s*\{[^}]*min-height: 100dvh/);
});
