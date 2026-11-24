import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicMenuData } from "./api";

const current = { restaurant: { slug: "cafe" } } as PublicMenuData;
const etag = 'W/"snapshot-1"';

async function setup(api: string, response: Response) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_API_URL", api);
  vi.stubGlobal("window", { location: new URL("https://menu.example/m/cafe") });
  const fetcher = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetcher);
  const { getPublicMenu } = await import("./api");
  return { getPublicMenu, fetcher };
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("public menu representation revalidation", () => {
  it("reuses the supplied representation on a matching same-origin 304", async () => {
    const { getPublicMenu, fetcher } = await setup("/api", new Response(null, { status: 304 }));
    const received = vi.fn();
    expect(await getPublicMenu("cafe", undefined, received, { current, etag, remember: vi.fn() })).toBe(current);
    expect(fetcher.mock.calls[0][1].headers["If-None-Match"]).toBe(etag);
    expect(received).toHaveBeenCalledWith("0");
  });

  it("uses the fresh payload and validator when the menu changes", async () => {
    const data = { restaurant: { slug: "cafe", name: "Changed" } };
    const { getPublicMenu } = await setup("/api", Response.json({ data }, { headers: { ETag: '"new"' } }));
    const remember = vi.fn();
    expect(await getPublicMenu("cafe", undefined, undefined, { current, etag, remember })).toEqual(data);
    expect(remember).toHaveBeenCalledWith('"new"');
  });

  it("keeps cross-origin refreshes unconditional", async () => {
    const { getPublicMenu, fetcher } = await setup("https://api.example", Response.json({ data: current }));
    await getPublicMenu("cafe", undefined, undefined, { current, etag, remember: vi.fn() });
    expect(fetcher.mock.calls[0][1].headers).toBeUndefined();
  });

  it("rejects an unsolicited 304 without a local validator", async () => {
    const { getPublicMenu } = await setup("/api", new Response(null, { status: 304 }));
    await expect(getPublicMenu("cafe", undefined, undefined, { current, remember: vi.fn() })).rejects.toMatchObject({ status: 304 });
  });
});
