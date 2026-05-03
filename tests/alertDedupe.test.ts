import { AlertKind } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { InMemoryAlertDedupeStore, sendAlertOnce } from "@/services/alertDedupe";

describe("sendAlertOnce", () => {
  it("sends only one alert for the same dedupe key", async () => {
    const store = new InMemoryAlertDedupeStore();
    const sent: string[] = [];
    const notifier = {
      async send(alert: { dedupeKey: string }) {
        sent.push(alert.dedupeKey);
      }
    };

    const alert = {
      productId: "product-1",
      kind: AlertKind.BACK_IN_STOCK,
      dedupeKey: "status:product-1:IN_STOCK:2026-05-03T00:00:00.000Z",
      payload: {
        product: {
          name: "Pokemon TCG Test Box"
        }
      }
    };

    const first = await sendAlertOnce(store, notifier, alert);
    const second = await sendAlertOnce(store, notifier, alert);

    expect(first.sent).toBe(true);
    expect(second.sent).toBe(false);
    expect(second.reason).toBe("duplicate");
    expect(sent).toEqual([alert.dedupeKey]);
  });
});
