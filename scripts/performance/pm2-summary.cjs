// Pipe an existing PM2 daemon's jlist into this filter. Never persist the raw jlist.
let text = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => {
  text += chunk;
  if (Buffer.byteLength(text) > 4 * 1024 * 1024) process.exit(2);
});
process.stdin.on("end", () => {
  try {
    const apps = JSON.parse(text).filter(p => ["ordersawa-staging-api", "ordersawa-staging-web"].includes(p.name));
    console.log(JSON.stringify(apps.map(p => ({ service: p.name, pid: p.pid, at: Date.now(),
      restarts: p.pm2_env.restart_time, uptimeSince: p.pm2_env.pm_uptime,
      rssBytes: p.monit.memory, cpuPercent: p.monit.cpu }))));
  } catch { process.exitCode = 1; }
});
