import test from "node:test";
import assert from "node:assert/strict";
import { createNavHistory } from "./navHistory.mjs";

const tick = (ms = 15) => new Promise((resolve) => setTimeout(resolve, ms));

/** Historie prohlížeče: `go()` doběhne až po chvíli a pak pošle `popstate`. */
function fakeWindow() {
  const entries = [{ state: { __NA: true } }];
  let index = 0;
  let onPop = () => {};
  const win = {
    scrollY: 0,
    exited: false,
    setTimeout,
    clearTimeout,
    addEventListener: (_type, fn) => {
      onPop = fn;
    },
    history: {
      get state() {
        return entries[index].state;
      },
      pushState(state) {
        entries.splice(index + 1);
        entries.push({ state });
        index += 1;
      },
      replaceState(state) {
        entries[index] = { state };
      },
      go(delta) {
        setTimeout(() => {
          if (index + delta < 0) {
            win.exited = true;
            return;
          }
          if (index + delta >= entries.length) return;
          index += delta;
          onPop();
        }, 2);
      },
    },
    length: () => entries.length,
    index: () => index,
  };
  return win;
}

async function back(win) {
  win.history.go(-1);
  await tick();
}

const screen = (nav) => {
  const { tab, book } = nav.getCurrent();
  return book === null ? tab : `${tab}/${book}`;
};

test("Zpět projde detail i záložky a teprve pak opustí aplikaci", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  nav.openTab("want");
  nav.openBook(7);
  nav.openTab("calendar");
  assert.equal(screen(nav), "calendar");
  await back(win);
  assert.equal(screen(nav), "want/7");
  await back(win);
  assert.equal(screen(nav), "want");
  await back(win);
  assert.equal(screen(nav), "library");
  assert.equal(win.exited, false);
  await back(win);
  assert.equal(win.exited, true);
});

test("záznam si pamatuje posun seznamu a nechá stav Next.js", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  win.scrollY = 1234;
  nav.openBook(3);
  assert.equal(nav.getCurrent().y, undefined);
  win.scrollY = 50;
  await back(win);
  assert.equal(nav.getCurrent().y, 1234);
  assert.equal(win.history.state.__NA, true);
});

test("tlačítko Zpět do knihovny přeskočí knihy ze série, systémové Zpět ne", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  nav.openBook(1);
  nav.openBook(2);
  await back(win);
  assert.equal(screen(nav), "library/1");
  nav.openBook(2);
  nav.closeBook();
  await tick();
  assert.equal(screen(nav), "library");
  assert.equal(win.index(), 0);
});

test("klepnutí na aktivní záložku nepřidá záznam, z detailu vrátí na seznam", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  nav.openTab("library");
  assert.equal(win.length(), 1);
  nav.openBook(1);
  nav.openTab("library");
  await tick();
  assert.equal(screen(nav), "library");
});

test("Zpět s otevřeným dialogem zavře dialog a zůstane na obrazovce", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  nav.openBook(1);
  let closed = 0;
  let remove;
  remove = nav.addLayer(() => {
    closed += 1;
    setTimeout(() => remove(), 1);
    return true;
  });
  await tick();
  await back(win);
  assert.equal(closed, 1);
  assert.equal(screen(nav), "library/1");
  await back(win);
  assert.equal(screen(nav), "library");
});

test("dialog zavřený tlačítkem po sobě v historii nic nenechá", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  nav.openBook(1);
  const remove = nav.addLayer(() => true);
  await tick();
  assert.equal(win.index(), 2);
  remove();
  await tick();
  assert.equal(win.index(), 1);
  await back(win);
  assert.equal(screen(nav), "library");
});

test("dialog, který se zavřít nenechá, zůstane a Zpět na něj funguje znovu", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  let asked = 0;
  nav.addLayer(() => {
    asked += 1;
    return false;
  });
  await tick();
  await back(win);
  await tick();
  assert.equal(win.index(), 1);
  await back(win);
  assert.equal(asked, 2);
  assert.equal(win.exited, false);
});

test("dotaz na zahození změn se otevře nad formulářem a Zpět zavře jen dotaz", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  const log = [];
  nav.addLayer(() => {
    log.push("formulář");
    const remove = nav.addLayer(() => {
      log.push("dotaz");
      setTimeout(remove, 1);
      return true;
    });
    return false;
  });
  await tick();
  await back(win);
  await tick();
  assert.equal(win.index(), 2);
  await back(win);
  assert.deepEqual(log, ["formulář", "dotaz"]);
  assert.equal(win.index(), 1);
});

test("smazání knihy z potvrzovacího dialogu skončí v seznamu", async () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  nav.openBook(1);
  nav.openBook(2);
  const remove = nav.addLayer(() => true);
  await tick();
  nav.closeBook();
  setTimeout(remove, 1);
  await tick(30);
  assert.equal(screen(nav), "library");
  assert.equal(win.index(), 0);
});

test("po novém načtení stránky zůstane obrazovka a zbytek po dialogu zmizí", async () => {
  const win = fakeWindow();
  const first = createNavHistory(win);
  first.openTab("want");
  first.addLayer(() => true);
  await tick();
  const nav = createNavHistory(win);
  assert.equal(screen(nav), "want");
  nav.openBook(5);
  await tick(30);
  assert.equal(screen(nav), "want/5");
  await back(win);
  assert.equal(screen(nav), "want");
  await back(win);
  assert.equal(screen(nav), "library");
});

test("odhlášení vrátí aplikaci do knihovny", () => {
  const win = fakeWindow();
  const nav = createNavHistory(win);
  nav.openTab("settings");
  nav.reset();
  assert.equal(screen(nav), "library");
});
