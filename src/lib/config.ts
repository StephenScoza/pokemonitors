const numberFromEnv = (name: string, fallback: number) => {
  const raw = process.env[name];
  if (!raw) return fallback;

  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const config = {
  databaseUrl: process.env.DATABASE_URL,
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL,
  discordWebhookAvatarUrl: process.env.DISCORD_WEBHOOK_AVATAR_URL,
  stockAlertWebhookUrl: process.env.STOCK_ALERT_WEBHOOK_URL ?? process.env.DISCORD_WEBHOOK_URL,
  stockAlertAppName: process.env.STOCK_ALERT_APP_NAME ?? "Pokemonitors",
  stockAlertDedupeTtlMs: numberFromEnv("STOCK_ALERT_DEDUP_TTL_MS", 24 * 60 * 60 * 1000),
  defaultMonitorIntervalMinutes: numberFromEnv("DEFAULT_MONITOR_INTERVAL_MINUTES", 30),
  minMonitorIntervalMinutes: numberFromEnv("MIN_MONITOR_INTERVAL_MINUTES", 15),
  monitorScanIntervalMinutes: numberFromEnv("MONITOR_SCAN_INTERVAL_MINUTES", 5),
  monitorJitterSeconds: numberFromEnv("MONITOR_JITTER_SECONDS", 90),
  monitorFetchTimeoutMs: numberFromEnv("MONITOR_FETCH_TIMEOUT_MS", 15_000),
  monitorConcurrency: numberFromEnv("MONITOR_CONCURRENCY", 2),
  highWatchCount: numberFromEnv("HIGH_WATCH_COUNT", 25),
  highDemandThreshold: numberFromEnv("HIGH_DEMAND_THRESHOLD", 70),
  discordAlertRateLimitMs: numberFromEnv("DISCORD_ALERT_RATE_LIMIT_MS", 2_000),
  discordAlertMaxRetries: numberFromEnv("DISCORD_ALERT_MAX_RETRIES", 3)
};

export function normalizeMonitorInterval(minutes: number) {
  return Math.max(minutes, config.minMonitorIntervalMinutes);
}
