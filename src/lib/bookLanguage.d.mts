export function normalizeLanguage(raw: unknown): string | null;
export function pickLanguage(languages: unknown): string | null;
export function languageLabel(raw: string | null | undefined): string;
export function languageOptions(current: string | null): { value: string; label: string }[];
