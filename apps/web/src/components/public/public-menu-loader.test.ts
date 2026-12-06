import { describe, expect, it, vi } from 'vitest';

// A render-local cache test double; real request dedup is also measured against next start.
vi.mock('react', () => ({ cache: (fn: (...args: unknown[]) => unknown) => {
  const render = new Map();
  return (...args: unknown[]) => {
    const key = JSON.stringify(args);
    if (!render.has(key)) render.set(key, fn(...args));
    return render.get(key);
  };
} }));
vi.mock('next/navigation', () => ({ notFound: () => { throw new Error('NOT_FOUND'); } }));
vi.mock('@/lib/api', () => ({ getMenuEntry: vi.fn(), getPublicMenu: vi.fn(async (slug: string) => ({ restaurant: { slug } })), isPublicMenuNotFoundError: () => false }));
import { getMenuEntry, getPublicMenu } from '@/lib/api';
import { getPublicEntry, getPublicMenuOrNotFound } from '@/lib/public-menu-page';

describe('public page/metadata canonical read', () => {
  it('shares one promise between page/metadata; partitions restaurants', async () => {
    const page = getPublicMenuOrNotFound('a');
    const metadata = getPublicMenuOrNotFound('a');
    expect(page).toBe(metadata);
    expect((await getPublicMenuOrNotFound('b')).restaurant.slug).toBe('b');
    expect(getPublicMenu).toHaveBeenCalledTimes(2);
    expect(getPublicMenu).toHaveBeenCalledWith('a', undefined, undefined, undefined, undefined);
  });
});

describe('branch-scoped menu cache', () => {
  it('deduplicates the same branch and isolates different branches', async () => {
    vi.clearAllMocks();

    const first = getPublicMenuOrNotFound('branch-test', 'b1');
    const duplicate = getPublicMenuOrNotFound('branch-test', 'b1');
    const second = getPublicMenuOrNotFound('branch-test', 'b2');

    expect(first).toBe(duplicate);
    expect(first).not.toBe(second);

    await Promise.all([first, duplicate, second]);

    expect(getPublicMenu).toHaveBeenCalledTimes(2);
    expect(getPublicMenu).toHaveBeenCalledWith(
      'branch-test', undefined, undefined, undefined, 'b1'
    );
    expect(getPublicMenu).toHaveBeenCalledWith(
      'branch-test', undefined, undefined, undefined, 'b2'
    );
  });
});

describe("SSR entry scope", () => {
  it("shares the page and metadata read and keeps branch, restaurant and route context separate", async () => {
    const read = getPublicEntry("a", "east", undefined, true);
    expect(getPublicEntry("a", "east", undefined, true)).toBe(read);
    await Promise.all([read, getPublicEntry("a", "west", undefined, true), getPublicEntry("b", "east", undefined, true),
      getPublicEntry("a", undefined, "east", true), getPublicEntry("a", "east", undefined, false)]);
    expect(getMenuEntry).toHaveBeenCalledTimes(5);
  });
});
