import { describe, expect, it, vi } from "vitest";
import { loadProductChoices } from "./product-choices";

function fixture(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: String(i), isAvailable: i % 3 !== 0, name: "Meal " + i, slug: "meal-" + i,
    configurationMode: i % 2 ? "LEGACY" : "NETWORK"
  }));
}

const reply = (page: number, rows: ReturnType<typeof fixture>, hasMore: boolean, total = 101) =>
  Response.json({ data: { data: rows, meta: { page, hasMore, total } } });

describe("tenant-scoped catalog choices", () => {
  it.each([0, 8, 100, 128, 507])("preserves every choice and its mode for %i rows", async count => {
    const catalog = fixture(count);
    const signal = new AbortController().signal;
    const request = vi.fn(async (path: string, init: RequestInit) => {
      const params = new URL(path, "https://example.invalid").searchParams;
      expect(params.get("view")).toBe("choices");
      expect(params.get("limit")).toBe("100");
      expect(init.signal).toBe(signal);
      const page = Number(params.get("page"));
      return reply(page, catalog.slice((page - 1) * 100, page * 100), page * 100 < count, count);
    });
    expect(await loadProductChoices(request, signal)).toEqual(catalog);
    expect(request).toHaveBeenCalledTimes(Math.max(1, Math.ceil(count / 100)));
  });

  it("rejects the result if pages overlap after a catalog change", async () => {
    const request = vi.fn().mockResolvedValueOnce(reply(1, fixture(100), true))
      .mockResolvedValueOnce(reply(2, fixture(1), false));
    await expect(loadProductChoices(request, new AbortController().signal)).rejects.toThrow();
  });

  it("does not publish a partial list when the next request fails", async () => {
    const request = vi.fn().mockResolvedValueOnce(reply(1, fixture(100), true))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    await expect(loadProductChoices(request, new AbortController().signal)).rejects.toThrow();
  });

  it("stops fetching when the editor switches restaurant", async () => {
    const controller = new AbortController();
    const request = vi.fn(async () => {
      controller.abort();
      return reply(1, fixture(100), true);
    });
    await expect(loadProductChoices(request, controller.signal)).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  });
});
