const assert = require("node:assert/strict");

// Hold the actual production chunks so timing cannot make an early-input test pass by accident.
module.exports = async function testMenuHydration({ chromium, executable, origin, product, cartKey, note, layout = "single" }) {
  const browser = await chromium.launch({ executablePath: executable });
  const menuPath = "/m/ordering-restaurant/menu?category=all&display=list";
  try {
    const stylesPage = await browser.newPage({ javaScriptEnabled: false });
    try {
      await stylesPage.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      for (const [pathname, management] of [[menuPath, false], ["/dashboard/products", true], ["/admin/restaurants", true]]) {
        await stylesPage.goto(origin + pathname);
        const selectors = await stylesPage.evaluate(() => Array.from(document.styleSheets)
          .filter(sheet => sheet.href && new URL(sheet.href).origin === location.origin)
          .flatMap(sheet => Array.from(sheet.cssRules).flatMap(rule =>
            rule.selectorText?.split(",").map(selector => selector.trim()) ?? [])));
        for (const selector of [".os-product-branch-fields", ".builder-page", ".media-page", ".dashboard-rail"]) {
          assert.equal(selectors.includes(selector), management, pathname + " CSS boundary for " + selector);
        }
        if (!management) {
          for (const [width, headingSize] of [[390, "16px"], [1280, "19px"]]) {
            await stylesPage.setViewportSize({ width, height: 844 });
            const heading = await stylesPage.evaluate(() => {
              const rail = document.createElement("div");
              rail.className = "rail-head";
              const title = rail.appendChild(document.createElement("h2"));
              document.body.appendChild(rail);
              const { fontSize, fontWeight } = getComputedStyle(title);
              rail.remove();
              return [fontSize, fontWeight];
            });
            assert.deepEqual(heading, [headingSize, "800"], "public recommendation heading at " + width);
          }
        }
      }
      note("public menu excludes management stylesheet; merchant and admin routes include it");
    } finally {
      await stylesPage.close();
    }
    const actions = layout === "double" ? ["open twice"] : ["open twice", "Escape", "history back", "branch change", "increase then open"];
    for (const action of actions) {
      const context = await browser.newContext({ hasTouch: true, viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
      let releaseScripts;
      const scripts = new Promise(resolve => { releaseScripts = resolve; });
      try {
        await context.addInitScript(() => {
          sessionStorage.setItem("splash:ordering-restaurant", "1");
          window.replayedMenuOpens = [];
          window.addEventListener("click", event => {
            const button = event.target.closest?.("button[data-menu-open]");
            if (!event.isTrusted && button) window.replayedMenuOpens.push(button.dataset.menuOpen);
          }, true);
        });
        await context.route("**/*", async route => {
          const url = new URL(route.request().url());
          if (url.origin !== origin) return route.abort();
          if (url.pathname.startsWith("/_next/static/") && url.pathname.endsWith(".js")) await scripts;
          await route.continue();
        });
        const page = await context.newPage();
        await page.goto(origin + menuPath, { waitUntil: "commit" });
        const card = page.locator("button[data-menu-open]").filter({ hasText: product.name }).first();
        await card.waitFor();
        assert(await card.evaluate(el => !!el.closest("main").takePendingActions));
        if (action === "history back") await page.evaluate(() => history.pushState(null, "", location.href + "#early"));
        if (action === "increase then open") await card.locator("..").locator("button[data-menu-increase]").tap();
        const historyLength = await page.evaluate(() => history.length);
        await card.tap();
        if (action === "open twice") await card.tap();
        if (action === "Escape") await page.keyboard.press("Escape");
        if (action === "history back") {
          await page.evaluate(() => new Promise(resolve => {
            addEventListener("popstate", () => resolve(true), { once: true });
            history.back();
          }));
        }
        if (action === "branch change") await page.evaluate(() => {
          const url = new URL(location.href);
          url.searchParams.set("selectedBranch", "another-scope");
          history.replaceState(null, "", url);
        });
        releaseScripts();
        const opens = action === "open twice" || action === "increase then open";
        if (opens) {
          await page.locator(".product-sheet h1,.product-quick-modal h2").filter({ hasText: product.name }).first().waitFor();
          assert.deepEqual(await page.evaluate(() => window.replayedMenuOpens), [product.slug]);
          assert.equal(await page.evaluate(() => history.length), historyLength + (layout === "double" ? 0 : 1));
        } else {
          await page.waitForFunction(() => {
            const button = document.querySelector("[data-menu-open]");
            return button && !button.closest("main").takePendingActions && Object.keys(button).some(key => key.startsWith("__react"));
          });
          assert.equal(new URL(page.url()).pathname, menuPath.split("?")[0]);
          assert.equal(await page.locator(".product-sheet h1,.product-quick-modal h2").count(), 0);
          assert.deepEqual(await page.evaluate(() => window.replayedMenuOpens), []);
        }
        const items = await page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{"items":[]}').items, cartKey);
        assert.equal(items.length, action === "increase then open" ? 1 : 0);
        if (items.length) assert.equal(items[0].quantity, 1);
        note("early menu interaction, " + layout + ": " + action);
      } finally {
        releaseScripts();
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
};
