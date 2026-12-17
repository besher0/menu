import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ABO_MALEK_THEME, VERTIGO_THEME, themeToCssVariables } from "@menu/shared";
import type { PublicMenuData } from "@/lib/api";
import { PublicMenuClient } from "./public-menu-client";
import { SpotlightMedia } from "./spotlight-media";

vi.mock("next/navigation", () => ({
  useRouter: () => ({}), useSearchParams: () => new URLSearchParams(), usePathname: () => "/"
}));

describe("public home collections", () => {
  it.each([false, true])("only shows actual featured items in Vertigo (featured=%s)", isFeatured => {
    const data: PublicMenuData = { restaurant: { slug: "fixture", name: "Fixture", currency: "SYP" },
      theme: VERTIGO_THEME, menus: [], categories: [], products: [
        { id: "a", slug: "a", name: "Popular only", basePrice: 100, currency: "SYP", isPopular: true, isFeatured: false },
        { id: "b", slug: "b", name: "Featured candidate", basePrice: 100, currency: "SYP", isPopular: false, isFeatured }
      ] };
    const html = renderToStaticMarkup(createElement(PublicMenuClient, { data, view: "home" }));
    expect(html.includes('class="vertigo-featured-products"')).toBe(isFeatured);
    expect(html.includes("Featured candidate")).toBe(isFeatured);
    expect(html).not.toContain("Popular only");
  });

  it.each([[false, false], [true, false], [false, true], [true, true]])(
    "renders the complete section only for eligible flags new=%s popular=%s", (isNew, isPopular) => {
      const data: PublicMenuData = { restaurant: { slug: "fixture", name: "Fixture", currency: "SYP" },
        theme: ABO_MALEK_THEME, menus: [], categories: [], products: [{
          id: "p", slug: "p", name: "Fixture item", currency: "SYP", basePrice: 100, isFeatured: true, isNew, isPopular
        }] };
      const html = renderToStaticMarkup(createElement(PublicMenuClient, { data, view: "home" }));
      expect(html.includes('class="new-grid"')).toBe(isNew);
      expect(html.includes("الأكثر طلباً") || html.includes("الأكثر طلبًا")).toBe(isPopular);
    });
});

it("requests only the current spotlight image on the server", () => {
  const frame = (key: string) => ({ key, media: createElement("img", { alt: key, src: "/"+key+".jpg" }) });
  const html = renderToStaticMarkup(createElement(SpotlightMedia, {
    current: frame("current"), next: frame("next"), previous: frame("previous"), active: true
  }));
  expect(html).toContain("/current.jpg");
  expect(html).not.toContain("/next.jpg");
  expect(html).not.toContain("/previous.jpg");
});

it.each(["#ebebeb", "#121212", "#799976", "#999", "#777777", "#a10055"])(
  "provides at least 3:1 contrast without replacing the restaurant background %s", background => {
    const vars = themeToCssVariables({ ...ABO_MALEK_THEME, publicUi: {
      ...ABO_MALEK_THEME.publicUi, productImagePlaceholderBackground: background
    } });
    const luminance = (col: string) => {
      const hex = col.length === 4 ? [...col.slice(1)].map(x => x+x).join("") : col.slice(1);
      return [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
        const c = parseInt(hex.slice(i*2, i*2+2),16)/255;
        return sum + weight * (c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4);
      }, 0);
    };
    const a = luminance(background), b = luminance(vars["--product-image-placeholder-ink"]);
    expect(vars["--product-image-placeholder-bg"]).toBe(background);
    expect((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05)).toBeGreaterThanOrEqual(3);
  });
