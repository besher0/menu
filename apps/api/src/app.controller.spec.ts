import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { AppController } from "./app.controller";
import releaseMigrations from "./common/security/release-migrations.json";

describe("release readiness", () => {
  const migrations = resolve(process.cwd(), "prisma/migrations");
  const ledger = Object.entries(releaseMigrations).map(([name, checksums]) => ({ name, checksum: checksums[0], finished: true }));
  it("tracks every migration directory and both checkout line endings", () => {
    const dirs = readdirSync(migrations, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    expect(Object.keys(releaseMigrations).sort()).toEqual(dirs);
    for (const [name, checksums] of Object.entries(releaseMigrations)) {
      const lf = readFileSync(resolve(migrations, name, "migration.sql"), "utf8").replace(/\r\n/g, "\n");
      for (const sql of [lf, lf.replace(/\n/g, "\r\n")]) {
        expect(checksums).toContain(createHash("sha256").update(sql).digest("hex"));
      }
    }
  });
  it("accepts the complete release schema and refuses an incomplete migration ledger", async () => {
    const db = { $queryRaw: vi.fn().mockResolvedValueOnce(ledger).mockResolvedValueOnce([]) };
    expect(await new AppController(db as any).readiness()).toEqual({ ready: true });
    db.$queryRaw.mockResolvedValueOnce(ledger.slice(0, -1));
    await expect(new AppController(db as any).readiness()).rejects.toThrow("Database is unavailable");
  });
});
