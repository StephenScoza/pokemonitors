# Pokemonitors

Pokemonitors is an MVP for monitoring public Pokemon card product availability signals, scoring demand, and sending Discord restock alerts.

## Safety Scope

This app only reads public product pages at conservative intervals. It does not implement checkout automation, queue bypassing, captcha bypassing, purchase-limit evasion, account automation, or anti-bot circumvention. Queue and waiting-room pages are treated as a product status and can trigger a notification, but the monitor never attempts to pass through them.

## Stack

- Next.js app router with TypeScript
- Postgres with Prisma
- Redis and BullMQ for background checks
- Discord webhook notifications
- Source adapters behind a `ProductMonitorAdapter` interface

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy the environment template and edit values:

   ```bash
   cp .env.example .env
   ```

3. Start Postgres and Redis, then run migrations and seed products:

   ```bash
   npm run db:migrate
   ```

4. Start the web app:

   ```bash
   npm run dev
   ```

5. In a second terminal, start the worker:

   ```bash
   npm run worker
   ```

The dashboard runs at [http://127.0.0.1:3100](http://127.0.0.1:3100).

## Environment

Required:

- `DATABASE_URL`: Postgres connection string.
- `REDIS_URL`: Redis connection string for BullMQ.

Optional:

- `DISCORD_WEBHOOK_URL`: Discord webhook for embeds and `/api/test-discord-alert`.
- `DISCORD_WEBHOOK_AVATAR_URL`: Optional public logo URL for Discord webhook avatar, embed author, and test-alert thumbnail. Discord cannot fetch `localhost` URLs, so use a deployed/static public URL.
- `DEFAULT_MONITOR_INTERVAL_MINUTES`: Default product polling interval. Defaults to `30`.
- `MIN_MONITOR_INTERVAL_MINUTES`: Floor enforced by the app. Defaults to `15`.
- `MONITOR_SCAN_INTERVAL_MINUTES`: BullMQ scan cadence. Defaults to `5`.
- `MONITOR_JITTER_SECONDS`: Random per-product delay before scheduled checks. Defaults to `90`.
- `MONITOR_FETCH_TIMEOUT_MS`: Product page fetch timeout. Defaults to `15000`.
- `HIGH_WATCH_COUNT`: Watch-count scoring threshold. Defaults to `25`.
- `HIGH_DEMAND_THRESHOLD`: Demand alert threshold. Defaults to `70`.
- `DISCORD_ALERT_RATE_LIMIT_MS`: Base Discord retry delay. Defaults to `2000`.
- `DISCORD_ALERT_MAX_RETRIES`: Discord retry cap. Defaults to `3`.

## Scripts

```bash
npm run dev          # Next.js app
npm run worker       # BullMQ monitor worker
npm run db:migrate   # Prisma migrate dev + seed
npm run db:seed      # Seed only
npm run lint         # ESLint
npm run typecheck    # TypeScript
npm run test         # Vitest
```

## API

- `GET /api/products`
- `POST /api/products`
- `PATCH /api/products/:id`
- `DELETE /api/products/:id`
- `POST /api/products/:id/check-now`
- `POST /api/test-discord-alert`

## Monitors

Product sources are implemented behind `ProductMonitorAdapter` in [src/monitors/types.ts](src/monitors/types.ts). The MVP includes a Pokemon Center adapter in [src/monitors/pokemonCenter.ts](src/monitors/pokemonCenter.ts) that classifies public HTTP responses by accessibility and product identity.

When adding a new source, keep the adapter limited to public availability signals. Do not add checkout endpoints, queue workarounds, captcha handling, purchase-limit advice, credentialed requests, or anti-bot circumvention.

### Accessibility Detector Contract

Pokemon Center monitoring is intentionally conservative and HTTP-only. It classifies the initial public response as:

- `reachable_product`: real product identity is present in the returned HTML or JSON-LD.
- `blocked_or_challenged`: public markers indicate a queue, waiting room, CAPTCHA, access denial, rate limit, or block/challenge page.
- `unknown_requires_browser`: the response lacks both challenge markers and real product identity, such as a generic JavaScript app shell.
- `network_failure`: no HTTP response was received.

The detector does not use browser automation, solve CAPTCHA, bypass queues, refresh through challenges, or infer “not blocked” from HTTP-only evidence unless real product identity is present.

## Alerts and Dedupe

Status-change and high-demand notifications use durable `AlertDelivery` records with unique dedupe keys. A status transition can create one Discord alert for that transition; repeated checks with the same status do not resend it.

Discord sends use retry/backoff for rate limits and transient server failures. If `DISCORD_WEBHOOK_URL` is not configured, monitor checks still update product state but skip Discord delivery.

## Branding

Dashboard and favicon assets live in [public/logo-mark.svg](public/logo-mark.svg) and [public/logo.svg](public/logo.svg). To brand Discord messages, host the square mark somewhere public after deployment and set `DISCORD_WEBHOOK_AVATAR_URL` to that image URL.
