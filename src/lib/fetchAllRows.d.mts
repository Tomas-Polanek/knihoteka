export const PAGE_SIZE: number;

export function fetchAllRows<T>(
  fetchPage: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: unknown; count?: number | null }>
): Promise<T[]>;
