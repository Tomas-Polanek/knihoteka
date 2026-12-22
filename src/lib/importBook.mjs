import { isNetworkLikeError } from './offlineCache.mjs';
import { mapReadingDbError, normalizeReadingPayload } from './readingLogic.mjs';
import { findMatchingCandidate } from './kindleImport.mjs';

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
  if (isNetworkLikeError(error)) return 'Výpadek připojení.';
  return error?.message || 'Neznámá chyba.';
}

async function call(fn) {
  try {
    return await fn();
  } catch (error) {
    return { data: null, error };
  }
}

/**
 * Uloží jednu knihu včetně čtení. Když se čtení neuloží, knihu zase smaže,
 * aby šel import položky zopakovat.
 * @returns {Promise<{ outcome: 'imported' | 'duplicate' | 'partial' | 'failed'; enriched: boolean; error?: string }>}
 */
export async function importBook(item, options, db) {
  const plan = planReading(item, options);
  if (plan) {
    // Ověření před zápisem; skutečné ID knihy se doplní až po jejím vložení.
    const check = normalizeReadingPayload({ ...plan, book_id: 1, place: item.place, rating: item.rating });
    if (!check.ok) return { outcome: 'failed', enriched: false, error: check.error };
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
  const looseNote = plan
    ? null
    : [item.note, item.rating ? `Hodnocení z importu: ${item.rating}/10` : null].filter(Boolean).join('\n\n') || null;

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

  let res = await call(() => db.insertBook(book));
  if (res.error?.code === '23505' && !item.isbn13 && book.isbn13) {
    // Dohledané ISBN už patří jiné knize; tahle proto není duplicita.
    res = await call(() => db.insertBook({ ...book, isbn13: null }));
  }
  if (res.error?.code === '23505') return { outcome: 'duplicate', enriched: false };
  if (res.error || !res.data?.id) {
    return { outcome: 'failed', enriched: false, error: describeError(res.error) };
  }
  if (!plan) return { outcome: 'imported', enriched };

  const reading = normalizeReadingPayload({
    ...plan,
    book_id: res.data.id,
    place: item.place,
    rating: item.rating,
    note: item.note,
  });
  const saved = reading.ok
    ? await call(() => db.insertReading(reading.payload))
    : { error: { message: reading.error } };
  if (!saved.error) return { outcome: 'imported', enriched };

  const reason = isNetworkLikeError(saved.error) ? 'Výpadek připojení.' : mapReadingDbError(saved.error);
  const undone = await call(() => db.deleteBook(res.data.id));
  return undone.error
    ? { outcome: 'partial', enriched, error: `Kniha je uložená, ale bez čtení. ${reason}` }
    : { outcome: 'failed', enriched: false, error: `Čtení se neuložilo. ${reason}` };
}
