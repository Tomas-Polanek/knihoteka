# Changelog

## 0.2.0 (2026-11-28)
- Živé ověření dalších knižních zdrojů nad 18 českými tituly: Knihovny.cz REST API (18/18 českých metadat bez obálek), Google Books API s klíčem (15/18 nalezeno, 14/18 obálek), Hardcover.app (vyžaduje Bearer token) a NK ČR (X-Server 403, SRU `:9991` jen zjednodušený DC XML, Z39.50 `:9991` funkční anonymně přes TCP/BER bez obálek a anotací).
- Přidány průzkumné skripty `research/coverage-knihovny.mjs` a `research/coverage-google.mjs`.
- Doplněny adaptéry v `prototype/src/`: klient **Knihovny.cz** (`knihovny.mjs`), klient **Google Books** (`google.mjs` s maskováním API klíče) a vícezdrojový agregátor (`aggregate.mjs` + volitelné přepínače v `prototype/scripts/lookup.mjs`).
- Přidány reálné zachycené fixtures (`prototype/test/fixtures/knihovny/` a `google/`) a 24 nových offline testů (`knihovny.test.mjs`, `google.test.mjs`, `aggregate.test.mjs`); celkem 43 offline testů.
- Aktualizována dokumentace `docs/OVERENI_ZDROJU.md` a plán `PLAN.md` (doporučení pro předvyplnění knih v MVP a právní/licenční poznámky).

## 0.1.0 (2026-11-24)
- Plán realizace Knihotéky (knižní obdoby Filmotéky) včetně verdiktu realizovatelnosti a rizik.
- Živé ověření knižních zdrojů: Open Library, Google Books, ObalkyKnih.cz, NK ČR, Databáze knih.
- Ověřovací prototyp: validace ISBN, klient Open Library (limit, cache, timeout, kontrola konzistence dat).
- Návrh databáze (knihy, čtení, přehled knihovny) s testy zabezpečení RLS.
