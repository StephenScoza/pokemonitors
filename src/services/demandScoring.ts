import { ProductStatus } from "@prisma/client";

import { config } from "@/lib/config";

export type DemandScoreInput = {
  status: ProductStatus;
  recentlyBackInStock: boolean;
  watchCount: number;
  statusChangeCount: number;
  isNewRelease: boolean;
  isHot: boolean;
};

export type DemandScoreResult = {
  score: number;
  reasons: Record<string, number>;
};

export function calculateDemandScore(input: DemandScoreInput): DemandScoreResult {
  const reasons: Record<string, number> = {};

  if (input.recentlyBackInStock) {
    reasons.recentlyBackInStock = 30;
  }

  if (input.watchCount >= config.highWatchCount) {
    reasons.highWatchCount = 20;
  }

  if (input.statusChangeCount >= 3) {
    reasons.frequentStatusChanges = 20;
  }

  if (input.status === ProductStatus.PREORDER || input.isNewRelease) {
    reasons.preorderOrNewRelease = 15;
  }

  if (input.isHot) {
    reasons.manuallyMarkedHot = 15;
  }

  return {
    score: Math.min(100, Object.values(reasons).reduce((total, value) => total + value, 0)),
    reasons
  };
}
