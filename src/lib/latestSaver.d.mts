export interface LatestSaver<T> {
  isBusy(): boolean;
  push(value: T): void;
}

export function createLatestSaver<T>(
  save: (value: T) => Promise<void>,
  handlers: { onSettled: (result: { saved?: T; error?: unknown }) => void }
): LatestSaver<T>;
