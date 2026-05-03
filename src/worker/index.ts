import { Worker } from "bullmq";

import { config, normalizeMonitorInterval } from "@/lib/config";
import { prisma } from "@/lib/db";
import { checkProductById } from "@/services/productMonitor";
import { MONITOR_QUEUE_NAME, enqueueMonitorScan, enqueueProductCheck, getRedisConnection } from "@/worker/queues";

function jitterDelayMs() {
  return Math.floor(Math.random() * config.monitorJitterSeconds * 1000);
}

async function enqueueDueProducts() {
  const now = new Date();
  const products = await prisma.product.findMany({
    orderBy: {
      updatedAt: "asc"
    }
  });

  for (const product of products) {
    const intervalMinutes = normalizeMonitorInterval(product.monitorIntervalMinutes);
    const dueAt = product.lastCheckedAt ? product.lastCheckedAt.getTime() + intervalMinutes * 60_000 : 0;

    if (dueAt <= now.getTime()) {
      await enqueueProductCheck(product.id);
    }
  }

  return products.length;
}

async function main() {
  await enqueueMonitorScan();

  const worker = new Worker(
    MONITOR_QUEUE_NAME,
    async (job) => {
      if (job.name === "scan-products") {
        return enqueueDueProducts();
      }

      if (job.name === "check-product") {
        const { productId, manual } = job.data as { productId: string; manual?: boolean };

        if (!manual) {
          await new Promise((resolve) => setTimeout(resolve, jitterDelayMs()));
        }

        return checkProductById(productId, {
          manual
        });
      }

      throw new Error(`Unknown job ${job.name}`);
    },
    {
      connection: getRedisConnection(),
      concurrency: config.monitorConcurrency,
      limiter: {
        max: Math.max(1, config.monitorConcurrency),
        duration: 60_000
      }
    }
  );

  worker.on("completed", (job) => {
    console.log(`[worker] completed ${job.name} ${job.id}`);
  });

  worker.on("failed", (job, error) => {
    console.error(`[worker] failed ${job?.name ?? "unknown"} ${job?.id ?? ""}`, error);
  });

  console.log(`[worker] ${MONITOR_QUEUE_NAME} started`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
