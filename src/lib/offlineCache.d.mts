export const OFFLINE_LIBRARY_CACHE_KEY: string;
export const OFFLINE_READINGS_CACHE_KEY: string;
export const OFFLINE_TIMELINE_CACHE_KEY: string;
export const OFFLINE_BANNER_TEXT: string;

export interface OfflineStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function writeOfflineCache(
  storage: Pick<OfflineStorageLike, "setItem"> | null | undefined,
  key: string,
  userId: string | null | undefined,
  data: unknown
): boolean;

export function readOfflineCache<T = unknown>(
  storage: Pick<OfflineStorageLike, "getItem"> | null | undefined,
  key: string,
  expectedUserId: string | null | undefined
): T | null;

export function clearOfflineCaches(
  storage: Pick<OfflineStorageLike, "removeItem"> | null | undefined
): void;

export function isNetworkLikeError(error: unknown): boolean;
