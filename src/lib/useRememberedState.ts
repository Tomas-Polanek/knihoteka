import { Dispatch, SetStateAction, useEffect, useState } from "react";

const remembered = new Map<string, unknown>();

/**
 * `useState`, které přežije odchod na jinou záložku. Bez něj by se po „Zpět“ ukázal seznam
 * bez filtru a uložený posun stránky by mířil na jinou knihu.
 */
export function useRememberedState<T>(
  key: string,
  initial: T
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() =>
    remembered.has(key) ? (remembered.get(key) as T) : initial
  );
  useEffect(() => {
    remembered.set(key, value);
  }, [key, value]);
  return [value, setValue];
}
