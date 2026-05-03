import type { AccessibilityState, AvailabilityState, ProductStatus } from "@prisma/client";

export type MonitorAccessStatus =
  | "reachable_product"
  | "blocked_or_challenged"
  | "unknown_requires_browser"
  | "network_failure";

export type MonitorAccessClassification = {
  status: AccessibilityState;
  reason: string;
  httpStatus?: number;
  productIdentityFound?: boolean;
};

export type ParsedAvailability = {
  status: ProductStatus;
  availability: AvailabilityState;
  name?: string;
  sku?: string | null;
  price?: string | null;
  imageUrl?: string | null;
  access: MonitorAccessClassification;
  barrier?: {
    type: "QUEUE" | "SECURITY";
    label: string;
    note?: string;
  };
  evidence: string[];
};

export type MonitorFetchContext = {
  productId: string;
  url: string;
  source: string;
  statusCode?: number;
};

export interface ProductMonitorAdapter {
  source: string;
  canMonitor(url: string): boolean;
  headers(): HeadersInit;
  parse(html: string, context: MonitorFetchContext): ParsedAvailability;
}
