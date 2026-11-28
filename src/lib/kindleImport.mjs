// Univerzální klientský parser pro import knih z Kindle (My Clippings.txt, Amazon GDPR CSV) a Goodreads CSV.
import { toIsbn13 } from '../../prototype/src/isbn.mjs';

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateImportFile(file) {
  if (!file) return { ok: false, error: 'Nebyl vybrán žádný soubor.' };
  if (file.size === 0) return { ok: false, error: 'Vybraný soubor je prázdný.' };
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return { ok: false, error: 'Soubor je příliš velký (maximum je 10 MB).' };
  }
  const name = String(file.name || '').toLowerCase();
  if (!name.endsWith('.csv') && !name.endsWith('.txt')) {
    return { ok: false, error: 'Podporované jsou pouze soubory .csv (Goodreads / Amazon Kindle) a .txt (My Clippings.txt).' };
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

function parseDateToIso(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  // YYYY-MM-DD nebo YYYY/MM/DD
  const ymd = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (ymd) {
    const [, y, m, d] = ymd;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  // ISO timestamp nebo anglické datum z Kindle Clippings (např. "Monday, November 25, 2024 8:15:00 PM")
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    const y = dt.getUTCFullYear();
    if (y >= 1990 && y <= 2100) {
      return `${y}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    }
  }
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

    const rawYear = Number((iOrigYear >= 0 && cols[iOrigYear]) || (iYear >= 0 && cols[iYear]) || 0);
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
      format: 'ebook',
      place: 'Kindle',
    });
  }

  return { format: 'goodreads-csv', items };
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

    // Druhý řádek obsahuje datum za "Added on " nebo "Přidáno "
    const metaLine = lines[1];
    let dateIso = null;
    const dateMatch = metaLine.match(/(?:Added on|Přidáno dne|Přidáno)\s+(.+)$/i);
    if (dateMatch) {
      dateIso = parseDateToIso(dateMatch[1]);
    }

    const quote = lines.slice(2).join(' ').trim();
    const key = normalizeBookKey(title, author ? [author] : []);

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        id: `clip-${byKey.size + 1}`,
        title,
        authors: author ? [author] : [],
        isbn13: null,
        publisher: null,
        publishYear: null,
        pages: null,
        status: 'finished',
        wantToRead: false,
        startedOn: dateIso,
        finishedOn: dateIso,
        rating: null,
        quotes: [],
        format: 'ebook',
        place: 'Kindle',
      };
      byKey.set(key, entry);
    } else {
      if (dateIso) {
        if (!entry.startedOn || dateIso < entry.startedOn) entry.startedOn = dateIso;
        if (!entry.finishedOn || dateIso > entry.finishedOn) entry.finishedOn = dateIso;
      }
    }
    if (quote && entry.quotes.length < 5) {
      entry.quotes.push(quote);
    }
  }

  const items = Array.from(byKey.values()).map(({ quotes, ...rest }) => ({
    ...rest,
    note: quotes.length > 0 ? `Výpisky z Kindle:\n• ${quotes.join('\n• ')}` : null,
  }));

  return { format: 'kindle-clippings', items };
}

function parseAmazonKindleCsv(rows) {
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const findCol = (...candidates) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const iTitle = findCol('product name', 'resource name', 'book title', 'title');
  const iAuthor = findCol('author', 'creator');
  const iIsbn = findCol('isbn13', 'isbn');
  const iDate = findCol('end_timestamp', 'end time', 'read date', 'date read', 'last_read', 'timestamp', 'order date', 'date');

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
    const dateIso = iDate >= 0 ? parseDateToIso(cols[iDate]) : null;
    const key = isbn13 || normalizeBookKey(title, author ? [author] : []);

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        id: `amz-${byKey.size + 1}`,
        title,
        authors: author ? [author] : [],
        isbn13,
        publisher: null,
        publishYear: null,
        pages: null,
        status: 'finished',
        wantToRead: false,
        startedOn: dateIso,
        finishedOn: dateIso,
        rating: null,
        note: null,
        format: 'ebook',
        place: 'Kindle',
      };
      byKey.set(key, entry);
    } else if (dateIso) {
      if (!entry.startedOn || dateIso < entry.startedOn) entry.startedOn = dateIso;
      if (!entry.finishedOn || dateIso > entry.finishedOn) entry.finishedOn = dateIso;
    }
  }

  return { format: 'amazon-kindle-csv', items: Array.from(byKey.values()) };
}

export function normalizeBookKey(title, authors = []) {
  const norm = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const t = norm(title);
  const a = authors.length > 0 ? norm(authors[0]).split(' ').pop() || '' : '';
  return `${t}|${a}`;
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
  const existingIsbns = new Set();
  const existingKeys = new Set();
  const existingTitles = new Set();

  for (const b of existingBooks || []) {
    if (b.isbn13) existingIsbns.add(b.isbn13);
    existingKeys.add(normalizeBookKey(b.title, b.authors || []));
    existingTitles.add(normalizeBookKey(b.title, []));
  }

  return items.map((item) => {
    const isDuplicate =
      (item.isbn13 && existingIsbns.has(item.isbn13)) ||
      existingKeys.has(normalizeBookKey(item.title, item.authors)) ||
      (item.authors.length === 0 && existingTitles.has(normalizeBookKey(item.title, [])));
    return { ...item, isDuplicate };
  });
}
