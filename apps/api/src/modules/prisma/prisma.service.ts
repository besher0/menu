import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

import { metrics, sqlEnabled } from "../../common/performance-window";

@Injectable()
export class PrismaService extends PrismaClient<{}, "query" | "error"> implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super(sqlEnabled ? { log: [{ level: "query", emit: "event" }, { level: "error", emit: "event" }] } : {});
    if (sqlEnabled) {
      this.$on("query", ({ duration }) => metrics?.query(duration));
      this.$on("error", () => metrics?.databaseError());
    }
  }

  async onModuleInit() {
    try {
      await this.$connect();
    } catch {
      if (process.env.NODE_ENV === "production") throw new Error("Application database unavailable at startup");
      // Do not write connection details (which may contain Demo credentials) to service logs.
      console.warn("Prisma could not connect during boot. The API will start and retry on requests.");
    }
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
