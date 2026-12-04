// A presence check in the shell keeps the disabled path free of timers and observers.
type Outcome = "changed" | "unchanged" | "failed" | "cancelled";
const configured = Number(process.env.NEXT_PUBLIC_ORDERSAWA_PERF_SAMPLE ?? "1");
const rate = Number.isFinite(configured) && configured >= 0 && configured <= 1 ? configured : 1;

function empty() {
  return { attempts: 0, changed: 0, unchanged: 0, failed: 0, cancelled: 0,
    fetchSamples: 0, fetchMs: 0, compareMs: 0, knownBodySizes: 0, encodedBodyBytes: 0 };
}

export function snapshotWindow(sampleRate: number, now = () => performance.now(),
  emit: (record: object) => void = record => console.info(JSON.stringify(record))) {
  let stats = empty();
  let from = now();
  return () => {
    if (sampleRate === 0 || (sampleRate < 1 && Math.random() >= sampleRate)) return;
    const start = now();
    let fetched: number | undefined;
    let bytes: number | undefined;
    let done = false;
    return {
      received(contentLength: string | null) {
        fetched = now();
        if (contentLength && /^\d+$/.test(contentLength) && Number.isSafeInteger(Number(contentLength))) bytes = Number(contentLength);
      },
      finish(outcome: Outcome, compareMs = 0) {
        if (done) return;
        done = true;
        const end = now();
        stats.attempts++;
        stats[outcome]++;
        stats.compareMs += compareMs;
        if (fetched !== undefined) { stats.fetchSamples++; stats.fetchMs += fetched - start; }
        if (bytes !== undefined) { stats.knownBodySizes++; stats.encodedBodyBytes += bytes; }
        if (end - from < 60_000) return;
        const successes = stats.changed + stats.unchanged;
        try { emit({ metric: "ordersawa.snapshot.v1", windowMs: end - from, sampleRate, ...stats,
          unchangedFraction: successes ? stats.unchanged / successes : null }); }
        catch { /* Browser diagnostics must never interrupt navigation. */ }
        stats = empty(); from = end;
      }
    };
  };
}

export const beginSnapshot = process.env.NEXT_PUBLIC_ORDERSAWA_PERF === "1" ? snapshotWindow(rate) : undefined;
