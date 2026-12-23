"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookPlus,
  Camera,
  Edit3,
  Keyboard,
  RotateCw,
  ScanBarcode,
  Search,
  X,
} from "lucide-react";
import { getMyUserId, supabase } from "@/lib/supabase";
import { saveBooks } from "@/lib/saveBooks";
import { Book, BookFormat, BookSource, todayIsoString } from "@/lib/models";
import { BookSearchCandidate, searchBooksApi } from "@/lib/bookSearch";
import { languageOptions, normalizeLanguage, pickLanguage } from "@/lib/bookLanguage.mjs";
import { errorText } from "@/lib/errorText.mjs";
import { searchOutcome, sourceLabel } from "@/lib/searchOutcome.mjs";
import { parseManualIsbnInput, resolveManualFallbackPrefill } from "@/lib/isbnScanner.mjs";
import { validateCoverFile } from "@/lib/coverImageLogic.mjs";
import {
  CompressedCoverResult,
  compressCoverImage,
  deleteBookCoverByUrl,
  uploadCompressedCover,
} from "@/lib/coverUpload";
import { BarcodeScannerModal } from "./BarcodeScannerModal";
import { BookCover } from "./BookCover";
import { Modal, useFormChanged } from "./Modal";
import { Select } from "./Select";
import { t } from "@/lib/i18n.mjs";

type ModalMode = "search" | "form";

function Field({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`form-field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
    </label>
  );
}

export function AddBookModal({
  defaultWantToRead = false,
  editingBook = null,
  onClose,
  onSaved,
}: {
  defaultWantToRead?: boolean;
  editingBook?: Book | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEditing = editingBook != null;
  const [mode, setMode] = useState<ModalMode>(isEditing ? "form" : "search");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerInitialMode, setScannerInitialMode] = useState<"camera" | "manual">("camera");

  // Vyhledávání
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchNotice, setSearchNotice] = useState<string | null>(null);
  const [results, setResults] = useState<BookSearchCandidate[]>([]);
  const [outcome, setOutcome] = useState<ReturnType<typeof searchOutcome> | null>(null);

  // Formulář knihy
  const [source, setSource] = useState<BookSource>(editingBook?.source ?? "manual");
  const [olWorkKey, setOlWorkKey] = useState<string | null>(editingBook?.ol_work_key ?? null);
  const [olEditionKey, setOlEditionKey] = useState<string | null>(
    editingBook?.ol_edition_key ?? null
  );
  const [cnb, setCnb] = useState<string | null>(editingBook?.cnb ?? null);
  // Neznámý jazyk uložené knihy (null) musí zůstat neznámý, češtinu má jen nová kniha.
  const [language, setLanguage] = useState<string | null>(
    editingBook ? normalizeLanguage(editingBook.language) ?? editingBook.language : "cze"
  );
  const [sourceText, setSourceText] = useState(sourceLabel(editingBook?.source ?? "manual"));
  const [inconsistent, setInconsistent] = useState(false);

  const [title, setTitle] = useState(editingBook?.title ?? "");
  const [authorsText, setAuthorsText] = useState((editingBook?.authors ?? []).join(", "));
  const [isbnText, setIsbnText] = useState(editingBook?.isbn13 ?? "");
  const [publishYearText, setPublishYearText] = useState(
    editingBook?.publish_year != null ? String(editingBook.publish_year) : ""
  );
  const [pagesText, setPagesText] = useState(
    editingBook?.pages != null ? String(editingBook.pages) : ""
  );
  const [publisher, setPublisher] = useState(editingBook?.publisher ?? "");
  const [translator, setTranslator] = useState(editingBook?.translator ?? "");
  const [format, setFormat] = useState<BookFormat>(editingBook?.format ?? "print");
  const [series, setSeries] = useState(editingBook?.series ?? "");
  const [seriesIndexText, setSeriesIndexText] = useState(
    editingBook?.series_index != null ? String(editingBook.series_index) : ""
  );
  const [genresText, setGenresText] = useState((editingBook?.genres ?? []).join(", "));
  const [tagsText, setTagsText] = useState((editingBook?.tags ?? []).join(", "));
  const [coverUrl, setCoverUrl] = useState(editingBook?.cover_url ?? "");
  const [description, setDescription] = useState(editingBook?.description ?? "");
  const [note, setNote] = useState(editingBook?.note ?? "");
  const [wantToRead, setWantToRead] = useState(
    editingBook ? editingBook.want_to_read : defaultWantToRead
  );
  const [startReadingNow, setStartReadingNow] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [pendingCover, setPendingCover] = useState<
    (CompressedCoverResult & { previewUrl: string }) | null
  >(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);

  const changed = useFormChanged([
    title,
    authorsText,
    // Při hledání se ISBN vyplňuje samo ze skenu, to ještě není úprava.
    mode === "form" ? isbnText : "",
    publishYearText,
    pagesText,
    publisher,
    translator,
    format,
    series,
    seriesIndexText,
    genresText,
    tagsText,
    coverUrl,
    description,
    note,
    language,
    wantToRead,
    startReadingNow,
    pendingCover?.previewUrl,
  ]);

  const searchSeqRef = useRef(0);
  const coverSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previousCoverUrl = editingBook?.cover_url ?? null;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      coverSeqRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const url = pendingCover?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [pendingCover?.previewUrl]);

  function clearPendingCover() {
    coverSeqRef.current += 1;
    setPendingCover(null);
    setCoverError(null);
    setCoverBusy(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function handleCoverFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const validation = validateCoverFile({
      name: file.name,
      type: file.type,
      size: file.size,
    });
    if (!validation.ok) {
      setCoverError(validation.error);
      return;
    }

    const seq = ++coverSeqRef.current;
    setCoverBusy(true);
    setCoverError(null);
    try {
      const compressed = await compressCoverImage(file);
      if (!mountedRef.current || seq !== coverSeqRef.current) return;
      const previewUrl = URL.createObjectURL(compressed.blob);
      setPendingCover({ ...compressed, previewUrl });
    } catch (err) {
      if (!mountedRef.current || seq !== coverSeqRef.current) return;
      setCoverError(
        err instanceof Error ? err.message : t(
          "Obrázek obálky se nepodařilo zpracovat.",
          "Couldn’t process the cover image."
        )
      );
    } finally {
      if (mountedRef.current && seq === coverSeqRef.current) {
        setCoverBusy(false);
      }
    }
  }

  async function executeSearch(rawQuery: string, force = false) {
    const q = rawQuery.trim();
    if (q.length < 2 || (!force && searching)) return;
    const seq = ++searchSeqRef.current;
    setSearching(true);
    setSearchError(null);
    setSearchNotice(null);
    setOutcome(null);
    try {
      const res = await searchBooksApi(q, 8);
      if (seq !== searchSeqRef.current) return;
      setResults(res.results);
      const nextOutcome = searchOutcome(res);
      setOutcome(nextOutcome);
      if (nextOutcome.kind === "found" && nextOutcome.failedSources) {
        setSearchNotice(
          t(
            `Část zdrojů neodpověděla (${nextOutcome.failedSources}), zobrazeny dostupné výsledky.`,
            `Some sources didn’t respond (${nextOutcome.failedSources}), showing what we found.`
          )
        );
      } else if (nextOutcome.kind === "failed") {
        setSearchError(t(
          "Katalogy knih teď neodpovídají. Zkus hledání za chvíli zopakovat.",
          "The book catalogues aren’t responding. Try searching again in a moment."
        ));
      }
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      setResults([]);
      setSearchError(errorText(err, t("Vyhledávání se nepovedlo.", "The search didn’t work.")));
    } finally {
      if (seq === searchSeqRef.current) {
        setSearching(false);
      }
    }
  }

  async function runSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    await executeSearch(query);
  }

  function openScanner(initialMode: "camera" | "manual") {
    setScannerInitialMode(initialMode);
    setScannerOpen(true);
  }

  function handleBarcodeDetected(isbn13: string) {
    setScannerOpen(false);
    setMode("search");
    setQuery(isbn13);
    setIsbnText(isbn13);
    void executeSearch(isbn13, true);
  }

  function handleManualFallback(prefill?: string) {
    setScannerOpen(false);
    setSource("manual");
    setSourceText(sourceLabel("manual"));
    const resolved = resolveManualFallbackPrefill(prefill);
    if (resolved) {
      setIsbnText(resolved);
      const parsed = parseManualIsbnInput(resolved);
      if (parsed.valid && parsed.isbn13) {
        setQuery(parsed.isbn13);
      }
    }
    setSaveError(null);
    setMode("form");
  }

  function applyCandidate(c: BookSearchCandidate) {
    const primarySource: BookSource = c.usedSources.includes("knihovny")
      ? "knihovny"
      : c.usedSources.includes("google")
      ? "google"
      : c.usedSources.includes("openlibrary")
      ? "openlibrary"
      : "manual";

    const queryIsbn = parseManualIsbnInput(query);
    setSource(primarySource);
    setSourceText(c.usedSources.map(sourceLabel).join(", "));
    setLanguage(pickLanguage(c.languages));
    setOlWorkKey(c.workKey);
    setOlEditionKey(c.editionKey);
    setCnb(c.cnb);
    setInconsistent(Boolean(c.inconsistent));
    setTitle(c.title || "");
    setAuthorsText((c.authors || []).join(", "));
    setIsbnText(c.isbn13 || queryIsbn.isbn13 || "");
    setPublishYearText(c.publishYear ? String(c.publishYear) : "");
    setPagesText(c.pages ? String(c.pages) : "");
    setPublisher(c.publishers?.[0] || "");
    setTranslator(c.byStatement || "");
    setSeries(c.series || "");
    setSeriesIndexText(c.series && c.seriesIndex != null ? String(c.seriesIndex) : "");
    setGenresText((c.subjects || []).slice(0, 6).join(", "));
    setCoverUrl(c.coverUrl || "");
    clearPendingCover();
    setDescription(c.description || "");
    setSaveError(null);
    setMode("form");
  }

  function startManualFromQuery() {
    setSource("manual");
    setSourceText(sourceLabel("manual"));
    const parsedIsbn = parseManualIsbnInput(query);
    if (parsedIsbn.valid && parsedIsbn.isbn13) {
      setIsbnText(parsedIsbn.isbn13);
    } else if (query.trim() && !title.trim()) {
      setTitle(query.trim());
    }
    setSaveError(null);
    setMode("form");
  }

  function openFormTab() {
    if (!isbnText.trim()) {
      const parsedIsbn = parseManualIsbnInput(query);
      if (parsedIsbn.valid && parsedIsbn.isbn13) {
        setIsbnText(parsedIsbn.isbn13);
      }
    }
    setMode("form");
  }

  async function saveBook() {
    const cleanTitle = title.trim();
    if (!cleanTitle || saving || coverBusy) return;

    const rawIsbn = isbnText.trim();
    const parsedIsbn = rawIsbn ? parseManualIsbnInput(rawIsbn) : null;
    if (parsedIsbn && !parsedIsbn.valid) {
      setSaveError(parsedIsbn.error || t("Neplatné ISBN.", "Invalid ISBN."));
      return;
    }
    const isbn13 = parsedIsbn?.isbn13 ?? null;

    const publishYear = publishYearText.trim() ? Number(publishYearText.trim()) : null;
    if (publishYear !== null && (!Number.isInteger(publishYear) || publishYear < 1400 || publishYear > 2100)) {
      setSaveError(t(
        "Rok vydání musí být celé číslo mezi 1400 a 2100.",
        "The year published must be a whole number between 1400 and 2100."
      ));
      return;
    }

    const pages = pagesText.trim() ? Number(pagesText.trim()) : null;
    if (pages !== null && (!Number.isInteger(pages) || pages <= 0)) {
      setSaveError(t(
        "Počet stran musí být kladné celé číslo.",
        "The number of pages must be a positive whole number."
      ));
      return;
    }

    const seriesIndex = seriesIndexText.trim()
      ? Number(seriesIndexText.trim().replace(",", "."))
      : null;
    if (
      seriesIndex !== null &&
      (!Number.isFinite(seriesIndex) || seriesIndex < 0 || seriesIndex > 9999.99)
    ) {
      setSaveError(t(
        "Pořadí v sérii musí být číslo od 0 do 9999,99.",
        "The part number must be between 0 and 9999.99."
      ));
      return;
    }

    const authors = authorsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const genres = genresText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const tags = Array.from(
      new Set(
        tagsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

    setSaving(true);
    setSaveError(null);
    let uploadedCoverUrl: string | null = null;
    let coverOwnerUid: string | null = null;

    try {
      if (pendingCover) {
        coverOwnerUid = await getMyUserId();
        uploadedCoverUrl = await uploadCompressedCover(
          coverOwnerUid,
          pendingCover,
          editingBook?.id ? `book-${editingBook.id}` : "book"
        );
      }
      const finalCoverUrl = uploadedCoverUrl ?? (coverUrl.trim() || null);

      const bookPayload = {
        source,
        ol_work_key: olWorkKey,
        ol_edition_key: olEditionKey,
        isbn13,
        cnb,
        title: cleanTitle,
        authors,
        translator: translator.trim() || null,
        publisher: publisher.trim() || null,
        publish_year: publishYear,
        pages,
        language,
        format,
        genres,
        ...(tags.length > 0 || isEditing ? { tags } : {}),
        description: description.trim() || null,
        cover_url: finalCoverUrl,
        series: series.trim() || null,
        series_index: series.trim() ? seriesIndex : null,
        want_to_read: isEditing ? wantToRead : startReadingNow ? false : wantToRead,
        note: note.trim() || null,
      };

      if (isEditing && editingBook) {
        const { error } = await supabase
          .from("books")
          .update(bookPayload)
          .eq("id", editingBook.id);

        if (error) {
          if (error.code === "23505") {
            throw new Error(t(
              "Knihu s tímto ISBN-13 už v knihovně máš.",
              "You already have a book with this ISBN-13 in your library."
            ));
          }
          throw error;
        }
      } else {
        const { error } = await saveBooks([
          {
            book: bookPayload,
            readings: startReadingNow
              ? [{ status: "reading", started_on: todayIsoString() }]
              : [],
          },
        ]);

        if (error) {
          if ((error as { code?: string }).code === "23505") {
            throw new Error(t(
              "Knihu s tímto ISBN-13 už v knihovně máš.",
              "You already have a book with this ISBN-13 in your library."
            ));
          }
          throw error;
        }
      }

      if (isEditing && previousCoverUrl && previousCoverUrl !== finalCoverUrl) {
        await deleteBookCoverByUrl(previousCoverUrl, coverOwnerUid ?? undefined).catch(
          () => {}
        );
      }

      onSaved();
      onClose();
    } catch (e) {
      if (uploadedCoverUrl) {
        await deleteBookCoverByUrl(uploadedCoverUrl, coverOwnerUid ?? undefined).catch(
          () => {}
        );
      }
      setSaveError(errorText(e, t("Nepodařilo se uložit knihu.", "Couldn’t save the book.")));
    } finally {
      setSaving(false);
    }
  }

  const searchFallbackButtons = (
    <>
      <button
        type="button"
        className="btn-primary"
        disabled={searching}
        onClick={() => void executeSearch(query)}
      >
        <RotateCw size={17} />
        <span>{searching ? t("Hledám…", "Searching…") : t("Zkusit znovu", "Try again")}</span>
      </button>
      <button type="button" className="btn-secondary" onClick={startManualFromQuery}>
        <BookPlus size={17} />
        <span>{t("Zadat ručně", "Enter manually")}</span>
      </button>
    </>
  );

  return (
    <>
      <Modal
        title={isEditing ? t("Upravit knihu", "Edit book") : t("Přidat knihu", "Add book")}
        style={{ maxWidth: 640 }}
        busy={saving}
        changed={changed}
        error={mode === "form" ? saveError : null}
        onClose={onClose}
        action={
          mode === "form" && (
            <button
              type="button"
              className="nav-btn bold"
              disabled={!title.trim() || saving || coverBusy}
              onClick={() => void saveBook()}
            >
              {saving ? t("Ukládám…", "Saving…") : isEditing ? t("Uložit změny", "Save changes") : t("Uložit", "Save")}
            </button>
          )
        }
      >
        {/* Přepínač Vyhledat / Ruční zadání */}
        {!isEditing && (
          <div className="segmented-control" style={{ marginBottom: 16 }}>
            <button
              type="button"
              aria-pressed={mode === "search"}
              className={`segment-btn ${mode === "search" ? "active" : ""}`}
              onClick={() => setMode("search")}
            >
              <Search size={15} style={{ marginRight: 6, verticalAlign: "-2px" }} />
              {t("Vyhledat knihu", "Search")}
            </button>
            <button
              type="button"
              aria-pressed={mode === "form"}
              className={`segment-btn ${mode === "form" ? "active" : ""}`}
              onClick={openFormTab}
            >
              <Edit3 size={15} style={{ marginRight: 6, verticalAlign: "-2px" }} />
              {t("Ruční zadání", "Enter manually")}
            </button>
          </div>
        )}

        {mode === "search" && (
          <>
            <form onSubmit={runSearch} style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <div className="search-bar" style={{ flex: 1, marginBottom: 0 }}>
                <Search size={17} className="search-icon" />
                <input
                  type="text"
                  aria-label={t("Název, autor nebo ISBN", "Title, author or ISBN")}
                  placeholder={t("Název, autor nebo ISBN…", "Title, author or ISBN…")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <button
                type="submit"
                className="btn-primary"
                style={{ width: "auto", padding: "0 18px" }}
                disabled={query.trim().length < 2 || searching}
              >
                {searching ? t("Hledám…", "Searching…") : t("Hledat", "Search")}
              </button>
            </form>

            <div className="scanner-trigger-row">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => openScanner("camera")}
              >
                <ScanBarcode size={17} className="shrink-0" />
                <span>{t("Skenovat kód", "Scan code")}</span>
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => openScanner("manual")}
              >
                <Keyboard size={17} className="shrink-0" />
                <span>{t("Zadat ISBN", "Enter ISBN")}</span>
              </button>
            </div>

            {searchError && (
              <div className="ios-section">
                <div className="ios-card">
                  <div className="ios-row column-stretch">
                    <span role="alert" className="error-text">
                      {searchError}
                    </span>
                    {searchFallbackButtons}
                  </div>
                </div>
              </div>
            )}

            {searchNotice && (
              <div className="ios-section-footer" style={{ marginBottom: 10 }}>
                {searchNotice}
              </div>
            )}

            {results.length > 0 && (
              <div className="ios-section">
                <div className="ios-section-header">
                  {t(
                    `Nalezené knihy (${results.length}) — kliknutím předvyplníš formulář`,
                    `Books found (${results.length}) — click one to fill in the form`
                  )}
                </div>
                <div className="ios-card">
                  {results.map((c, idx) => (
                    <button
                      key={`${c.isbn13 || c.title}-${idx}`}
                      type="button"
                      className="ios-row ios-button-row"
                      style={{ gap: 12, alignItems: "flex-start", textAlign: "left" }}
                      onClick={() => applyCandidate(c)}
                    >
                      <BookCover
                        coverUrl={c.coverUrl}
                        title={c.title}
                        author={c.authors?.[0]}
                        size="thumb"
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 15 }}>{c.title}</div>
                        <div className="secondary-text" style={{ fontSize: 13 }}>
                          {[
                            c.authors?.join(", "),
                            c.publishYear,
                            c.pages ? t(`${c.pages} s.`, `${c.pages} p.`) : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                        {c.subjects?.length > 0 && (
                          <div
                            className="secondary-text"
                            style={{ fontSize: 12, marginTop: 2, opacity: 0.85 }}
                          >
                            {c.subjects.slice(0, 3).join(", ")}
                          </div>
                        )}
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
                          {c.usedSources.map((s) => (
                            <span key={s} className="role-badge" style={{ fontSize: 11 }}>
                              {sourceLabel(s)}
                            </span>
                          ))}
                          {c.isbn13 && (
                            <span className="secondary-text" style={{ fontSize: 11 }}>
                              ISBN {c.isbn13}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(outcome?.kind === "notFound" || outcome?.kind === "partial") && !searching && (
              <div className="ios-section">
                <div className="ios-card">
                  <div className="ios-row column-stretch">
                    <span className="secondary-text">
                      {outcome.kind === "notFound"
                        ? t(
                          "Kniha nebyla nalezena v katalozích. Můžeš ji zadat ručně.",
                          "The book isn’t in the catalogues. You can enter it manually."
                        )
                        : t(
                            `Kniha se nenašla, ale část katalogů neodpověděla (${outcome.failedSources}). Zkus hledání zopakovat, nebo ji zadej ručně.`,
                            `We didn’t find the book, but some catalogues didn’t respond (${outcome.failedSources}). Try again or enter it manually.`
                          )}
                    </span>
                    {outcome.kind === "partial" ? (
                      searchFallbackButtons
                    ) : (
                      <button type="button" className="btn-primary" onClick={startManualFromQuery}>
                        <BookPlus size={17} />
                        <span>{t("Zadat ručně", "Enter manually")}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {mode === "form" && (
          <>
            {inconsistent && (
              <div className="ios-section">
                <div className="ios-card">
                  <div className="ios-row" style={{ gap: 8, color: "var(--warning)" }}>
                    <AlertTriangle size={16} />
                    <span style={{ fontSize: 13 }}>
                      {t(
                        "Open Library hlásí nekonzistentní záznam pro toto ISBN — zkontroluj prosím údaje před uložením.",
                        "Open Library has an inconsistent record for this ISBN — please check the details before saving."
                      )}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="cover-upload-header">
              <BookCover
                coverUrl={pendingCover?.previewUrl || coverUrl.trim() || null}
                title={title.trim() || t("Nová kniha", "New book")}
                author={authorsText.split(",")[0]?.trim()}
                size="thumb"
              />
              <div className="cover-upload-info">
                <div style={{ fontWeight: 600, fontSize: 15 }}>
                  {title.trim() || t("Nová kniha", "New book")}
                </div>
                <div className="secondary-text" style={{ fontSize: 13 }}>
                  {t("Zdroj:", "Source:")} {sourceText}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => void handleCoverFileChange(e)}
                />
                <div className="cover-upload-actions">
                  <button
                    type="button"
                    className="cover-upload-btn"
                    disabled={coverBusy || saving}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Camera size={15} />
                    <span>
                      {coverBusy
                        ? t("Zpracovávám…", "Processing…")
                        : t("Nahrát / vyfotit obálku", "Upload cover / take a photo")}
                    </span>
                  </button>
                  {pendingCover ? (
                    <button
                      type="button"
                      className="cover-upload-clear-btn"
                      disabled={saving}
                      onClick={clearPendingCover}
                    >
                      <X size={14} />
                      <span>{t("Zrušit vybranou fotku", "Remove selected photo")}</span>
                    </button>
                  ) : (
                    coverUrl.trim() && (
                      <button
                        type="button"
                        className="cover-upload-clear-btn"
                        disabled={saving}
                        onClick={() => {
                          setCoverUrl("");
                          setCoverError(null);
                        }}
                      >
                        <X size={14} />
                        <span>{t("Odebrat obálku", "Remove cover")}</span>
                      </button>
                    )
                  )}
                </div>
                {pendingCover && (
                  <div className="cover-upload-meta">
                    {t("Připraveno k uložení:", "Ready to save:")} {pendingCover.width}×{pendingCover.height} px ·{" "}
                    {Math.max(1, Math.round(pendingCover.compressedSize / 1024))} kB{" "}
                    {pendingCover.contentType === "image/webp" ? "WebP" : "JPEG"}
                  </div>
                )}
                {coverError && (
                  <div className="error-text" style={{ fontSize: 13, marginTop: 6 }}>
                    {coverError}
                  </div>
                )}
              </div>
            </div>

            <div className="ios-section">
              <div className="ios-section-header">{t("Základní údaje", "Basic details")}</div>
              <div className="ios-card">
                <div className="ios-row">
                  <Field label={t("Název knihy (povinné)", "Book title (required)")}>
                    <input
                      type="text"
                      className="ios-input"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row">
                  <Field label={t("Autoři", "Authors")}>
                    <input
                      type="text"
                      className="ios-input"
                      placeholder={t("Oddělení čárkou", "Separated by commas")}
                      value={authorsText}
                      onChange={(e) => setAuthorsText(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row space-between">
                  <span>{t("Formát", "Format")}</span>
                  <Select<BookFormat>
                    ariaLabel={t("Formát", "Format")}
                    value={format}
                    options={[
                      { value: "print", label: t("Tištěná", "Print") },
                      { value: "ebook", label: t("E-kniha", "E-book") },
                      { value: "audio", label: t("Audiokniha", "Audiobook") },
                    ]}
                    onChange={setFormat}
                  />
                </div>
                <div className="ios-row">
                  <Field label="ISBN">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder={t("Např. 9788027508112", "E.g. 9788027508112")}
                      value={isbnText}
                      onChange={(e) => setIsbnText(e.target.value)}
                    />
                  </Field>
                </div>
              </div>
            </div>

            <div className="ios-section">
              <div className="ios-section-header">
                {t(
                  "Vydání a zařazení",
                  "Edition and categories"
                )}
              </div>
              <div className="ios-card">
                <div className="ios-row space-between">
                  <span>{t("Jazyk", "Language")}</span>
                  <Select
                    ariaLabel={t("Jazyk", "Language")}
                    value={language ?? ""}
                    options={languageOptions(language)}
                    onChange={(value) => setLanguage(value || null)}
                  />
                </div>
                <div className="ios-row" style={{ gap: 10 }}>
                  <Field label={t("Rok vydání", "Year published")}>
                    <input
                      type="number"
                      className="ios-input"
                      value={publishYearText}
                      onChange={(e) => setPublishYearText(e.target.value)}
                    />
                  </Field>
                  <Field label={t("Počet stran", "Pages")}>
                    <input
                      type="number"
                      className="ios-input"
                      value={pagesText}
                      onChange={(e) => setPagesText(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row">
                  <Field label={t("Nakladatel", "Publisher")}>
                    <input
                      type="text"
                      className="ios-input"
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row">
                  <Field label={t("Překladatel", "Translator")}>
                    <input
                      type="text"
                      className="ios-input"
                      value={translator}
                      onChange={(e) => setTranslator(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row" style={{ gap: 10 }}>
                  <Field label={t("Série", "Series")}>
                    <input
                      type="text"
                      className="ios-input"
                      placeholder={t("Např. Zaklínač", "E.g. The Witcher")}
                      value={series}
                      onChange={(e) => setSeries(e.target.value)}
                    />
                  </Field>
                  <Field label={t("Díl", "Part")} className="form-field-short">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder={t("1 nebo 2,5", "1 or 2.5")}
                      value={seriesIndexText}
                      onChange={(e) => setSeriesIndexText(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row">
                  <Field label={t("Žánry", "Genres")}>
                    <input
                      type="text"
                      className="ios-input"
                      placeholder={t("Oddělené čárkou", "Separated by commas")}
                      value={genresText}
                      onChange={(e) => setGenresText(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row">
                  <Field label={t("Štítky (vlastní poličky)", "Tags (your own shelves)")}>
                    <input
                      type="text"
                      className="ios-input"
                      placeholder={t(
                        "Např. Oblíbené, Na dovolenou",
                        "E.g. Favourites, For holidays"
                      )}
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row">
                  <Field label={t("Adresa obálky na webu", "Cover web address")}>
                    <input
                      type="url"
                      className="ios-input"
                      placeholder="https://…"
                      value={coverUrl}
                      onChange={(e) => {
                        setCoverUrl(e.target.value);
                        if (pendingCover) clearPendingCover();
                        else setCoverError(null);
                      }}
                    />
                  </Field>
                </div>
              </div>
            </div>

            <div className="ios-section">
              <div className="ios-section-header">
                {t(
                  "Stav v knihovně",
                  "Status in your library"
                )}
              </div>
              <div className="ios-card">
                <label className="ios-row space-between">
                  <span>{t("Zařadit do „Chci číst“", "Add to “Want to read”")}</span>
                  <input
                    type="checkbox"
                    className="ios-switch"
                    checked={wantToRead}
                    disabled={startReadingNow}
                    onChange={(e) => setWantToRead(e.target.checked)}
                  />
                </label>
                {!isEditing && (
                  <label className="ios-row space-between">
                    <span>{t("Rovnou začít číst dnes", "Start reading today")}</span>
                    <input
                      type="checkbox"
                      className="ios-switch"
                      checked={startReadingNow}
                      onChange={(e) => {
                        setStartReadingNow(e.target.checked);
                        if (e.target.checked) setWantToRead(false);
                      }}
                    />
                  </label>
                )}
              </div>
            </div>

            <div className="ios-section">
              <div className="ios-section-header">
                {t(
                  "Anotace a poznámka",
                  "Description and note"
                )}
              </div>
              <div className="ios-card">
                <div className="ios-row">
                  <Field label={t("Anotace", "Description")}>
                    <textarea
                      className="ios-textarea"
                      rows={3}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </Field>
                </div>
                <div className="ios-row">
                  <Field label={t("Vlastní poznámka", "Your note")}>
                    <textarea
                      className="ios-textarea"
                      rows={2}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </Field>
                </div>
              </div>
            </div>
          </>
        )}
      </Modal>

      {scannerOpen && (
        <BarcodeScannerModal
          initialMode={scannerInitialMode}
          onDetected={handleBarcodeDetected}
          onManualFallback={handleManualFallback}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </>
  );
}
