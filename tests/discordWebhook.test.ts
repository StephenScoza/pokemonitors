import { AlertKind, AvailabilityState, ProductStatus, StockEventType } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { buildDiscordWebhookBody, buildStockEventWebhookBody } from "@/services/discord";

describe("buildDiscordWebhookBody", () => {
  it("formats Pokemon Center queue alerts like a monitor webhook", () => {
    const body = buildDiscordWebhookBody({
      kind: AlertKind.QUEUE_DETECTED,
      dedupeKey: "test:queue",
      payload: {
        product: {
          name: "Pokemon Center Queue",
          url: "https://www.pokemoncenter.com/",
          source: "pokemon-center",
          price: null,
          imageUrl: null,
          status: ProductStatus.QUEUE,
          demandScore: 0,
          barrier: {
            type: "QUEUE",
            label: "Queue is up"
          }
        }
      }
    });

    expect(body.username).toBe("Pokemon Center US");
    expect(body.embeds[0].title).toBe("Pokemon Center Queue");
    expect(body.embeds[0].fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Price",
          value: "N/A",
          inline: true
        }),
        expect.objectContaining({
          name: "Type",
          value: "Queue is up",
          inline: true
        }),
        expect.objectContaining({
          name: "Links",
          value: expect.stringContaining("StockX")
        })
      ])
    );
  });

  it("formats Pokemon Center security alerts with a compliance note", () => {
    const body = buildDiscordWebhookBody({
      kind: AlertKind.SECURITY_DETECTED,
      dedupeKey: "test:security",
      payload: {
        product: {
          name: "Pokemon Center Security",
          url: "https://www.pokemoncenter.com/",
          source: "pokemon-center",
          price: null,
          imageUrl: null,
          status: ProductStatus.QUEUE,
          demandScore: 0,
          barrier: {
            type: "SECURITY",
            label: "Hcaptcha is up (Stage 2)",
            note: "Hcaptcha has been activated. A queue should go up in the next couple minutes."
          }
        }
      }
    });

    expect(body.embeds[0].title).toBe("Pokemon Center Security");
    expect(body.embeds[0].description).toContain("Hcaptcha has been activated");
    expect(body.embeds[0].fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Type",
          value: "Hcaptcha is up (Stage 2)"
        })
      ])
    );
  });

  it("formats stock-event embeds with retailer, event type, SKU, stock, and links", () => {
    const body = buildStockEventWebhookBody({
      kind: AlertKind.STOCK_RESTOCKED,
      dedupeKey: "stock:product-1:RESTOCKED",
      payload: {
        product: {
          name: "Pokemon TCG Test Box",
          url: "https://www.pokemoncenter.com/product/demo",
          source: "pokemon-center",
          retailer: "Pokemon Center US",
          sku: "10-123",
          price: "49.99",
          imageUrl: "https://cdn.example.com/card.png",
          status: ProductStatus.IN_STOCK,
          availabilityState: AvailabilityState.in_stock,
          demandScore: 80
        },
        event: {
          type: StockEventType.RESTOCKED,
          previousAvailability: AvailabilityState.out_of_stock,
          nextAvailability: AvailabilityState.in_stock,
          previousPrice: "49.99",
          nextPrice: "49.99"
        }
      }
    });

    expect(body.username).toBe("Pokemon Center US");
    expect(body.embeds[0].title).toBe("Pokemon TCG Test Box");
    expect(body.embeds[0].fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Retailer", value: "Pokemon Center US" }),
        expect.objectContaining({ name: "Type", value: "Restock" }),
        expect.objectContaining({ name: "SKU", value: "10-123" }),
        expect.objectContaining({ name: "Stock", value: ":green_circle:" }),
        expect.objectContaining({ name: "Links", value: expect.stringContaining("Product") })
      ])
    );
  });
});
