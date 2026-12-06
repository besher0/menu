import { afterEach, describe, expect, it, vi } from "vitest";
import { PrismaService } from "../prisma/prisma.service";
import { AdminService } from "./admin.service";

describe("market assigned when creating a restaurant", () => {
  afterEach(() => vi.unstubAllEnvs());
  it.each([
    { configured: " sy-id ", market: {id:"sy-id"}, expected:"sy-id" },
    { configured: "", market:null, expected:undefined },
    { configured: "missing", market:null, expected:undefined }
  ])("uses the configured market when available ($configured)", async ({configured,market,expected}) => {
    vi.stubEnv("ORDERSAWA_LIBRARY_MARKET_ID", configured);
    const stop = new Error("captured restaurant creation");
    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ locked: "" }]),
      restaurantCollection: { findUnique: vi.fn().mockResolvedValue(null) },
      market:{findUnique:vi.fn().mockResolvedValue(market)},
      user:{upsert:vi.fn().mockResolvedValue({id:"owner"})},
      restaurant:{create:vi.fn().mockRejectedValue(stop)}
    };
    const db = {restaurant:{findUnique:vi.fn().mockResolvedValue(null)},subscriptionPlan:{findUnique:vi.fn().mockResolvedValue(null)},
      $transaction:(fn:(t:typeof tx)=>unknown)=>fn(tx)};
    const service = new AdminService(db as unknown as PrismaService);
    await expect(service.createRestaurant({name:"Restaurant",slug:"test",country:"other",ownerName:"Owner",
      ownerEmail:"owner@example.invalid",ownerPassword:"local-test-only-password"})).rejects.toThrow(stop.message);
    expect(tx.restaurant.create.mock.calls[0][0].data.marketId).toBe(expected);
    if (configured.trim()) expect(tx.market.findUnique).toHaveBeenCalledWith({where:{id:configured.trim()},select:{id:true}});
    else expect(tx.market.findUnique).not.toHaveBeenCalled();
  });
});
