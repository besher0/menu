import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";

import releaseMigrations from "./common/security/release-migrations.json";
import { PrismaService } from "./modules/prisma/prisma.service";

@Controller()
export class AppController {
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  @Get("health/ready")
  async readiness() {
    try {
      const ledger = await this.db.$queryRaw<Array<{ name: string; checksum: string; finished: boolean }>>`
        SELECT migration_name AS name, checksum, finished_at IS NOT NULL AS finished
        FROM "_prisma_migrations" WHERE rolled_back_at IS NULL
      `;
      const expected: Record<string, string[]> = releaseMigrations;
      if (ledger.length !== Object.keys(expected).length || new Set(ledger.map(row => row.name)).size !== ledger.length ||
          ledger.some(row => !row.finished || !expected[row.name]?.includes(row.checksum))) {
        throw new Error("Release schema mismatch");
      }
      // Resolve the release's critical relations and columns without reading customer rows.
      await this.db.$queryRaw`SELECT p."allBranches", p."unavailableUntil", b."branchId", o."totalAmount", s.digest, c.slug, r."businessType"
        FROM "Product" p, "BranchProduct" b, "Order" o, "RevokedSession" s, "RestaurantCollection" c, "Restaurant" r LIMIT 0`;
      return { ready: true };
    } catch {
      throw new ServiceUnavailableException("Database is unavailable");
    }
  }

  @Get("health")
  health() {
    return {
      ok: true,
      service: "restaurant-menu-builder-api",
      timestamp: new Date().toISOString()
    };
  }
}
