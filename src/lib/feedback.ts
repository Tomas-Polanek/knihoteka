import { APP_VERSION } from "./changelog";
import { supabase } from "./supabase";
import { t } from "./i18n.mjs";

/** Čeho se vzkaz týká; do databáze se ukládá `value`. */
export const feedbackPages = () => [
  { value: "general", label: t("Celkově", "Overall") },
  { value: "library", label: t("Knihovna", "Library") },
  { value: "add", label: t("Hledání a přidání knihy", "Finding and adding a book") },
  { value: "detail", label: t("Detail knihy", "Book details") },
  { value: "want", label: t("Chci číst", "Want to read") },
  { value: "calendar", label: t("Kalendář", "Calendar") },
  { value: "import", label: t("Import a zálohy", "Import and backups") },
  { value: "settings", label: t("Nastavení", "Settings") },
] as const satisfies { value: string; label: string }[];

export type FeedbackPage = ReturnType<typeof feedbackPages>[number]["value"];

export const FEEDBACK_MAX_LENGTH = 4000;

export function feedbackPageLabel(page: string | null): string {
  return feedbackPages().find((p) => p.value === page)?.label ?? page ?? t("Celkově", "Overall");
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
