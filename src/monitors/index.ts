import { pokemonCenterAdapter } from "@/monitors/pokemonCenter";
import type { ProductMonitorAdapter } from "@/monitors/types";

const adapters: ProductMonitorAdapter[] = [pokemonCenterAdapter];

export function getMonitorAdapter(source: string, url: string) {
  const normalizedSource = source.trim().toLowerCase();
  const bySource = adapters.find((adapter) => adapter.source === normalizedSource);
  if (bySource?.canMonitor(url)) return bySource;

  return adapters.find((adapter) => adapter.canMonitor(url)) ?? null;
}

export function listMonitorSources() {
  return adapters.map((adapter) => adapter.source);
}
