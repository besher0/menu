import { performance } from "node:perf_hooks";
import type { Request, Response, NextFunction } from "express";

const capacity = 256;
const maxRoutes = 192;
const methods = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]);

export function fraction(raw: string | undefined, fallback: number) {
  const value = raw?.trim() ? Number(raw) : NaN;
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : fallback;
}

class RouteStats {
  count = 0;
  failed = 0;
  aborted = 0;
  serverErrors = 0;
  slow = 0;
  totalMs = 0;
  sampled = 0;
  samples: number[] = [];

  add(ms: number, status: number, aborted: boolean, rate: number) {
    this.count++;
    this.totalMs += ms;
    if (aborted || status >= 400) this.failed++;
    if (aborted) this.aborted++;
    if (!aborted && status >= 500) this.serverErrors++;
    if (ms >= 500) this.slow++;
    if (rate === 0 || (rate < 1 && Math.random() >= rate)) return;
    this.sampled++;
    // Uniform reservoir even when the window receives more than 256 observations.
    if (this.samples.length < capacity) this.samples.push(ms);
    else {
      const index = Math.floor(Math.random() * this.sampled);
      if (index < capacity) this.samples[index] = ms;
    }
  }

  summary() {
    const sorted = this.samples.sort((a, b) => a - b);
    const percentile = (p: number) => sorted[Math.ceil(p * sorted.length) - 1] ?? null;
    return { count: this.count, succeeded: this.count - this.failed, failed: this.failed,
      aborted: this.aborted, serverErrors: this.serverErrors, slow: this.slow, meanMs: this.totalMs / this.count,
      sampled: this.sampled, retained: sorted.length, p50Ms: percentile(.50), p95Ms: percentile(.95),
      p99Ms: sorted.length >= 100 ? percentile(.99) : null };
  }
}

function emptySql() { return { queries: 0, durationMs: 0, slow: 0, errors: 0 }; }

export class PerformanceWindow {
  private routes = new Map<string, RouteStats>();
  private sql = emptySql();
  private since = Date.now();

  constructor(private readonly rate: number) {}

  observe(method: string, template: unknown, elapsed: number, status: number, aborted: boolean) {
    // Only route.path from Express registration. Never fall back to request URL, params or baseUrl.
    let key = typeof template === "string" && /^\/(?:dashboard|admin|public|health|auth|q)(?:\/|$)/.test(template)
      && methods.has(method) ? method + " " + template : "unmatched";
    if (!this.routes.has(key) && this.routes.size >= maxRoutes) key = "other";
    const stats = this.routes.get(key) ?? new RouteStats();
    this.routes.set(key, stats);
    stats.add(elapsed, status, aborted, this.rate);
  }

  query(duration: number) {
    this.sql.queries++;
    this.sql.durationMs += duration;
    if (duration >= 100) this.sql.slow++;
  }
  databaseError() { this.sql.errors++; }

  flush(write: (value: object) => void, sqlEnabled: boolean) {
    const now = Date.now();
    try {
      write({ metric: "ordersawa.api.v1", pid: process.pid, from: this.since, to: now,
        sampleRate: this.rate, routes: Object.fromEntries(Array.from(this.routes, ([key, stats]) => [key, stats.summary()])),
        sql: sqlEnabled ? this.sql : null });
    } catch { /* Collection is best effort. Drop this window on sink failure. */ }
    finally { this.routes.clear(); this.sql = emptySql(); this.since = now; }
  }
}

export const metrics = process.env.ORDERSAWA_PERF === "1"
  ? new PerformanceWindow(fraction(process.env.ORDERSAWA_PERF_SAMPLE, .25)) : null;
export const sqlEnabled = !!metrics && process.env.ORDERSAWA_PERF_SQL === "1";

export function startHttpMetrics(window: PerformanceWindow) {
  const timer = setInterval(() => window.flush(value => {
    if (!process.stdout.destroyed && !process.stdout.writableNeedDrain) console.info(JSON.stringify(value));
  }, sqlEnabled), 60_000);
  timer.unref();
  return (req: Request, res: Response, next: NextFunction) => {
    const started = performance.now();
    const complete = () => {
      res.off("finish", complete);
      res.off("close", complete);
      try {
        window.observe(req.method, req.route?.path, performance.now() - started, res.statusCode, !res.writableFinished);
      } catch { /* A metrics error must never affect the response. */ }
    };
    res.once("finish", complete);
    res.once("close", complete);
    next();
  };
}
