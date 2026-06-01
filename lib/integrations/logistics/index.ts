// Active-provider lookup moved to lib/integrations/logistics/router.ts
// so the multi-carrier routing surface has its own home. This barrel
// re-exports the active provider + the public types — callers don't
// change.
export { getLogisticsProvider } from "./router";
export type {
  BookShipmentInput,
  BookShipmentResult,
  CarrierName,
  LabelResult,
  LogisticsProvider,
  LogisticsRate,
  LogisticsRateInput,
  LogisticsRateMiss,
  LogisticsRateResult,
  TrackingEvent,
  TrackResult,
} from "./types";
