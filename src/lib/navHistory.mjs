const STATE_KEY = "knihoteka";
const TRAVERSE_TIMEOUT_MS = 1000;

/**
 * Záložky, detail knihy a otevřené dialogy jako záznamy v historii prohlížeče.
 *
 * Každý záznam nese `{ pos, id, tab, book, list, layers, y }`:
 * `pos` pořadí v historii, `id` obrazovku (dialogy nad ní ho sdílejí), `list` pozici seznamu,
 * ze kterého se detail otevřel, `layers` počet dialogů a `y` posun stránky při odchodu.
 *
 * Dialogy se jen přihlašují přes `addLayer`. Historie se s nimi srovnává zpětně, protože
 * `history.go()` doběhne až později a dialog se mezitím může zavřít nebo vystřídat jiným.
 *
 * @param {any} win
 */
export function createNavHistory(win) {
  /** @type {{ close: () => boolean }[]} */
  const layers = [];
  /** @type {(() => void)[]} */
  const queue = [];
  const listeners = new Set();
  let traversal = null;
  let flushScheduled = false;

  const read = () => win.history.state?.[STATE_KEY] ?? null;
  // Zbytek stavu patří Next.js, bez něj by stránku po „Zpět“ načetl znovu.
  const write = (method, entry) =>
    win.history[method]({ ...win.history.state, [STATE_KEY]: entry }, "");

  if (!read()) {
    write("replaceState", { pos: 0, id: 0, tab: "library", book: null, list: 0, layers: 0 });
  }
  let current = read();

  function emit() {
    const entry = read();
    if (!entry) return;
    const changed =
      entry.id !== current.id || entry.tab !== current.tab || entry.book !== current.book;
    current = entry;
    if (changed) for (const fn of listeners) fn();
  }

  function traverse(delta) {
    if (delta === 0) return;
    traversal = win.setTimeout(() => {
      traversal = null;
      flush();
    }, TRAVERSE_TIMEOUT_MS);
    win.history.go(delta);
  }

  function flush() {
    while (traversal === null) {
      const entry = read();
      if (!entry) return;
      if (entry.layers > layers.length) {
        traverse(layers.length - entry.layers);
      } else if (entry.layers < layers.length) {
        write("pushState", { ...entry, pos: entry.pos + 1, layers: entry.layers + 1 });
        current = read();
      } else if (queue.length > 0) {
        queue.shift()();
      } else {
        return;
      }
    }
  }

  function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    win.setTimeout(() => {
      flushScheduled = false;
      flush();
    }, 0);
  }

  function run(action) {
    queue.push(action);
    flush();
  }

  function push(next) {
    const entry = read();
    write("replaceState", { ...entry, y: win.scrollY });
    write("pushState", { pos: entry.pos + 1, id: entry.id + 1, layers: 0, ...next });
    emit();
  }

  win.addEventListener("popstate", () => {
    const entry = read();
    if (!entry) return;

    if (traversal !== null) {
      win.clearTimeout(traversal);
      traversal = null;
    } else {
      while (layers.length > entry.layers || (layers.length > 0 && entry.id !== current.id)) {
        const top = layers[layers.length - 1];
        if (!top.close()) {
          // Dialog se zavřít nenechal (ukládá se nebo se ptá na změny), vrátíme se k němu.
          traverse(current.pos - entry.pos);
          return;
        }
        removeLayer(top);
      }
    }
    emit();
    flush();
  });

  function removeLayer(layer) {
    const idx = layers.indexOf(layer);
    if (idx >= 0) layers.splice(idx, 1);
  }

  return {
    getCurrent: () => current,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    openTab(tab) {
      run(() => {
        const entry = read();
        if (entry.tab !== tab) push({ tab, book: null, list: entry.pos + 1 });
        else if (entry.book !== null) traverse(entry.list - entry.pos);
      });
    },
    openBook(book) {
      run(() => {
        const entry = read();
        push({ tab: entry.tab, book, list: entry.book === null ? entry.pos : entry.list });
      });
    },
    closeBook() {
      run(() => {
        const entry = read();
        if (entry.book !== null) traverse(entry.list - entry.pos);
      });
    },
    /** Po odhlášení začíná další přihlášení v knihovně. */
    reset() {
      run(() => {
        const entry = read();
        write("replaceState", { ...entry, tab: "library", book: null, list: entry.pos, y: 0 });
        emit();
      });
    },
    /** `close` zavře dialog a vrátí `true`, nebo zavření odmítne a vrátí `false`. */
    addLayer(close) {
      const layer = { close };
      layers.push(layer);
      scheduleFlush();
      return () => {
        removeLayer(layer);
        scheduleFlush();
      };
    },
  };
}
