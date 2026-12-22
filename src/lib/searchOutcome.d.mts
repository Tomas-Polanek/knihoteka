export function sourceLabel(source: string): string;
export function searchOutcome(response: {
  results?: unknown[];
  errors?: Record<string, string> | null;
}): { kind: "found" | "notFound" | "partial" | "failed"; failedSources: string };
