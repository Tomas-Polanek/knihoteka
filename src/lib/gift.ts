import { internalEmail } from "./account";
import { createTemporaryClient, requireSession, supabase } from "./supabase";

export const GIFT_LETTER_MAX = 4000;
export const GIFT_NAME_MAX = 80;
/** Příznak v sessionStorage: po rozbalení dárku se v aplikaci spustí průvodce. */
export const START_TUTORIAL_KEY = "knihoteka_pruvodce";
/** Rozepsaný dopis v zařízení dárce, bez přihlašovacích údajů. */
export const GIFT_DRAFT_KEY = "knihoteka_darek_koncept";

export interface GiftText {
  from_name: string | null;
  to_name: string | null;
  letter: string;
}

export interface Gift extends GiftText {
  opened_at: string | null;
}

/** Tabulka v databázi není, protože se ještě nespustil skript 0009_gifts.sql. */
export function isMissingTable(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "PGRST205" || code === "42P01";
}

export async function loadGift(userId: string): Promise<Gift | null> {
  await requireSession();
  const { data, error } = await supabase
    .from("gifts")
    .select("from_name, to_name, letter, opened_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function markGiftOpened(userId: string): Promise<void> {
  await supabase
    .from("gifts")
    .update({ opened_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("opened_at", null);
}

/** Přihlásí se jako příjemce, tím ověří údaje na kartičku, a uloží mu dopis. */
export async function saveGift(username: string, password: string, gift: GiftText): Promise<void> {
  const client = createTemporaryClient();
  const { error: signInError } = await client.auth.signInWithPassword({
    email: internalEmail(username),
    password,
  });
  if (signInError) throw signInError;
  try {
    const { error } = await client.from("gifts").upsert({ ...gift, opened_at: null });
    if (error) throw error;
  } finally {
    await client.auth.signOut({ scope: "local" }).catch(() => {});
  }
}
