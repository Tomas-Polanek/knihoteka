export function readStoredUserId(
  storage: { getItem: (key: string) => string | null } | null | undefined,
  storageKey: string
): string | null;
