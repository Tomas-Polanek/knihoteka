import { NextRequest, NextResponse } from "next/server";
import { ADMIN_BODY_LIMIT, readLimitedBody } from "@/lib/limitedBody";
import { isSupabaseConfigured, SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase";

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured) {
    return NextResponse.json(
      { error: "Supabase proměnné nejsou na serveru nastavené." },
      { status: 500 }
    );
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader) {
    return NextResponse.json({ error: "Nejsi přihlášen." }, { status: 401 });
  }

  const body = await readLimitedBody(req, ADMIN_BODY_LIMIT);
  if (body === null) {
    return NextResponse.json({ error: "Požadavek je příliš velký." }, { status: 413 });
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/admin`, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        apikey: SUPABASE_KEY,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body,
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => ({}));
    return NextResponse.json(data, { status: res.status });
  } catch {
    return NextResponse.json(
      { error: "Nepodařilo se spojit s funkcí admin v Supabase." },
      { status: 502 }
    );
  }
}
