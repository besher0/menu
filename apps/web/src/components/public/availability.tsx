import dynamic from "next/dynamic";

// Keep the blocked-state stylesheet and market-time formatting off ordinary menus.
export const AvailabilityBadge = dynamic(() => import("./availability-display").then(m => m.AvailabilityBadge));
export const AvailabilityNotice = dynamic(() => import("./availability-display").then(m => m.AvailabilityNotice));
export const MissingProduct = dynamic(() => import("./availability-display").then(m => m.MissingProduct));
