import { isNetworkLikeError } from './offlineCache.mjs';
import { mapReadingDbError, normalizeReadingPayload } from './readingLogic.mjs';
import { findMatchingCandidate } from './kindleImport.mjs';
import { t } from './i18n.mjs';

/**
 * Určí, jaké čtení ke knize vznikne. Z výpisku ani nákupu nejde poznat, že je kniha
 * dočtená, a databáze u dočtené knihy vyžaduje datum. Obojí proto rozhoduje uživatel.
 * @returns {{ status: string; started_on: string | null; finished_on: string | null; date_precision: string } | null}
 */
export function planReading(item, { unknownAs = 'none', undatedYear = null } = {}) {
  const status = item.statusKnown ? item.status : unknownAs;
  if (status === 'reading') {
    return { status, started_on: item.startedOn, finished_on: null, date_precision: 'day' };
  }
  if (status !== 'finished') return null;
  if (item.finishedOn) {
    // Jediný známý den neříká nic o délce čtení, zkreslil by rychlost.
    const startedOn = item.startedOn && item.startedOn < item.finishedOn ? item.startedOn : null;
    return { status, started_on: startedOn, finished_on: item.finishedOn, date_precision: 'day' };
  }
  return undatedYear
    ? { status, started_on: null, finished_on: `${undatedYear}-01-01`, date_precision: 'year' }
    : null;
}

function describeError(error) {
  if (isNetworkLikeError(error)) return t('Výpadek připojení.', 'Connection lost.');
  if (error.code === '23514' && /relation "books"/.test(error.message)) {
    return t(
      'Údaje knihy (rok, počet stran nebo ISBN) nejsou v povoleném rozsahu.',
      'The book details (year, page count or ISBN) are out of the allowed range.'
    );
  }
  return mapReadingDbError(error);
}

async function call(fn) {
  try {
    return await fn();
  } catch (error) {
    return { error };
  }
}

/**
 * Uloží jednu knihu včetně čtení, buď obojí, nebo nic.
 * @returns {Promise<{ outcome: 'imported' | 'duplicate' | 'failed'; enriched: boolean; error?: string }>}
 */
export async function importBook(item, options, db) {
  const plan = planReading(item, options);
  const readings = [];
  if (plan) {
    // Skutečné ID knihy doplní databáze.
    const reading = normalizeReadingPayload({
      ...plan,
      book_id: 1,
      place: item.place,
      rating: item.rating,
      note: item.note,
    });
    if (!reading.ok) return { outcome: 'failed', enriched: false, error: reading.error };
    readings.push(reading.payload);
  }

  let best = null;
  if (options.enrich) {
    try {
      const query = item.isbn13 || [item.title, item.authors[0]].filter(Boolean).join(' ');
      best = query.length >= 2 ? findMatchingCandidate(item, await db.search(query)) : null;
    } catch {
      // Výpadek katalogů import knihy neblokuje.
    }
  }

  const sources = best?.usedSources ?? [];
  // Open Library vrací u díla ISBN náhodného vydání, často cizojazyčného.
  const foundIsbn = sources.some((s) => s !== 'openlibrary') ? best?.isbn13 || null : null;
  const rating = item.rating
    ? t(`Hodnocení z importu: ${item.rating}/10`, `Imported rating: ${item.rating}/10`)
    : null;
  const looseNote = plan ? null : [item.note, rating].filter(Boolean).join('\n\n') || null;

  const book = {
    source: ['knihovny', 'google', 'openlibrary'].find((s) => sources.includes(s)) ?? 'manual',
    ol_work_key: best?.workKey || null,
    ol_edition_key: best?.editionKey || null,
    isbn13: item.isbn13 || foundIsbn,
    cnb: best?.cnb || null,
    title: item.title,
    authors: item.authors.length > 0 ? item.authors : best?.authors ?? [],
    publisher: item.publisher || best?.publishers?.[0] || null,
    publish_year: item.publishYear || best?.publishYear || null,
    pages: item.pages || best?.pages || null,
    language: null,
    format: item.format ?? options.defaultFormat,
    genres: (best?.subjects || []).slice(0, 6),
    description: best?.description || null,
    cover_url: best?.coverUrl || null,
    want_to_read: item.wantToRead,
    note: looseNote,
  };
  const enriched = Boolean(book.cover_url || book.description || book.genres.length > 0);

  let { error } = await call(() => db.save(book, readings, item.quotes ?? []));
  if (error?.code === '23505' && !item.isbn13 && book.isbn13) {
    // Dohledané ISBN už patří jiné knize; tahle proto není duplicita.
    ({ error } = await call(() => db.save({ ...book, isbn13: null }, readings, item.quotes ?? [])));
  }
  if (error?.code === '23505') return { outcome: 'duplicate', enriched: false };
  if (error) return { outcome: 'failed', enriched: false, error: describeError(error) };
  return { outcome: 'imported', enriched };
}
