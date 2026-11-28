export const CACHE_VERSION: string;
export const SHELL_CACHE_NAME: string;
export const HTML_CACHE_NAME: string;
export const STATIC_CACHE_NAME: string;
export const COVER_CACHE_NAME: string;
export const ACTIVE_CACHE_NAMES: string[];
export const RUNTIME_CLEAR_CACHE_NAMES: string[];
export const SHELL_ASSETS: string[];
export const ALLOWED_COVER_HOSTS: string[];
export const FORBIDDEN_PATH_PREFIXES: string[];
export const FORBIDDEN_QUERY_PARAMS: string[];

export type SwCacheStrategy =
  | "network-only"
  | "cache-first"
  | "network-first"
  | "stale-while-revalidate";

export interface SwRequestLike {
  url: string;
  method?: string;
  mode?: string;
  destination?: string;
  headers?: Headers | Record<string, string> | null;
  appOrigin?: string;
}

export function isForbiddenCacheRequest(req: SwRequestLike): boolean;
export function isCoverImageRequest(
  urlString: string,
  appOrigin: string,
  destination?: string
): boolean;
export function classifySwRequest(req: SwRequestLike): SwCacheStrategy;
export function shouldDeleteCacheOnActivate(cacheName: string): boolean;
