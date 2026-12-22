import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { isSupabaseConfigured, SUPABASE_KEY, SUPABASE_URL } from "@/lib/supabase";
import { createKnihovnyClient } from "../../../../prototype/src/knihovny.mjs";
import { createAppleBooksClient } from "../../../../prototype/src/applebooks.mjs";
import { createGoogleBooksClient } from "../../../../prototype/src/google.mjs";
import { createOpenLibraryClient } from "../../../../prototype/src/openlibrary.mjs";
import { lookupBookMetadata } from "../../../../prototype/src/aggregate.mjs";

const knihovnyClient = createKnihovnyClient({
  userAgent: "Knihoteka/1.1 (https://github.com/Tomas-Polanek/knihoteka)",
  timeoutMs: 15000,
});

const appleBooksClient = createAppleBooksClient({
  userAgent: "Knihoteka/1.1 (https://github.com/Tomas-Polanek/knihoteka)",
  country: "cz",
  timeoutMs: 10000,
});

const openLibraryClient = createOpenLibraryClient({
  userAgent: "Knihoteka/1.1 (https://github.com/Tomas-Polanek/knihoteka)",
  timeoutMs: 15000,
});

let cachedGoogleKey: string | null = null;
let googleClient: unknown = null;

function getGoogleClient() {
  const key = process.env.GOOGLE_BOOKS_API_KEY?.trim() || "";
  if (!key) return null;
  if (key !== cachedGoogleKey || !googleClient) {
    cachedGoogleKey = key;
    googleClient = createGoogleBooksClient({ apiKey: key, timeoutMs: 12000 });
  }
  return googleClient;
}

async function verifyAuthenticatedUser(authHeader: string | null): Promise<boolean> {
  if (!isSupabaseConfigured || !authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.slice(7).trim();
  if (!token) return false;
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  return !error && Boolean(data?.user?.id);
}

export async function GET(req: NextRequest) {
  const okUser = await verifyAuthenticatedUser(req.headers.get("authorization"));
  if (!okUser) {
    return NextResponse.json({ error: "Přihlas se pro vyhledávání knih." }, { status: 401 });
  }

  const q = req.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 2) {
    return NextResponse.json(
      { error: "Zadej alespoň 2 znaky nebo ISBN." },
      { status: 400 }
    );
  }

  if (q.length > 200) {
    return NextResponse.json(
      { error: "Hledaný text může mít nejvýš 200 znaků." },
      { status: 400 }
    );
  }

  const rawLimit = Number(req.nextUrl.searchParams.get("limit") ?? "8");
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(15, Math.floor(rawLimit))) : 8;

  try {
    const result = await lookupBookMetadata(q, {
      knihovny: knihovnyClient,
      apple: appleBooksClient,
      google: getGoogleClient(),
      openLibrary: openLibraryClient,
      limit,
    });

    if (result.mode === "isbn") {
      return NextResponse.json({
        mode: "isbn",
        isbn13: result.isbn13,
        results: result.book ? [result.book] : [],
        errors: result.errors,
      });
    }

    return NextResponse.json({
      mode: "search",
      query: result.query,
      results: result.results,
      errors: result.errors,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Chyba při vyhledávání knih.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
