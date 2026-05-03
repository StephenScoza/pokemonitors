import { ProductStatus } from "@prisma/client";
import * as cheerio from "cheerio";

import type {
  MonitorAccessClassification,
  MonitorFetchContext,
  ParsedAvailability,
  ProductMonitorAdapter
} from "@/monitors/types";

const QUEUE_TERMS = [
  "queue-it",
  "queue it",
  "waiting room",
  "virtual queue",
  "line for this site"
];

const SECURITY_TERMS = [
  "hcaptcha",
  "h-captcha",
  "captcha",
  "security check",
  "security challenge",
  "bot detection",
  "are you human"
];

const BLOCK_TERMS = [
  "access denied",
  "request blocked",
  "temporarily blocked",
  "too many requests",
  "rate limit",
  "rate limited",
  "forbidden",
  "bot manager",
  "perimeterx",
  "datadome"
];

const CHALLENGE_STATUS_CODES = new Set([401, 403, 429]);

type JsonObject = Record<string, unknown>;
type ProductIdentityMetadata = {
  name?: string;
  sku?: string | null;
  price?: string | null;
  imageUrl?: string | null;
};

function textIncludesAny(text: string, terms: string[]) {
  return terms.some((term) => text.includes(term));
}

function asObject(value: unknown): JsonObject | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as JsonObject;
  }

  return null;
}

function flattenJsonLd(value: unknown): JsonObject[] {
  if (Array.isArray(value)) {
    return value.flatMap(flattenJsonLd);
  }

  const object = asObject(value);
  if (!object) return [];

  const graph = object["@graph"];
  if (Array.isArray(graph)) {
    return [object, ...graph.flatMap(flattenJsonLd)];
  }

  return [object];
}

function priceFromValue(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed.toFixed(2) : null;
}

function firstString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (Array.isArray(value)) {
    const found = value.find((item) => typeof item === "string" && item.trim());
    return typeof found === "string" ? found.trim() : null;
  }

  return null;
}

function hasProductType(value: unknown) {
  const type = Array.isArray(value) ? value : [value];
  return type.some((item) => String(item ?? "").toLowerCase() === "product");
}

function isGenericPokemonCenterTitle(value: string | null | undefined) {
  const normalized = value?.replace(/\s+/g, " ").trim().toLowerCase();
  if (!normalized) return true;

  return (
    normalized === "pokemon center" ||
    normalized === "pokemon center | official site" ||
    normalized.includes("official site") ||
    normalized.includes("please enable javascript") ||
    normalized.includes("access denied") ||
    normalized.includes("security check") ||
    normalized.includes("waiting room")
  );
}

function absoluteImageUrl(value: string | null | undefined, pageUrl: string) {
  if (!value) return undefined;

  try {
    return new URL(value, pageUrl).toString();
  } catch {
    return value;
  }
}

export class PokemonCenterAdapter implements ProductMonitorAdapter {
  source = "pokemon-center";

  canMonitor(url: string) {
    try {
      return new URL(url).hostname.endsWith("pokemoncenter.com");
    } catch {
      return false;
    }
  }

  headers(): HeadersInit {
    return {
      accept: "text/html,application/xhtml+xml",
      "user-agent": "pokemonitors-public-stock-monitor/0.1 (+no checkout automation; no queue bypass)"
    };
  }

  parse(html: string, context: MonitorFetchContext): ParsedAvailability {
    const $ = cheerio.load(html);
    const evidence: string[] = [];
    const pageText = $("body").text().replace(/\s+/g, " ").trim().toLowerCase();
    const rawHtml = html.toLowerCase();

    const metadata = this.parseMetadata($, context.url);

    // Compliance boundary: security challenges are observed and reported only.
    // The monitor never solves, clicks, retries through, or bypasses captcha,
    // queue, rate-limit, bot-detection, or access-control systems.
    if (
      textIncludesAny(pageText, SECURITY_TERMS) ||
      textIncludesAny(rawHtml, SECURITY_TERMS) ||
      textIncludesAny(pageText, BLOCK_TERMS) ||
      textIncludesAny(rawHtml, BLOCK_TERMS) ||
      (context.statusCode ? CHALLENGE_STATUS_CODES.has(context.statusCode) : false)
    ) {
      const label = rawHtml.includes("hcaptcha") || rawHtml.includes("h-captcha")
        ? "Hcaptcha is up"
        : "Blocked or challenged";

      evidence.push(`${label}.`);
      return {
        ...metadata,
        status: ProductStatus.QUEUE,
        access: this.access("blocked_or_challenged", label, context.statusCode, metadata.identityFound),
        barrier: {
          type: "SECURITY",
          label,
          note: "A public block or security challenge was detected. No bypass is attempted."
        },
        evidence
      };
    }

    // Compliance boundary: a queue is reported as a state. The adapter never tries
    // to solve, bypass, refresh through, or otherwise work around waiting rooms.
    if (textIncludesAny(pageText, QUEUE_TERMS) || rawHtml.includes("queue-it")) {
      evidence.push("Queue or waiting room text detected.");
      return {
        ...metadata,
        status: ProductStatus.QUEUE,
        access: this.access("blocked_or_challenged", "Queue or waiting room marker detected.", context.statusCode, metadata.identityFound),
        barrier: {
          type: "QUEUE",
          label: "Queue is up"
        },
        evidence
      };
    }

    if (metadata.identityFound) {
      evidence.push("Real product identity found in public HTML; product page is reachable.");
      evidence.push("Availability is not inferred from this HTTP-only challenge detector.");
      return {
        ...metadata,
        status: ProductStatus.UNKNOWN,
        access: this.access("reachable_product", "Real product identity found in public HTML.", context.statusCode, true),
        evidence
      };
    }

    evidence.push("No challenge marker found, but no real product identity was present.");
    evidence.push("Classified as unknown instead of not blocked because the page may be an app shell or require interaction.");
    return {
      ...metadata,
      status: ProductStatus.UNKNOWN,
      access: this.access(
        "unknown_requires_browser",
        "No public challenge marker and no product identity in HTTP response.",
        context.statusCode,
        false
      ),
      evidence
    };
  }

  private parseMetadata($: cheerio.CheerioAPI, pageUrl: string) {
    const jsonLdProduct = this.productFromJsonLd($);
    const name =
      jsonLdProduct.name ??
      $("meta[property='og:title']").attr("content")?.trim() ??
      $("h1").first().text().replace(/\s+/g, " ").trim() ??
      undefined;

    const imageUrl =
      jsonLdProduct.imageUrl ??
      $("meta[property='og:image']").attr("content")?.trim() ??
      $("img").first().attr("src")?.trim() ??
      undefined;

    const price =
      jsonLdProduct.price ??
      priceFromValue($("meta[property='product:price:amount']").attr("content")) ??
      priceFromValue($("[data-price]").first().attr("data-price"));

    const sku =
      jsonLdProduct.sku ??
      $("meta[property='product:retailer_item_id']").attr("content")?.trim() ??
      $("[data-sku]").first().attr("data-sku")?.trim() ??
      null;

    const identityFound =
      Boolean(jsonLdProduct.name) ||
      Boolean(sku && !isGenericPokemonCenterTitle(name)) ||
      Boolean(pageUrl.includes("/product/") && name && !isGenericPokemonCenterTitle(name));

    return {
      name: name || undefined,
      imageUrl: absoluteImageUrl(imageUrl, pageUrl),
      price,
      sku,
      identityFound
    };
  }

  private productFromJsonLd($: cheerio.CheerioAPI): ProductIdentityMetadata {
    let product: ProductIdentityMetadata | null = null;

    $("script[type='application/ld+json']").each((_, element) => {
      if (product) return;

      const raw = $(element).contents().text();
      if (!raw.trim()) return;

      try {
        const records = flattenJsonLd(JSON.parse(raw));
        for (const record of records) {
          if (hasProductType(record["@type"])) {
            const offers = asObject(record.offers);
            product = {
              name: firstString(record.name) ?? undefined,
              sku: firstString(record.sku),
              price: priceFromValue(offers?.price ?? record.price),
              imageUrl: firstString(record.image)
            };
            return;
          }
        }
      } catch {
        return;
      }
    });

    return product ?? {};
  }

  private access(
    status: MonitorAccessClassification["status"],
    reason: string,
    httpStatus?: number,
    productIdentityFound?: boolean
  ): MonitorAccessClassification {
    return {
      status,
      reason,
      httpStatus,
      productIdentityFound
    };
  }
}

export const pokemonCenterAdapter = new PokemonCenterAdapter();
