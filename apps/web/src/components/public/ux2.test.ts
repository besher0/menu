import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync("src/app/globals.css", "utf8");

it("suppresses the native tap overlay on the full-screen splash target without hiding keyboard focus", () => {
  const button = css.match(/\.public-splash > button\s*\{([^}]*)\}/)?.[1];
  expect(button).toContain("-webkit-tap-highlight-color: transparent");
  expect(button).not.toMatch(/outline:\s*(none|0)/);
});

it("reserves the design gap as well as each fixed bar, counting the outer inset once", () => {
  const inset = "- var(--public-outer-gap) + env(safe-area-inset-bottom, 0px)";
  expect(css).toContain('padding-bottom: calc(var(--public-nav-height) + 18px ' + inset + ');');
  expect(css).toContain('padding-bottom: calc(80px + 16px ' + inset + ');');
});
