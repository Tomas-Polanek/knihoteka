// Univerzální klientský parser pro import knih z Kindle (My Clippings.txt, Amazon GDPR CSV) a Goodreads CSV.
import { normalizeMatchText } from '../../prototype/src/aggregate.mjs';
import { toIsbn13 } from '../../prototype/src/isbn.mjs';
import { isValidIsoDate } from './readingLogic.mjs';
import { t } from './i18n.mjs';

/** Limit sloupce book_quotes.text. */
const MAX_QUOTE_LENGTH = 10000;
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateImportFile(file) {
  if (!file) return { ok: false, error: t('Nebyl vybrán žádný soubor.', 'No file selected.') };
  if (file.size === 0) return { ok: false, error: t(
    'Vybraný soubor je prázdný.',
    'The selected file is empty.'
  ) };
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return { ok: false, error: t(
      'Soubor je příliš velký (maximum je 10 MB).',
      'The file is too big (the maximum is 10 MB).'
    ) };
  }
  const name = String(file.name || '').toLowerCase();
  if (!name.endsWith('.csv') && !name.endsWith('.txt')) {
    return { ok: false, error: t(
      'Podporované jsou pouze soubory .csv (Goodreads / Amazon Kindle) a .txt (My Clippings.txt).',
      'Only .csv (Goodreads / Amazon Kindle) and .txt (My Clippings.txt) files are supported.'
    ) };
  }
  return { ok: true };
}

/** RFC-4180 CSV parser podporující uvozovky, čárky i víceřádkové buňky. */
export function parseCsv(text) {
  const input = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function cleanGoodreadsIsbn(raw) {
  const stripped = String(raw || '')
    .replace(/^=/, '')
    .replace(/["']/g, '')
    .trim();
  return toIsbn13(stripped);
}

// Anglické, české a německé měsíce (bez diakritiky) v pořadí leden až prosinec.
const MONTHS = [
  ['january', 'jan', 'leden', 'ledna', 'januar'],
  ['february', 'feb', 'unor', 'unora', 'februar'],
  ['march', 'mar', 'brezen', 'brezna', 'marz'],
  ['april', 'apr', 'duben', 'dubna'],
  ['may', 'kveten', 'kvetna', 'mai'],
  ['june', 'jun', 'cerven', 'cervna', 'juni'],
  ['july', 'jul', 'cervenec', 'cervence', 'juli'],
  ['august', 'aug', 'srpen', 'srpna'],
  ['september', 'sep', 'sept', 'zari'],
  ['october', 'oct', 'rijen', 'rijna', 'oktober'],
  ['november', 'nov', 'listopad', 'listopadu'],
  ['december', 'dec', 'prosinec', 'prosince', 'dezember'],
];

function toIsoDate(y, m, d) {
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return Number(y) >= 1900 && isValidIsoDate(iso) ? iso : null;
}

/** Datum z exportu jako místní den; neplatné nebo nerozpoznané vrátí `null`. */
export function parseDateToIso(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;

  // Čas s časovou zónou (Amazon) patří ke dni podle zóny uživatele.
  const zoned = s.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)\s*(Z|UTC|[+-]\d{2}:?\d{2})$/i);
  if (zoned) {
    const zone = /^(z|utc)$/i.test(zoned[3]) ? 'Z' : zoned[3].replace(/^(.\d{2}):?/, '$1:');
    const dt = new Date(`${zoned[1]}T${zoned[2]}${zone}`);
    return Number.isNaN(dt.getTime())
      ? null
      : toIsoDate(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
  }

  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return toIsoDate(m[1], m[2], m[3]);
  m = s.match(/\b(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
  if (m) return toIsoDate(m[3], m[2], m[1]);
  // S lomítky píší data Goodreads i Amazon po americku (měsíc/den/rok).
  m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return Number(m[1]) > 12 ? toIsoDate(m[3], m[2], m[1]) : toIsoDate(m[3], m[1], m[2]);

  const text = normalizeMatchText(s);
  const monthOf = (name) => MONTHS.findIndex((names) => names.includes(name)) + 1;
  m = text.match(/\b(\d{1,2}) ([a-z]+) (\d{4})\b/);
  if (m && monthOf(m[2])) return toIsoDate(m[3], monthOf(m[2]), m[1]);
  m = text.match(/\b([a-z]+) (\d{1,2}) (\d{4})\b/);
  if (m && monthOf(m[1])) return toIsoDate(m[3], monthOf(m[1]), m[2]);
  return null;
}

/** Rozdělí autory z Kindle: „Čapek, Karel“ → „Karel Čapek“, „A B; C D“ → dva autoři. */
export function parseKindleAuthors(raw) {
  return String(raw || '')
    .split(';')
    .flatMap((part) => {
      const pieces = part.split(',').map((p) => p.trim()).filter(Boolean);
      if (pieces.length !== 2) return pieces;
      const [first, second] = pieces;
      if (/^(jr|sr|ii|iii|iv)\.?$/i.test(second)) return [`${first} ${second}`];
      const isList = first.includes(' ') && second.includes(' ');
      return isList ? pieces : [`${second} ${first}`];
    });
}

function parseGoodreadsBinding(raw) {
  const b = String(raw || '').toLowerCase();
  if (!b.trim()) return null;
  if (/kindle|ebook|e-book|nook/.test(b)) return 'ebook';
  if (/audio|audible/.test(b)) return 'audio';
  if (/paperback|hardcover|hardback|binding|board/.test(b)) return 'print';
  return null;
}

function parseGoodreadsCsv(rows) {
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (name) => headers.indexOf(name);

  const iTitle = idx('title');
  const iAuthor = idx('author');
  const iIsbn13 = idx('isbn13');
  const iIsbn = idx('isbn');
  const iRating = idx('my rating');
  const iPublisher = idx('publisher');
  const iPages = idx('number of pages');
  const iYear = idx('year published');
  const iOrigYear = idx('original publication year');
  const iDateRead = idx('date read');
  const iShelf = idx('exclusive shelf');
  const iReview = idx('my review');
  const iBinding = idx('binding');

  const items = [];
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const title = (cols[iTitle] || '').trim();
    if (!title) continue;

    const author = iAuthor >= 0 ? (cols[iAuthor] || '').trim() : '';
    const isbn13 =
      (iIsbn13 >= 0 ? cleanGoodreadsIsbn(cols[iIsbn13]) : null) ||
      (iIsbn >= 0 ? cleanGoodreadsIsbn(cols[iIsbn]) : null);

    const rawRating = iRating >= 0 ? Number(cols[iRating]) : 0;
    const rating =
      Number.isFinite(rawRating) && rawRating >= 1 && rawRating <= 5
        ? Math.round(rawRating * 2)
        : null;

    const rawPages = iPages >= 0 ? Number(cols[iPages]) : 0;
    const pages = Number.isInteger(rawPages) && rawPages > 0 ? rawPages : null;

    const rawYear = Number((iYear >= 0 && cols[iYear]) || (iOrigYear >= 0 && cols[iOrigYear]) || 0);
    const publishYear = Number.isInteger(rawYear) && rawYear >= 1400 && rawYear <= 2100 ? rawYear : null;

    const shelf = iShelf >= 0 ? (cols[iShelf] || '').trim().toLowerCase() : '';
    let status = 'none';
    let wantToRead = false;
    if (shelf === 'read') status = 'finished';
    else if (shelf === 'currently-reading') status = 'reading';
    else if (shelf === 'to-read') wantToRead = true;

    const finishedOn = iDateRead >= 0 ? parseDateToIso(cols[iDateRead]) : null;
    const publisher = iPublisher >= 0 ? (cols[iPublisher] || '').trim() || null : null;
    const note = iReview >= 0 ? (cols[iReview] || '').trim() || null : null;

    items.push({
      id: `gr-${r}`,
      title,
      authors: author ? [author] : [],
      isbn13,
      publisher,
      publishYear,
      pages,
      status,
      wantToRead,
      startedOn: null,
      finishedOn,
      rating,
      note,
      statusKnown: true,
      format: iBinding >= 0 ? parseGoodreadsBinding(cols[iBinding]) : null,
      place: null,
    });
  }

  return { format: 'goodreads-csv', items };
}

/** Druhý řádek výpisku: „- Your Highlight on page 12 | Location 180-182 | Added on …“. */
function parseClippingMeta(line) {
  const meta = normalizeMatchText(line.split('|').slice(0, -1).join(' | ') || line);
  const num = (re) => {
    const m = meta.match(re);
    return m ? Number(m[1]) : null;
  };
  return {
    kind: /\b(note|notiz|poznamka)\b/.test(meta) ? 'note' : 'quote',
    page: num(/\b(?:page|seite|strana|strane|str) (\d{1,6})\b/),
    location: num(/\b(?:location|loc|position|pozice|pozici|umisteni) (\d{1,8})\b/),
  };
}

/**
 * Opravené zvýraznění zapíše Kindle jako další, takže v souboru zůstane i to staré.
 * Zahodí text, který je celý obsažený v jiném zvýraznění ze stejného místa.
 */
function dropReplacedQuotes(quotes) {
  const near = (a, b) =>
    a.location != null && b.location != null
      ? Math.abs(a.location - b.location) <= 5
      : a.page != null && a.page === b.page;
  const kept = quotes.filter(
    (q) =>
      q.kind === 'note' ||
      !quotes.some((o) => o.kind === q.kind && o.text !== q.text && near(o, q) && o.text.includes(q.text))
  );
  // Stejný text podruhé by databáze stejně přeskočila.
  return [...new Map(kept.map((q) => [`${q.kind}|${q.text}`, q])).values()];
}

function parseKindleClippings(text) {
  const blocks = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/={5,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const byKey = new Map();

  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) continue;

    // První řádek: "Název knihy (Autor)"
    const header = lines[0].replace(/^\uFEFF/, '');
    let title = header;
    let author = '';
    const m = header.match(/^(.*)\(([^()]+)\)\s*$/);
    if (m && m[1].trim()) {
      title = m[1].trim();
      author = m[2].trim();
    }

    // Datum je v poslední části druhého řádku („… | Added on …“), v jazyce čtečky.
    const dateIso = parseDateToIso(lines[1].split('|').pop());

    const authors = parseKindleAuthors(author);
    const quote = lines.slice(2).join('\n').trim().slice(0, MAX_QUOTE_LENGTH);
    const key = normalizeBookKey(title, authors);

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        id: `clip-${byKey.size + 1}`,
        title,
        authors,
        isbn13: null,
        publisher: null,
        publishYear: null,
        pages: null,
        // Výpisek, otevření ani nákup neznamená, že je kniha dočtená.
        status: 'none',
        statusKnown: false,
        wantToRead: false,
        startedOn: dateIso,
        finishedOn: dateIso,
        rating: null,
        note: null,
        quotes: [],
        format: null,
        place: 'Kindle',
      };
      byKey.set(key, entry);
    } else {
      if (dateIso) {
        if (!entry.startedOn || dateIso < entry.startedOn) entry.startedOn = dateIso;
        if (!entry.finishedOn || dateIso > entry.finishedOn) entry.finishedOn = dateIso;
      }
    }
    if (quote) entry.quotes.push({ ...parseClippingMeta(lines[1]), text: quote });
  }

  const items = Array.from(byKey.values(), (item) => ({
    ...item,
    quotes: dropReplacedQuotes(item.quotes),
  }));

  return { format: 'kindle-clippings', items };
}

function parseAmazonKindleCsv(rows) {
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  // Záleží na pořadí kandidátů, ne sloupců. Datum nákupu o čtení nic neříká.
  const usable = headers.map((h) => (/order|purchase/.test(h) ? '' : h));
  const findCol = (...candidates) => {
    for (const c of candidates) {
      const exact = usable.indexOf(c);
      const i = exact >= 0 ? exact : usable.findIndex((h) => h.includes(c));
      if (i >= 0) return i;
    }
    return -1;
  };

  const iTitle = findCol('product name', 'resource name', 'book title', 'title');
  const iAuthor = findCol('author', 'creator');
  const iIsbn = findCol('isbn13', 'isbn');
  const iDate = findCol('end_timestamp', 'end time', 'read date', 'date read', 'last_read', 'timestamp', 'date');
  const iStart = findCol('start_timestamp', 'start time');

  if (iTitle < 0) {
    return { format: 'unknown', items: [] };
  }

  const byKey = new Map();
  for (let r = 1; r < rows.length; r++) {
    const cols = rows[r];
    const title = (cols[iTitle] || '').trim();
    if (!title || /^not available$/i.test(title)) continue;

    const author = iAuthor >= 0 ? (cols[iAuthor] || '').trim() : '';
    const isbn13 = iIsbn >= 0 ? cleanGoodreadsIsbn(cols[iIsbn]) : null;
    const authors = parseKindleAuthors(author);
    const dateIso = iDate >= 0 ? parseDateToIso(cols[iDate]) : null;
    const startIso = (iStart >= 0 ? parseDateToIso(cols[iStart]) : null) ?? dateIso;
    const key = isbn13 || normalizeBookKey(title, authors);

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        id: `amz-${byKey.size + 1}`,
        title,
        authors,
        isbn13,
        publisher: null,
        publishYear: null,
        pages: null,
        // Výpisek, otevření ani nákup neznamená, že je kniha dočtená.
        status: 'none',
        statusKnown: false,
        wantToRead: false,
        startedOn: startIso,
        finishedOn: dateIso,
        rating: null,
        note: null,
        format: null,
        place: 'Kindle',
      };
      byKey.set(key, entry);
    } else {
      if (startIso && (!entry.startedOn || startIso < entry.startedOn)) entry.startedOn = startIso;
      if (dateIso && (!entry.finishedOn || dateIso > entry.finishedOn)) entry.finishedOn = dateIso;
    }
  }

  return { format: 'amazon-kindle-csv', items: Array.from(byKey.values()) };
}

export function normalizeBookKey(title, authors = []) {
  const t = normalizeMatchText(title) || String(title || '').trim();
  // U „Čapek, Karel“ je příjmení před čárkou, jinak na konci.
  const surname = normalizeMatchText(String(authors[0] || '').split(',')[0]).split(' ').pop();
  return `${t}|${surname}`;
}

/**
 * Vybere z hledání záznam, který je opravdu touž knihou: stejné ISBN, nebo shodný název
 * i příjmení autora. První výsledek bez kontroly bývá jiná kniha nebo jiný díl série.
 */
export function findMatchingCandidate(item, candidates) {
  if (item.isbn13) return candidates.find((c) => c.isbn13 === item.isbn13) ?? null;
  if (!item.authors.length) return null;
  // Goodreads i Kindle připisují za název závorku se sérií: „Duna (Duna, #1)“.
  const bareTitle = item.title.replace(/\s*[([][^)\]]*[)\]]\s*$/, '');
  const surnames = (authors) => authors.map((a) => normalizeBookKey('', [a]));
  const wanted = surnames(item.authors);
  return (
    candidates.find(
      (c) =>
        [item.title, bareTitle].some((t) => normalizeBookKey(t) === normalizeBookKey(c.title)) &&
        surnames(c.authors || []).some((s) => wanted.includes(s))
    ) ?? null
  );
}

/** Automaticky rozpozná formát (Goodreads CSV, Kindle My Clippings.txt, Amazon Kindle CSV) a naparsuje knihy. */
export function parseImportText(text, fileName = '') {
  const raw = String(text || '');
  if (!raw.trim()) return { format: 'unknown', items: [] };

  const lowerName = String(fileName || '').toLowerCase();
  if (lowerName.endsWith('.txt') || raw.includes('==========')) {
    const res = parseKindleClippings(raw);
    if (res.items.length > 0) return res;
  }

  const rows = parseCsv(raw);
  if (rows.length >= 2) {
    const headerLine = rows[0].map((h) => h.trim().toLowerCase());
    if (headerLine.includes('title') && headerLine.includes('exclusive shelf')) {
      return parseGoodreadsCsv(rows);
    }
    const amz = parseAmazonKindleCsv(rows);
    if (amz.items.length > 0) return amz;
  }

  return { format: 'unknown', items: [] };
}

/** Označí položky, které už uživatel v knihovně má (podle ISBN-13 nebo normalizovaného názvu + příjmení autora). */
export function markDuplicateImportItems(items, existingBooks) {
  const existingIsbns = new Map();
  const existingKeys = new Map();
  const existingTitles = new Map();

  for (const b of existingBooks || []) {
    if (b.isbn13) existingIsbns.set(b.isbn13, b);
    existingKeys.set(normalizeBookKey(b.title, b.authors || []), b);
    existingTitles.set(normalizeBookKey(b.title, []), b);
  }

  return items.map((item) => {
    const existing =
      (item.isbn13 && existingIsbns.get(item.isbn13)) ||
      existingKeys.get(normalizeBookKey(item.title, item.authors)) ||
      (item.authors.length === 0 && existingTitles.get(normalizeBookKey(item.title, [])));
    return { ...item, isDuplicate: Boolean(existing), existingId: existing?.id };
  });
}
