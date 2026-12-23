import { errorText } from "./errorText.mjs";
import { t } from "./i18n.mjs";

const CZECH_MONTHS_STANDALONE = [
  "leden",
  "únor",
  "březen",
  "duben",
  "květen",
  "červen",
  "červenec",
  "srpen",
  "září",
  "říjen",
  "listopad",
  "prosinec",
];

const CZECH_MONTHS_GENITIVE = [
  "ledna",
  "února",
  "března",
  "dubna",
  "května",
  "června",
  "července",
  "srpna",
  "září",
  "října",
  "listopadu",
  "prosince",
];

const ENGLISH_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Samostatný název měsíce (1–12): „červen“ / “June”. */
export function monthName(month) {
  return t(CZECH_MONTHS_STANDALONE, ENGLISH_MONTHS)[month - 1];
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH_RE = /^(\d{4})-(\d{2})$/;

function getLocalTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Ověří, že řetězec je platné kalendářní datum ve formátu YYYY-MM-DD.
 * @param {unknown} isoDate
 * @returns {boolean}
 */
export function isValidIsoDate(isoDate) {
  if (typeof isoDate !== "string") return false;
  const m = ISO_DATE_RE.exec(isoDate.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Převede "YYYY-MM-DD" nebo "YYYY-MM" na "červen 2024" / "June 2024".
 * @param {string} isoDateOrMonth
 * @returns {string}
 */
export function formatMonthFromIso(isoDateOrMonth) {
  if (typeof isoDateOrMonth !== "string") return "";
  const trimmed = isoDateOrMonth.trim();
  const fullMatch = ISO_DATE_RE.exec(trimmed);
  const monthMatch = fullMatch || ISO_MONTH_RE.exec(trimmed);
  if (!monthMatch) return isoDateOrMonth;
  const year = Number(monthMatch[1]);
  const month = Number(monthMatch[2]);
  const name = monthName(month);
  if (!name) return isoDateOrMonth;
  return `${name} ${year}`;
}

/**
 * Naformátuje datum čtení podle přesnosti:
 * - "day": "15. června 2024" / "15 June 2024"
 * - "month": "červen 2024"
 * - "year": "2024"
 * @param {string | null | undefined} isoDate
 * @param {"day" | "month" | "year"} [precision]
 * @returns {string}
 */
export function formatReadingDate(isoDate, precision = "day") {
  if (typeof isoDate !== "string" || !isoDate.trim()) return "";
  const trimmed = isoDate.trim();

  if (precision === "year") {
    const yearMatch = /^(\d{4})(?:-\d{2}(?:-\d{2})?)?$/.exec(trimmed);
    if (yearMatch) return yearMatch[1];
    return trimmed;
  }

  if (precision === "month") {
    const formatted = formatMonthFromIso(trimmed);
    return formatted || trimmed;
  }

  const m = ISO_DATE_RE.exec(trimmed);
  if (!m) return trimmed;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const name = t(CZECH_MONTHS_GENITIVE, ENGLISH_MONTHS)[month - 1];
  if (!name) return trimmed;
  return t(`${day}. ${name} ${year}`, `${day} ${name} ${year}`);
}

/**
 * Sestaví uložené ISO datum (YYYY-MM-DD) podle vybrané přesnosti.
 * @param {"day" | "month" | "year"} precision
 * @param {{ dayIso?: string; year?: number; month?: number; todayIso?: string }} [options]
 * @returns {string}
 */
export function buildDateForPrecision(precision, options = {}) {
  const todayIso =
    options.todayIso && isValidIsoDate(options.todayIso)
      ? options.todayIso
      : getLocalTodayIso();
  const currentYear = Number(todayIso.slice(0, 4));
  const currentMonth = Number(todayIso.slice(5, 7));

  if (precision === "day") {
    return options.dayIso && isValidIsoDate(options.dayIso)
      ? options.dayIso
      : todayIso;
  }

  const year =
    typeof options.year === "number" && Number.isInteger(options.year)
      ? options.year
      : currentYear;

  if (precision === "year") {
    return `${year}-01-01`;
  }

  const rawMonth =
    typeof options.month === "number" && Number.isInteger(options.month)
      ? options.month
      : currentMonth;
  const boundedMonth =
    year === currentYear
      ? Math.min(Math.max(1, rawMonth), currentMonth)
      : Math.min(12, Math.max(1, rawMonth));
  return `${year}-${String(boundedMonth).padStart(2, "0")}-01`;
}

function parseOptionalInt(raw) {
  if (raw === null || raw === undefined) return { empty: true, value: null, valid: true };
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || !Number.isInteger(raw)) {
      return { empty: false, value: null, valid: false };
    }
    return { empty: false, value: raw, valid: true };
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return { empty: true, value: null, valid: true };
    if (!/^-?\d+$/.test(trimmed)) {
      return { empty: false, value: null, valid: false };
    }
    const n = Number(trimmed);
    return { empty: false, value: n, valid: Number.isSafeInteger(n) };
  }
  return { empty: false, value: null, valid: false };
}

/**
 * Obousměrná synchronizace průběhu ze zadaného počtu stran.
 * @param {number | string | null | undefined} rawPages
 * @param {number | null | undefined} totalPages
 * @returns {{ progress_pages: number | null; progress_pct: number | null | undefined }}
 */
export function syncProgressFromPages(rawPages, totalPages) {
  const parsed = parseOptionalInt(rawPages);
  const hasTotal = typeof totalPages === "number" && Number.isFinite(totalPages) && totalPages > 0;

  if (parsed.empty || !parsed.valid || parsed.value === null || parsed.value < 0) {
    return {
      progress_pages: null,
      progress_pct: hasTotal ? null : undefined,
    };
  }

  const pages = parsed.value;
  if (!hasTotal) {
    return { progress_pages: pages, progress_pct: undefined };
  }

  const pct = Math.min(100, Math.max(0, Math.round((pages / totalPages) * 100)));
  return { progress_pages: pages, progress_pct: pct };
}

/**
 * Obousměrná synchronizace průběhu ze zadaných procent (0..100).
 * @param {number | string | null | undefined} rawPct
 * @param {number | null | undefined} totalPages
 * @returns {{ progress_pages: number | null | undefined; progress_pct: number | null }}
 */
export function syncProgressFromPct(rawPct, totalPages) {
  const parsed = parseOptionalInt(rawPct);
  const hasTotal = typeof totalPages === "number" && Number.isFinite(totalPages) && totalPages > 0;

  if (parsed.empty || !parsed.valid || parsed.value === null) {
    return {
      progress_pages: hasTotal ? null : undefined,
      progress_pct: null,
    };
  }

  const pct = parsed.value;
  if (!hasTotal) {
    return { progress_pages: undefined, progress_pct: pct };
  }

  const clampedPct = Math.min(100, Math.max(0, pct));
  const pages = Math.min(totalPages, Math.max(0, Math.round((clampedPct / 100) * totalPages)));
  return { progress_pages: pages, progress_pct: pct };
}

/**
 * Procento přečtení. Známe-li stranu i rozsah knihy, počítá se z nich, protože uložené
 * procento po změně počtu stran neplatí.
 * @param {{ progress_pages?: number | null; progress_pct?: number | null }} reading
 * @param {number | null | undefined} totalPages
 * @returns {number | null}
 */
export function computeProgressPct(reading, totalPages) {
  const fromPages = syncProgressFromPages(reading.progress_pages, totalPages).progress_pct;
  return fromPages ?? reading.progress_pct ?? null;
}

/**
 * Krok postupu pro jedno klepnutí: strany, nebo procenta u audioknih a knih vedených v procentech.
 * @param {{ format?: string; pages: number | null }} book
 * @param {{ progress_pages: number | null; progress_pct: number | null }} progress
 * @returns {"pages" | "pct"}
 */
export function progressUnit(book, progress) {
  if (progress.progress_pages != null) return "pages";
  return book.format === "audio" || (!book.pages && progress.progress_pct != null) ? "pct" : "pages";
}

/** Posune postup o `step` stran nebo procent, nejvýš na konec knihy. */
export function bumpProgress(book, progress, step) {
  if (progressUnit(book, progress) === "pct") {
    return { progress_pages: null, progress_pct: Math.min(100, (progress.progress_pct ?? 0) + step) };
  }
  const start =
    progress.progress_pages ??
    (book.pages && progress.progress_pct ? Math.round((progress.progress_pct / 100) * book.pages) : 0);
  const pages = book.pages ? Math.max(start, Math.min(book.pages, start + step)) : start + step;
  return {
    progress_pages: pages,
    progress_pct: syncProgressFromPages(pages, book.pages).progress_pct ?? null,
  };
}

/**
 * Zapnuté datum začátku ve formuláři čtení. Nové dočtené čtení ho nemá, jinak by dnešní
 * začátek nedovolil dřívější dočtení. Volba uživatele i uložené čtení mají přednost.
 * @param {{ choice: boolean | null; editing: { started_on: string | null } | null; status: string }} options
 * @returns {boolean}
 */
export function resolveHasStartedOn({ choice, editing, status }) {
  if (choice !== null) return choice;
  if (editing) return editing.started_on != null;
  return status !== "finished";
}

/**
 * Zvaliduje a normalizuje payload pro vložení nebo úpravu záznamu v tabulce `readings`.
 * @param {{
 *   book_id: number;
 *   status: string;
 *   started_on?: string | null;
 *   finished_on?: string | null;
 *   date_precision?: string | null;
 *   progress_pages?: number | string | null;
 *   progress_pct?: number | string | null;
 *   place?: string | null;
 *   rating?: number | null;
 *   note?: string | null;
 * }} input
 * @param {{ bookPages?: number | null; hasOtherActiveReading?: boolean; todayIso?: string }} [options]
 * @returns {{ ok: true; payload: {
 *   book_id: number;
 *   status: "reading" | "finished" | "abandoned";
 *   started_on: string | null;
 *   finished_on: string | null;
 *   date_precision: "day" | "month" | "year";
 *   progress_pages: number | null;
 *   progress_pct: number | null;
 *   place: string | null;
 *   rating: number | null;
 *   note: string | null;
 * } } | { ok: false; error: string }}
 */
export function normalizeReadingPayload(input, options = {}) {
  const todayIso =
    options.todayIso && isValidIsoDate(options.todayIso)
      ? options.todayIso
      : getLocalTodayIso();
  const bookPages =
    typeof options.bookPages === "number" && Number.isFinite(options.bookPages) && options.bookPages > 0
      ? options.bookPages
      : null;

  if (!input || !Number.isInteger(input.book_id) || input.book_id <= 0) {
    return { ok: false, error: t(
      "Chybí platný identifikátor knihy.",
      "The book ID is missing or invalid."
    ) };
  }

  const status = input.status;
  if (status !== "reading" && status !== "finished" && status !== "abandoned") {
    return { ok: false, error: t("Neplatný stav čtení.", "Invalid reading status.") };
  }

  if (status === "reading" && options.hasOtherActiveReading) {
    return {
      ok: false,
      error: t(
        "Tuto knihu už máš rozečtenou. Nejprve stávající čtení dočti nebo odlož.",
        "You’re already reading this book. Finish the current reading or set it aside first."
      ),
    };
  }

  let startedOn = null;
  if (typeof input.started_on === "string" && input.started_on.trim() !== "") {
    const candidate = input.started_on.trim();
    if (!isValidIsoDate(candidate)) {
      return { ok: false, error: t("Neplatné datum začátku čtení.", "Invalid start date.") };
    }
    if (candidate > todayIso) {
      return { ok: false, error: t(
        "Datum začátku čtení nemůže být v budoucnosti.",
        "The start date can’t be in the future."
      ) };
    }
    startedOn = candidate;
  }

  let datePrecision = "day";
  if (status === "finished") {
    const p = input.date_precision ?? "day";
    if (p !== "day" && p !== "month" && p !== "year") {
      return { ok: false, error: t(
        "Neplatná přesnost data dočtení.",
        "Invalid finish date precision."
      ) };
    }
    datePrecision = p;
  }

  let finishedOn = null;
  if (status === "finished") {
    const rawFinished =
      typeof input.finished_on === "string" ? input.finished_on.trim() : "";
    if (!rawFinished) {
      return { ok: false, error: t(
        "U dočtené knihy zadej datum dočtení.",
        "Enter a finish date for a finished book."
      ) };
    }
    if (!isValidIsoDate(rawFinished)) {
      return { ok: false, error: t("Neplatné datum dočtení.", "Invalid finish date.") };
    }

    if (datePrecision === "day") {
      if (rawFinished > todayIso) {
        return { ok: false, error: t(
          "Datum dočtení nemůže být v budoucnosti.",
          "The finish date can’t be in the future."
        ) };
      }
      if (startedOn && rawFinished < startedOn) {
        return {
          ok: false,
          error: t(
            "Datum dočtení nemůže být před datem začátku čtení.",
            "The finish date can’t be before the start date."
          ),
        };
      }
      finishedOn = rawFinished;
    } else if (datePrecision === "month") {
      const finYm = rawFinished.slice(0, 7);
      const todayYm = todayIso.slice(0, 7);
      if (finYm > todayYm) {
        return { ok: false, error: t(
          "Měsíc dočtení nemůže být v budoucnosti.",
          "The finish month can’t be in the future."
        ) };
      }
      if (startedOn) {
        const startYm = startedOn.slice(0, 7);
        if (finYm < startYm) {
          return {
            ok: false,
            error: t(
              "Měsíc dočtení nemůže být před začátkem čtení.",
              "The finish month can’t be before the start date."
            ),
          };
        }
      }
      let candidate = rawFinished > todayIso ? todayIso : rawFinished;
      if (startedOn && candidate < startedOn) {
        candidate = startedOn;
      }
      finishedOn = candidate;
    } else {
      const finY = rawFinished.slice(0, 4);
      const todayY = todayIso.slice(0, 4);
      if (finY > todayY) {
        return { ok: false, error: t(
          "Rok dočtení nemůže být v budoucnosti.",
          "The finish year can’t be in the future."
        ) };
      }
      if (startedOn) {
        const startY = startedOn.slice(0, 4);
        if (finY < startY) {
          return {
            ok: false,
            error: t(
              "Rok dočtení nemůže být před rokem začátku čtení.",
              "The finish year can’t be before the start year."
            ),
          };
        }
      }
      let candidate = rawFinished > todayIso ? todayIso : rawFinished;
      if (startedOn && candidate < startedOn) {
        candidate = startedOn;
      }
      finishedOn = candidate;
    }
  }

  const parsedPages = parseOptionalInt(input.progress_pages);
  if (!parsedPages.valid) {
    return {
      ok: false,
      error: t(
        "Počet přečtených stran musí být nezáporné celé číslo.",
        "The number of pages read must be zero or a positive whole number."
      ),
    };
  }
  if (parsedPages.value !== null && parsedPages.value < 0) {
    return {
      ok: false,
      error: t(
        "Počet přečtených stran musí být nezáporné celé číslo.",
        "The number of pages read must be zero or a positive whole number."
      ),
    };
  }
  if (bookPages && parsedPages.value !== null && parsedPages.value > bookPages) {
    return {
      ok: false,
      error: t(
        "Počet přečtených stran nemůže přesáhnout rozsah knihy.",
        "You can’t have read more pages than the book has."
      ),
    };
  }

  const parsedPct = parseOptionalInt(input.progress_pct);
  if (!parsedPct.valid) {
    return {
      ok: false,
      error: t(
        "Procento přečtení musí být celé číslo od 0 do 100.",
        "The percentage must be a whole number from 0 to 100."
      ),
    };
  }
  if (parsedPct.value !== null && (parsedPct.value < 0 || parsedPct.value > 100)) {
    return {
      ok: false,
      error: t(
        "Procento přečtení musí být celé číslo od 0 do 100.",
        "The percentage must be a whole number from 0 to 100."
      ),
    };
  }

  let progressPages = parsedPages.value;
  let progressPct = parsedPct.value;

  if (status === "finished") {
    progressPct = 100;
    if (bookPages) {
      progressPages = bookPages;
    }
  } else if (bookPages) {
    if (progressPages !== null && progressPct === null) {
      progressPct = Math.min(100, Math.max(0, Math.round((progressPages / bookPages) * 100)));
    } else if (progressPct !== null && progressPages === null) {
      progressPages = Math.min(bookPages, Math.max(0, Math.round((progressPct / 100) * bookPages)));
    }
  }

  let rating = null;
  if (input.rating !== null && input.rating !== undefined) {
    if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 10) {
      return {
        ok: false,
        error: t(
          "Hodnocení musí být celé číslo od 1 do 10.",
          "The rating must be a whole number from 1 to 10."
        ),
      };
    }
    rating = input.rating;
  }

  const place =
    typeof input.place === "string" && input.place.trim() !== ""
      ? input.place.trim()
      : null;
  const note =
    typeof input.note === "string" && input.note.trim() !== ""
      ? input.note.trim()
      : null;

  return {
    ok: true,
    payload: {
      book_id: input.book_id,
      status,
      started_on: startedOn,
      finished_on: finishedOn,
      date_precision: datePrecision,
      progress_pages: progressPages,
      progress_pct: progressPct,
      place,
      rating,
      note,
    },
  };
}

/**
 * Seřadí čtení pro zobrazení v detailu knihy:
 * aktivní (`reading`) vždy první, poté sestupně podle data dočtení / začátku / vytvoření a ID.
 * @template {{ id: number; status: string; started_on?: string | null; finished_on?: string | null; created_at?: string | null }} T
 * @param {T[]} readings
 * @returns {T[]}
 */
export function sortReadingsForDetail(readings) {
  return [...readings].sort((a, b) => {
    const aActive = a.status === "reading" ? 1 : 0;
    const bActive = b.status === "reading" ? 1 : 0;
    if (aActive !== bActive) return bActive - aActive;

    const aDate = a.finished_on ?? a.started_on ?? (a.created_at ? a.created_at.slice(0, 10) : "");
    const bDate = b.finished_on ?? b.started_on ?? (b.created_at ? b.created_at.slice(0, 10) : "");
    if (aDate !== bDate) return aDate > bDate ? -1 : 1;

    return (b.id ?? 0) - (a.id ?? 0);
  });
}

/**
 * Spočítá statistiky čtení jedné knihy pro panel Statistiky v detailu knihy.
 * @template {{ id: number; status: string; started_on?: string | null; finished_on?: string | null; date_precision?: "day" | "month" | "year"; rating?: number | null; created_at?: string | null }} T
 * @param {T[]} readings
 * @returns {{
 *   finishedCount: number;
 *   abandonedCount: number;
 *   activeReading: T | null;
 *   firstFinished: { finished_on: string; date_precision: "day" | "month" | "year" } | null;
 *   lastFinished: { finished_on: string; date_precision: "day" | "month" | "year" } | null;
 *   avgRating: number | null;
 * }}
 */
export function computeBookReadingStats(readings) {
  const sorted = sortReadingsForDetail(readings);
  const activeReading = sorted.find((r) => r.status === "reading") ?? null;
  const finished = sorted.filter((r) => r.status === "finished" && r.finished_on);
  const abandonedCount = sorted.filter((r) => r.status === "abandoned").length;

  const finishedSortedByDate = [...finished].sort((a, b) => {
    const ad = a.finished_on ?? "";
    const bd = b.finished_on ?? "";
    if (ad !== bd) return ad < bd ? -1 : 1;
    return (a.id ?? 0) - (b.id ?? 0);
  });

  const first = finishedSortedByDate[0] ?? null;
  const last = finishedSortedByDate[finishedSortedByDate.length - 1] ?? null;

  const ratings = sorted
    .map((r) => r.rating)
    .filter((r) => typeof r === "number" && Number.isFinite(r));
  const avgRating =
    ratings.length > 0
      ? Math.round((ratings.reduce((sum, r) => sum + r, 0) / ratings.length) * 10) / 10
      : null;

  return {
    finishedCount: sorted.filter((r) => r.status === "finished").length,
    abandonedCount,
    activeReading,
    firstFinished: first && first.finished_on
      ? {
          finished_on: first.finished_on,
          date_precision: first.date_precision ?? "day",
        }
      : null,
    lastFinished: last && last.finished_on
      ? {
          finished_on: last.finished_on,
          date_precision: last.date_precision ?? "day",
        }
      : null,
    avgRating,
  };
}

/**
 * Převede databázovou chybu PostgreSQL / Supabase u tabulky `readings` na text pro uživatele.
 * @param {unknown} error
 * @returns {string}
 */
export function mapReadingDbError(error) {
  if (!error || typeof error !== "object") {
    return t("Nepodařilo se uložit čtení.", "Couldn’t save the reading.");
  }
  const err = /** @type {{ code?: string; message?: string; details?: string }} */ (error);
  const code = err.code ?? "";
  const msg = `${err.message ?? ""} ${err.details ?? ""}`.toLowerCase();

  if (code === "23505" || msg.includes("readings_one_active_uq")) {
    return t(
      "Tuto knihu už máš rozečtenou. Nejprve stávající čtení dočti nebo odlož.",
      "You’re already reading this book. Finish the current reading or set it aside first."
    );
  }
  if (code === "23514") {
    if (
      /\breadings_check\b/.test(msg) ||
      msg.includes("started_on") ||
      (msg.includes("finished_on") && msg.includes(">="))
    ) {
      return t(
        "Datum dočtení musí být stejné nebo pozdější než datum začátku čtení.",
        "The finish date must be the same as or later than the start date."
      );
    }
    if (
      /\breadings_check1\b/.test(msg) ||
      msg.includes("status") ||
      msg.includes("finished_on")
    ) {
      return t(
        "U dočtené knihy musí být vyplněno datum dočtení.",
        "A finished book needs a finish date."
      );
    }
    return t(
      "Zadané údaje čtení nejsou v povoleném rozsahu.",
      "The reading details are out of the allowed range."
    );
  }
  if (code === "23503") {
    return t(
      "Kniha nebyla nalezena nebo k ní nemáš přístup.",
      "The book wasn’t found or you don’t have access to it."
    );
  }
  return errorText(error, t("Nepodařilo se uložit čtení.", "Couldn’t save the reading."));
}

/**
 * Kniha odchází z „Chci číst“ jen při novém čtení nebo změně stavu.
 * Oprava poznámky u starého čtení ji tam nechá.
 * @param {string} status
 * @param {string | null} previousStatus stav upravovaného čtení, u nového `null`
 * @returns {boolean}
 */
export function shouldClearWantToRead(status, previousStatus) {
  return (status === "reading" || status === "finished") && status !== previousStatus;
}
