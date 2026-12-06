import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authHeaders, dashboardFetch, endBrowserSession, getBrowserSession, resolveStoredRestaurant, saveBrowserSession, SESSION_KEY, type BrowserSession } from "./session";

function memoryStorage() {
  const values = new Map<string,string>();
  return {
    getItem: (key:string) => values.get(key) ?? null,
    setItem: (key:string, value:string) => values.set(key, value),
    removeItem: (key:string) => values.delete(key)
  };
}
function session(id:string): BrowserSession {
  return { accessToken:"fixture-" + id, user:{id,email:id+"@example.invalid",role:"USER"},
    memberships:[{role:"OWNER",restaurant:{id,name:id,slug:id}}] };
}
const replace = vi.fn();
beforeEach(() => {
  const local = memoryStorage(), tab = memoryStorage();
  vi.stubGlobal("localStorage", local);
  vi.stubGlobal("sessionStorage", tab);
  vi.stubGlobal("window", { localStorage:local, sessionStorage:tab, location:{replace} });
  replace.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("dashboard session", () => {
  it("uses tab storage unless explicitly remembered", () => {
    saveBrowserSession(session("a"),false);
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(authHeaders()["x-restaurant-id"]).toBe("a");
    saveBrowserSession(session("b"),true);
    expect(localStorage.getItem(SESSION_KEY)).toEqual(sessionStorage.getItem(SESSION_KEY));
    expect(resolveStoredRestaurant()?.id).toBe("b");
    endBrowserSession("logout");
    expect(getBrowserSession()).toBeNull();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
  it.each(["logout", "expired"] as const)("preserves the remembered restaurant on temporary %s", reason => {
    saveBrowserSession(session("a"), true);
    saveBrowserSession(session("b"), false);
    expect(authHeaders()["x-restaurant-id"]).toBe("b");
    endBrowserSession(reason);
    expect(getBrowserSession()).toBeNull();
    expect(JSON.parse(localStorage.getItem(SESSION_KEY)!)).toEqual(session("a"));
    expect(JSON.parse(localStorage.getItem("menu-builder-restaurant")!).id).toBe("a");
  });

  it("resolves a mismatched stored ID and slug to the authenticated membership", () => {
    saveBrowserSession(session("a"), false);
    sessionStorage.setItem("menu-builder-restaurant", JSON.stringify({id:"b", slug:"a"}));
    expect(authHeaders()["x-restaurant-id"]).toBe("a");
  });

  it("adopts a legacy remembered session but does not adopt a different account in an open tab", () => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session("a")));
    expect(getBrowserSession()?.user.id).toBe("a");
    localStorage.setItem(SESSION_KEY, JSON.stringify(session("b")));
    expect(getBrowserSession()).toBeNull();
    expect(resolveStoredRestaurant()).toBeNull();
    expect(localStorage.getItem(SESSION_KEY)).toBe(JSON.stringify(session("b")));
  });
  it("expires a locally elapsed session", () => {
    const user=session("a");
    user.accessToken="fixture."+btoa(JSON.stringify({exp:1}))+".fixture";
    saveBrowserSession(user,true);
    expect(getBrowserSession()).toBeNull();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
  it.each([403, 429, 500, 503])("retains the active session on HTTP %i", async status => {
    saveBrowserSession(session("a"),false);
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status})));
    expect((await dashboardFetch("/api/dashboard",{headers:authHeaders()})).status).toBe(status);
    expect(getBrowserSession()?.user.id).toBe("a");
    expect(replace).not.toHaveBeenCalled();
  });
  it("redirects on 401 for the active account", async () => {
    saveBrowserSession(session("a"),true);
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(null,{status:401})));
    await expect(dashboardFetch("/api/dashboard",{headers:authHeaders()})).rejects.toThrow();
    expect(getBrowserSession()).toBeNull();
    expect(replace).toHaveBeenCalledWith("/login?reason=expired");
  });
  it("ignores a late response from a previous login", async () => {
    saveBrowserSession(session("a"),false);
    vi.stubGlobal("fetch",vi.fn(async () => {
      saveBrowserSession(session("b"),true);
      return new Response(null,{status:401});
    }));
    await expect(dashboardFetch("/api/dashboard",{headers:authHeaders()})).rejects.toThrow();
    expect(getBrowserSession()?.user.id).toBe("b");
    expect(replace).not.toHaveBeenCalled();
  });
});
