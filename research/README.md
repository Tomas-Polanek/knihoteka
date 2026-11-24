# Průzkumné skripty

Skripty použité k živému ověření zdrojů (výsledky viz [`docs/OVERENI_ZDROJU.md`](../docs/OVERENI_ZDROJU.md)). Vyžadují síť.

```bash
node research/probe.mjs search      # vyhledávání v Google Books a Open Library
node research/probe.mjs isbn 9788024606835   # OL, Google Books, ObalkyKnih, NK ČR podle ISBN
node research/probe.mjs terms       # dostupnost stránek s podmínkami
node research/coverage.mjs          # pokrytí 18 českých titulů v Open Library
```
