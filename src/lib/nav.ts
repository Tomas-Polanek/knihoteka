import { useSyncExternalStore } from "react";
import { createNavHistory, NavEntry, NavHistory } from "./navHistory.mjs";

let instance: NavHistory | null = null;

/** Jediná historie aplikace, sdílí ji záložky i dialogy. Volat jen v prohlížeči. */
export function getNav(): NavHistory {
  instance ??= createNavHistory(window);
  return instance;
}

const SERVER_ENTRY: NavEntry = { pos: 0, id: 0, tab: "library", book: null, list: 0, layers: 0 };

export function useNavEntry(): NavEntry {
  return useSyncExternalStore(
    (fn) => getNav().subscribe(fn),
    () => getNav().getCurrent(),
    () => SERVER_ENTRY
  );
}
