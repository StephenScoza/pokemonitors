import { AlertKind, ProductStatus } from "@prisma/client";
import type { Product } from "@prisma/client";

import { config, normalizeMonitorInterval } from "@/lib/config";
import { prisma } from "@/lib/db";
import { getMonitorAdapter } from "@/monitors";
import type { MonitorAccessClassification, ParsedAvailability, ProductMonitorAdapter } from "@/monitors/types";
import { PrismaAlertDedupeStore, sendAlertOnce } from "@/services/alertDedupe";
import { calculateDemandScore } from "@/services/demandScoring";
import { DiscordWebhookNotifier } from "@/services/discord";

type CheckProductOptions = {
  manual?: boolean;
};

type ProductAlertSnapshot = {
  name: string;
  url: string;
  source: string;
  sku?: string | null;
  price?: string | null;
  imageUrl?: string | null;
  status: ProductStatus;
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

function shouldSkipForInterval(product: Product, now: Date) {
  if (!product.lastCheckedAt) return false;

  const intervalMinutes = normalizeMonitorInterval(product.monitorIntervalMinutes);
  const nextCheckAt = product.lastCheckedAt.getTime() + intervalMinutes * 60_000;
  return now.getTime() < nextCheckAt;
}

function alertKindForStatus(status: ProductStatus, barrier?: ProductAlertSnapshot["barrier"]) {
  if (status === ProductStatus.IN_STOCK) return AlertKind.BACK_IN_STOCK;
  if (status === ProductStatus.PREORDER) return AlertKind.PREORDER_LIVE;
  if (barrier?.type === "SECURITY") return AlertKind.SECURITY_DETECTED;
  if (status === ProductStatus.QUEUE) return AlertKind.QUEUE_DETECTED;
  return null;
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
    demandScore: product.demandScore,
    barrier
  };
}

function statusAlertKey(productId: string, kind: AlertKind, status: ProductStatus, changedAt: Date) {
  return `status:${productId}:${kind}:${status}:${changedAt.toISOString()}`;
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
      access: networkFailureAccess(error),
      evidence: ["Network failure before an HTTP response was received."],
      name: undefined,
      sku: undefined,
      price: undefined,
      imageUrl: undefined
    };
  }

  const statusChanged = parsed.status !== product.status;
  const nextStatusChangeCount = product.statusChangeCount + (statusChanged ? 1 : 0);
  const score = calculateDemandScore({
    status: parsed.status,
    recentlyBackInStock: statusChanged && parsed.status === ProductStatus.IN_STOCK,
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
      price: parsed.price ?? product.price,
      imageUrl: parsed.imageUrl ?? product.imageUrl,
      status: parsed.status,
      demandScore: score.score,
      statusChangeCount: nextStatusChangeCount,
      lastCheckedAt: now,
      lastStatusChangedAt: changedAt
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
        nextStatus: parsed.status,
        payload: {
          access: parsed.access,
          evidence: parsed.evidence
        }
      }
    });
  }

  const sentAlerts: Array<{ kind: AlertKind; sent: boolean; reason: string }> = [];
  const statusAlertKind = statusChanged ? alertKindForStatus(parsed.status, parsed.barrier) : null;

  if (statusAlertKind && changedAt) {
    const result = await dispatchProductAlert(
      statusAlertKind,
      updated,
      statusAlertKey(product.id, statusAlertKind, parsed.status, changedAt),
      parsed.barrier
    );
    sentAlerts.push({
      kind: statusAlertKind,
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
    await prisma.productEvent.create({
      data: {
        productId: product.id,
        type: "MANUAL_CHECK",
        payload: {
          access: parsed.access,
          evidence: parsed.evidence
        }
      }
    });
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
