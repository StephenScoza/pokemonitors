import { AccessibilityState, AlertKind, AvailabilityState, ProductStatus, Prisma } from "@prisma/client";
import type { Product } from "@prisma/client";

import { config, normalizeMonitorInterval } from "@/lib/config";
import { prisma } from "@/lib/db";
import { getMonitorAdapter } from "@/monitors";
import type { MonitorAccessClassification, ParsedAvailability, ProductMonitorAdapter } from "@/monitors/types";
import { PrismaAlertDedupeStore, sendAlertOnce } from "@/services/alertDedupe";
import { calculateDemandScore } from "@/services/demandScoring";
import { DiscordStockAlertNotifier, DiscordWebhookNotifier, alertKindForStockEvent } from "@/services/discord";
import { detectStockEvents } from "@/services/stockEvents";

type CheckProductOptions = {
  manual?: boolean;
};

type ProductAlertSnapshot = {
  name: string;
  url: string;
  source: string;
  retailer?: string | null;
  sku?: string | null;
  price?: string | null;
  imageUrl?: string | null;
  status: ProductStatus;
  availabilityState: AvailabilityState;
  demandScore: number;
  barrier?: {
    type: "QUEUE" | "SECURITY";
    label: string;
    note?: string;
  };
};

function networkFailureAccess(error: unknown): MonitorAccessClassification {
  return {
    status: "network_failure",
    reason: error instanceof Error ? error.message : "Network request failed before an HTTP response was received.",
    productIdentityFound: false
  };
}

function productStatusFromAvailability(availability: AvailabilityState): ProductStatus {
  if (availability === AvailabilityState.in_stock) return ProductStatus.IN_STOCK;
  if (availability === AvailabilityState.out_of_stock || availability === AvailabilityState.unavailable) {
    return ProductStatus.OUT_OF_STOCK;
  }

  return ProductStatus.UNKNOWN;
}

function shouldSkipForInterval(product: Product, now: Date) {
  if (!product.lastCheckedAt) return false;

  const intervalMinutes = normalizeMonitorInterval(product.monitorIntervalMinutes);
  const nextCheckAt = product.lastCheckedAt.getTime() + intervalMinutes * 60_000;
  return now.getTime() < nextCheckAt;
}

function productSnapshot(product: Product, barrier?: ProductAlertSnapshot["barrier"]): ProductAlertSnapshot {
  return {
    name: product.name,
    url: product.url,
    source: product.source,
    sku: product.sku,
    price: product.price?.toString() ?? null,
    imageUrl: product.imageUrl,
    status: product.status,
    availabilityState: product.availabilityState,
    demandScore: product.demandScore,
    barrier
  };
}

function stockProductSnapshot(product: Product): ProductAlertSnapshot {
  return {
    name: product.name,
    url: product.url,
    source: product.source,
    retailer: product.retailer,
    sku: product.sku,
    price: product.price?.toString() ?? null,
    imageUrl: product.imageUrl,
    status: product.status,
    availabilityState: product.availabilityState,
    demandScore: product.demandScore
  };
}

function highDemandAlertKey(productId: string, threshold: number) {
  return `demand:${productId}:threshold:${threshold}`;
}

async function fetchProductPage(product: Product, adapter: ProductMonitorAdapter) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.monitorFetchTimeoutMs);

  try {
    // Compliance boundary: one public product-page fetch per due check. No checkout
    // endpoints, captcha handling, queue bypass, credentialed traffic, or bot evasion.
    const response = await fetch(product.url, {
      method: "GET",
      headers: adapter.headers(),
      redirect: "follow",
      signal: controller.signal
    });

    const html = await response.text();
    return {
      statusCode: response.status,
      html
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function dispatchProductAlert(
  kind: AlertKind,
  product: Product,
  dedupeKey: string,
  barrier?: ProductAlertSnapshot["barrier"]
) {
  if (!product.alertsEnabled) {
    return {
      sent: false,
      reason: "alerts-disabled"
    } as const;
  }

  if (!config.discordWebhookUrl) {
    return {
      sent: false,
      reason: "discord-webhook-not-configured"
    } as const;
  }

  return sendAlertOnce(new PrismaAlertDedupeStore(prisma), new DiscordWebhookNotifier(), {
    productId: product.id,
    kind,
    dedupeKey,
    payload: {
      product: productSnapshot(product, barrier)
    }
  });
}

async function dispatchStockAlert(
  product: Product,
  event: ReturnType<typeof detectStockEvents>[number]
) {
  if (!product.alertsEnabled) {
    return {
      sent: false,
      reason: "alerts-disabled"
    } as const;
  }

  if (!config.stockAlertWebhookUrl) {
    return {
      sent: false,
      reason: "stock-alert-webhook-not-configured"
    } as const;
  }

  return sendAlertOnce(
    new PrismaAlertDedupeStore(prisma, config.stockAlertDedupeTtlMs),
    new DiscordStockAlertNotifier(),
    {
      productId: product.id,
      kind: alertKindForStockEvent(event.type),
      dedupeKey: event.dedupeKey,
      payload: {
        product: stockProductSnapshot(product),
        event
      }
    }
  );
}

async function recordManualCheck(productId: string, parsed: ParsedAvailability) {
  await prisma.productEvent.create({
    data: {
      productId,
      type: "MANUAL_CHECK",
      payload: {
        access: parsed.access,
        evidence: parsed.evidence
      }
    }
  });
}

export async function checkProductById(productId: string, options: CheckProductOptions = {}) {
  const now = new Date();
  const product = await prisma.product.findUnique({
    where: {
      id: productId
    }
  });

  if (!product) {
    throw new Error(`Product ${productId} was not found.`);
  }

  if (!options.manual && shouldSkipForInterval(product, now)) {
    return {
      product,
      skipped: true,
      reason: "interval-not-due"
    } as const;
  }

  const adapter = getMonitorAdapter(product.source, product.url);
  if (!adapter) {
    const updated = await prisma.product.update({
      where: {
        id: product.id
      },
      data: {
        lastCheckedAt: now,
        observedAt: now,
        accessibilityState: AccessibilityState.unknown_requires_browser,
        status: ProductStatus.UNKNOWN
      }
    });

    return {
      product: updated,
      skipped: false,
      reason: "unsupported-source"
    } as const;
  }

  let parsed: ParsedAvailability;

  try {
    const fetched = await fetchProductPage(product, adapter);
    parsed = adapter.parse(fetched.html, {
      productId: product.id,
      source: product.source,
      url: product.url,
      statusCode: fetched.statusCode
    });
  } catch (error) {
    parsed = {
      status: ProductStatus.UNKNOWN,
      availability: AvailabilityState.unknown,
      access: networkFailureAccess(error),
      evidence: ["Network failure before an HTTP response was received."],
      name: undefined,
      sku: undefined,
      price: undefined,
      imageUrl: undefined
    };
  }

  if (parsed.access.status !== AccessibilityState.reachable_product) {
    const updated = await prisma.product.update({
      where: {
        id: product.id
      },
      data: {
        lastCheckedAt: now,
        observedAt: now,
        accessibilityState: parsed.access.status
      }
    });

    if (options.manual) {
      await recordManualCheck(product.id, parsed);
    }

    return {
      product: updated,
      skipped: false,
      reason: "accessibility-only",
      access: parsed.access,
      evidence: parsed.evidence,
      alerts: []
    } as const;
  }

  const nextPrice = parsed.price ?? product.price?.toString() ?? null;
  const stockEvents = detectStockEvents(
    {
      productId: product.id,
      firstObservedReachableAt: product.firstObservedReachableAt,
      availabilityState: product.availabilityState,
      price: product.price?.toString() ?? null
    },
    {
      accessibilityState: parsed.access.status,
      availabilityState: parsed.availability,
      price: nextPrice,
      sku: parsed.sku ?? product.sku,
      name: parsed.name ?? product.name
    }
  );
  const nextStatus = productStatusFromAvailability(parsed.availability);
  const statusChanged = nextStatus !== product.status;
  const nextStatusChangeCount = product.statusChangeCount + (statusChanged ? 1 : 0);
  const score = calculateDemandScore({
    status: nextStatus,
    recentlyBackInStock: statusChanged && nextStatus === ProductStatus.IN_STOCK,
    watchCount: product.watchCount,
    statusChangeCount: nextStatusChangeCount,
    isHot: product.isHot,
    isNewRelease: product.isNewRelease
  });
  const changedAt = statusChanged ? now : product.lastStatusChangedAt;

  const updated = await prisma.product.update({
    where: {
      id: product.id
    },
    data: {
      name: parsed.name ?? product.name,
      sku: parsed.sku ?? product.sku,
      price: nextPrice,
      imageUrl: parsed.imageUrl ?? product.imageUrl,
      status: nextStatus,
      availabilityState: parsed.availability,
      accessibilityState: parsed.access.status,
      demandScore: score.score,
      statusChangeCount: nextStatusChangeCount,
      lastCheckedAt: now,
      lastStatusChangedAt: changedAt,
      observedAt: now,
      firstObservedReachableAt: product.firstObservedReachableAt ?? now
    }
  });

  await prisma.demandScoreHistory.create({
    data: {
      productId: product.id,
      score: score.score,
      reasons: score.reasons
    }
  });

  if (statusChanged) {
    await prisma.productEvent.create({
      data: {
        productId: product.id,
        type: "STATUS_CHANGED",
        previousStatus: product.status,
        nextStatus,
        payload: {
          access: parsed.access,
          evidence: parsed.evidence
        }
      }
    });
  }

  const sentAlerts: Array<{ kind: AlertKind; sent: boolean; reason: string }> = [];

  for (const event of stockEvents) {
    await prisma.stockEvent
      .create({
        data: {
          productId: product.id,
          type: event.type,
          previousAvailability: event.previousAvailability,
          nextAvailability: event.nextAvailability,
          previousPrice: event.previousPrice,
          nextPrice: event.nextPrice,
          accessibilityState: parsed.access.status,
          dedupeKey: event.dedupeKey,
          payload: {
            access: parsed.access,
            evidence: parsed.evidence
          }
        }
      })
      .catch((error) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          return null;
        }

        throw error;
      });

    const result = await dispatchStockAlert(updated, event);
    sentAlerts.push({
      kind: alertKindForStockEvent(event.type),
      sent: result.sent,
      reason: result.reason
    });
  }

  const crossedDemandThreshold =
    product.demandScore < config.highDemandThreshold &&
    updated.demandScore >= config.highDemandThreshold &&
    !product.lastHighDemandAlertAt;

  if (crossedDemandThreshold) {
    await prisma.productEvent.create({
      data: {
        productId: product.id,
        type: "DEMAND_THRESHOLD_CROSSED",
        payload: {
          score: updated.demandScore,
          threshold: config.highDemandThreshold,
          reasons: score.reasons,
          access: parsed.access
        }
      }
    });

    const result = await dispatchProductAlert(
      AlertKind.HIGH_DEMAND,
      updated,
      highDemandAlertKey(product.id, config.highDemandThreshold)
    );
    sentAlerts.push({
      kind: AlertKind.HIGH_DEMAND,
      sent: result.sent,
      reason: result.reason
    });

    if (result.sent || result.reason === "duplicate") {
      await prisma.product.update({
        where: {
          id: product.id
        },
        data: {
          lastHighDemandAlertAt: now
        }
      });
    }
  }

  if (options.manual) {
    await recordManualCheck(product.id, parsed);
  }

  return {
    product: updated,
    skipped: false,
    reason: "checked",
    access: parsed.access,
    evidence: parsed.evidence,
    alerts: sentAlerts
  } as const;
}
