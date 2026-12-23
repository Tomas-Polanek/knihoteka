"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  Bookmark,
  BookOpen,
  ChevronRight,
  LayoutGrid,
  List,
  Plus,
  Search,
  WifiOff,
  X,
} from "lucide-react";
import { loadLibraryRows } from "@/lib/libraryData";
import { getMyUserId } from "@/lib/supabase";
import { Book, formatLabel, Reading } from "@/lib/models";
import {
  aggregateLibraryBooks,
  booksOnList,
  BookWithSummary,
  extractAllTags,
  filterAndSortLibraryBooks,
  LibraryFilterType,
  LibrarySortType,
  listSeries,
} from "@/lib/libraryLogic.mjs";
import {
  isNetworkLikeError,
  OFFLINE_BANNER_TEXT,
  OFFLINE_LIBRARY_CACHE_KEY,
  OFFLINE_READINGS_CACHE_KEY,
  readOfflineCache,
  writeOfflineCache,
} from "@/lib/offlineCache.mjs";
import { BookCover } from "./BookCover";
import { Select } from "./Select";
import { errorText } from "@/lib/errorText.mjs";
import { getNav, useNavEntry } from "@/lib/nav";
import { useRememberedState } from "@/lib/useRememberedState";
import { AddBookModal } from "./AddBookModal";
import { BookDetailView } from "./BookDetailView";
import { ReadingNow } from "./ReadingNow";
import { SeriesList } from "./SeriesList";
import { formatDecimal, formatPercent, plural, t } from "@/lib/i18n.mjs";

type ViewMode = "grid" | "list";

const SORT_STORAGE_KEY = "knihoteka_librarySort";
const VIEW_MODE_STORAGE_KEY = "knihoteka_viewMode";

const sortOptions = (): { value: LibrarySortType; label: string }[] => [
  { value: "newest", label: t("Nejnovější", "Newest") },
  { value: "lastFinished", label: t("Naposledy dočteno", "Last finished") },
  { value: "rating", label: t("Hodnocení", "Rating") },
  { value: "finishedCount", label: t("Počet dočtení", "Times finished") },
  { value: "title", label: t("Podle názvu", "By title") },
  { value: "year", label: t("Rok vydání", "Year published") },
  { value: "pages", label: t("Počet stran", "Pages") },
];

const filterOptions = (): [LibraryFilterType, string][] => [
  ["all", t("Vše", "All")],
  ["reading", t("Rozečteno", "Reading")],
  ["finished", t("Dočteno", "Finished")],
  ["abandoned", t("Odloženo", "Set aside")],
  ["want", t("Chci číst", "Want to read")],
  ["series", t("Série", "Series")],
];

function formatBookListSub(b: BookWithSummary): string {
  const parts: string[] = [];
  if (b.authors?.length) parts.push(b.authors.join(", "));
  if (b.publish_year) parts.push(String(b.publish_year));
  if (b.pages) parts.push(t(`${b.pages} s.`, `${b.pages} p.`));
  parts.push(formatLabel(b.format));
  return parts.join(" · ");
}

function formatBookReadingStatusLine(b: BookWithSummary): string | null {
  const s = b.summary;
  if (s.is_reading) {
    const progressParts: string[] = [t("Rozečteno", "Reading")];
    if (s.current_page != null) {
      progressParts.push(b.pages ? t(
        `str. ${s.current_page}/${b.pages}`,
        `p. ${s.current_page}/${b.pages}`
      ) : t(`str. ${s.current_page}`, `p. ${s.current_page}`));
    }
    if (s.current_pct != null) {
      progressParts.push(formatPercent(s.current_pct));
    }
    return progressParts.join(" · ");
  }
  if (s.finished_count > 0) {
    return s.finished_count > 1 ? t(
      `Dočteno ×${s.finished_count}`,
      `Finished ×${s.finished_count}`
    ) : t("Dočteno", "Finished");
  }
  if (s.is_abandoned) {
    return t("Odloženo", "Set aside");
  }
  return null;
}

export function LibraryView({
  mode,
  places,
  userId = null,
}: {
  mode: "library" | "want";
  places: string[];
  userId?: string | null;
}) {
  const [books, setBooks] = useState<BookWithSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const memoryKey = `${mode}-${userId}`;
  const [search, setSearch] = useRememberedState(`${memoryKey}-search`, "");
  const [filter, setFilter] = useRememberedState<LibraryFilterType>(
    `${memoryKey}-filter`,
    mode === "want" ? "want" : "all"
  );
  const [pickedTag, setSelectedTag] = useRememberedState<string | null>(`${memoryKey}-tag`, null);
  const [sort, setSort] = useState<LibrarySortType>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [adding, setAdding] = useState(false);
  const { id: navId, book: selectedBookId, y: savedScrollY = 0 } = useNavEntry();

  const mountedRef = useRef(true);
  const reqIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reqIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    try {
      const savedSort = localStorage.getItem(SORT_STORAGE_KEY) as LibrarySortType | null;
      if (savedSort && sortOptions().some((s) => s.value === savedSort)) {
        setSort(savedSort);
      }
      const savedView = localStorage.getItem(VIEW_MODE_STORAGE_KEY) as ViewMode | null;
      if (savedView === "grid" || savedView === "list") {
        setViewMode(savedView);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Po návratu z jiné záložky je kam posouvat až po načtení knih.
  useEffect(() => {
    window.scrollTo(0, savedScrollY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navId, loaded]);

  function changeSort(next: LibrarySortType) {
    setSort(next);
    try {
      localStorage.setItem(SORT_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }

  function changeViewMode(next: ViewMode) {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  }

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    const storage = typeof window !== "undefined" ? window.localStorage : null;

    const resolveUid = async (): Promise<string | null> => {
      if (userId) return userId;
      try {
        return await getMyUserId();
      } catch {
        return null;
      }
    };

    const applyOfflineFallback = (uid: string | null): boolean => {
      if (!mountedRef.current || reqId !== reqIdRef.current) return true;
      const cachedBooks = readOfflineCache<Book[]>(storage, OFFLINE_LIBRARY_CACHE_KEY, uid);
      if (!Array.isArray(cachedBooks)) return false;
      const cachedReadings =
        readOfflineCache<Reading[]>(storage, OFFLINE_READINGS_CACHE_KEY, uid) ?? [];
      const merged = aggregateLibraryBooks(cachedBooks, cachedReadings);
      setBooks(merged);
      setIsOffline(true);
      setError(null);
      return true;
    };

    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        const uid = await resolveUid();
        const usedCache = applyOfflineFallback(uid);
        if (!usedCache && mountedRef.current && reqId === reqIdRef.current) {
          setError(t(
            "Jste offline a v zařízení zatím nejsou uložená data knihovny.",
            "You’re offline and there’s no saved library data on this device yet."
          ));
        }
        return;
      }

      const uid = userId ?? (await getMyUserId());
      const { books: rawBooks, readings: rawReadings } = await loadLibraryRows(uid);
      if (!mountedRef.current || reqId !== reqIdRef.current) return;

      writeOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, uid, rawBooks);
      writeOfflineCache(storage, OFFLINE_READINGS_CACHE_KEY, uid, rawReadings);

      const merged = aggregateLibraryBooks(rawBooks, rawReadings);
      setBooks(merged);
      setIsOffline(false);
      setError(null);
    } catch (e) {
      if (!mountedRef.current || reqId !== reqIdRef.current) return;
      if ((typeof navigator !== "undefined" && navigator.onLine === false) || isNetworkLikeError(e)) {
        const uid = await resolveUid();
        if (applyOfflineFallback(uid)) return;
        setError(t(
          "Jste offline a v zařízení zatím nejsou uložená data knihovny.",
          "You’re offline and there’s no saved library data on this device yet."
        ));
        return;
      }
      setError(errorText(e, t("Chyba při načítání knihovny.", "Couldn’t load the library.")));
    } finally {
      if (mountedRef.current && reqId === reqIdRef.current) {
        setLoaded(true);
      }
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const onOnline = () => {
      void load();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
    };
  }, [load]);

  const selectedBook = useMemo(
    () => (selectedBookId != null ? books.find((b) => b.id === selectedBookId) ?? null : null),
    [books, selectedBookId]
  );

  const listBooks = useMemo(() => booksOnList(books, mode), [books, mode]);
  const allTags = useMemo(() => extractAllTags(listBooks), [listBooks]);
  // Vybraný štítek mohl mezitím zmizet s poslední knihou, pak by seznam nešel vrátit.
  const selectedTag = allTags.some(({ tag }) => tag === pickedTag) ? pickedTag : null;

  const shown = useMemo(
    () =>
      filterAndSortLibraryBooks(books, {
        mode,
        filter,
        search,
        sort,
        tag: selectedTag,
      }),
    [books, mode, filter, search, sort, selectedTag]
  );

  const seriesMode = filter === "series";
  const series = useMemo(() => {
    if (!seriesMode) return [];
    // Hledání vybírá série, souhrn se ale počítá ze všech jejich dílů.
    const names = new Set(listSeries(shown).map((s) => s.name.toLowerCase()));
    return listSeries(books).filter((s) => names.has(s.name.toLowerCase()));
  }, [books, seriesMode, shown]);
  const readingNow =
    mode === "library" && filter === "all" && !search.trim() && !selectedTag
      ? books.filter((b) => b.summary.is_reading)
      : [];

  if (selectedBook) {
    return (
      <BookDetailView
        key={selectedBook.id}
        book={selectedBook}
        allBooks={books}
        places={places}
        userId={userId}
        backLabel={mode === "want" ? t("Zpět na Chci číst", "Back to Want to read") : undefined}
        onBack={() => getNav().closeBook()}
        onChanged={() => void load()}
        onSelectBook={(nextBook) => getNav().openBook(nextBook.id)}
      />
    );
  }

  return (
    <div className="screen-container">
      <div className="top-header-row">
        <div>
          <h1 className="large-title">{mode === "want" ? t("Chci číst", "Want to read") : t("Knihovna", "Library")}</h1>
          <div className="header-subtitle">
            {seriesMode
              ? `${series.length} ${plural(series.length, "série", "série", "sérií", "series", "series")}`
              : `${shown.length} ${plural(shown.length, "kniha", "knihy", "knih", "book", "books")}`}
          </div>
        </div>

        <div className="toolbar-actions">
          <div className="view-toggle" role="group" aria-label={t("Zobrazení", "View")}>
            <button
              type="button"
              aria-pressed={viewMode === "grid"}
              className={`view-toggle-btn ${viewMode === "grid" ? "active" : ""}`}
              onClick={() => changeViewMode("grid")}
              title={t("Mřížka", "Grid")}
              aria-label={t("Mřížka", "Grid")}
            >
              <LayoutGrid size={17} />
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "list"}
              className={`view-toggle-btn ${viewMode === "list" ? "active" : ""}`}
              onClick={() => changeViewMode("list")}
              title={t("Seznam", "List")}
              aria-label={t("Seznam", "List")}
            >
              <List size={17} />
            </button>
          </div>

          <div className="sort-select-wrap" title={t("Řadit podle", "Sort by")}>
            <ArrowUpDown size={15} className="accent-text" />
            <Select<LibrarySortType>
              className="toolbar-select"
              value={sort}
              options={sortOptions()}
              onChange={changeSort}
              ariaLabel={t("Řadit podle", "Sort by")}
            />
          </div>

          <button
            type="button"
            className="primary-action-btn"
            aria-label={t("Přidat knihu", "Add book")}
            onClick={() => setAdding(true)}
          >
            <Plus size={19} />
            <span className="hide-on-mobile">{t("Přidat knihu", "Add book")}</span>
          </button>
        </div>
      </div>

      <div className="controls-bar">
        <div className="search-bar">
          <Search size={17} className="search-icon" />
          <input
            type="text"
            aria-label={t("Hledat v knihách", "Search your books")}
            placeholder={t("Hledat knihu", "Search books")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="clear-btn"
              onClick={() => setSearch("")}
              aria-label={t("Vymazat hledání", "Clear search")}
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {mode === "library" && (
        <div className="segmented-control library-filter-segments" style={{ marginBottom: allTags.length > 0 ? 12 : 16 }}>
          {filterOptions().map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter === id}
              className={`segment-btn ${filter === id ? "active" : ""}`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {allTags.length > 0 && (
        <div
          style={{
            display: "flex",
            gap: 8,
            overflowX: "auto",
            paddingBottom: 4,
            marginBottom: 16,
          }}
        >
          <button
            type="button"
            aria-pressed={selectedTag === null}
            className="secondary-pill-btn tag-filter-btn"
            onClick={() => setSelectedTag(null)}
          >
            {t("Všechny štítky", "All tags")}
          </button>
          {allTags.map(({ tag, count }) => (
            <button
              key={tag}
              type="button"
              aria-pressed={selectedTag === tag}
              className="secondary-pill-btn tag-filter-btn"
              onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
            >
              #{tag} ({count})
            </button>
          ))}
        </div>
      )}

      {isOffline && (
        <div className="offline-banner" role="status">
          <WifiOff size={16} className="shrink-0" />
          <span>{t(OFFLINE_BANNER_TEXT, "Offline mode — showing saved data")}</span>
        </div>
      )}

      {error && (
        <div className="ios-section">
          <div className="ios-card">
            <div role="alert" className="ios-row error-text">
              {error}
            </div>
          </div>
        </div>
      )}

      {!loaded && !error && (
        <div className="center-pad secondary-text">{t("Načítám knihovnu…", "Loading library…")}</div>
      )}

      {loaded && !error && shown.length === 0 && (
        <div className="empty-state">
          <BookOpen size={44} className="secondary-text" />
          <h3>
            {listBooks.length > 0
              ? t("Žádná kniha neodpovídá filtru", "No books match the filter")
              : mode === "want"
              ? t("Seznam „Chci číst“ je zatím prázdný", "Your “Want to read” list is empty")
              : t("Knihovna je zatím prázdná", "Your library is empty")}
          </h3>
          <p className="secondary-text" style={{ maxWidth: 380 }}>
            {listBooks.length > 0
              ? seriesMode && !search && !selectedTag
                ? t(
                  "Žádná kniha nemá vyplněnou sérii. Doplníš ji v úpravě knihy.",
                  "None of your books has a series filled in. You can add one when editing a book."
                )
                : t(
                  "Zkus změnit hledaný výraz, filtr nebo štítek.",
                  "Try a different search, filter or tag."
                )
              : t(
                "Přidej první knihu vyhledáním podle názvu, autora, skenem čárového kódu nebo ručně.",
                "Add your first book by title, author, barcode scan or by hand."
              )}
          </p>
          {listBooks.length > 0 ? (
            <button
              type="button"
              className="secondary-pill-btn"
              style={{ marginTop: 8 }}
              onClick={() => {
                setSearch("");
                setSelectedTag(null);
                if (mode === "library") setFilter("all");
              }}
            >
              {t("Zrušit filtry", "Clear filters")}
            </button>
          ) : (
            <button
              type="button"
              className="primary-action-btn"
              style={{ marginTop: 8 }}
              onClick={() => setAdding(true)}
            >
              <Plus size={17} />
              <span>{t("Přidat první knihu", "Add your first book")}</span>
            </button>
          )}
        </div>
      )}

      {loaded && (
        <ReadingNow
          books={readingNow}
          places={places}
          readOnly={isOffline}
          onChanged={() => void load()}
        />
      )}

      {loaded && seriesMode && series.length > 0 && <SeriesList series={series} />}

      {loaded && !seriesMode && shown.length > 0 && viewMode === "grid" && (
        <div className="poster-grid">
          {shown.map((b) => (
            <button
              key={b.id}
              type="button"
              className="poster-card"
              onClick={() => getNav().openBook(b.id)}
            >
              <div className="poster-card-artwork">
                <BookCover
                  coverUrl={b.cover_url}
                  title={b.title}
                  author={b.authors?.[0]}
                  size="card"
                />
                {b.summary.is_reading && b.summary.current_pct != null && (
                  <div className="poster-progress-bar" aria-hidden="true">
                    <div
                      className="poster-progress-fill"
                      style={{ width: `${b.summary.current_pct}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="poster-card-meta">
                <div className="poster-card-title">{b.title}</div>
                <div className="poster-card-sub">
                  {b.summary.is_reading && b.summary.current_page != null
                    ? b.pages
                      ? t(
                        `str. ${b.summary.current_page}/${b.pages}`,
                        `p. ${b.summary.current_page}/${b.pages}`
                      )
                      : t(`str. ${b.summary.current_page}`, `p. ${b.summary.current_page}`)
                    : b.authors?.join(", ") || b.publish_year || formatLabel(b.format)}
                </div>
                <div className="poster-card-facts">
                  {b.summary.avg_rating != null && (
                    <span className="rating">
                      ★ {formatDecimal(b.summary.avg_rating)}
                    </span>
                  )}
                  {b.summary.is_reading ? (
                    <span className="reading">
                      {b.summary.current_pct != null ? t(
                        `Čtu · ${b.summary.current_pct} %`,
                        `Reading · ${b.summary.current_pct}%`
                      ) : t("Čtu", "Reading")}
                    </span>
                  ) : b.summary.is_abandoned ? (
                    <span>{t("Odloženo", "Set aside")}</span>
                  ) : b.summary.finished_count > 1 ? (
                    <span>
                      {t(
                        `${b.summary.finished_count}× přečteno`,
                        `read ${b.summary.finished_count}×`
                      )}
                    </span>
                  ) : null}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {loaded && !seriesMode && shown.length > 0 && viewMode === "list" && (
        <div className="ios-section">
          <div className="ios-card">
            {shown.map((b) => {
              const statusLine = formatBookReadingStatusLine(b);
              return (
                <button
                  key={b.id}
                  type="button"
                  className="ios-row ios-button-row media-row"
                  onClick={() => getNav().openBook(b.id)}
                >
                  <BookCover
                    coverUrl={b.cover_url}
                    title={b.title}
                    author={b.authors?.[0]}
                    size="thumb"
                  />
                  <div className="media-info">
                    <div className="media-title">{b.title}</div>
                    <div className="media-sub">{formatBookListSub(b)}</div>
                    {statusLine && (
                      <div
                        className={b.summary.is_reading ? "accent-text" : "secondary-text"}
                        style={{ fontSize: 13, fontWeight: 500, marginTop: 2 }}
                      >
                        {statusLine}
                      </div>
                    )}
                    {b.summary.avg_rating != null && (
                      <div className="media-rating">
                        ★ {formatDecimal(b.summary.avg_rating)}
                      </div>
                    )}
                  </div>
                  {b.want_to_read && <Bookmark size={16} className="accent-text shrink-0" />}
                  <ChevronRight size={18} className="chevron-icon" />
                </button>
              );
            })}
          </div>
        </div>
      )}

      {adding && (
        <AddBookModal
          defaultWantToRead={mode === "want"}
          onClose={() => setAdding(false)}
          onSaved={() => void load()}
        />
      )}
    </div>
  );
}
