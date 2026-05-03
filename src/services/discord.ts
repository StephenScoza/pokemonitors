import { AlertKind, AvailabilityState, ProductStatus, StockEventType } from "@prisma/client";

import { config } from "@/lib/config";
import type { AlertPayload, ProductAlertNotifier } from "@/services/alertDedupe";

type DiscordEmbed = {
  author?: {
    name: string;
    icon_url?: string;
  };
  title: string;
  description?: string;
  url?: string;
  color: number;
  fields: Array<{
    name: string;
    value: string;
    inline?: boolean;
  }>;
  image?: {
    url: string;
  };
  thumbnail?: {
    url: string;
  };
  footer?: {
    text: string;
    icon_url?: string;
  };
  timestamp: string;
};

type ProductAlertSnapshot = {
  name: string;
  url: string;
  source?: string;
  retailer?: string | null;
  sku?: string | null;
  price?: string | null;
  imageUrl?: string | null;
  status: ProductStatus;
  availabilityState?: AvailabilityState;
  demandScore: number;
  barrier?: {
    type: "QUEUE" | "SECURITY";
    label: string;
    note?: string;
  };
};

const ALERT_TITLES: Record<AlertKind, string> = {
  BACK_IN_STOCK: "Back in stock",
  PREORDER_LIVE: "Preorder live",
  QUEUE_DETECTED: "Queue detected",
  SECURITY_DETECTED: "Security detected",
  HIGH_DEMAND: "High demand",
  STOCK_NEW_PRODUCT: "New Product",
  STOCK_RESTOCKED: "Restock",
  STOCK_WENT_OUT_OF_STOCK: "Out of Stock",
  STOCK_PRICE_CHANGED: "Price Change",
  STOCK_UNKNOWN_STATE: "Unknown",
  TEST: "Test alert"
};

const ALERT_COLORS: Record<AlertKind, number> = {
  BACK_IN_STOCK: 0x2f6bff,
  PREORDER_LIVE: 0x2f6bff,
  QUEUE_DETECTED: 0x2f6bff,
  SECURITY_DETECTED: 0x2f6bff,
  HIGH_DEMAND: 0x2f6bff,
  STOCK_NEW_PRODUCT: 0x2f6bff,
  STOCK_RESTOCKED: 0x2f6bff,
  STOCK_WENT_OUT_OF_STOCK: 0x2f6bff,
  STOCK_PRICE_CHANGED: 0x2f6bff,
  STOCK_UNKNOWN_STATE: 0x2f6bff,
  TEST: 0x6366f1
};

const STOCK_EVENT_ALERT_KIND: Record<StockEventType, AlertKind> = {
  NEW_PRODUCT: AlertKind.STOCK_NEW_PRODUCT,
  RESTOCKED: AlertKind.STOCK_RESTOCKED,
  WENT_OUT_OF_STOCK: AlertKind.STOCK_WENT_OUT_OF_STOCK,
  PRICE_CHANGED: AlertKind.STOCK_PRICE_CHANGED,
  UNKNOWN_STATE: AlertKind.STOCK_UNKNOWN_STATE
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function sourceName(source?: string) {
  if (source === "pokemon-center") return "Pokemon Center US";
  return "Pokemonitors";
}

function productFromPayload(alert: AlertPayload): ProductAlertSnapshot | null {
  const payload = alert.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;

  const product = (payload as Record<string, unknown>).product;
  if (!product || typeof product !== "object") return null;
  return product as ProductAlertSnapshot;
}

type StockEventAlertSnapshot = {
  type: StockEventType;
  previousAvailability?: AvailabilityState | null;
  nextAvailability?: AvailabilityState | null;
  previousPrice?: string | null;
  nextPrice?: string | null;
};

function stockEventFromPayload(alert: AlertPayload): StockEventAlertSnapshot | null {
  const payload = alert.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;

  const event = (payload as Record<string, unknown>).event;
  if (!event || typeof event !== "object") return null;
  return event as StockEventAlertSnapshot;
}

function priceValue(product: ProductAlertSnapshot) {
  return product.price ? `$${product.price}` : "N/A";
}

function stockValue(product: ProductAlertSnapshot) {
  if (product.status === ProductStatus.IN_STOCK || product.status === ProductStatus.PREORDER) {
    return ":green_circle:";
  }

  if (product.status === ProductStatus.OUT_OF_STOCK) {
    return ":red_circle:";
  }

  if (product.status === ProductStatus.QUEUE) {
    return ":yellow_circle:";
  }

  return "N/A";
}

function alertTypeValue(alert: AlertPayload, product: ProductAlertSnapshot) {
  if (product.barrier?.label) return product.barrier.label;
  if (alert.kind === AlertKind.BACK_IN_STOCK) return "Restock";
  if (alert.kind === AlertKind.PREORDER_LIVE) return "Preorder";
  if (alert.kind === AlertKind.QUEUE_DETECTED) return "Queue is up";
  if (alert.kind === AlertKind.SECURITY_DETECTED) return "Security challenge detected";
  if (alert.kind === AlertKind.HIGH_DEMAND) return "High Demand";
  return ALERT_TITLES[alert.kind];
}

function searchUrl(base: string, productName: string) {
  return `${base}${encodeURIComponent(productName)}`;
}

function linkField(product: ProductAlertSnapshot) {
  const stockXUrl = searchUrl("https://stockx.com/search?s=", product.name);
  const snkrDunkUrl = searchUrl("https://snkrdunk.com/en/search/result?keyword=", product.name);
  const ebayUrl = searchUrl("https://www.ebay.com/sch/i.html?_nkw=", product.name);

  return [
    `[Product](${product.url})`,
    `[StockX](${stockXUrl})`,
    "",
    `[SnkrDunk](${snkrDunkUrl}) | [Ebay](${ebayUrl}) | [Report Bugs](https://github.com/StephenScoza/pokemonitors/issues)`
  ].join("\n");
}

function stockEventLabel(type: StockEventType) {
  if (type === StockEventType.NEW_PRODUCT) return "New Product";
  if (type === StockEventType.RESTOCKED) return "Restock";
  if (type === StockEventType.WENT_OUT_OF_STOCK) return "Out of Stock";
  if (type === StockEventType.PRICE_CHANGED) return "Price Change";
  return "Unknown";
}

function stockIndicator(state?: AvailabilityState | null) {
  if (state === AvailabilityState.in_stock) return ":green_circle:";
  if (state === AvailabilityState.out_of_stock) return ":red_circle:";
  return ":white_circle:";
}

function footerText() {
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  }).format(new Date());

  const date = new Intl.DateTimeFormat("en-US", {
    month: "numeric",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date());

  return `Pokemonitors v0.1.0 | public monitor [${time}] - ${date}`;
}

export function buildDiscordEmbed(alert: AlertPayload): DiscordEmbed {
  const product = productFromPayload(alert);
  const title = ALERT_TITLES[alert.kind];

  if (!product) {
    return {
      author: buildBrandAuthor(),
      title,
      description: "Pokemonitors Discord webhook test.",
      color: ALERT_COLORS[alert.kind],
      fields: [
        {
          name: "Type",
          value: "Webhook Test",
          inline: true
        },
        {
          name: "Scope",
          value: "Public availability alerts",
          inline: true
        }
      ],
      thumbnail: buildBrandThumbnail(),
      footer: buildBrandFooter(),
      timestamp: new Date().toISOString()
    };
  }

  const isBarrierAlert = alert.kind === AlertKind.QUEUE_DETECTED || alert.kind === AlertKind.SECURITY_DETECTED;
  const displayTitle = isBarrierAlert
    ? alert.kind === AlertKind.SECURITY_DETECTED
      ? "Pokemon Center Security"
      : "Pokemon Center Queue"
    : product.name;

  const embed: DiscordEmbed = {
    author: buildBrandAuthor(sourceName(product.source)),
    title: displayTitle,
    url: product.url,
    color: ALERT_COLORS[alert.kind],
    fields: [
      {
        name: "Price",
        value: priceValue(product),
        inline: true
      },
      {
        name: "Type",
        value: alertTypeValue(alert, product),
        inline: true
      },
      ...(product.sku
        ? [
            {
              name: "SKU",
              value: product.sku,
              inline: true
            },
            {
              name: "Stock",
              value: stockValue(product),
              inline: true
            }
          ]
        : []),
      {
        name: "Links",
        value: linkField(product),
        inline: false
      }
    ],
    footer: buildBrandFooter(),
    timestamp: new Date().toISOString()
  };

  if (product.barrier?.note) {
    embed.description = product.barrier.note;
  }

  if (product.imageUrl && !isBarrierAlert) {
    embed.thumbnail = {
      url: product.imageUrl
    };
  }

  return embed;
}

export function alertKindForStockEvent(type: StockEventType) {
  return STOCK_EVENT_ALERT_KIND[type];
}

export function buildStockEventWebhookBody(alert: AlertPayload) {
  const product = productFromPayload(alert);
  const event = stockEventFromPayload(alert);

  if (!product || !event) {
    return {
      username: config.stockAlertAppName,
      ...(config.discordWebhookAvatarUrl ? { avatar_url: config.discordWebhookAvatarUrl } : {}),
      embeds: [buildDiscordEmbed({ ...alert, kind: AlertKind.TEST, payload: undefined })]
    };
  }

  const retailer = product.retailer ?? sourceName(product.source);
  const eventLabel = stockEventLabel(event.type);
  const embed: DiscordEmbed = {
    author: buildBrandAuthor(retailer),
    title: product.name,
    url: product.url,
    color: ALERT_COLORS[alert.kind],
    fields: [
      {
        name: "Retailer",
        value: retailer,
        inline: true
      },
      {
        name: "Price",
        value: event.nextPrice ? `$${event.nextPrice}` : priceValue(product),
        inline: true
      },
      {
        name: "Type",
        value: eventLabel,
        inline: true
      },
      {
        name: "SKU",
        value: product.sku ?? "N/A",
        inline: true
      },
      {
        name: "Stock",
        value: stockIndicator(event.nextAvailability ?? product.availabilityState),
        inline: true
      },
      {
        name: "Links",
        value: linkField(product),
        inline: false
      }
    ],
    footer: buildBrandFooter(),
    timestamp: new Date().toISOString()
  };

  if (product.imageUrl) {
    embed.thumbnail = {
      url: product.imageUrl
    };
  }

  return {
    username: retailer,
    ...(config.discordWebhookAvatarUrl ? { avatar_url: config.discordWebhookAvatarUrl } : {}),
    embeds: [embed]
  };
}

function buildBrandAuthor(name = "Pokemonitors") {
  return {
    name,
    ...(config.discordWebhookAvatarUrl ? { icon_url: config.discordWebhookAvatarUrl } : {})
  };
}

function buildBrandFooter() {
  return {
    text: footerText(),
    ...(config.discordWebhookAvatarUrl ? { icon_url: config.discordWebhookAvatarUrl } : {})
  };
}

function buildBrandThumbnail() {
  return config.discordWebhookAvatarUrl
    ? {
        url: config.discordWebhookAvatarUrl
      }
    : undefined;
}

export function buildDiscordWebhookBody(alert: AlertPayload) {
  const product = productFromPayload(alert);
  const stockEvent = stockEventFromPayload(alert);

  if (stockEvent) {
    return buildStockEventWebhookBody(alert);
  }

  return {
    username: product ? sourceName(product.source) : "Pokemonitors",
    ...(config.discordWebhookAvatarUrl ? { avatar_url: config.discordWebhookAvatarUrl } : {}),
    embeds: [buildDiscordEmbed(alert)]
  };
}

async function postDiscordWebhook(webhookUrl: string, alert: AlertPayload) {
  const body = buildDiscordWebhookBody(alert);

  let attempt = 0;

  while (attempt <= config.discordAlertMaxRetries) {
    if (attempt > 0) {
      const backoff = config.discordAlertRateLimitMs * 2 ** (attempt - 1);
      const jitter = Math.floor(Math.random() * 250);
      await wait(backoff + jitter);
    }

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(body)
    });

    if (response.ok) return;

    if (response.status === 429) {
      const retry = (await response.json().catch(() => null)) as { retry_after?: number } | null;
      const retryAfterMs = retry?.retry_after ? Math.ceil(retry.retry_after * 1000) : config.discordAlertRateLimitMs;
      await wait(retryAfterMs);
      attempt += 1;
      continue;
    }

    if (response.status >= 500) {
      attempt += 1;
      continue;
    }

    const responseText = await response.text().catch(() => "");
    throw new Error(`Discord webhook failed with ${response.status}: ${responseText}`);
  }

  throw new Error("Discord webhook retry limit exceeded.");
}

export class DiscordWebhookNotifier implements ProductAlertNotifier {
  constructor(private readonly webhookUrl = config.discordWebhookUrl) {}

  async send(alert: AlertPayload) {
    if (!this.webhookUrl) {
      throw new Error("DISCORD_WEBHOOK_URL is not configured.");
    }

    await postDiscordWebhook(this.webhookUrl, alert);
  }
}

export class DiscordStockAlertNotifier implements ProductAlertNotifier {
  constructor(private readonly webhookUrl = config.stockAlertWebhookUrl) {}

  async send(alert: AlertPayload) {
    if (!this.webhookUrl) {
      throw new Error("STOCK_ALERT_WEBHOOK_URL is not configured.");
    }

    await postDiscordWebhook(this.webhookUrl, alert);
  }
}

export function buildTestAlert(kind: AlertKind = AlertKind.QUEUE_DETECTED): AlertPayload {
  const product =
    kind === AlertKind.SECURITY_DETECTED
      ? {
          name: "Pokemon Center Security",
          url: "https://www.pokemoncenter.com/",
          source: "pokemon-center",
          price: null,
          imageUrl: null,
          status: ProductStatus.QUEUE,
          demandScore: 0,
          barrier: {
            type: "SECURITY" as const,
            label: "Hcaptcha is up (Stage 2)",
            note: "Hcaptcha has been activated. A queue should go up in the next couple minutes."
          }
        }
      : kind === AlertKind.QUEUE_DETECTED
        ? {
            name: "Pokemon Center Queue",
            url: "https://www.pokemoncenter.com/",
            source: "pokemon-center",
            price: null,
            imageUrl: null,
            status: ProductStatus.QUEUE,
            demandScore: 0,
            barrier: {
              type: "QUEUE" as const,
              label: "Queue is up"
            }
          }
      : {
          name: "Mega Evolution-Ascended Heroes First Partners Deluxe Pin Collection",
          url: "https://www.pokemoncenter.com/",
          source: "pokemon-center",
          sku: "10-31031-108",
          price: null,
          imageUrl: config.discordWebhookAvatarUrl ?? null,
          status: kind === AlertKind.PREORDER_LIVE ? ProductStatus.PREORDER : ProductStatus.IN_STOCK,
          demandScore: 72
        };

  return {
    kind,
    dedupeKey: `test:${kind}:${Date.now()}`,
    payload: {
      product
    }
  };
}
