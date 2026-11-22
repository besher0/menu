import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { PerformanceWindow, fraction, startHttpMetrics } from "./performance-window";

describe("process-local performance windows", () => {
  it("counts all outcomes, emits only templates and resets after sink failure", () => {
    const w = new PerformanceWindow(1);
    for (let i = 1; i <= 100; i++) w.observe("GET", "/public/menus/:slug", i, 200, false);
    w.observe("GET", undefined, 501, 500, false);
    w.observe("other", undefined, 4, 200, true);
    w.query(101); w.query(4); w.databaseError();
    let result: object | undefined;
    w.flush(record => { result = record; }, true);
    expect(result).toMatchObject({ sql: { queries: 2, durationMs: 105, slow: 1, errors: 1 },
        routes: { "GET /public/menus/:slug": { count: 100, p50Ms: 50, p95Ms: 95, p99Ms: 99, meanMs: 50.5 },
          unmatched: { count: 2, succeeded: 0, failed: 2, slow: 1, aborted: 1, serverErrors: 1, p99Ms: null } } });
    expect(() => w.flush(() => { throw Error("sink offline"); }, false)).not.toThrow();
    let value: any;
    w.flush(record => { value = record; }, true);
    expect(value.routes).toEqual({});
    expect(value.sql.queries).toBe(0);
  });
  it("uses the registry template after routing, records close once and isolates collector failures", () => {
    const w = new PerformanceWindow(1);
    const middleware = startHttpMetrics(w);
    const req = { method: "GET", originalUrl: "/confidential?token=secret" } as Request;
    const res = Object.assign(new EventEmitter(), { statusCode: 200, writableFinished: false });
    const next = vi.fn();
    middleware(req, res as unknown as Response, next);
    req.route = { path: "/public/menus/:restaurantSlug" };
    res.emit("close");
    res.emit("finish");
    let row: any;
    w.flush(value => { row = value; }, false);
    expect(Object.keys(row.routes)).toEqual(["GET /public/menus/:restaurantSlug"]);
    expect(Object.values(row.routes)[0]).toMatchObject({ count: 1, aborted: 1 });
    vi.spyOn(w, "observe").mockImplementation(() => { throw Error("collector"); });
    middleware(req, res as unknown as Response, next);
    expect(() => res.emit("finish")).not.toThrow();
    expect(next).toHaveBeenCalledTimes(2);
  });
  it("caps samples and supports counters-only collection", () => {
    for (const rate of [0, 1]) {
      const w = new PerformanceWindow(rate);
      for (let i=0; i<500; i++) w.observe("GET", "/health", i, 200, false);
      let record: any;
      w.flush(value => { record = value; }, false);
      expect(record.routes["GET /health"].count).toBe(500);
      expect(record.routes["GET /health"].retained).toBe(rate ? 256 : 0);
      expect(record.sql).toBeNull();
    }
    expect(fraction("NaN", .25)).toBe(.25);
  });
});
