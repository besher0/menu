import { describe, expect, it } from "vitest";
import { businessTypeForTemplate, defaultThemeForTemplate, resolvePublicTemplate, templateForBusinessType, BUSINESS_TYPES } from "./theme";

describe("business-specific public menu templates", () => {
  it.each(BUSINESS_TYPES)("maps %s to a unique, stable template", type => {
    const template = templateForBusinessType(type);
    expect(businessTypeForTemplate(template)).toBe(type);
    expect(defaultThemeForTemplate(template).publicUi?.template).toBe(template);
    expect(resolvePublicTemplate(type, "فيرتيغو", { publicUi: { template: "default" } })).toBe(template);
  });
  it("preserves legacy public menus without assigning database types", () => {
    expect(resolvePublicTemplate(null, "مطعم", null)).toBe("default");
    expect(resolvePublicTemplate(null, "فيرتيغو", { publicUi: { template: "default" } })).toBe("vertigo");
    expect(resolvePublicTemplate(null, "مطعم", { publicUi: { template: "vertigo" } })).toBe("vertigo");
    expect(resolvePublicTemplate(null, "كافيه", null)).toBe("default");
  });
});
