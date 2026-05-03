-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('IN_STOCK', 'OUT_OF_STOCK', 'PREORDER', 'QUEUE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "AccessibilityState" AS ENUM ('reachable_product', 'blocked_or_challenged', 'unknown_requires_browser', 'network_failure');

-- CreateEnum
CREATE TYPE "AvailabilityState" AS ENUM ('in_stock', 'out_of_stock', 'unavailable', 'unknown');

-- CreateEnum
CREATE TYPE "ProductEventType" AS ENUM ('STATUS_CHANGED', 'DEMAND_THRESHOLD_CROSSED', 'MANUAL_CHECK');

-- CreateEnum
CREATE TYPE "StockEventType" AS ENUM ('NEW_PRODUCT', 'RESTOCKED', 'WENT_OUT_OF_STOCK', 'PRICE_CHANGED', 'UNKNOWN_STATE');

-- CreateEnum
CREATE TYPE "AlertKind" AS ENUM ('BACK_IN_STOCK', 'PREORDER_LIVE', 'QUEUE_DETECTED', 'SECURITY_DETECTED', 'HIGH_DEMAND', 'STOCK_NEW_PRODUCT', 'STOCK_RESTOCKED', 'STOCK_WENT_OUT_OF_STOCK', 'STOCK_PRICE_CHANGED', 'STOCK_UNKNOWN_STATE', 'TEST');

-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "retailer" TEXT,
    "sku" TEXT,
    "price" DECIMAL(10,2),
    "imageUrl" TEXT,
    "status" "ProductStatus" NOT NULL DEFAULT 'UNKNOWN',
    "availabilityState" "AvailabilityState" NOT NULL DEFAULT 'unknown',
    "accessibilityState" "AccessibilityState" NOT NULL DEFAULT 'unknown_requires_browser',
    "demandScore" INTEGER NOT NULL DEFAULT 0,
    "watchCount" INTEGER NOT NULL DEFAULT 0,
    "statusChangeCount" INTEGER NOT NULL DEFAULT 0,
    "alertsEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isHot" BOOLEAN NOT NULL DEFAULT false,
    "isNewRelease" BOOLEAN NOT NULL DEFAULT false,
    "monitorIntervalMinutes" INTEGER NOT NULL DEFAULT 30,
    "lastCheckedAt" TIMESTAMP(3),
    "lastStatusChangedAt" TIMESTAMP(3),
    "lastHighDemandAlertAt" TIMESTAMP(3),
    "observedAt" TIMESTAMP(3),
    "firstObservedReachableAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DemandScoreHistory" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "reasons" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DemandScoreHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductEvent" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "type" "ProductEventType" NOT NULL,
    "previousStatus" "ProductStatus",
    "nextStatus" "ProductStatus",
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockEvent" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "type" "StockEventType" NOT NULL,
    "previousAvailability" "AvailabilityState",
    "nextAvailability" "AvailabilityState",
    "previousPrice" DECIMAL(10,2),
    "nextPrice" DECIMAL(10,2),
    "accessibilityState" "AccessibilityState" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertDelivery" (
    "id" TEXT NOT NULL,
    "productId" TEXT,
    "kind" "AlertKind" NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "payload" JSONB,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Product_url_key" ON "Product"("url");

-- CreateIndex
CREATE INDEX "Product_source_idx" ON "Product"("source");

-- CreateIndex
CREATE INDEX "Product_status_idx" ON "Product"("status");

-- CreateIndex
CREATE INDEX "Product_availabilityState_idx" ON "Product"("availabilityState");

-- CreateIndex
CREATE INDEX "Product_accessibilityState_idx" ON "Product"("accessibilityState");

-- CreateIndex
CREATE INDEX "Product_lastCheckedAt_idx" ON "Product"("lastCheckedAt");

-- CreateIndex
CREATE INDEX "DemandScoreHistory_productId_createdAt_idx" ON "DemandScoreHistory"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductEvent_productId_createdAt_idx" ON "ProductEvent"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductEvent_type_createdAt_idx" ON "ProductEvent"("type", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockEvent_dedupeKey_key" ON "StockEvent"("dedupeKey");

-- CreateIndex
CREATE INDEX "StockEvent_productId_createdAt_idx" ON "StockEvent"("productId", "createdAt");

-- CreateIndex
CREATE INDEX "StockEvent_type_createdAt_idx" ON "StockEvent"("type", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AlertDelivery_dedupeKey_key" ON "AlertDelivery"("dedupeKey");

-- CreateIndex
CREATE INDEX "AlertDelivery_productId_sentAt_idx" ON "AlertDelivery"("productId", "sentAt");

-- CreateIndex
CREATE INDEX "AlertDelivery_kind_sentAt_idx" ON "AlertDelivery"("kind", "sentAt");

-- AddForeignKey
ALTER TABLE "DemandScoreHistory" ADD CONSTRAINT "DemandScoreHistory_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductEvent" ADD CONSTRAINT "ProductEvent_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockEvent" ADD CONSTRAINT "StockEvent_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertDelivery" ADD CONSTRAINT "AlertDelivery_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
