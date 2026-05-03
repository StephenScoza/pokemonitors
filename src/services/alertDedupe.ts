import { Prisma, PrismaClient } from "@prisma/client";
import type { AlertKind } from "@prisma/client";

export type AlertPayload = {
  productId?: string;
  kind: AlertKind;
  dedupeKey: string;
  payload?: Prisma.InputJsonValue;
};

export interface AlertDedupeStore {
  reserve(alert: AlertPayload): Promise<boolean>;
  release(dedupeKey: string): Promise<void>;
}

export interface ProductAlertNotifier {
  send(alert: AlertPayload): Promise<void>;
}

export async function sendAlertOnce(
  store: AlertDedupeStore,
  notifier: ProductAlertNotifier,
  alert: AlertPayload
) {
  const reserved = await store.reserve(alert);
  if (!reserved) {
    return {
      sent: false,
      reason: "duplicate"
    } as const;
  }

  try {
    await notifier.send(alert);
    return {
      sent: true,
      reason: "sent"
    } as const;
  } catch (error) {
    await store.release(alert.dedupeKey);
    throw error;
  }
}

export class PrismaAlertDedupeStore implements AlertDedupeStore {
  constructor(
    private readonly db: PrismaClient,
    private readonly ttlMs?: number
  ) {}

  async reserve(alert: AlertPayload) {
    try {
      if (this.ttlMs && this.ttlMs > 0) {
        await this.db.alertDelivery.deleteMany({
          where: {
            dedupeKey: alert.dedupeKey,
            sentAt: {
              lt: new Date(Date.now() - this.ttlMs)
            }
          }
        });
      }

      await this.db.alertDelivery.create({
        data: {
          productId: alert.productId,
          kind: alert.kind,
          dedupeKey: alert.dedupeKey,
          payload: alert.payload ?? Prisma.JsonNull
        }
      });
      return true;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return false;
      }

      throw error;
    }
  }

  async release(dedupeKey: string) {
    await this.db.alertDelivery.deleteMany({
      where: {
        dedupeKey
      }
    });
  }
}

export class InMemoryAlertDedupeStore implements AlertDedupeStore {
  private readonly sentKeys = new Set<string>();

  async reserve(alert: AlertPayload) {
    if (this.sentKeys.has(alert.dedupeKey)) return false;
    this.sentKeys.add(alert.dedupeKey);
    return true;
  }

  async release(dedupeKey: string) {
    this.sentKeys.delete(dedupeKey);
  }
}
