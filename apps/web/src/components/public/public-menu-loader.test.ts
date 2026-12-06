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
vi.mock('@/lib/api', () => ({ getPublicMenu: vi.fn(async (slug: string) => ({ restaurant: { slug } })), isPublicMenuNotFoundError: () => false }));
import { getPublicMenu } from '@/lib/api';
import { getPublicMenuOrNotFound } from '@/lib/public-menu-page';

describe('public page/metadata canonical read', () => {
  it('shares one promise between page/metadata; partitions restaurants', async () => {
    const page = getPublicMenuOrNotFound('a');
    const metadata = getPublicMenuOrNotFound('a');
    expect(page).toBe(metadata);
    expect((await getPublicMenuOrNotFound('b')).restaurant.slug).toBe('b');
    expect(getPublicMenu).toHaveBeenCalledTimes(2);
    expect(getPublicMenu).toHaveBeenCalledWith('a', undefined, undefined);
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
      'branch-test', undefined, 'b1'
    );
    expect(getPublicMenu).toHaveBeenCalledWith(
      'branch-test', undefined, 'b2'
    );
  });
});
