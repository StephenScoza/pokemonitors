import { AvailabilityState, ProductStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";

import { PokemonCenterAdapter } from "@/monitors/pokemonCenter";

const adapter = new PokemonCenterAdapter();
const context = {
  productId: "product-1",
  source: "pokemon-center",
  url: "https://www.pokemoncenter.com/product/demo"
};

describe("PokemonCenterAdapter", () => {
  it("marks initial HTTP as reachable only when real product identity is present", () => {
    const html = `
      <html>
        <head>
          <meta property="og:title" content="Pokemon TCG Test Box" />
          <meta property="og:image" content="https://cdn.example.com/card.png" />
          <meta property="product:price:amount" content="49.99" />
          <script type="application/ld+json">
            {
              "@type": "Product",
              "offers": {
                "@type": "Offer",
                "price": "49.99",
                "availability": "https://schema.org/InStock"
              }
            }
          </script>
        </head>
        <body><button>Add to cart</button></body>
      </html>
    `;

    const result = adapter.parse(html, context);

    expect(result.status).toBe(ProductStatus.IN_STOCK);
    expect(result.availability).toBe(AvailabilityState.in_stock);
    expect(result.access).toMatchObject({
      status: "reachable_product",
      productIdentityFound: true
    });
    expect(result.name).toBe("Pokemon TCG Test Box");
    expect(result.price).toBe("49.99");
    expect(result.imageUrl).toBe("https://cdn.example.com/card.png");
  });

  it("treats waiting rooms as queue state only", () => {
    const html = `
      <html>
        <body>
          <div id="queue-it">You are now in the waiting room.</div>
          <button>Add to cart</button>
        </body>
      </html>
    `;

    const result = adapter.parse(html, context);

    expect(result.status).toBe(ProductStatus.UNKNOWN);
    expect(result.availability).toBe(AvailabilityState.unknown);
    expect(result.access.status).toBe("blocked_or_challenged");
    expect(result.barrier?.type).toBe("QUEUE");
    expect(result.evidence.join(" ")).toContain("Queue");
  });

  it("detects public hCaptcha/security markers without bypass behavior", () => {
    const html = `
      <html>
        <body>
          <div class="h-captcha" data-sitekey="public-marker"></div>
          <p>Security check required.</p>
        </body>
      </html>
    `;

    const result = adapter.parse(html, context);

    expect(result.status).toBe(ProductStatus.UNKNOWN);
    expect(result.availability).toBe(AvailabilityState.unknown);
    expect(result.access.status).toBe("blocked_or_challenged");
    expect(result.barrier).toEqual({
      type: "SECURITY",
      label: "Hcaptcha is up",
      note: "A public block or security challenge was detected. No bypass is attempted."
    });
  });

  it("does not mark not-blocked when the initial response is only an app shell", () => {
    const html = `
      <html>
        <head><title>Pokemon Center | Official Site</title></head>
        <body>
          <div id="__next"></div>
          <script src="/static/app.js"></script>
          <noscript>Please enable JavaScript to continue.</noscript>
        </body>
      </html>
    `;

    const result = adapter.parse(html, context);

    expect(result.status).toBe(ProductStatus.UNKNOWN);
    expect(result.access).toMatchObject({
      status: "unknown_requires_browser",
      productIdentityFound: false
    });
  });

  it("treats challenge HTTP status plus block copy as blocked or challenged", () => {
    const html = `
      <html>
        <body>
          <h1>Access Denied</h1>
          <p>You do not have permission to access this page.</p>
        </body>
      </html>
    `;

    const result = adapter.parse(html, {
      ...context,
      statusCode: 403
    });

    expect(result.status).toBe(ProductStatus.UNKNOWN);
    expect(result.availability).toBe(AvailabilityState.unknown);
    expect(result.access).toMatchObject({
      status: "blocked_or_challenged",
      httpStatus: 403,
      productIdentityFound: false
    });
  });
});
