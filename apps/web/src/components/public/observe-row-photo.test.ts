import { afterEach, expect, it, vi } from "vitest";
import { observeRowPhoto } from "./observe-row-photo";

afterEach(() => vi.unstubAllGlobals());

it("requests the row photo immediately when observation is unavailable", () => {
  vi.stubGlobal("window", {});
  const reveal = vi.fn();
  observeRowPhoto({} as HTMLElement, reveal);
  expect(reveal).toHaveBeenCalledOnce();
});

it("observes distant rows together, reveals only the approaching row and unregisters a removed slot", () => {
  let notify!: (entries: { target: Element; isIntersecting: boolean }[]) => void;
  const observe = vi.fn();
  const unobserve = vi.fn();
  class Observer {
    observe = observe;
    unobserve = unobserve;
    constructor(callback: typeof notify, options: IntersectionObserverInit) {
      expect(options.rootMargin).toBe("200px 0px");
      notify = callback;
    }
  }
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("window", { IntersectionObserver: Observer });
  const first = {} as HTMLElement, second = {} as HTMLElement;
  const showFirst = vi.fn(), showSecond = vi.fn();
  const stop = observeRowPhoto(first, showFirst);
  const stopSecond = observeRowPhoto(second, showSecond);
  expect(observe.mock.calls).toEqual([[first], [second]]);
  notify([{ target: first, isIntersecting: false }, { target: second, isIntersecting: true }]);
  expect(showFirst).not.toHaveBeenCalled();
  expect(showSecond).toHaveBeenCalledOnce();
  stop?.();
  notify([{ target: first, isIntersecting: true }]);
  expect(unobserve).toHaveBeenCalledWith(first);
  expect(showFirst).not.toHaveBeenCalled();
  stopSecond?.();
});
