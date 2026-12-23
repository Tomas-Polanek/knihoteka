export type Lang = "cs" | "en";
export function getLang(): Lang;
export function setLang(next: Lang): void;
export function subscribeLang(fn: () => void): () => void;
export function t<T>(cs: T, en: T): T;
export function plural(
  n: number,
  csOne: string,
  csFew: string,
  csMany: string,
  enOne: string,
  enOther: string
): string;
export function formatNumber(n: number): string;
export function formatDecimal(n: number | string): string;
export function formatPercent(n: number): string;
export function weekdays(): string[];
