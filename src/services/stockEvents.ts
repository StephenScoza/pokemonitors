import { AccessibilityState, AvailabilityState, StockEventType } from "@prisma/client";

export type PreviousProductState = {
  productId: string;
  firstObservedReachableAt: Date | null;
  availabilityState: AvailabilityState;
  price: string | null;
};

export type ProductObservation = {
  accessibilityState: AccessibilityState;
  availabilityState: AvailabilityState;
  price: string | null;
  sku?: string | null;
  name: string;
};

export type StockTransitionEvent = {
  type: StockEventType;
  previousAvailability?: AvailabilityState;
  nextAvailability?: AvailabilityState;
  previousPrice?: string | null;
  nextPrice?: string | null;
  dedupeKey: string;
};

function stockEventKey(
  productId: string,
  type: StockEventType,
  parts: Array<string | null | undefined>
) {
  const suffix = parts.map((part) => part ?? "none").join(":");
  return `stock:${productId}:${type}:${suffix}`;
}

function isOutLike(state: AvailabilityState) {
  return state === AvailabilityState.out_of_stock || state === AvailabilityState.unavailable;
}

export function detectStockEvents(
  previous: PreviousProductState,
  current: ProductObservation
): StockTransitionEvent[] {
  if (current.accessibilityState !== AccessibilityState.reachable_product) {
    return [];
  }

  const events: StockTransitionEvent[] = [];

  if (!previous.firstObservedReachableAt) {
    events.push({
      type: StockEventType.NEW_PRODUCT,
      nextAvailability: current.availabilityState,
      nextPrice: current.price,
      dedupeKey: stockEventKey(previous.productId, StockEventType.NEW_PRODUCT, [current.sku, current.name])
    });
  }

  if (isOutLike(previous.availabilityState) && current.availabilityState === AvailabilityState.in_stock) {
    events.push({
      type: StockEventType.RESTOCKED,
      previousAvailability: previous.availabilityState,
      nextAvailability: current.availabilityState,
      previousPrice: previous.price,
      nextPrice: current.price,
      dedupeKey: stockEventKey(previous.productId, StockEventType.RESTOCKED, [
        previous.availabilityState,
        current.availabilityState,
        current.price
      ])
    });
  }

  if (previous.availabilityState === AvailabilityState.in_stock && isOutLike(current.availabilityState)) {
    events.push({
      type: StockEventType.WENT_OUT_OF_STOCK,
      previousAvailability: previous.availabilityState,
      nextAvailability: current.availabilityState,
      previousPrice: previous.price,
      nextPrice: current.price,
      dedupeKey: stockEventKey(previous.productId, StockEventType.WENT_OUT_OF_STOCK, [
        previous.availabilityState,
        current.availabilityState
      ])
    });
  }

  if (
    previous.availabilityState !== AvailabilityState.unknown &&
    current.availabilityState === AvailabilityState.unknown
  ) {
    events.push({
      type: StockEventType.UNKNOWN_STATE,
      previousAvailability: previous.availabilityState,
      nextAvailability: current.availabilityState,
      previousPrice: previous.price,
      nextPrice: current.price,
      dedupeKey: stockEventKey(previous.productId, StockEventType.UNKNOWN_STATE, [
        previous.availabilityState,
        current.availabilityState
      ])
    });
  }

  if (previous.price && current.price && previous.price !== current.price) {
    events.push({
      type: StockEventType.PRICE_CHANGED,
      previousAvailability: previous.availabilityState,
      nextAvailability: current.availabilityState,
      previousPrice: previous.price,
      nextPrice: current.price,
      dedupeKey: stockEventKey(previous.productId, StockEventType.PRICE_CHANGED, [previous.price, current.price])
    });
  }

  return events;
}
