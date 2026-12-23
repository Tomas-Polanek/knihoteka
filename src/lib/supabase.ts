import { createClient } from "@supabase/supabase-js";
import { readStoredUser, readStoredUserId } from "./storedSession.mjs";
import { t } from "./i18n.mjs";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
export const SUPABASE_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? "";

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);

const CLIENT_URL = SUPABASE_URL || "https://unconfigured.invalid";
// Stejný klíč, jaký by supabase-js zvolil sám, takže stávající přihlášení platí dál.
const AUTH_STORAGE_KEY = `sb-${new URL(CLIENT_URL).hostname.split(".")[0]}-auth-token`;
const SESSION_TIMEOUT_MS = 8000;

// Žádný natvrdo fallback na jiný projekt (poučení z Filmotéky).
// Pokud env ještě není nastavený (např. při lokálním buildu), vytvoříme neaktivní klient.
export const supabase = createClient(
  CLIENT_URL,
  SUPABASE_KEY || "unconfigured-publishable-key",
  {
    auth: {
      storageKey: AUTH_STORAGE_KEY,
      persistSession: true,
      autoRefreshToken: true,
    },
  }
);

export async function getMyUserId(): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error(t(
      "Aplikace nemá nastavené připojení k Supabase.",
      "The app has no Supabase connection set up."
    ));
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user?.id) {
    throw new Error(t("Nejsi přihlášen.", "You’re not signed in."));
  }
  return session.user.id;
}

/** Uživatel, jehož přihlášení je uložené v zařízení, i když ho teď nejde obnovit. */
export function getStoredUserId(): string | null {
  return typeof window === "undefined"
    ? null
    : readStoredUserId(window.localStorage, AUTH_STORAGE_KEY);
}

/** Uložené přihlášení i s e-mailem, aby šlo poznat, že kartička patří jinému účtu. */
export function getStoredUser(): { id: string; email: string } | null {
  return typeof window === "undefined"
    ? null
    : readStoredUser(window.localStorage, AUTH_STORAGE_KEY);
}

/** Oddělené přihlášení jen v paměti, přihlášení v aplikaci se ho netýká. */
export function createTemporaryClient() {
  return createClient(CLIENT_URL, SUPABASE_KEY || "unconfigured-publishable-key", {
    auth: {
      storageKey: "knihoteka-docasne",
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Ověří platné přihlášení před čtením dat. Bez něj by dotaz odešel jako anonymní
 * a prázdná odpověď by přepsala uloženou knihovnu.
 */
export async function requireSession(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), SESSION_TIMEOUT_MS);
  });
  const session = await Promise.race([
    supabase.auth.getSession().then(({ data }) => data.session),
    timeout,
  ]);
  clearTimeout(timer);
  if (session) return;
  // Slovo „offline“ v obou jazycích rozpozná isNetworkLikeError a ukáže uložená data.
  throw new Error(
    getStoredUserId() ? t(
      "Jste offline, přihlášení teď nejde ověřit.",
      "You’re offline, so your sign-in can’t be checked right now."
    ) : t("Nejsi přihlášen.", "You’re not signed in.")
  );
}
