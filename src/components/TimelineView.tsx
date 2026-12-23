"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, WifiOff } from "lucide-react";
import { loadLibraryRows } from "@/lib/libraryData";
import { aggregateLibraryBooks } from "@/lib/libraryLogic.mjs";
import { getMyUserId } from "@/lib/supabase";
import {
  Book,
  czechPlural,
  formatDayCzech,
  formatMonthCzech,
  formatReadingDateCzech,
  Reading,
  todayIsoString,
} from "@/lib/models";
import {
  buildTimelineItems,
  computeExtendedYearStats,
  computeYearStats,
  getAvailableYears,
  groupTimelineByYearAndMonth,
  partitionMonthCalendarItems,
  TimelineItem,
  yearStatsLabels,
} from "@/lib/timelineStats.mjs";
import {
  isNetworkLikeError,
  OFFLINE_BANNER_TEXT,
  OFFLINE_LIBRARY_CACHE_KEY,
  OFFLINE_READINGS_CACHE_KEY,
  OFFLINE_TIMELINE_CACHE_KEY,
  readOfflineCache,
  writeOfflineCache,
} from "@/lib/offlineCache.mjs";
import { errorText } from "@/lib/errorText.mjs";
import { getNav, useNavEntry } from "@/lib/nav";
import { useRememberedState } from "@/lib/useRememberedState";
import { BookCover } from "./BookCover";
import { BookDetailView } from "./BookDetailView";
import { GoalCard } from "./GoalCard";
import { Select, SelectOption } from "./Select";

type Mode = "calendar" | "timeline";
const WEEKDAYS = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];

interface CachedTimelinePayload {
  books: Book[];
  readings: Reading[];
}

function formatTimelineItemSub(item: TimelineItem): string {
  const parts: string[] = [];
  if (item.book.authors?.length) {
    parts.push(item.book.authors.join(", "));
  }
  if (item.reading.finished_on) {
    parts.push(
      formatReadingDateCzech(
        item.reading.finished_on,
        item.reading.date_precision ?? "day"
      )
    );
  }
  if (item.book.pages) {
    parts.push(`${item.book.pages} s.`);
  }
  if (item.reading.place) {
    parts.push(item.reading.place);
  }
  return parts.join(" · ");
}

export function TimelineView({
  places,
  userId = null,
}: {
  places: string[];
  userId?: string | null;
}) {
  const now = new Date();
  const currentYear = now.getFullYear();

  const [books, setBooks] = useState<Book[]>([]);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useRememberedState<Mode>(`calendar-${userId}-mode`, "calendar");

  const [selectedYear, setSelectedYear] = useRememberedState<number | "all">(
    `calendar-${userId}-stats`,
    currentYear
  );
  const [calYear, setCalYear] = useRememberedState(`calendar-${userId}-year`, currentYear);
  const [calMonth, setCalMonth] = useRememberedState(
    `calendar-${userId}-month`,
    now.getMonth() + 1
  );
  const [selectedDay, setSelectedDay] = useRememberedState<string | null>(
    `calendar-${userId}-day`,
    todayIsoString()
  );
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

  // Po návratu z jiné záložky je kam posouvat až po načtení čtení.
  useEffect(() => {
    window.scrollTo(0, savedScrollY);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navId, loaded]);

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
      const timelineCached = readOfflineCache<CachedTimelinePayload>(
        storage,
        OFFLINE_TIMELINE_CACHE_KEY,
        uid
      );
      if (
        timelineCached &&
        Array.isArray(timelineCached.books) &&
        Array.isArray(timelineCached.readings)
      ) {
        setBooks(timelineCached.books);
        setReadings(timelineCached.readings);
        setIsOffline(true);
        setError(null);
        return true;
      }

      const cachedBooks = readOfflineCache<Book[]>(storage, OFFLINE_LIBRARY_CACHE_KEY, uid);
      const cachedReadings = readOfflineCache<Reading[]>(
        storage,
        OFFLINE_READINGS_CACHE_KEY,
        uid
      );
      if (Array.isArray(cachedBooks) && Array.isArray(cachedReadings)) {
        setBooks(cachedBooks);
        setReadings(cachedReadings);
        setIsOffline(true);
        setError(null);
        return true;
      }
      return false;
    };

    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        const uid = await resolveUid();
        const usedCache = applyOfflineFallback(uid);
        if (!usedCache && mountedRef.current && reqId === reqIdRef.current) {
          setError("Jste offline a v zařízení zatím nejsou uložená data kalendáře.");
        }
        return;
      }

      const uid = userId ?? (await getMyUserId());
      const { books: rawBooks, readings: rawReadings } = await loadLibraryRows(uid);

      if (!mountedRef.current || reqId !== reqIdRef.current) return;


      writeOfflineCache(storage, OFFLINE_LIBRARY_CACHE_KEY, uid, rawBooks);
      writeOfflineCache(storage, OFFLINE_READINGS_CACHE_KEY, uid, rawReadings);
      writeOfflineCache(storage, OFFLINE_TIMELINE_CACHE_KEY, uid, {
        books: rawBooks,
        readings: rawReadings,
      });

      setBooks(rawBooks);
      setReadings(rawReadings);
      setIsOffline(false);
      setError(null);
    } catch (e) {
      if (!mountedRef.current || reqId !== reqIdRef.current) return;
      if ((typeof navigator !== "undefined" && navigator.onLine === false) || isNetworkLikeError(e)) {
        const uid = await resolveUid();
        if (applyOfflineFallback(uid)) return;
        setError("Jste offline a v zařízení zatím nejsou uložená data kalendáře.");
        return;
      }
      setError(errorText(e, "Chyba při načítání kalendáře."));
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

  const timelineItems = useMemo(
    () => buildTimelineItems(books, readings),
    [books, readings]
  );

  const availableYears = useMemo(
    () => getAvailableYears(timelineItems),
    [timelineItems]
  );

  const yearOptions = useMemo<SelectOption<number | "all">[]>(() => {
    // Letošní rok je na výběr vždy, aby šel nastavit cíl i před první dočtenou knihou.
    const yearsSet = new Set<number>([...availableYears, currentYear]);
    if (typeof selectedYear === "number") {
      yearsSet.add(selectedYear);
    }
    const sorted = Array.from(yearsSet).sort((a, b) => b - a);
    return [
      ...sorted.map((y) => ({ value: y, label: String(y) })),
      { value: "all", label: "Všechny roky" },
    ];
  }, [availableYears, currentYear, selectedYear]);

  const yearStats = useMemo(
    () =>
      computeYearStats(
        timelineItems,
        selectedYear === "all" ? null : selectedYear
      ),
    [timelineItems, selectedYear]
  );

  const statsLabels = yearStatsLabels(
    yearStats,
    selectedYear === "all" ? "celkem" : `v roce ${selectedYear}`
  );

  const extendedStats = useMemo(
    () =>
      computeExtendedYearStats(
        timelineItems,
        selectedYear === "all" ? null : selectedYear
      ),
    [timelineItems, selectedYear]
  );

  const [showYearInReview, setShowYearInReview] = useState(false);

  const allYearGroups = useMemo(
    () => groupTimelineByYearAndMonth(timelineItems),
    [timelineItems]
  );

  const visibleYearGroups = useMemo(() => {
    if (selectedYear === "all") return allYearGroups;
    return allYearGroups.filter((g) => g.year === selectedYear);
  }, [allYearGroups, selectedYear]);

  const monthPartition = useMemo(
    () => partitionMonthCalendarItems(timelineItems, calYear, calMonth),
    [timelineItems, calYear, calMonth]
  );

  const calendarDays = useMemo(() => {
    const daysInMonth = new Date(calYear, calMonth, 0).getDate();
    const firstDow = new Date(calYear, calMonth - 1, 1).getDay();
    const leading = (firstDow + 6) % 7;
    const cells: (string | null)[] = Array(leading).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${calYear}-${String(calMonth).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      cells.push(iso);
    }
    return cells;
  }, [calYear, calMonth]);

  const selectedBook = useMemo(
    () => (selectedBookId != null ? books.find((b) => b.id === selectedBookId) ?? null : null),
    [books, selectedBookId]
  );

  const booksWithSummary = useMemo(
    () => aggregateLibraryBooks(books, readings),
    [books, readings]
  );

  function shiftMonth(delta: number) {
    const d = new Date(calYear, calMonth - 1 + delta, 1);
    setCalYear(d.getFullYear());
    setCalMonth(d.getMonth() + 1);
    setSelectedDay(null);
  }

  function goToday() {
    const t = new Date();
    const y = t.getFullYear();
    setCalYear(y);
    setCalMonth(t.getMonth() + 1);
    setSelectedDay(todayIsoString());
    setSelectedYear(y);
  }

  function handleYearChange(next: number | "all") {
    setSelectedYear(next);
    if (typeof next === "number" && mode === "calendar" && next !== calYear) {
      setCalYear(next);
      setSelectedDay(null);
    }
  }

  if (selectedBook) {
    return (
      <BookDetailView
        key={selectedBook.id}
        book={selectedBook}
        allBooks={booksWithSummary}
        places={places}
        userId={userId}
        backLabel="Zpět do kalendáře"
        onBack={() => getNav().closeBook()}
        onChanged={() => void load()}
        onSelectBook={(nextBook) => getNav().openBook(nextBook.id)}
      />
    );
  }

  const todayIso = todayIsoString();
  const selectedDayItems = selectedDay ? monthPartition.byDay[selectedDay] ?? [] : [];

  return (
    <div className="screen-container">
      <div className="top-header-row">
        <div>
          <h1 className="large-title">Kalendář</h1>
          <div className="header-subtitle">
            {timelineItems.length}{" "}
            {czechPlural(timelineItems.length, "dočtená kniha", "dočtené knihy", "dočtených knih")}
          </div>
        </div>

        <div className="toolbar-actions">
          <div className="segmented-control compact-segments">
            <button
              type="button"
              aria-pressed={mode === "calendar"}
              className={`segment-btn ${mode === "calendar" ? "active" : ""}`}
              onClick={() => setMode("calendar")}
            >
              Kalendář
            </button>
            <button
              type="button"
              aria-pressed={mode === "timeline"}
              className={`segment-btn ${mode === "timeline" ? "active" : ""}`}
              onClick={() => setMode("timeline")}
            >
              Časová osa
            </button>
          </div>
          {mode === "calendar" && (
            <button type="button" className="secondary-pill-btn" onClick={goToday}>
              Dnes
            </button>
          )}
        </div>
      </div>

      {isOffline && (
        <div className="offline-banner" role="status">
          <WifiOff size={16} className="shrink-0" />
          <span>{OFFLINE_BANNER_TEXT}</span>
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

      <div className="stats-section">
        <div className="stats-header-row">
          <span className="ios-section-header" style={{ margin: 0 }}>
            Roční statistiky
          </span>
          <Select<number | "all">
            value={selectedYear}
            options={yearOptions}
            onChange={handleYearChange}
            ariaLabel="Vybrat rok statistik"
          />
        </div>

        <div className="stats-grid">
          <div className="stat-card">
            <div className="stat-label">Dočteno</div>
            <div className="stat-value">{yearStats.finishedCount}</div>
            <div className="stat-sub">
              {statsLabels.finished}
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Strany</div>
            <div className="stat-value">
              {yearStats.totalPages.toLocaleString("cs-CZ")}
            </div>
            <div className="stat-sub">
              {statsLabels.pages}
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-label">Hodnocení</div>
            <div className="stat-value">
              {yearStats.averageRating != null
                ? `★ ${yearStats.averageRating.toFixed(1).replace(".", ",")}`
                : "—"}
            </div>
            <div className="stat-sub">
              {statsLabels.rating}
            </div>
          </div>
        </div>

        {loaded && !isOffline && selectedYear !== "all" && (
          <GoalCard year={selectedYear} finished={yearStats.finishedCount} userId={userId} />
        )}

        {yearStats.finishedCount > 0 && (
          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              aria-expanded={showYearInReview}
              className="secondary-pill-btn"
              style={{ width: "100%", justifyContent: "center", fontSize: 13 }}
              onClick={() => setShowYearInReview((v) => !v)}
            >
              {showYearInReview
                ? "Skrýt podrobný přehled „Rok v knihách“"
                : `Zobrazit „Rok v knihách“ (${selectedYear === "all" ? "všechny roky" : selectedYear})`}
            </button>

            {showYearInReview && (
              <div className="ios-card" style={{ marginTop: 10, padding: 14 }}>
                {/* Měsíční sloupcový graf */}
                <div className="stat-label" style={{ marginBottom: 8 }}>
                  Dočtené knihy podle měsíců
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
                    gap: 4,
                    alignItems: "end",
                    height: 68,
                    marginBottom: 14,
                  }}
                >
                  {extendedStats.monthlyCounts.map((cnt, idx) => {
                    const max = Math.max(1, ...extendedStats.monthlyCounts);
                    const pct = cnt > 0 ? Math.max(14, Math.round((cnt / max) * 100)) : 0;
                    const shortMonths = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
                    return (
                      <div
                        key={idx}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          height: "100%",
                          justifyContent: "flex-end",
                          gap: 3,
                        }}
                      >
                        {cnt > 0 && (
                          <span style={{ fontSize: 10, fontWeight: 600, color: "var(--text)" }}>
                            {cnt}
                          </span>
                        )}
                        <div
                          style={{
                            width: "100%",
                            maxWidth: 18,
                            height: cnt > 0 ? `${pct}%` : "3px",
                            borderRadius: 5,
                            background:
                              cnt > 0
                                ? "var(--accent)"
                                : "color-mix(in srgb, var(--text-secondary) 22%, transparent)",
                          }}
                        />
                        <span style={{ fontSize: 9, color: "var(--text-secondary)" }}>
                          {shortMonths[idx]}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Další metriky */}
                <div style={{ display: "grid", gap: 8, fontSize: 13 }}>
                  {extendedStats.topAuthors.length > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span className="secondary-text">Nejčtenější autoři</span>
                      <span style={{ textAlign: "right", fontWeight: 600 }}>
                        {extendedStats.topAuthors
                          .map((a) => `${a.name} (${a.count}×)`)
                          .join(", ")}
                      </span>
                    </div>
                  )}
                  {extendedStats.topGenres.length > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span className="secondary-text">Top žánry</span>
                      <span style={{ textAlign: "right", fontWeight: 600 }}>
                        {extendedStats.topGenres.map((g) => g.name).join(", ")}
                      </span>
                    </div>
                  )}
                  {extendedStats.longestBook && (
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span className="secondary-text">Nejdelší kniha</span>
                      <span style={{ textAlign: "right", fontWeight: 600 }}>
                        {extendedStats.longestBook.title} ({extendedStats.longestBook.pages} s.)
                      </span>
                    </div>
                  )}
                  {extendedStats.shortestBook && (
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span className="secondary-text">Nejkratší kniha</span>
                      <span style={{ textAlign: "right", fontWeight: 600 }}>
                        {extendedStats.shortestBook.title} ({extendedStats.shortestBook.pages} s.)
                      </span>
                    </div>
                  )}
                  {extendedStats.avgPagesPerDay != null && (
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <span className="secondary-text">Průměrné tempo</span>
                      <span style={{ textAlign: "right", fontWeight: 600 }}>
                        {extendedStats.avgPagesPerDay.toFixed(1).replace(".", ",")} stran / den
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {!loaded && !error && (
        <div className="center-pad secondary-text">Načítám kalendář…</div>
      )}

      {loaded && mode === "calendar" && (
        <div className="calendar-split-layout">
          <div className="calendar-main-col">
            <div className="calendar-month-header">
              <button
                type="button"
                className="icon-nav-btn accent-text"
                onClick={() => shiftMonth(-1)}
                aria-label="Předchozí měsíc"
              >
                <ChevronLeft size={22} />
              </button>
              <span className="calendar-month-title">
                {formatMonthCzech(calYear, calMonth)}
              </span>
              <button
                type="button"
                className="icon-nav-btn accent-text"
                onClick={() => shiftMonth(1)}
                aria-label="Další měsíc"
              >
                <ChevronRight size={22} />
              </button>
            </div>

            <div className="ios-card calendar-card">
              <div className="calendar-grid">
                {WEEKDAYS.map((w) => (
                  <div key={w} className="calendar-weekday">
                    {w}
                  </div>
                ))}
                {calendarDays.map((iso, idx) => {
                  if (!iso) {
                    return <div key={`empty-${idx}`} className="calendar-cell empty" />;
                  }
                  const dayNum = parseInt(iso.slice(8, 10), 10);
                  const dayItems = monthPartition.byDay[iso] ?? [];
                  const isToday = iso === todayIso;
                  const isSelected = selectedDay === iso;
                  const first = dayItems[0];

                  return (
                    <button
                      key={iso}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={
                        dayItems.length > 0
                          ? `${formatDayCzech(iso)}, dočteno: ${dayItems
                              .map((item) => item.book.title)
                              .join(", ")}`
                          : formatDayCzech(iso)
                      }
                      className={`calendar-cell ${isSelected ? "selected" : ""}`}
                      onClick={() => setSelectedDay(iso)}
                    >
                      <span className={`calendar-day-num ${isToday ? "today" : ""}`}>
                        {dayNum}
                      </span>
                      {first && (
                        <div className="calendar-poster-wrap">
                          <BookCover
                            coverUrl={first.book.cover_url}
                            title={first.book.title}
                            author={first.book.authors?.[0]}
                            size="mini"
                            className="calendar-poster"
                          />
                          {dayItems.length > 1 && (
                            <span className="calendar-count-badge">
                              {dayItems.length}
                            </span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="calendar-side-col">
            {selectedDay ? (
              <div className="ios-section">
                <div className="ios-section-header">{formatDayCzech(selectedDay)}</div>
                <div className="ios-card">
                  {selectedDayItems.length === 0 ? (
                    <div className="ios-row secondary-text">Žádná dočtená kniha</div>
                  ) : (
                    selectedDayItems.map((item) => (
                      <button
                        key={item.reading.id}
                        type="button"
                        className="ios-row ios-button-row media-row"
                        onClick={() => getNav().openBook(item.book.id)}
                      >
                        <BookCover
                          coverUrl={item.book.cover_url}
                          title={item.book.title}
                          author={item.book.authors?.[0]}
                          size="thumb"
                        />
                        <div className="media-info">
                          <div className="media-title">{item.book.title}</div>
                          <div className="media-sub">{formatTimelineItemSub(item)}</div>
                          {item.reading.rating != null && (
                            <div className="media-rating">★ {item.reading.rating}/10</div>
                          )}
                        </div>
                        <ChevronRight size={18} className="chevron-icon" />
                      </button>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="ios-section">
                <div className="ios-card">
                  <div className="ios-row secondary-text">
                    Vyber den v kalendáři pro zobrazení dočtených knih.
                  </div>
                </div>
              </div>
            )}

            {monthPartition.monthOnly.length > 0 && (
              <div className="ios-section">
                <div className="ios-section-header">
                  Dočteno v tomto měsíci ({formatMonthCzech(calYear, calMonth)})
                </div>
                <div className="ios-card">
                  {monthPartition.monthOnly.map((item) => (
                    <button
                      key={item.reading.id}
                      type="button"
                      className="ios-row ios-button-row media-row"
                      onClick={() => getNav().openBook(item.book.id)}
                    >
                      <BookCover
                        coverUrl={item.book.cover_url}
                        title={item.book.title}
                        author={item.book.authors?.[0]}
                        size="thumb"
                      />
                      <div className="media-info">
                        <div className="media-title">{item.book.title}</div>
                        <div className="media-sub">{formatTimelineItemSub(item)}</div>
                        {item.reading.rating != null && (
                          <div className="media-rating">★ {item.reading.rating}/10</div>
                        )}
                      </div>
                      <ChevronRight size={18} className="chevron-icon" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {loaded && mode === "timeline" && visibleYearGroups.length === 0 && (
        <div className="empty-state">
          <CalendarIcon size={48} className="secondary-text" />
          <h3>Zatím nic</h3>
          <p className="secondary-text">
            {selectedYear === "all"
              ? "Dočtené knihy se tu objeví podle data dočtení."
              : `V roce ${selectedYear} zatím není žádné dočtení.`}
          </p>
        </div>
      )}

      {loaded &&
        mode === "timeline" &&
        visibleYearGroups.length > 0 &&
        visibleYearGroups.map((yearGroup) => (
          <div key={yearGroup.year}>
            {selectedYear === "all" && (
              <h2 className="timeline-year-heading">
                {yearGroup.label} · {yearGroup.finishedCount}{" "}
                {czechPlural(
                  yearGroup.finishedCount,
                  "kniha",
                  "knihy",
                  "knih"
                )}
              </h2>
            )}
            {yearGroup.groups.map((group) => (
              <div key={group.key} className="ios-section">
                <div className="ios-section-header">
                  {group.label} · {group.items.length}×
                </div>
                <div className="ios-card">
                  {group.items.map((item) => (
                    <button
                      key={item.reading.id}
                      type="button"
                      className="ios-row ios-button-row media-row"
                      onClick={() => getNav().openBook(item.book.id)}
                    >
                      <BookCover
                        coverUrl={item.book.cover_url}
                        title={item.book.title}
                        author={item.book.authors?.[0]}
                        size="thumb"
                      />
                      <div className="media-info">
                        <div className="media-title">{item.book.title}</div>
                        <div className="media-sub">{formatTimelineItemSub(item)}</div>
                        {item.reading.rating != null && (
                          <div className="media-rating">★ {item.reading.rating}/10</div>
                        )}
                      </div>
                      <ChevronRight size={18} className="chevron-icon" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
