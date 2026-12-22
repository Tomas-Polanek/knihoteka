import { APP_VERSION } from "./changelog";
import { supabase } from "./supabase";

/** Čeho se vzkaz týká; do databáze se ukládá `value`. */
export const FEEDBACK_PAGES = [
  { value: "general", label: "Celkově" },
  { value: "library", label: "Knihovna" },
  { value: "add", label: "Hledání a přidání knihy" },
  { value: "detail", label: "Detail knihy" },
  { value: "want", label: "Chci číst" },
  { value: "calendar", label: "Kalendář" },
  { value: "import", label: "Import a zálohy" },
  { value: "settings", label: "Nastavení" },
] as const;

export type FeedbackPage = (typeof FEEDBACK_PAGES)[number]["value"];

export const FEEDBACK_MAX_LENGTH = 4000;

export function feedbackPageLabel(page: string | null): string {
  return FEEDBACK_PAGES.find((p) => p.value === page)?.label ?? page ?? "Celkově";
}

export interface FeedbackEntry {
  id: number;
  user_id: string;
  do_differently: string | null;
  change_request: string | null;
  rating: number | null;
  page: string | null;
  app_version: string | null;
  created_at: string;
}

export async function sendFeedback(input: {
  doDifferently: string;
  changeRequest: string;
  rating: number | null;
  page: FeedbackPage;
}): Promise<void> {
  const { error } = await supabase.from("book_feedback").insert({
    do_differently: input.doDifferently.trim() || null,
    change_request: input.changeRequest.trim() || null,
    rating: input.rating,
    page: input.page,
    app_version: APP_VERSION,
    user_agent: navigator.userAgent.slice(0, 400),
  });
  if (error) throw error;
}

/** Vlastní vzkazy, správci všechny (rozhoduje databáze), nejnovější první. */
export async function listFeedback(): Promise<FeedbackEntry[]> {
  const { data, error } = await supabase
    .from("book_feedback")
    .select("id, user_id, do_differently, change_request, rating, page, app_version, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data as FeedbackEntry[];
}

export async function deleteFeedback(id: number): Promise<void> {
  const { error } = await supabase.from("book_feedback").delete().eq("id", id);
  if (error) throw error;
}
