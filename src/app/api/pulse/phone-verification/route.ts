import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

function response(status: number) {
  return NextResponse.json({ ok: status === 200 }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const testAccount = process.env.HBG_PHONE_PILOT_ACCOUNT;
  const testPhone = process.env.HBG_PHONE_PILOT_NUMBER;
  const verifyService = process.env.HBG_TWILIO_VERIFY_SERVICE_SID;
  const verifyAccount = process.env.HBG_TWILIO_ACCOUNT_SID;
  const verifyToken = process.env.HBG_TWILIO_AUTH_TOKEN;
  const production = process.env.HBG_WA_PRODUCTION_PILOT === "true";
  const loopback = /^http:\/\/127\.0\.0\.1(?::[0-9]+)?$/.test(url ?? "");
  if ((!production && (process.env.VERCEL_ENV === "production" || !loopback)) ||
      process.env.HBG_PHONE_PILOT_ENABLED !== "true" ||
      !url || url !== process.env.HBG_PHONE_PILOT_SUPABASE_URL || !anonKey || !serviceKey ||
      !testAccount || !testPhone || !verifyService || !/^VA[a-f0-9]{32}$/i.test(verifyService) ||
      !verifyAccount || !verifyToken) return response(503);

  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return response(401);

  try {
    const auth = { autoRefreshToken: false, persistSession: false };
    const client = createClient(url, anonKey, { auth });
    const identity = await client.auth.getUser(token);
    if (identity.error || identity.data.user?.id !== testAccount || identity.data.user.is_anonymous) {
      return response(403);
    }

    const payload: unknown = await request.json().catch(() => null);
    if (!payload || typeof payload !== "object") return response(400);
    const body = payload as { action?: unknown; phone?: unknown; code?: unknown };
    const db = createClient(url, serviceKey, { auth });

    if (production) {
      const access = await db.rpc("wa_pilot_allows", { p_person: testAccount, p_phone: testPhone });
      if (access.error || access.data !== true) return response(403);
    }

    async function verifyRequest(resource: string, params: Record<string, string>) {
      const result = await fetch(`https://verify.twilio.com/v2/Services/${verifyService}/${resource}`, {
        method: "POST",
        headers: {
          Authorization: "Basic " + Buffer.from(verifyAccount + ":" + verifyToken).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams(params),
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      });
      if (!result.ok) return null;
      return await result.json() as { to?: string; sid?: string; status?: string };
    }

    if (body.action === "start") {
      if (typeof body.phone !== "string" || !/^\+[1-9]\d{7,14}$/.test(body.phone) ||
          body.phone !== testPhone) return response(400);
      const reserved = await db.rpc(production ? "wa_reserve_pilot_sms" : "wa_start_phone", { p_person: testAccount, p_phone: body.phone });
      if (reserved.error) return response(503);
      if (typeof reserved.data !== "string") return response(429);

      const provider = await verifyRequest("Verifications", { To: body.phone, Channel: "sms" });
      if (provider?.status !== "pending" || provider.to !== body.phone ||
          !/^VE[a-f0-9]{32}$/i.test(provider.sid ?? "")) return response(502);
      const bound = await db.rpc("wa_bind_phone", {
        p_person: testAccount, p_started: reserved.data, p_sid: provider.sid,
      });
      return response(!bound.error && bound.data === true ? 200 : 503);
    }

    if (body.action !== "check" || typeof body.code !== "string" || !/^\d{6}$/.test(body.code)) {
      return response(400);
    }
    const attempt = await db.rpc("wa_check_phone", { p_person: testAccount }).maybeSingle();
    if (attempt.error) return response(503);
    const challenge = attempt.data as { phone: string; started_at: string; provider_sid: string } | null;
    if (!challenge || challenge.phone !== testPhone) return response(400);
    const provider = await verifyRequest("VerificationCheck", {
      VerificationSid: challenge.provider_sid, Code: body.code,
    });
    if (provider?.status !== "approved" || provider.to !== challenge.phone ||
        provider.sid !== challenge.provider_sid) return response(400);
    const finished = await db.rpc("wa_finish_phone", {
      p_person: testAccount, p_started: challenge.started_at, p_sid: challenge.provider_sid,
    });
    return response(!finished.error && finished.data === true ? 200 : 503);
  } catch {
    return response(502);
  }
}
