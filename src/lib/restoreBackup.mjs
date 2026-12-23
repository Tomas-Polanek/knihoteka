// Obnova knihovny z JSON zálohy (exportLibrary.mjs). Jen doplňuje, co chybí: nic nepřepíše ani nesmaže.
import { errorText } from './errorText.mjs';
import { normalizeBookKey } from './kindleImport.mjs';
import { isNetworkLikeError } from './offlineCache.mjs';
import { t } from './i18n.mjs';

export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;
const CHUNK = 100;
/** Zálohy do verze 1.4.0 server bez upozornění ořízl na 1 000 záznamů. */
const OLD_EXPORT_LIMIT = 1000;

/**
 * Přečte a zkontroluje soubor zálohy. Chyba má český text pro uživatele.
 * @param {string} text
 */
export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(t(
      'Soubor není platná záloha. Vyber soubor JSON stažený z Knihotéky.',
      'This file isn’t a valid backup. Choose a JSON file downloaded from Knihotéka.'
    ));
  }
  if (data?.app !== 'knihoteka' || !Array.isArray(data.books) || !Array.isArray(data.readings)) {
    throw new Error(t(
      'Tohle není záloha Knihotéky. Vyber soubor JSON stažený v Nastavení.',
      'This isn’t a Knihotéka backup. Choose the JSON file you downloaded in Settings.'
    ));
  }
  if (data.schemaVersion !== 1) {
    throw new Error(t(
      'Záloha je z novější verze Knihotéky. Obnov stránku a zkus to znovu.',
      'The backup is from a newer version of Knihotéka. Reload the page and try again.'
    ));
  }
  const { books, readings } = data;
  // Zálohy do verze 1.5.0 citáty ani cíle nemají.
  const { quotes = [], goals = [] } = data;
  const ids = new Set(books.map((b) => b?.id));
  if (
    ids.has(undefined) ||
    ids.size !== books.length ||
    books.some((b) => typeof b.title !== 'string' || !b.title.trim()) ||
    readings.some((r) => !r || typeof r !== 'object') ||
    !Array.isArray(quotes) ||
    quotes.some((q) => typeof q?.text !== 'string') ||
    !Array.isArray(goals) ||
    goals.some((g) => !Number.isInteger(g?.year) || !Number.isInteger(g.target)) ||
    (data.counts && (data.counts.books !== books.length || data.counts.readings !== readings.length ||
        (data.counts.quotes ?? 0) !== quotes.length))
  ) {
    throw new Error(t('Záloha je poškozená nebo neúplná.', 'The backup is damaged or incomplete.'));
  }
  return {
    username: typeof data.username === 'string' ? data.username : null,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : null,
    books,
    readings,
    quotes,
    goals,
    maybeTruncated: books.length === OLD_EXPORT_LIMIT || readings.length === OLD_EXPORT_LIMIT,
  };
}

function groupBy(rows, keyOf) {
  const groups = new Map();
  for (const row of rows) {
    const key = keyOf(row);
    if (groups.has(key)) groups.get(key).push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

/**
 * Páruje podle času vytvoření. Obnova ho zachovává, takže najde i záznam upravený po záloze
 * a opakovaná obnova nic nezdvojí. Sdílí-li ho víc záznamů, musí sedět i `sameRow`.
 */
function matchByCreatedAt(saved, current, sameRow) {
  const savedAt = groupBy(saved, (r) => r.created_at);
  const currentAt = groupBy(current, (r) => r.created_at);
  const used = new Set();
  const matches = new Map();
  for (const row of saved) {
    const found = row.created_at ? currentAt.get(row.created_at) ?? [] : [];
    const unique = found.length === 1 && savedAt.get(row.created_at).length === 1;
    const match = unique ? found[0] : found.find((c) => !used.has(c) && sameRow(c, row));
    if (!match) continue;
    used.add(match);
    matches.set(row, match);
  }
  return { matches, used };
}

const editionKey = (b) => `${normalizeBookKey(b.title, b.authors ?? [])}|${b.format}`;
const sameReading = (a, b) =>
  ['status', 'started_on', 'finished_on', 'date_precision'].every((k) => (a[k] ?? null) === (b[k] ?? null));

/**
 * Porovná zálohu se současnou knihovnou a připraví položky pro `save_books`.
 * @param {{ books: any[]; readings: any[]; quotes?: any[]; goals?: any[] }} backup
 * @param {{ books: any[]; readings: any[]; quotes?: any[]; goals?: any[] }} library
 */
export function planRestore(backup, library) {
  const { matches, used } = matchByCreatedAt(backup.books, library.books, (a, b) => a.title === b.title);
  const byIsbn = new Map(library.books.filter((b) => b.isbn13).map((b) => [b.isbn13, b]));
  const byEdition = groupBy(library.books.filter((b) => !used.has(b)), editionKey);
  for (const book of backup.books) {
    if (matches.has(book)) continue;
    // Kniha zadaná po záloze znovu: stejné ISBN, nebo stejný název, autor i formát, když ISBN chybí.
    const match =
      (book.isbn13 && byIsbn.get(book.isbn13)) ||
      byEdition.get(editionKey(book))?.find((b) => !b.isbn13 || !book.isbn13);
    if (!match) continue;
    matches.set(book, match);
    // Druhý výtisk ze zálohy se nesmí schovat za tutéž knihu.
    const rest = byEdition.get(editionKey(match));
    if (rest?.includes(match)) rest.splice(rest.indexOf(match), 1);
  }

  const savedReadings = groupBy(backup.readings, (r) => r.book_id);
  const currentReadings = groupBy(library.readings, (r) => r.book_id);
  const savedQuotes = groupBy(backup.quotes ?? [], (q) => q.book_id);
  const quoteKey = (bookId, q) => `${bookId}|${q.kind}|${q.text}`;
  const currentQuotes = new Set((library.quotes ?? []).map((q) => quoteKey(q.book_id, q)));
  const active = new Set(library.readings.filter((r) => r.status === 'reading').map((r) => r.book_id));

  const items = [];
  let newBooks = 0;
  let newReadings = 0;
  let newQuotes = 0;
  const skipped = [];
  for (const book of backup.books) {
    const readings = savedReadings.get(book.id) ?? [];
    const quotes = savedQuotes.get(book.id) ?? [];
    const existing = matches.get(book);
    if (!existing) {
      items.push({ title: book.title, item: { book, readings, quotes } });
      newBooks += 1;
      newReadings += readings.length;
      newQuotes += quotes.length;
      continue;
    }
    const current = currentReadings.get(existing.id) ?? [];
    const known = matchByCreatedAt(readings, current, sameReading).matches;
    const missing = readings.filter((r) => {
      if (known.has(r) || current.some((c) => sameReading(c, r))) return false;
      if (r.status !== 'reading') return true;
      // Kniha smí mít jen jedno rozečtené čtení.
      if (active.has(existing.id)) {
        skipped.push(book.title);
        return false;
      }
      active.add(existing.id);
      return true;
    });
    const missingQuotes = quotes.filter((q) => !currentQuotes.has(quoteKey(existing.id, q)));
    if (missing.length === 0 && missingQuotes.length === 0) continue;
    items.push({
      title: book.title,
      item: { book_id: existing.id, readings: missing, quotes: missingQuotes },
    });
    newReadings += missing.length;
    newQuotes += missingQuotes.length;
  }

  const bookIds = new Set(backup.books.map((b) => b.id));
  const goalYears = new Set((library.goals ?? []).map((g) => g.year));
  return {
    items,
    newBooks,
    newReadings,
    newQuotes,
    /** Cíle pro roky, které uživatel nemá nastavené. */
    goals: (backup.goals ?? [])
      .filter((g) => !goalYears.has(g.year))
      .map(({ year, target }) => ({ year, target })),
    existingBooks: backup.books.length - newBooks,
    /** Knihy, které už mají jiné rozečtené čtení, takže to ze zálohy nejde přidat. */
    skipped,
    /** Čtení, k nimž v záloze chybí kniha. */
    orphans: backup.readings.filter((r) => !bookIds.has(r.book_id)).length,
  };
}

/**
 * Uloží plán po dávkách. Vadný záznam zdrží jen sám sebe, výpadek sítě obnovu zastaví;
 * po novém porovnání se pokračuje tam, kde skončila.
 * @param {ReturnType<typeof planRestore>['items']} items
 * @param {(items: any[]) => Promise<{ error: unknown }>} save
 * @param {(done: number) => void} [onProgress]
 */
export async function runRestore(items, save, onProgress = () => {}) {
  const result = { books: 0, readings: 0, quotes: 0, problems: [] };

  async function saveAll(part) {
    let error;
    try {
      ({ error } = await save(part.map((p) => p.item)));
    } catch (e) {
      error = e;
    }
    if (!error) {
      for (const { item } of part) {
        if (item.book) result.books += 1;
        result.readings += item.readings.length;
        result.quotes += item.quotes?.length ?? 0;
      }
      return;
    }
    // Bez kódu databáze nejde o vadný záznam (síť, přihlášení), opakovat po jednom nemá smysl.
    const code = /** @type {any} */ (error).code;
    if (isNetworkLikeError(error) || !/^2[23]/.test(code ?? '')) throw error;
    if (part.length === 1) {
      result.problems.push({ title: part[0].title, error: errorText(error, t(
        'Záznam se nepodařilo uložit.',
        'Couldn’t save the record.'
      )) });
      return;
    }
    const half = Math.ceil(part.length / 2);
    await saveAll(part.slice(0, half));
    await saveAll(part.slice(half));
  }

  try {
    for (let i = 0; i < items.length; i += CHUNK) {
      await saveAll(items.slice(i, i + CHUNK));
      onProgress(Math.min(items.length, i + CHUNK));
    }
  } catch (error) {
    return { ...result, stopped: errorText(error, t(
      'Obnova se zastavila.',
      'The restore stopped.'
    )) };
  }
  return { ...result, stopped: null };
}
