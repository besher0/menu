import {describe,expect,it} from "vitest";
import {wallInstant} from "./market-clock";
describe("restaurant wall time",()=>{
  it("uses the restaurant zone across midnight",()=>{
    expect(wallInstant("2030-01-02T01:00","Asia/Damascus")).toBe(Date.parse("2030-01-01T22:00Z"));
  });
  it("rejects ambiguous and nonexistent local times",()=>{
    expect(wallInstant("2026-03-29T02:30","Europe/Berlin")).toBeNull();
    expect(wallInstant("2026-10-25T02:30","Europe/Berlin")).toBeNull();
    expect(wallInstant("","Asia/Damascus")).toBeNull();
  });
});
