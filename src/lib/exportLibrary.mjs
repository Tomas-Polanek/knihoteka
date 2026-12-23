// Export uživatelské knihovny a historie čtení do JSON zálohy a CSV (UTF-8 BOM pro Excel).

function escapeCsvCell(value) {
  let str = value == null ? "" : String(value);
  // Excel by text začínající těmito znaky spustil jako vzorec; čísla (i záporná) zůstávají čísly.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(str)) str = `'${str}`;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Vytvoří kompletní JSON zálohu knih, čtení a metadat exportu. */
export function buildJsonBackup({ books = [], readings = [], quotes = [], goals = [], username = null, exportedAt = new Date().toISOString() } = {}) {
  const payload = {
    app: "knihoteka",
    schemaVersion: 1,
    exportedAt,
    username,
    counts: {
      books: books.length,
      readings: readings.length,
      quotes: quotes.length,
    },
    books,
    readings,
    quotes,
    goals,
  };
  return JSON.stringify(payload, null, 2);
}

/** Vytvoří CSV export (UTF-8 s BOM pro Excel) se sloučeným přehledem knih a jejich posledního/nejlepšího čtení. */
export function buildCsvExport({ books = [], readings = [] } = {}) {
  const readingsByBook = new Map();
  for (const r of readings) {
    const list = readingsByBook.get(r.book_id);
    if (list) list.push(r);
    else readingsByBook.set(r.book_id, [r]);
  }

  const headers = [
    "Název",
    "Autoři",
    "ISBN-13",
    "Rok vydání",
    "Strany",
    "Formát",
    "Nakladatel",
    "Série",
    "Díl série",
    "Žánry",
    "Štítky",
    "Stav",
    "Chci číst",
    "Počet dočtení",
    "Naposledy dočteno",
    "Průměrné hodnocení",
    "Místo čtení",
    "Poznámka",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const b of books) {
    const rs = readingsByBook.get(b.id) ?? [];
    const finished = rs.filter((r) => r.status === "finished");
    const active = rs.find((r) => r.status === "reading");
    const abandoned = rs.find((r) => r.status === "abandoned");

    const status = active
      ? "Rozečteno"
      : finished.length > 0
      ? "Dočteno"
      : abandoned
      ? "Odloženo"
      : b.want_to_read
      ? "Chci číst"
      : "Knihovna";

    const lastFinished = finished
      .map((r) => r.finished_on)
      .filter(Boolean)
      .sort()
      .pop() ?? "";

    const ratings = rs.map((r) => r.rating).filter((x) => typeof x === "number" && Number.isFinite(x));
    const avgRating =
      ratings.length > 0
        ? (Math.round((ratings.reduce((s, x) => s + x, 0) / ratings.length) * 10) / 10).toString().replace(".", ",")
        : "";

    const latestWithPlace = rs.find((r) => r.place)?.place ?? "";
    const latestNote = b.note || rs.find((r) => r.note)?.note || "";

    const row = [
      b.title ?? "",
      Array.isArray(b.authors) ? b.authors.join("; ") : "",
      b.isbn13 ?? "",
      b.publish_year ?? "",
      b.pages ?? "",
      b.format === "ebook" ? "E-kniha" : b.format === "audio" ? "Audiokniha" : "Tištěná",
      b.publisher ?? "",
      b.series ?? "",
      b.series_index ?? "",
      Array.isArray(b.genres) ? b.genres.join("; ") : "",
      Array.isArray(b.tags) ? b.tags.join("; ") : "",
      status,
      b.want_to_read ? "Ano" : "Ne",
      finished.length,
      lastFinished,
      avgRating,
      latestWithPlace,
      latestNote,
    ];
    lines.push(row.map(escapeCsvCell).join(","));
  }

  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
