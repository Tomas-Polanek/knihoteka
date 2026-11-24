# Knihotéka

Knižní obdoba [Filmotéky](https://github.com/Tomas-Polanek/filmoteka) – soukromý čtenářský deník a seznam „Chci číst“.

Zatím ve fázi **plánu a ověřovacího prototypu**:

- 📋 [PLAN.md](PLAN.md) – verdikt realizovatelnosti, architektura, postup, rizika
- 🔎 [docs/OVERENI_ZDROJU.md](docs/OVERENI_ZDROJU.md) – živě ověřená knižní API, limity, licence
- 🧪 `prototype/` – ISBN + klient Open Library, `supabase/` – DB schéma s testy RLS

```bash
npm install
npm test                              # offline testy
npm run lookup -- 9788024606835       # živý dotaz na Open Library
```

Vyžaduje Node.js 20+.
