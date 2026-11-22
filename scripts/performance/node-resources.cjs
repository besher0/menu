// Opt-in preload for either the Nest or Next server process.
const { monitorEventLoopDelay, performance } = require("node:perf_hooks");
if (process.env.ORDERSAWA_PERF === "1") {
  const delay = monitorEventLoopDelay({ resolution: 20 });
  delay.enable();
  let cpu = process.cpuUsage();
  let start = performance.now();
  setInterval(() => {
    try {
      const now = performance.now();
      const current = process.cpuUsage();
      const intervalMs = now - start;
      const cpuMs = (current.user - cpu.user + current.system - cpu.system) / 1000;
      const record = { metric: "ordersawa.node.v1", pid: process.pid, at: Date.now(), intervalMs,
        cpuMs, cpuPercentOneCore: 100 * cpuMs / intervalMs, rssBytes: process.memoryUsage.rss(),
        eventLoopP95Ms: delay.count ? delay.percentile(95) / 1e6 : null };
      cpu = current;
      start = now;
      delay.reset();
      if (!process.stdout.writableNeedDrain && !process.stdout.destroyed) console.info(JSON.stringify(record));
    } catch { /* Drop inaccessible resource samples. */ }
  }, 60_000).unref();
}
