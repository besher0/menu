import { BadRequestException, ConflictException } from "@nestjs/common";
import type { AvailabilityChange } from "@menu/shared";
import { isUnpricedNetworkSetup } from "./network-setup-configuration";

type Flags = {isAvailable: boolean; unavailableUntil?: Date | null};
export function acceptsOrders(row: Flags, now = Date.now()) {
  return row.isAvailable && (row.unavailableUntil == null || row.unavailableUntil.getTime() <= now);
}
export function operation(row: Flags & {isActive: boolean}) {
  return {visible: row.isActive, enabled: row.isAvailable, until: row.unavailableUntil?.toISOString() ?? null};
}

// Only an explicit change may lift a restriction. No job mutates rows on expiry.
export function operationUpdate(change: AvailabilityChange | undefined, tree: unknown, now = Date.now()) {
  if (change === undefined) return {};
  const invalid = (): never => { throw new BadRequestException("حالة التوفر أو موعد الاستئناف غير صالح"); };
  if (!change || typeof change !== "object" || Array.isArray(change) ||
    Object.keys(change).some(k => !["visible","state","until"].includes(k)) ||
    (change.visible !== undefined && typeof change.visible !== "boolean") ||
    (change.state === undefined && change.visible === undefined) ||
    (change.state !== "TEMPORARY" && change.until !== undefined)) return invalid();
  const visibility = change.visible === undefined ? {} : {isActive: change.visible};
  if (change.state === undefined) return visibility;
  if (change.state === "UNAVAILABLE") return {...visibility, isAvailable:false, unavailableUntil:null};
  if (change.state !== "AVAILABLE" && change.state !== "TEMPORARY") return invalid();
  if (isUnpricedNetworkSetup(tree)) throw new ConflictException("أكمل إعداد الصنف قبل إتاحته");
  if (change.state === "AVAILABLE") return {...visibility,isAvailable:true,unavailableUntil:null};
  if (typeof change.until !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(change.until)) return invalid();
  const date = new Date(change.until);
  if (!(date.getTime() > now) || date.toISOString() !== change.until) return invalid();
  return {...visibility,isAvailable:true,unavailableUntil:date};
}
