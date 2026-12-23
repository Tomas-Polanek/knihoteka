export function readStoredUserId(
  storage: { getItem: (key: string) => string | null } | null | undefined,
  storageKey: string
): string | null;
export function readStoredUser(
  storage: { getItem: (key: string) => string | null } | null | undefined,
  storageKey: string
): { id: string; email: string } | null;
