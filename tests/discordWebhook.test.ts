import { AlertKind, ProductStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { buildDiscordWebhookBody } from "@/services/discord";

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
});
