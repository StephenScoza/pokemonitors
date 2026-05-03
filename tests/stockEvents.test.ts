import { AccessibilityState, AvailabilityState, StockEventType } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { detectStockEvents } from "@/services/stockEvents";

const previous = {
  productId: "product-1",
  firstObservedReachableAt: new Date("2026-05-01T00:00:00.000Z"),
  availabilityState: AvailabilityState.out_of_stock,
  price: "49.99"
};

describe("detectStockEvents", () => {
  it("emits NEW_PRODUCT on first reachable product identity", () => {
    const events = detectStockEvents(
      {
        ...previous,
        firstObservedReachableAt: null,
        availabilityState: AvailabilityState.unknown,
        price: null
      },
      {
        accessibilityState: AccessibilityState.reachable_product,
        availabilityState: AvailabilityState.in_stock,
        price: "49.99",
        sku: "10-123",
        name: "Pokemon TCG Test Box"
      }
    );

    expect(events.map((event) => event.type)).toEqual([StockEventType.NEW_PRODUCT]);
  });

  it("emits RESTOCKED from out-like states to in_stock", () => {
    const events = detectStockEvents(previous, {
      accessibilityState: AccessibilityState.reachable_product,
      availabilityState: AvailabilityState.in_stock,
      price: "49.99",
      sku: "10-123",
      name: "Pokemon TCG Test Box"
    });

    expect(events.map((event) => event.type)).toContain(StockEventType.RESTOCKED);
  });

  it("emits WENT_OUT_OF_STOCK from in_stock to out-like states", () => {
    const events = detectStockEvents(
      {
        ...previous,
        availabilityState: AvailabilityState.in_stock
      },
      {
        accessibilityState: AccessibilityState.reachable_product,
        availabilityState: AvailabilityState.out_of_stock,
        price: "49.99",
        sku: "10-123",
        name: "Pokemon TCG Test Box"
      }
    );

    expect(events.map((event) => event.type)).toContain(StockEventType.WENT_OUT_OF_STOCK);
  });

  it("emits PRICE_CHANGED when previous and current prices differ", () => {
    const events = detectStockEvents(previous, {
      accessibilityState: AccessibilityState.reachable_product,
      availabilityState: AvailabilityState.out_of_stock,
      price: "59.99",
      sku: "10-123",
      name: "Pokemon TCG Test Box"
    });

    expect(events.map((event) => event.type)).toContain(StockEventType.PRICE_CHANGED);
  });

  it("does not emit stock alerts for blocked or unknown accessibility states", () => {
    const blocked = detectStockEvents(previous, {
      accessibilityState: AccessibilityState.blocked_or_challenged,
      availabilityState: AvailabilityState.in_stock,
      price: "49.99",
      sku: "10-123",
      name: "Pokemon TCG Test Box"
    });
    const unknown = detectStockEvents(previous, {
      accessibilityState: AccessibilityState.unknown_requires_browser,
      availabilityState: AvailabilityState.in_stock,
      price: "49.99",
      sku: "10-123",
      name: "Pokemon TCG Test Box"
    });

    expect(blocked).toEqual([]);
    expect(unknown).toEqual([]);
  });
});
