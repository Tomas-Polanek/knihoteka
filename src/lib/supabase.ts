import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

// Žádný natvrdo fallback na jiný projekt (poučení z Filmotéky).
// Pokud env ještě není nastavený (např. při lokálním buildu), vytvoříme neaktivní klient.
export const supabase = createClient(
  SUPABASE_URL || "https://unconfigured.invalid",
  SUPABASE_KEY || "unconfigured-publishable-key",
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  }
);

export async function getMyUserId(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error("Aplikace nemá nastavené připojení k Supabase.");
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) {
    throw new Error("Nejsi přihlášen.");
  }
  return session.user.id;
}
