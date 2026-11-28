import { NextRequest, NextResponse } from "next/server";
import { isSupabaseConfigured, SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    return NextResponse.json(
      { ok: false, error: "CRON_SECRET není na serveru nastaven." },
      { status: 500 }
    );
  }

  const authHeader = req.headers.get("authorization");
  if (authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false, error: "Neoprávněný přístup." }, { status: 401 });
  }

  if (!isSupabaseConfigured) {
    return NextResponse.json(
      { ok: false, error: "Supabase proměnné nejsou nastavené." },
      { status: 500 }
    );
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/profiles?select=user_id&limit=1`, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
      },
      signal: AbortSignal.timeout(10000),
    });
    return NextResponse.json({
      ok: res.ok,
      status: res.status,
      timestamp: new Date().toISOString(),
    });
  } catch (e) {
    return NextResponse.json({ ok: false, error: String(e) }, { status: 500 });
  }
}
