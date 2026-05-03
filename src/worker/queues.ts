import { Queue } from "bullmq";
import IORedis from "ioredis";

import { config } from "@/lib/config";

export const MONITOR_QUEUE_NAME = "product-monitor";

let connection: IORedis | null = null;
let monitorQueue: Queue | null = null;

export function getRedisConnection() {
  if (!connection) {
    connection = new IORedis(config.redisUrl, {
      maxRetriesPerRequest: null
    });
  }

  return connection;
}

export function getMonitorQueue() {
  if (!monitorQueue) {
    monitorQueue = new Queue(MONITOR_QUEUE_NAME, {
      connection: getRedisConnection()
    });
  }

  return monitorQueue;
}

export async function enqueueProductCheck(productId: string, manual = false) {
  const queue = getMonitorQueue();

  await queue.add(
    "check-product",
    {
      productId,
      manual
    },
    {
      jobId: manual ? `manual:${productId}:${Date.now()}` : `check:${productId}`,
      removeOnComplete: 100,
      removeOnFail: 250,
      attempts: 3,
      backoff: {
        type: "exponential",
        delay: 30_000
      }
    }
  );
}

export async function enqueueMonitorScan() {
  const queue = getMonitorQueue();

  await queue.add(
    "scan-products",
    {},
    {
      jobId: "scan-products",
      repeat: {
        every: config.monitorScanIntervalMinutes * 60_000
      },
      removeOnComplete: true,
      removeOnFail: 100
    }
  );
}
