import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";

const runtime = readFileSync(new URL("../../../public/public-menu-splash-v1.js", import.meta.url), "utf8");

it("keeps the splash scoped to the restaurant and consumes its dismissal", () => {
  vi.useFakeTimers();
  try {
    const storage = new Map<string,string>();
    let Tag!: new () => { connectedCallback(): void };
    const button: { onclick?: (e: object) => void; querySelector(): null } = { querySelector: () => null };
    const dialog = { open: false, querySelector: () => button,
      classList: { contains: () => false, add: vi.fn() },
      showModal() { this.open = true; }, close() { this.open = false; } };
    class Element {
      isConnected = true;
      dataset = { sessionKey: "splash:restaurant-A" };
      querySelector() { return dialog; }
    }
    runInNewContext(runtime, {
      HTMLElement: Element, customElements: { define: (_: string, c: typeof Tag) => { Tag = c; } },
      sessionStorage: { getItem: (key: string) => storage.get(key), setItem: (k: string, v: string) => storage.set(k,v) },
      queueMicrotask: (f: () => void) => f(), setTimeout, clearTimeout
    });
    const first = new Tag();
    first.connectedCallback();
    expect(dialog.open).toBe(true);
    const click = { preventDefault: vi.fn(), stopPropagation: vi.fn() };
    button.onclick!(click);
    expect(click.stopPropagation).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(180);
    expect(dialog.open).toBe(false);
    new Tag().connectedCallback();
    expect(dialog.open).toBe(false);
    const another = Object.assign(new Tag(), { dataset: { sessionKey: "splash:restaurant-B" } });
    another.connectedCallback();
    expect(dialog.open).toBe(true);
    vi.advanceTimersByTime(3000);
    expect(dialog.open).toBe(false);
  } finally { vi.useRealTimers(); }
});
