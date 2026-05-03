import { ProductStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { calculateDemandScore } from "@/services/demandScoring";

describe("calculateDemandScore", () => {
  it("adds documented demand factors", () => {
    const result = calculateDemandScore({
      status: ProductStatus.IN_STOCK,
      recentlyBackInStock: true,
      watchCount: 40,
      statusChangeCount: 4,
      isNewRelease: false,
      isHot: true
    });

    expect(result.score).toBe(85);
    expect(result.reasons).toEqual({
      recentlyBackInStock: 30,
      highWatchCount: 20,
      frequentStatusChanges: 20,
      manuallyMarkedHot: 15
    });
  });

  it("scores preorder or new release as one factor", () => {
    const result = calculateDemandScore({
      status: ProductStatus.PREORDER,
      recentlyBackInStock: false,
      watchCount: 0,
      statusChangeCount: 0,
      isNewRelease: true,
      isHot: false
    });

    expect(result.score).toBe(15);
    expect(result.reasons.preorderOrNewRelease).toBe(15);
  });
});
