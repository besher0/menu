const rowPhotoCallbacks = new WeakMap<Element, () => void>();
let rowPhotoObserver: IntersectionObserver | undefined;

export function observeRowPhoto(slot: HTMLElement, reveal: () => void) {
  if (!("IntersectionObserver" in window)) { reveal(); return; }
  rowPhotoObserver ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) rowPhotoCallbacks.get(entry.target)?.();
    }
  }, { rootMargin: "200px 0px" });
  rowPhotoCallbacks.set(slot, reveal);
  rowPhotoObserver.observe(slot);
  return () => {
    rowPhotoObserver?.unobserve(slot);
    rowPhotoCallbacks.delete(slot);
  };
}
