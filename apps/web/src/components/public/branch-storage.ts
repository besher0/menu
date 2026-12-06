/** Prefer the current branch. Never merge carts or assign an ambiguous restaurant-wide draft. */
export function readScopedStorage(storage: Storage, target: string, previousKeys: string[],
  canMove?: (value: string, key: string) => boolean) {
  const current = storage.getItem(target);
  if (current !== null) return current;
  for (const key of previousKeys) {
    const value = storage.getItem(key);
    if (value === null || (canMove && !canMove(value, key))) continue;
    // Write first so a quota failure leaves the original intact.
    try {
      storage.setItem(target, value);
      storage.removeItem(key);
    } catch { /* The existing cart/draft can still be reviewed in memory. */ }
    return value;
  }
  return null;
}
