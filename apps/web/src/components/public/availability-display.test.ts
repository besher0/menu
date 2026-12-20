import {describe, expect, it} from "vitest";
import type {PublicMenuData, PublicProduct} from "@/lib/api";
import {expectedTime} from "./availability-display";
import {publicMenuMetadata} from "@/lib/public-menu-metadata";

describe("P2-AV2 public availability", () => {
  const menu = {availabilityZone:"Asia/Damascus", restaurant:{slug:"sample", name:"Cafe"}, products:[]} as unknown as PublicMenuData;
  const now = Date.parse("2031-02-01T20:45:00Z");
  const paused = {blocked:true, pauseUntil:"2031-02-01T21:15:00Z"} as PublicProduct;
  it("uses the restaurant day at midnight, not the browser day", () => {
    expect(expectedTime(menu, paused, true, now)).toContain("غداً");
    expect(expectedTime(menu, paused, false, now)).toContain("tomorrow");
    expect(expectedTime(menu, paused, false, now+20*60000)).toContain("today");
    expect(expectedTime(menu, paused, false, now-86400000)).toContain("2031");
  });
  it("never promises a time without an authoritative open window", () => {
    expect(expectedTime(menu, {...paused,forecastBlocked:true}, true, now)).toBeUndefined();
    expect(expectedTime({...menu,availabilityZone:undefined}, paused, true, now)).toBeUndefined();
    expect(expectedTime(menu, paused, true, now+31*60000)).toBeUndefined();
    const branch = {id:"b", openingHours:[{day:0, opensAt:"09:00", closesAt:"16:00"}]};
    const closed = {...menu,restaurant:{...menu.restaurant,branches:[branch]}} as unknown as PublicMenuData;
    expect(expectedTime(closed, paused, false, now)).toBeUndefined();
  });
  it("omits a missing item's saved identity and imagery from social metadata", () => {
    const meta = publicMenuMetadata(menu, {view:"product", productSlug:"old-private-name"});
    expect(meta.title).toBe("Cafe");
    expect(meta.openGraph?.images).toEqual([]);
    expect(JSON.stringify(meta)).not.toContain("old-private-name");
  });
});
