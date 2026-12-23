import { t } from "./i18n.mjs";

const SOURCE_LABELS = {
  knihovny: "Knihovny.cz",
  apple: "Apple Books",
  google: "Google Books",
  openlibrary: "Open Library",
  openLibrary: "Open Library",
  hardcover: "Hardcover",
};

// Google Books a Hardcover jsou volitelné (vyžadují klíč), tyhle katalogy se ptáme vždy.
const ALWAYS_QUERIED = ["knihovny", "apple", "openLibrary"];

/**
 * @param {string} source
 * @returns {string}
 */
export function sourceLabel(source) {
  if (source === "manual") return t("Ruční zadání", "entered manually");
  return SOURCE_LABELS[source] ?? source;
}

/**
 * Rozliší „kniha v katalozích není“ od „katalogy neodpověděly“.
 * @param {{ results?: unknown[]; errors?: Record<string, string> | null }} response
 * @returns {{ kind: "found" | "notFound" | "partial" | "failed"; failedSources: string }}
 */
export function searchOutcome({ results, errors }) {
  const failed = Object.keys(errors ?? {});
  const failedSources = failed.map(sourceLabel).join(", ");
  if (results?.length) return { kind: "found", failedSources };
  if (failed.length === 0) return { kind: "notFound", failedSources };
  const allFailed = ALWAYS_QUERIED.every((source) => failed.includes(source));
  return { kind: allFailed ? "failed" : "partial", failedSources };
}
