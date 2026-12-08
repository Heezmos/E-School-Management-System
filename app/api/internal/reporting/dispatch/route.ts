import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameSecret(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function POST(request: Request) {
  const expected = process.env.DVL_REPORTING_CRON_SECRET;
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\\s+/i, "") ?? "";
  if (!expected || !supplied || !sameSecret(expected, supplied)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const endpoint = process.env.DVL_MANAGEMENT_HUB_EVENTS_URL;
  const token = process.env.DVL_INGEST_TOKEN_E_SCHOOL;
  if (!endpoint || !token) {
    return NextResponse.json({ error: "Reporting endpoint is not configured." }, { status: 503 });
  }

  const admin = createAdminClient() as any;
  const { data: events, error: readError } = await admin
    .from("dvl_reporting_outbox")
    .select("id,event_id,event_type,schema_version,occurred_at,payload,attempts")
    .in("delivery_status", ["pending", "failed"])
    .lte("next_attempt_at", new Date().toISOString())
    .order("created_at", { ascending: true })
    .limit(20);

  if (readError) {
    console.error("E-School reporting outbox could not be read", readError);
    return NextResponse.json({ error: "Reporting queue unavailable." }, { status: 500 });
  }

  let delivered = 0;
  let failed = 0;
  for (const event of events ?? []) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sourceKey: "e-school",
          eventId: event.event_id,
          eventType: event.event_type,
          schemaVersion: event.schema_version,
          occurredAt: event.occurred_at,
          payload: event.payload,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });

      if (response.ok) {
        const { error } = await admin.from("dvl_reporting_outbox").update({
          delivery_status: "delivered",
          delivered_at: new Date().toISOString(),
          attempts: event.attempts + 1,
          last_error: null,
        }).eq("id", event.id);
        if (error) throw error;
        delivered++;
      } else {
        const message = `Management Hub returned HTTP ${response.status}`;
        const attempts = event.attempts + 1;
        const delayMinutes = Math.min(60, Math.pow(2, Math.min(attempts, 6)));
        await admin.from("dvl_reporting_outbox").update({
          delivery_status: "failed",
          attempts,
          last_error: message,
          next_attempt_at: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
        }).eq("id", event.id);
        failed++;
      }
    } catch (error) {
      const attempts = event.attempts + 1;
      const delayMinutes = Math.min(60, Math.pow(2, Math.min(attempts, 6)));
      await admin.from("dvl_reporting_outbox").update({
        delivery_status: "failed",
        attempts,
        last_error: error instanceof Error ? error.message.slice(0, 500) : "Delivery failed",
        next_attempt_at: new Date(Date.now() + delayMinutes * 60_000).toISOString(),
      }).eq("id", event.id);
      failed++;
    }
  }

  return NextResponse.json({ ok: true, scanned: events?.length ?? 0, delivered, failed });
}
