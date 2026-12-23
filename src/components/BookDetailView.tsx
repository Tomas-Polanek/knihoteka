"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  BookOpen,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  PauseCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  WifiOff,
} from "lucide-react";
import { SUPABASE_URL, getMyUserId, supabase } from "@/lib/supabase";
import {
  Book,
  formatLabel,
  formatReadingDate,
  Reading,
  ReadingStatus,
  statusLabel,
  todayIsoString,
} from "@/lib/models";
import {
  computeBookReadingStats,
  computeProgressPct,
  mapReadingDbError,
  normalizeReadingPayload,
  sortReadingsForDetail,
  syncProgressFromPages,
  syncProgressFromPct,
} from "@/lib/readingLogic.mjs";
import { BookWithSummary, seriesPartStatus, summarizeSeries } from "@/lib/libraryLogic.mjs";
import { extractCoverStoragePathFromUrl } from "@/lib/coverImageLogic.mjs";
import {
  isNetworkLikeError,
  OFFLINE_BANNER_TEXT,
  OFFLINE_READINGS_CACHE_KEY,
  readOfflineCache,
} from "@/lib/offlineCache.mjs";
import { languageLabel } from "@/lib/bookLanguage.mjs";
import { errorText } from "@/lib/errorText.mjs";
import { placeLabel } from "@/lib/account";
import { createLatestSaver, LatestSaver } from "@/lib/latestSaver.mjs";
import { searchOutcome, sourceLabel } from "@/lib/searchOutcome.mjs";
import { deleteBookCoverByUrl, uploadBookCover } from "@/lib/coverUpload";
import { searchBooksApi } from "@/lib/bookSearch";
import { BookCover } from "./BookCover";
import { ConfirmDialog, Modal } from "./Modal";
import { ReadingModal } from "./ReadingModal";
import { QuotesSection } from "./QuotesSection";
import { seriesCountText, seriesNextText } from "./SeriesList";
import { AddBookModal } from "./AddBookModal";
import { formatDecimal, formatPercent, getLang, plural, t } from "@/lib/i18n.mjs";

export interface BookDetailViewProps {
  book: Book;
  allBooks?: (Book & Partial<Pick<BookWithSummary, "summary">>)[];
  places: string[];
  userId?: string | null;
  backLabel?: string;
  onBack: () => void;
  onChanged: () => void;
  onSelectBook?: (book: Book) => void;
}

export function BookDetailView({
  book,
  allBooks = [],
  places,
  userId = null,
  backLabel = t("Zpět do knihovny", "Back to library"),
  onBack,
  onChanged,
  onSelectBook,
}: BookDetailViewProps) {
  const [bookDetail, setBookDetail] = useState<Book>(book);
  const [readings, setReadings] = useState<Reading[]>([]);
  const [loadingReadings, setLoadingReadings] = useState(true);
  const [isOffline, setIsOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedDesc, setExpandedDesc] = useState(false);

  const [readingModal, setReadingModal] = useState<{
    open: boolean;
    editing: Reading | null;
    initialStatus?: ReadingStatus;
  }>({ open: false, editing: null });

  const [editingBookOpen, setEditingBookOpen] = useState(false);
  const [toDeleteReading, setToDeleteReading] = useState<Reading | null>(null);
  const [confirmDeleteBook, setConfirmDeleteBook] = useState(false);
  const [deletingBook, setDeletingBook] = useState(false);

  const [quickPagesText, setQuickPagesText] = useState("");
  const [quickPctText, setQuickPctText] = useState("");
  const [savingProgress, setSavingProgress] = useState(false);
  const [progressMsg, setProgressMsg] = useState<string | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverActionError, setCoverActionError] = useState<string | null>(null);
  const [coverPickerOpen, setCoverPickerOpen] = useState(false);
  const [coverPickerLoading, setCoverPickerLoading] = useState(false);
  const [coverPickerError, setCoverPickerError] = useState<string | null>(null);
  const [coverCandidates, setCoverCandidates] = useState<
    Array<{ url: string; title: string; sources: string[] }>
  >([]);

  const coverFileInputRef = useRef<HTMLInputElement | null>(null);
  const prevBookIdRef = useRef<number>(book.id);
  const activeBookIdRef = useRef<number>(book.id);
  activeBookIdRef.current = book.id;
  const mountedRef = useRef(true);
  const coverOpSeqRef = useRef(0);
  const bookDetailReqIdRef = useRef(0);
  const readingsReqIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      coverOpSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    setBookDetail(book);
  }, [book]);

  useEffect(() => {
    activeBookIdRef.current = book.id;
    if (prevBookIdRef.current !== book.id) {
      prevBookIdRef.current = book.id;
      coverOpSeqRef.current += 1;
      setReadings([]);
      setLoadingReadings(true);
      setQuickPagesText("");
      setQuickPctText("");
      setReadingModal({ open: false, editing: null });
      setEditingBookOpen(false);
      setToDeleteReading(null);
      setConfirmDeleteBook(false);
      setDeletingBook(false);
      setSavingProgress(false);
      setExpandedDesc(false);
      setProgressMsg(null);
      setProgressError(null);
      setUploadingCover(false);
      setCoverActionError(null);
      setIsOffline(false);
      setError(null);
    }
  }, [book.id]);

  const loadBookDetail = useCallback(async () => {
    const reqId = ++bookDetailReqIdRef.current;
    const targetBookId = book.id;
    try {
      const uid = userId ?? (await getMyUserId());
      const { data, error: err } = await supabase
        .from("books")
        .select("*")
        .eq("user_id", uid)
        .eq("id", targetBookId)
        .single();
      if (reqId !== bookDetailReqIdRef.current || activeBookIdRef.current !== targetBookId) {
        return;
      }
      if (err) throw err;
      if (data) setBookDetail(data as Book);
    } catch {
      // keep existing bookDetail if single refresh fails
    }
  }, [book.id, userId]);

  useEffect(() => {
    return () => {
      bookDetailReqIdRef.current += 1;
    };
  }, [book.id]);

  const loadReadings = useCallback(async () => {
    const reqId = ++readingsReqIdRef.current;
    const targetBookId = book.id;
    const storage = typeof window !== "undefined" ? window.localStorage : null;
    setLoadingReadings(true);

    const resolveOfflineUid = async (): Promise<string | null> => {
      if (userId) return userId;
      try {
        return await getMyUserId();
      } catch {
        return book.user_id || null;
      }
    };

    const tryOfflineReadings = async (): Promise<boolean> => {
      const uid = await resolveOfflineUid();
      if (reqId !== readingsReqIdRef.current || activeBookIdRef.current !== targetBookId) {
        return true;
      }
      const cached = readOfflineCache<Reading[]>(storage, OFFLINE_READINGS_CACHE_KEY, uid);
      if (Array.isArray(cached)) {
        const filtered = cached.filter((r) => r.book_id === targetBookId);
        setReadings(sortReadingsForDetail(filtered));
        setIsOffline(true);
        setError(null);
        return true;
      }
      return false;
    };

    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        const usedCache = await tryOfflineReadings();
        if (!usedCache && reqId === readingsReqIdRef.current && activeBookIdRef.current === targetBookId) {
          setError(t(
            "Jste offline a pro tuto knihu zatím nejsou uložená data čtení.",
            "You’re offline and there’s no saved reading data for this book yet."
          ));
        }
        return;
      }

      const uid = userId ?? (await getMyUserId());
      const { data, error: err } = await supabase
        .from("readings")
        .select("*")
        .eq("user_id", uid)
        .eq("book_id", targetBookId);
      if (reqId !== readingsReqIdRef.current || activeBookIdRef.current !== targetBookId) {
        return;
      }
      if (err) throw err;
      const sorted = sortReadingsForDetail((data as Reading[]) ?? []);
      setReadings(sorted);
      setIsOffline(false);
      setError(null);
    } catch (e) {
      if (reqId !== readingsReqIdRef.current || activeBookIdRef.current !== targetBookId) {
        return;
      }
      if ((typeof navigator !== "undefined" && navigator.onLine === false) || isNetworkLikeError(e)) {
        const usedCache = await tryOfflineReadings();
        if (usedCache) return;
        setError(t(
          "Jste offline a pro tuto knihu zatím nejsou uložená data čtení.",
          "You’re offline and there’s no saved reading data for this book yet."
        ));
        return;
      }
      setError(e instanceof Error ? e.message : t(
        "Chyba při načítání historie čtení.",
        "Couldn’t load the reading history."
      ));
    } finally {
      if (reqId === readingsReqIdRef.current && activeBookIdRef.current === targetBookId) {
        setLoadingReadings(false);
      }
    }
  }, [book.id, book.user_id, userId]);

  useEffect(() => {
    void loadReadings();
    return () => {
      readingsReqIdRef.current += 1;
    };
  }, [loadReadings]);

  useEffect(() => {
    const onOnline = () => {
      void loadBookDetail();
      void loadReadings();
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
    };
  }, [loadBookDetail, loadReadings]);

  const stats = useMemo(() => computeBookReadingStats(readings), [readings]);
  const activeReading = stats.activeReading;

  const activeProgressPct = activeReading
    ? computeProgressPct(activeReading, bookDetail.pages) ?? 0
    : 0;

  // Rozepsaná hodnota mimo render, aby druhé rychlé klepnutí navázalo na první.
  const quickPagesRef = useRef("");

  function showStoredProgress(reading: Reading | null) {
    const pct = reading ? computeProgressPct(reading, bookDetail.pages) : null;
    quickPagesRef.current =
      reading?.progress_pages != null ? String(reading.progress_pages) : "";
    setQuickPagesText(quickPagesRef.current);
    setQuickPctText(pct != null ? String(pct) : "");
  }

  useEffect(() => {
    if (!progressSaverRef.current?.isBusy()) showStoredProgress(activeReading);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeReading, bookDetail.pages]);

  const series = useMemo(() => {
    const name = bookDetail.series?.trim().toLowerCase();
    if (!name) return null;
    const others = allBooks.filter(
      (b) => b.id !== bookDetail.id && b.series?.trim().toLowerCase() === name
    );
    const summary = allBooks.find((b) => b.id === bookDetail.id)?.summary;
    return summarizeSeries([{ ...bookDetail, summary }, ...others]);
  }, [allBooks, bookDetail]);

  const lang = getLang();
  const facts = useMemo(() => {
    const parts: string[] = [];
    if (bookDetail.publish_year) parts.push(String(bookDetail.publish_year));
    if (bookDetail.pages) {
      parts.push(
        `${bookDetail.pages} ${plural(bookDetail.pages, "strana", "strany", "stran", "page", "pages")}`
      );
    }
    parts.push(formatLabel(bookDetail.format));
    if (bookDetail.language) parts.push(languageLabel(bookDetail.language));
    return parts.join(" · ");
  }, [bookDetail, lang]);

  function handleQuickPagesChange(val: string) {
    quickPagesRef.current = val;
    setQuickPagesText(val);
    setProgressMsg(null);
    setProgressError(null);
    const synced = syncProgressFromPages(val, bookDetail.pages);
    if (synced.progress_pct !== undefined) {
      setQuickPctText(synced.progress_pct != null ? String(synced.progress_pct) : "");
    }
  }

  function handleQuickPctChange(val: string) {
    setQuickPctText(val);
    setProgressMsg(null);
    setProgressError(null);
    const synced = syncProgressFromPct(val, bookDetail.pages);
    if (synced.progress_pages !== undefined) {
      quickPagesRef.current =
        synced.progress_pages != null ? String(synced.progress_pages) : "";
      setQuickPagesText(quickPagesRef.current);
    }
  }

  function bumpQuickPages(delta: number) {
    const current = Number(quickPagesRef.current || 0);
    const base = Number.isFinite(current) && current >= 0 ? current : 0;
    const next = bookDetail.pages ? Math.min(bookDetail.pages, base + delta) : base + delta;
    handleQuickPagesChange(String(next));
    const pct = syncProgressFromPages(next, bookDetail.pages).progress_pct;
    saveProgress(String(next), pct != null ? String(pct) : "", true);
  }

  type ProgressWrite = {
    reading: Reading;
    progress: Pick<Reading, "progress_pages" | "progress_pct">;
    /** Klepnutí na „+10“ po chybě vrátí uložený stav, ručně zadané číslo v poli zůstane. */
    revertOnError: boolean;
  };
  const progressSaverRef = useRef<LatestSaver<ProgressWrite> | null>(null);
  const lastWriteRef = useRef<ProgressWrite | null>(null);

  function progressSettled({ saved, error: err }: { saved?: ProgressWrite; error?: unknown }) {
    if (!mountedRef.current) {
      if (saved) onChanged();
      return;
    }
    setSavingProgress(false);
    const last = lastWriteRef.current!;
    const stored = saved ? { ...saved.reading, ...saved.progress } : last.reading;
    if (saved) {
      setReadings((prev) =>
        prev.map((r) => (r.id === stored.id ? { ...r, ...saved.progress } : r))
      );
      onChanged();
    }
    if (err) {
      setProgressError(t(
        `Postup se neuložil. ${mapReadingDbError(err)}`,
        `Your progress wasn’t saved. ${mapReadingDbError(err)}`
      ));
      if (last.revertOnError) showStoredProgress(stored);
    } else {
      setProgressMsg(t("Průběh uložen.", "Progress saved."));
    }
  }
  const progressSettledRef = useRef(progressSettled);
  progressSettledRef.current = progressSettled;

  function saveProgress(pagesText: string, pctText: string, revertOnError: boolean) {
    if (!activeReading) return;
    setProgressMsg(null);
    setProgressError(null);

    const normalized = normalizeReadingPayload(
      {
        book_id: bookDetail.id,
        status: "reading",
        started_on: activeReading.started_on,
        finished_on: null,
        date_precision: "day",
        progress_pages: pagesText,
        progress_pct: pctText,
        place: activeReading.place,
        rating: activeReading.rating,
        note: activeReading.note,
      },
      {
        bookPages: bookDetail.pages,
        hasOtherActiveReading: false,
        todayIso: todayIsoString(),
      }
    );

    if (!normalized.ok) {
      setProgressError(normalized.error);
      return;
    }

    progressSaverRef.current ??= createLatestSaver<ProgressWrite>(
      async ({ reading, progress }) => {
        const { error: err } = await supabase
          .from("readings")
          .update(progress)
          .eq("id", reading.id);
        if (err) throw err;
      },
      { onSettled: (result) => progressSettledRef.current(result) }
    );
    const write: ProgressWrite = {
      reading: activeReading,
      progress: {
        progress_pages: normalized.payload.progress_pages,
        progress_pct: normalized.payload.progress_pct,
      },
      revertOnError,
    };
    lastWriteRef.current = write;
    setSavingProgress(true);
    progressSaverRef.current.push(write);
  }

  async function toggleWantToRead() {
    const targetBookId = activeBookIdRef.current;
    const next = !bookDetail.want_to_read;
    setBookDetail((prev) => ({ ...prev, want_to_read: next }));
    const { error: err } = await supabase
      .from("books")
      .update({ want_to_read: next })
      .eq("id", targetBookId);
    if (err) {
      if (mountedRef.current && activeBookIdRef.current === targetBookId) {
        setBookDetail((prev) => ({ ...prev, want_to_read: !next }));
        setError(errorText(err, t("Změnu se nepodařilo uložit.", "Couldn’t save the change.")));
      }
      return;
    }
    onChanged();
  }

  async function confirmDeleteReading(r: Reading) {
    const targetBookId = activeBookIdRef.current;
    setToDeleteReading(null);
    const snapshot = readings;
    setReadings((prev) => prev.filter((item) => item.id !== r.id));
    try {
      const { error: err } = await supabase.from("readings").delete().eq("id", r.id);
      if (err) throw err;
      onChanged();
    } catch (e) {
      if (mountedRef.current && activeBookIdRef.current === targetBookId) {
        setReadings(snapshot);
        setError(mapReadingDbError(e));
      }
    }
  }

  const hasOwnStorageCover = useMemo(
    () => extractCoverStoragePathFromUrl(bookDetail.cover_url, SUPABASE_URL) != null,
    [bookDetail.cover_url]
  );

  async function handleDirectCoverUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || uploadingCover || deletingBook) return;

    const seq = ++coverOpSeqRef.current;
    const targetBookId = activeBookIdRef.current;
    const previousCoverUrl = bookDetail.cover_url;
    setUploadingCover(true);
    setCoverActionError(null);

    let uploadedUrl: string | null = null;
    let uid: string | null = null;
    try {
      uid = await getMyUserId();
      uploadedUrl = await uploadBookCover(uid, file, `book-${targetBookId}`);
      const { data: updatedRow, error: updateErr } = await supabase
        .from("books")
        .update({ cover_url: uploadedUrl })
        .eq("id", targetBookId)
        .select("id")
        .maybeSingle();
      if (updateErr || !updatedRow) {
        await deleteBookCoverByUrl(uploadedUrl, uid).catch(() => {});
        uploadedUrl = null;
        if (updateErr) throw updateErr;
        throw new Error(t(
          "Knihu se nepodařilo najít pro uložení obálky.",
          "Couldn’t find the book to save the cover."
        ));
      }

      if (previousCoverUrl && previousCoverUrl !== uploadedUrl) {
        await deleteBookCoverByUrl(previousCoverUrl, uid).catch(() => {});
      }
      if (
        mountedRef.current &&
        activeBookIdRef.current === targetBookId &&
        seq === coverOpSeqRef.current
      ) {
        setBookDetail((prev) => ({ ...prev, cover_url: uploadedUrl }));
      }
      onChanged();
    } catch (err) {
      if (uploadedUrl) {
        await deleteBookCoverByUrl(uploadedUrl, uid ?? undefined).catch(() => {});
      }
      if (
        mountedRef.current &&
        activeBookIdRef.current === targetBookId &&
        seq === coverOpSeqRef.current
      ) {
        setCoverActionError(errorText(err, t(
          "Nepodařilo se nahrát vlastní obálku.",
          "Couldn’t upload your cover."
        )));
      }
    } finally {
      if (
        mountedRef.current &&
        activeBookIdRef.current === targetBookId &&
        seq === coverOpSeqRef.current
      ) {
        setUploadingCover(false);
      }
    }
  }

  async function handleRemoveOwnCover() {
    if (uploadingCover || deletingBook || !hasOwnStorageCover) return;
    const seq = ++coverOpSeqRef.current;
    const targetBookId = activeBookIdRef.current;
    const previousCoverUrl = bookDetail.cover_url;
    setUploadingCover(true);
    setCoverActionError(null);

    try {
      const uid = await getMyUserId();
      const { data: updatedRow, error: updateErr } = await supabase
        .from("books")
        .update({ cover_url: null })
        .eq("id", targetBookId)
        .select("id")
        .maybeSingle();
      if (updateErr) throw updateErr;
      if (!updatedRow) {
        throw new Error(t(
          "Knihu se nepodařilo najít pro odstranění obálky.",
          "Couldn’t find the book to remove the cover."
        ));
      }

      if (previousCoverUrl) {
        await deleteBookCoverByUrl(previousCoverUrl, uid).catch(() => {});
      }
      if (
        mountedRef.current &&
        activeBookIdRef.current === targetBookId &&
        seq === coverOpSeqRef.current
      ) {
        setBookDetail((prev) => ({ ...prev, cover_url: null }));
      }
      onChanged();
    } catch (err) {
      if (
        mountedRef.current &&
        activeBookIdRef.current === targetBookId &&
        seq === coverOpSeqRef.current
      ) {
        setCoverActionError(errorText(err, t(
          "Nepodařilo se odstranit vlastní obálku.",
          "Couldn’t remove your cover."
        )));
      }
    } finally {
      if (
        mountedRef.current &&
        activeBookIdRef.current === targetBookId &&
        seq === coverOpSeqRef.current
      ) {
        setUploadingCover(false);
      }
    }
  }

  async function openCoverPicker() {
    setCoverPickerOpen(true);
    setCoverPickerLoading(true);
    setCoverPickerError(null);
    setCoverCandidates([]);
    try {
      const q = [bookDetail.title, bookDetail.authors?.[0]].filter(Boolean).join(" ");
      const res = await searchBooksApi(q, 10);
      const seen = new Set<string>();
      const list: Array<{ url: string; title: string; sources: string[] }> = [];
      for (const item of res.results) {
        if (item.coverUrl && !seen.has(item.coverUrl)) {
          seen.add(item.coverUrl);
          list.push({
            url: item.coverUrl,
            title: item.title,
            sources: item.usedSources,
          });
        }
      }
      setCoverCandidates(list);
      if (list.length === 0) {
        setCoverPickerError(
          searchOutcome(res).kind === "failed"
            ? t(
              "Katalogy knih teď neodpovídají. Zkus to za chvíli znovu.",
              "The book catalogues aren’t responding. Try again in a moment."
            )
            : t(
              "Pro tuto knihu nebyly nalezeny žádné online obálky.",
              "No covers found online for this book."
            )
        );
      }
    } catch (e) {
      setCoverPickerError(errorText(e, t(
        "Nepodařilo se vyhledat obálky.",
        "Couldn’t search for covers."
      )));
    } finally {
      setCoverPickerLoading(false);
    }
  }

  async function applyPickedCover(nextUrl: string) {
    if (uploadingCover) return;
    setUploadingCover(true);
    setCoverActionError(null);
    const previousCoverUrl = bookDetail.cover_url;
    try {
      const uid = userId ?? (await getMyUserId());
      const { error: updateErr } = await supabase
        .from("books")
        .update({ cover_url: nextUrl })
        .eq("id", bookDetail.id);
      if (updateErr) throw updateErr;
      if (previousCoverUrl && previousCoverUrl !== nextUrl) {
        await deleteBookCoverByUrl(previousCoverUrl, uid).catch(() => {});
      }
      setBookDetail((prev) => ({ ...prev, cover_url: nextUrl }));
      setCoverPickerOpen(false);
      onChanged();
    } catch (e) {
      setCoverActionError(errorText(e, t(
        "Nepodařilo se uložit obálku.",
        "Couldn’t save the cover."
      )));
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleDeleteBook() {
    if (deletingBook || uploadingCover) return;
    setDeletingBook(true);
    const coverUrlToCleanup = bookDetail.cover_url;
    try {
      const { error: err } = await supabase.from("books").delete().eq("id", bookDetail.id);
      if (err) throw err;
      if (coverUrlToCleanup) {
        await deleteBookCoverByUrl(coverUrlToCleanup).catch(() => {});
      }
      setConfirmDeleteBook(false);
      onChanged();
      onBack();
    } catch (e) {
      setError(errorText(e, t("Nepodařilo se smazat knihu.", "Couldn’t delete the book.")));
      setConfirmDeleteBook(false);
    } finally {
      setDeletingBook(false);
    }
  }

  function formatReadingTimelineLabel(r: Reading): string {
    if (r.status === "finished" && r.finished_on) {
      return formatReadingDate(r.finished_on, r.date_precision ?? "day");
    }
    if (r.started_on) {
      return `${t("Od", "Since")} ${formatReadingDate(r.started_on, "day")}`;
    }
    return statusLabel(r.status);
  }

  return (
    <div className="screen-container detail-screen">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack}>
          <ChevronLeft size={22} />
          <span className="label-wide">{backLabel}</span>
          <span className="label-narrow">{t("Zpět", "Back")}</span>
        </button>
        <div className="nav-inline-title">{bookDetail.title}</div>
        <div className="nav-actions">
          <button
            type="button"
            className="nav-action-btn"
            title={t("Upravit knihu", "Edit book")}
            aria-label={t("Upravit knihu", "Edit book")}
            onClick={() => setEditingBookOpen(true)}
          >
            <Pencil size={16} />
            <span className="label-wide">{t("Upravit", "Edit")}</span>
          </button>
          <button
            type="button"
            className="primary-action-btn compact"
            onClick={() =>
              setReadingModal({
                open: true,
                editing: null,
                initialStatus: activeReading ? "finished" : "reading",
              })
            }
          >
            <Plus size={17} />
            <span className="label-wide">{t("Přidat čtení", "Add reading")}</span>
            <span className="label-narrow">{t("Čtení", "Reading")}</span>
          </button>
        </div>
      </div>

      <div className="detail-hero-card">
        <div className="detail-backdrop book-hero">
        </div>

        <div className="detail-hero-body">
          <div className="detail-hero-content book-hero-content">
            <div className="detail-poster-wrap">
              <BookCover
                coverUrl={bookDetail.cover_url}
                title={bookDetail.title}
                author={bookDetail.authors?.[0]}
                size="detail"
                className="detail-poster"
              />
            </div>
            <div className="detail-title-block">
              <h1 className="detail-main-title">{bookDetail.title}</h1>
              {bookDetail.authors?.length > 0 && (
                <div className="secondary-text" style={{ fontSize: 16, fontWeight: 500 }}>
                  {bookDetail.authors.join(", ")}
                </div>
              )}
              <div className="secondary-text detail-facts">{facts}</div>

              {(bookDetail.series ||
                (bookDetail.genres && bookDetail.genres.length > 0) ||
                (bookDetail.tags && bookDetail.tags.length > 0)) && (
                <div className="chips-row">
                  {bookDetail.series && (
                    <span className="chip-cert">
                      {bookDetail.series}
                      {bookDetail.series_index != null ? ` #${bookDetail.series_index}` : ""}
                    </span>
                  )}
                  {bookDetail.genres?.map((g) => (
                    <span key={g} className="chip-genre">
                      {g}
                    </span>
                  ))}
                  {bookDetail.tags?.map((t) => (
                    <span
                      key={`tag-${t}`}
                      className="chip-genre"
                      style={{
                        background: "color-mix(in srgb, var(--accent) 18%, transparent)",
                        borderColor: "color-mix(in srgb, var(--accent) 40%, transparent)",
                        color: "var(--accent-text)",
                      }}
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}

              <div className="trailer-row">
                <button
                  type="button"
                  aria-pressed={bookDetail.want_to_read}
                  className={`pill-action-btn ${
                    bookDetail.want_to_read ? "success solid" : "success"
                  }`}
                  onClick={() => void toggleWantToRead()}
                >
                  {bookDetail.want_to_read ? <Check size={15} /> : <Bookmark size={15} />}
                  <span>
                    {bookDetail.want_to_read ? t(
                      "V seznamu Chci číst",
                      "On your Want to read list"
                    ) : t("Chci číst", "Want to read")}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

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

      <div className="detail-columns">
        {/* Levý sloupec: Aktivní čtení, anotace, metadata a série */}
        <div className="detail-col-main">
          {activeReading && (
            <div className="ios-section">
              <div className="ios-section-header">{t("Právě čtu", "Reading now")}</div>
              <div className="ios-card">
                <div className="ios-row space-between">
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {activeReading.started_on
                        ? `${t("Začato", "Started")} ${formatReadingDate(activeReading.started_on, "day")}`
                        : t("Aktivní čtení", "Current reading")}
                    </div>
                    {activeReading.place && (
                      <div className="secondary-text" style={{ fontSize: 13 }}>
                        {placeLabel(activeReading.place)}
                      </div>
                    )}
                  </div>
                  <span className="reading-status-pill reading">{formatPercent(activeProgressPct)}</span>
                </div>

                <div className="ios-row column-start">
                  <div
                    className="reading-progress-track"
                    role="progressbar"
                    aria-label={t("Postup čtení", "Reading progress")}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={activeProgressPct}
                  >
                    <div
                      className="reading-progress-fill"
                      style={{ width: `${activeProgressPct}%` }}
                    />
                  </div>
                  <div className="secondary-text" style={{ fontSize: 13, marginTop: 6 }}>
                    {activeReading.progress_pages != null
                      ? bookDetail.pages
                        ? t(
                            `Strana ${activeReading.progress_pages} z ${bookDetail.pages} (${activeProgressPct} %)`,
                            `Page ${activeReading.progress_pages} of ${bookDetail.pages} (${activeProgressPct}%)`
                          )
                        : t(
                          `Strana ${activeReading.progress_pages}`,
                          `Page ${activeReading.progress_pages}`
                        )
                      : `${t("Průběh:", "Progress:")} ${formatPercent(activeProgressPct)}`}
                  </div>
                </div>

                <div className="ios-row quick-progress-row">
                  <div style={{ flex: 1, minWidth: 90 }}>
                    <label htmlFor="progress-pages" className="field-label">
                      {t("Strana", "Page")}
                    </label>
                    <input
                      id="progress-pages"
                      type="number"
                      min={0}
                      max={bookDetail.pages ?? undefined}
                      className="ios-input"
                      placeholder={bookDetail.pages ? `0–${bookDetail.pages}` : t("Strana", "Page")}
                      value={quickPagesText}
                      onChange={(e) => handleQuickPagesChange(e.target.value)}
                    />
                  </div>
                  <div style={{ width: 92 }}>
                    <label htmlFor="progress-pct" className="field-label">
                      {t("Procenta", "Percent")}
                    </label>
                    <input
                      id="progress-pct"
                      type="number"
                      min={0}
                      max={100}
                      className="ios-input"
                      placeholder="0–100"
                      value={quickPctText}
                      onChange={(e) => handleQuickPctChange(e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    disabled={savingProgress}
                    onClick={() => saveProgress(quickPagesText, quickPctText, false)}
                  >
                    {savingProgress ? t("Ukládám…", "Saving…") : t("Uložit postup", "Save progress")}
                  </button>
                </div>

                <div className="ios-row active-reading-actions">
                  <button
                    type="button"
                    className="quick-step-btn"
                    onClick={() => bumpQuickPages(10)}
                  >
                    {t("+10 str.", "+10 p.")}
                  </button>
                  <button
                    type="button"
                    className="quick-step-btn"
                    onClick={() => bumpQuickPages(25)}
                  >
                    {t("+25 str.", "+25 p.")}
                  </button>
                  <span className="flex-spacer" />
                  <button
                    type="button"
                    className="pill-action-btn success"
                    onClick={() =>
                      setReadingModal({
                        open: true,
                        editing: activeReading,
                        initialStatus: "finished",
                      })
                    }
                  >
                    <Check size={14} />
                    <span>{t("Dočíst", "Finish")}</span>
                  </button>
                  <button
                    type="button"
                    className="quick-step-btn"
                    onClick={() =>
                      setReadingModal({
                        open: true,
                        editing: activeReading,
                        initialStatus: "abandoned",
                      })
                    }
                  >
                    <PauseCircle size={14} />
                    <span>{t("Odložit", "Set aside")}</span>
                  </button>
                </div>

                {(progressMsg || progressError) && (
                  <div className="ios-row" style={{ fontSize: 13 }}>
                    {progressError ? (
                      <span role="alert" className="error-text">
                        {progressError}
                      </span>
                    ) : (
                      <span role="status" className="success-text">
                        {progressMsg}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {bookDetail.description && (
            <div className="ios-section">
              <div className="ios-section-header">{t("Anotace", "Description")}</div>
              <div className="ios-card">
                <div className="ios-row column-start">
                  <p className={expandedDesc ? "overview-text" : "overview-text clamped"}>
                    {bookDetail.description}
                  </p>
                  {bookDetail.description.length > 280 && (
                    <button
                      type="button"
                      className="text-toggle-btn accent-text"
                      onClick={() => setExpandedDesc((e) => !e)}
                    >
                      {expandedDesc ? t("Méně", "Less") : t("Více", "More")}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <QuotesSection bookId={book.id} />

          <div className="ios-section">
            <div className="ios-section-header">{t("Podrobnosti o vydání", "Edition details")}</div>
            <div className="ios-card">
              {bookDetail.authors?.length > 0 && (
                <div className="ios-row space-between">
                  <span>{t("Autoři", "Authors")}</span>
                  <span className="secondary-text right-align">
                    {bookDetail.authors.join(", ")}
                  </span>
                </div>
              )}
              {bookDetail.translator && (
                <div className="ios-row space-between">
                  <span>{t("Překladatel", "Translator")}</span>
                  <span className="secondary-text right-align">{bookDetail.translator}</span>
                </div>
              )}
              {bookDetail.publisher && (
                <div className="ios-row space-between">
                  <span>{t("Nakladatel", "Publisher")}</span>
                  <span className="secondary-text right-align">{bookDetail.publisher}</span>
                </div>
              )}
              {bookDetail.publish_year && (
                <div className="ios-row space-between">
                  <span>{t("Rok vydání", "Year published")}</span>
                  <span className="secondary-text">{bookDetail.publish_year}</span>
                </div>
              )}
              {bookDetail.pages && (
                <div className="ios-row space-between">
                  <span>{t("Počet stran", "Pages")}</span>
                  <span className="secondary-text">{bookDetail.pages}</span>
                </div>
              )}
              {bookDetail.language && (
                <div className="ios-row space-between">
                  <span>{t("Jazyk", "Language")}</span>
                  <span className="secondary-text">{languageLabel(bookDetail.language)}</span>
                </div>
              )}
              <div className="ios-row space-between">
                <span>{t("Formát", "Format")}</span>
                <span className="secondary-text">{formatLabel(bookDetail.format)}</span>
              </div>
              {bookDetail.isbn13 && (
                <div className="ios-row space-between">
                  <span>ISBN-13</span>
                  <span className="secondary-text">{bookDetail.isbn13}</span>
                </div>
              )}
              {bookDetail.cnb && (
                <div className="ios-row space-between">
                  <span>{t("ČNB", "Czech National Bibliography no.")}</span>
                  <span className="secondary-text">{bookDetail.cnb}</span>
                </div>
              )}
              {bookDetail.note && (
                <div className="ios-row column-start">
                  <span className="secondary-text" style={{ fontSize: 12, marginBottom: 4 }}>
                    {t("Poznámka ke knize", "Note about the book")}
                  </span>
                  <span>{bookDetail.note}</span>
                </div>
              )}
            </div>
          </div>

          {series && (
            <div className="ios-section">
              <div className="ios-section-header">{t("Série:", "Series:")} {series.name}</div>
              <div className="ios-card">
                <div className="ios-row column-start">
                  <div style={{ fontWeight: 600 }}>{seriesCountText(series)}</div>
                  <div className="secondary-text" style={{ fontSize: 13 }}>
                    {seriesNextText(series)}
                  </div>
                </div>
                {series.books.map((sb) => {
                  const isCurrent = sb.id === bookDetail.id;
                  const status = seriesPartStatus(sb);
                  return (
                    <button
                      key={sb.id}
                      type="button"
                      disabled={isCurrent || !onSelectBook}
                      className={`ios-row ios-button-row media-row ${
                        isCurrent ? "series-item-active" : ""
                      }`}
                      onClick={() => {
                        if (!isCurrent && onSelectBook) onSelectBook(sb);
                      }}
                    >
                      <BookCover
                        coverUrl={sb.cover_url}
                        title={sb.title}
                        author={sb.authors?.[0]}
                        size="thumb"
                      />
                      <div className="media-info">
                        <div className="media-title">
                          {sb.series_index != null ? `#${sb.series_index} · ` : ""}
                          {sb.title}
                        </div>
                        <div className="media-sub">
                          {[sb.publish_year, sb.pages ? t(`${sb.pages} s.`, `${sb.pages} p.`) : null]
                            .filter(Boolean)
                            .join(" · ") || (isCurrent ? t(
                              "Právě zobrazeno",
                              "You’re viewing this one"
                            ) : t("Díl série", "Part of the series"))}
                        </div>
                      </div>
                      {status && (
                        <span className={`reading-status-pill ${status}`}>
                          {statusLabel(status)}
                        </span>
                      )}
                      {isCurrent ? (
                        <span className="role-badge">{t("Aktuální", "Current")}</span>
                      ) : (
                        onSelectBook && <ChevronRight size={18} className="chevron-icon" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Pravý sloupec: Statistiky, historie čtení a správa knihy */}
        <div className="detail-col-side">
          {readings.length > 0 && (
            <div className="ios-section">
              <div className="ios-section-header">{t("Statistiky", "Stats")}</div>
              <div className="ios-card">
                <div className="ios-row space-between">
                  <span>{t("Počet dočtení", "Times finished")}</span>
                  <span className="bold">{stats.finishedCount}×</span>
                </div>
                {stats.abandonedCount > 0 && (
                  <div className="ios-row space-between">
                    <span>{t("Odloženo", "Set aside")}</span>
                    <span className="secondary-text">{stats.abandonedCount}×</span>
                  </div>
                )}
                {stats.firstFinished && (
                  <div className="ios-row space-between">
                    <span>{t("První dočtení", "First finished")}</span>
                    <span className="secondary-text">
                      {formatReadingDate(
                        stats.firstFinished.finished_on,
                        stats.firstFinished.date_precision
                      )}
                    </span>
                  </div>
                )}
                {stats.lastFinished && (
                  <div className="ios-row space-between">
                    <span>{t("Poslední dočtení", "Last finished")}</span>
                    <span className="secondary-text">
                      {formatReadingDate(
                        stats.lastFinished.finished_on,
                        stats.lastFinished.date_precision
                      )}
                    </span>
                  </div>
                )}
                {stats.avgRating != null && (
                  <div className="ios-row space-between">
                    <span>{t("Průměrné hodnocení", "Average rating")}</span>
                    <span className="bold accent-text">
                      ★ {formatDecimal(stats.avgRating)} / 10
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="ios-section">
            <div className="ios-section-header">{t("Historie čtení", "Reading history")}</div>
            <div className="ios-card">
              {loadingReadings && readings.length === 0 ? (
                <div className="ios-row secondary-text">
                  {t(
                    "Načítám historii čtení…",
                    "Loading reading history…"
                  )}
                </div>
              ) : readings.length === 0 ? (
                <div
                  className="ios-row"
                  style={{
                    flexDirection: "column",
                    alignItems: "center",
                    textAlign: "center",
                    gap: 10,
                    padding: "24px 16px",
                  }}
                >
                  <BookOpen size={28} style={{ opacity: 0.45 }} />
                  <div className="secondary-text" style={{ fontSize: 14 }}>
                    {t(
                      "Tato kniha zatím nemá žádný záznam čtení.",
                      "You haven’t logged any reading of this book yet."
                    )}
                  </div>
                  <button
                    type="button"
                    className="secondary-pill-btn"
                    onClick={() =>
                      setReadingModal({
                        open: true,
                        editing: null,
                        initialStatus: "reading",
                      })
                    }
                  >
                    {t("Začít číst nebo zapsat dočtení", "Start reading or log a finish")}
                  </button>
                </div>
              ) : (
                readings.map((r) => (
                  <div key={r.id} className="ios-row viewing-item-row">
                    <button
                      type="button"
                      className="viewing-main-btn"
                      onClick={() =>
                        setReadingModal({ open: true, editing: r })
                      }
                    >
                      <div className="viewing-top-line">
                        <span className={`reading-status-pill ${r.status}`}>
                          {statusLabel(r.status)}
                        </span>
                        <span className="viewing-date">
                          {formatReadingTimelineLabel(r)}
                        </span>
                        <span className="flex-spacer" />
                        {r.rating != null && (
                          <span className="viewing-rating">★ {r.rating}/10</span>
                        )}
                      </div>
                      {(r.place ||
                        (r.status !== "finished" &&
                          (r.progress_pages != null || r.progress_pct != null))) && (
                        <div className="secondary-text" style={{ fontSize: 13, marginTop: 4 }}>
                          {[
                            r.place && placeLabel(r.place),
                            r.status !== "finished" && r.progress_pages != null
                              ? bookDetail.pages
                                ? `${t("str.", "p.")} ${r.progress_pages}/${bookDetail.pages}`
                                : `${t("str.", "p.")} ${r.progress_pages}`
                              : null,
                            r.status !== "finished" &&
                            computeProgressPct(r, bookDetail.pages) != null
                              ? formatPercent(computeProgressPct(r, bookDetail.pages)!)
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      )}
                      {r.note && <div className="viewing-note">{r.note}</div>}
                    </button>
                    <button
                      type="button"
                      className="icon-subtle-btn edit-btn"
                      title={t("Upravit čtení", "Edit reading")}
                      aria-label={t("Upravit čtení", "Edit reading")}
                      onClick={() => setReadingModal({ open: true, editing: r })}
                    >
                      <Pencil size={17} />
                    </button>
                    <button
                      type="button"
                      className="icon-danger-btn"
                      title={t("Smazat čtení", "Delete reading")}
                      aria-label={t("Smazat čtení", "Delete reading")}
                      onClick={() => setToDeleteReading(r)}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="ios-section">
            <div className="ios-section-header">{t("Správa knihy", "Manage book")}</div>
            <div className="ios-card">
              <input
                ref={coverFileInputRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => void handleDirectCoverUpload(e)}
              />
              <button
                type="button"
                className="ios-row ios-button-row accent-text"
                disabled={uploadingCover}
                onClick={() => coverFileInputRef.current?.click()}
              >
                <Camera size={16} style={{ marginRight: 8 }} />
                {uploadingCover
                  ? t("Nahrávám obálku…", "Uploading cover…")
                  : bookDetail.cover_url
                  ? t("Změnit / vyfotit obálku", "Change cover / take a photo")
                  : t("Nahrát vlastní obálku", "Upload your own cover")}
              </button>
              <button
                type="button"
                className="ios-row ios-button-row accent-text"
                disabled={uploadingCover}
                onClick={() => void openCoverPicker()}
              >
                <Search size={16} style={{ marginRight: 8 }} />
                {t("Vyhledat obálku online", "Find a cover online")}
              </button>
              {hasOwnStorageCover && (
                <button
                  type="button"
                  className="ios-row ios-button-row destructive-text"
                  disabled={uploadingCover}
                  onClick={() => void handleRemoveOwnCover()}
                >
                  <ImageOff size={16} style={{ marginRight: 8 }} />
                  {t("Odstranit vlastní obálku", "Remove your cover")}
                </button>
              )}
              {coverActionError && (
                <div className="ios-row error-text" style={{ fontSize: 13 }}>
                  {coverActionError}
                </div>
              )}
              <button
                type="button"
                className="ios-row ios-button-row accent-text"
                onClick={() => setEditingBookOpen(true)}
              >
                <Pencil size={16} style={{ marginRight: 8 }} />
                {t("Upravit údaje knihy", "Edit book details")}
              </button>
              <button
                type="button"
                className="ios-row ios-button-row destructive-text"
                disabled={deletingBook || uploadingCover}
                onClick={() => setConfirmDeleteBook(true)}
              >
                <Trash2 size={16} style={{ marginRight: 8 }} />
                {t("Smazat knihu", "Delete book")}
              </button>
            </div>
          </div>
        </div>
      </div>

      {readingModal.open && (
        <ReadingModal
          book={bookDetail}
          places={places}
          editing={readingModal.editing}
          hasActiveReading={activeReading != null}
          initialStatus={readingModal.initialStatus}
          onClose={() => setReadingModal({ open: false, editing: null })}
          onSaved={() => {
            void loadBookDetail();
            void loadReadings();
            onChanged();
          }}
        />
      )}

      {editingBookOpen && (
        <AddBookModal
          editingBook={bookDetail}
          onClose={() => setEditingBookOpen(false)}
          onSaved={() => {
            void loadBookDetail();
            onChanged();
          }}
        />
      )}

      {toDeleteReading && (
        <ConfirmDialog
          title={t("Smazat čtení?", "Delete this reading?")}
          text={formatReadingTimelineLabel(toDeleteReading)}
          confirmLabel={t("Smazat", "Delete")}
          onCancel={() => setToDeleteReading(null)}
          onConfirm={() => void confirmDeleteReading(toDeleteReading)}
        />
      )}

      {coverPickerOpen && (
        <Modal
          title={t("Vybrat obálku", "Choose a cover")}
          closeLabel={t("Zavřít", "Close")}
          style={{ maxWidth: 560 }}
          busy={uploadingCover}
          error={coverActionError}
          onClose={() => setCoverPickerOpen(false)}
        >
          {coverPickerLoading && (
            <div className="center-pad secondary-text">
              {t(
                "Hledám obálky v Apple Books a Google…",
                "Looking for covers in Apple Books and Google…"
              )}
            </div>
          )}
          {coverPickerError && (
            <div className="ios-section">
              <div className="ios-card">
                <div className="ios-row secondary-text">{coverPickerError}</div>
              </div>
            </div>
          )}
          {!coverPickerLoading && coverCandidates.length > 0 && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
                gap: 12,
              }}
            >
              {coverCandidates.map((c) => (
                <button
                  key={c.url}
                  type="button"
                  disabled={uploadingCover}
                  onClick={() => void applyPickedCover(c.url)}
                  style={{
                    background: "transparent",
                    border: "none",
                    padding: 0,
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <BookCover coverUrl={c.url} title={c.title} size="card" />
                  <div
                    className="secondary-text"
                    style={{
                      fontSize: 11,
                      marginTop: 5,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {c.sources.map(sourceLabel).join(", ")}
                  </div>
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}

      {confirmDeleteBook && (
        <ConfirmDialog
          title={t(`Smazat „${bookDetail.title}“?`, `Delete “${bookDetail.title}”?`)}
          text={t(
            "Smaže se kniha i celá její historie čtení.",
            "The book and its whole reading history will be deleted."
          )}
          confirmLabel={deletingBook ? t("Mažu…", "Deleting…") : t("Smazat", "Delete")}
          busy={deletingBook || uploadingCover}
          onCancel={() => setConfirmDeleteBook(false)}
          onConfirm={() => void handleDeleteBook()}
        />
      )}
    </div>
  );
}
