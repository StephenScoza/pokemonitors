import { NextResponse } from "next/server";
import { AlertKind } from "@prisma/client";

import { config } from "@/lib/config";
import { prisma } from "@/lib/db";
import { PrismaAlertDedupeStore, sendAlertOnce } from "@/services/alertDedupe";
import { DiscordWebhookNotifier, buildTestAlert } from "@/services/discord";

function isAlertKind(value: unknown): value is AlertKind {
  return typeof value === "string" && Object.values(AlertKind).includes(value as AlertKind);
}

export async function POST(request: Request) {
  if (!config.discordWebhookUrl) {
    return NextResponse.json(
      {
        ok: false,
        error: "DISCORD_WEBHOOK_URL is not configured."
      },
      {
        status: 400
      }
    );
  }

  const body = (await request.json().catch(() => ({}))) as { kind?: unknown };
  const kind = isAlertKind(body.kind) ? body.kind : AlertKind.QUEUE_DETECTED;
  const result = await sendAlertOnce(new PrismaAlertDedupeStore(prisma), new DiscordWebhookNotifier(), buildTestAlert(kind));

  return NextResponse.json({
    ok: result.sent,
    result
  });
}
