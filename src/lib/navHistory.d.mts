export type TabId = "library" | "want" | "calendar" | "settings";

export interface NavEntry {
  pos: number;
  id: number;
  tab: TabId;
  book: number | null;
  list: number;
  layers: number;
  /** Posun stránky při odchodu, u nově otevřené obrazovky chybí. */
  y?: number;
}

export interface NavHistory {
  getCurrent(): NavEntry;
  subscribe(fn: () => void): () => void;
  openTab(tab: TabId): void;
  openBook(book: number): void;
  closeBook(): void;
  reset(): void;
  addLayer(close: () => boolean): () => void;
}

export function createNavHistory(win: Window): NavHistory;
