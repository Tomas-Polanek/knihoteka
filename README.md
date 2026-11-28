<div align="center">

<img src="public/icon.svg" alt="Knihotéka" width="112" />

# Knihotéka

**A private reading diary and a "Want to read" list.**
The book counterpart of [Filmotéka](https://github.com/Tomas-Polanek/filmoteka): track what you read and what you want to read next.

[Plan](PLAN.md) · Next.js PWA · Supabase · Knihovny.cz

</div>

## Status

Work in progress (v0.5.0). The feasibility plan and the book-data source checks are done, and the app already has a library, an add-book flow and a barcode scanner. The app and its planning documents are in Czech.

## What it does

- **Library and "Want to read":** grid or list, filters, sorting and a quick book detail.
- **Add a book:** search by title, author or ISBN with the cover, genres, page count and description filled in, or enter it by hand. Start reading right away or put it on the "Want to read" list.
- **Barcode scanner:** scan an ISBN with the phone camera, or type it in manually. ISBN-10, EAN-13 and the +2 / +5 add-on codes are handled.
- **Czech book data:** metadata from [Knihovny.cz](https://www.knihovny.cz/) (no API key needed), covers from Google Books and Open Library.
- **Private:** every user sees only their own data (Supabase row level security, covered by tests).
- **Shared account system with Filmotéka:** both apps can run on one Supabase project.

## Tech

| Part | Used |
|---|---|
| App | Next.js 15 (App Router), React 19, TypeScript, PWA |
| Data and sign-in | Supabase (Postgres with RLS, migrations in `supabase/migrations`) |
| Book data | Knihovny.cz, Google Books and Open Library through the `/api/books` route |
| Scanner | `@zxing/browser` |
| Hosting | Designed for Vercel or a Raspberry Pi (see [PLAN.md](PLAN.md)) |

Structure:
- `src/` the app (pages, components, API routes, shared logic)
- `prototype/` the verification prototype: ISBN handling and clients for Open Library, Google Books and Knihovny.cz, with offline test fixtures
- `supabase/` database migrations and tests of the schema and data isolation
- `docs/` and `research/` source verification notes and coverage scripts
- `PLAN.md` and `CHANGELOG.md` the plan and the release history

## Run it

Requires Node.js 20 or newer. `.env.example` lists the environment variables.

```bash
npm install
npm run dev                           # start the app
npm test                              # offline tests
npm run lookup -- 9788024606835       # live lookup of one ISBN
```
