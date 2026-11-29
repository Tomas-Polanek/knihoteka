"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookPlus,
  Camera,
  Edit3,
  Keyboard,
  ScanBarcode,
  Search,
  X,
} from "lucide-react";
import { getMyUserId, supabase } from "@/lib/supabase";
import { Book, BookFormat, BookSource, todayIsoString } from "@/lib/models";
import { BookSearchCandidate, searchBooksApi } from "@/lib/bookSearch";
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
import { Select } from "./Select";

type ModalMode = "search" | "form";

function sourceBadgeLabel(src: string): string {
  if (src === "knihovny") return "Knihovny.cz";
  if (src === "apple") return "Apple Books";
  if (src === "google") return "Google";
  if (src === "openlibrary") return "Open Library";
  return src;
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
  const [searchedOnce, setSearchedOnce] = useState(false);

  // Formulář knihy
  const [source, setSource] = useState<BookSource>(editingBook?.source ?? "manual");
  const [olWorkKey, setOlWorkKey] = useState<string | null>(editingBook?.ol_work_key ?? null);
  const [olEditionKey, setOlEditionKey] = useState<string | null>(
    editingBook?.ol_edition_key ?? null
  );
  const [cnb, setCnb] = useState<string | null>(editingBook?.cnb ?? null);
  const [language, setLanguage] = useState<string>(editingBook?.language ?? "cze");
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
        err instanceof Error ? err.message : "Obrázek obálky se nepodařilo zpracovat."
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
    try {
      const res = await searchBooksApi(q, 8);
      if (seq !== searchSeqRef.current) return;
      setResults(res.results);
      setSearchedOnce(true);
      const errKeys = Object.keys(res.errors || {});
      if (errKeys.length > 0 && res.results.length > 0) {
        setSearchNotice(
          `Část zdrojů neodpověděla (${errKeys.join(", ")}), zobrazeny dostupné výsledky.`
        );
      }
    } catch (err) {
      if (seq !== searchSeqRef.current) return;
      setSearchError(err instanceof Error ? err.message : "Vyhledávání se nepovedlo.");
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
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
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
    setGenresText((c.subjects || []).slice(0, 6).join(", "));
    setCoverUrl(c.coverUrl || "");
    clearPendingCover();
    setDescription(c.description || "");
    setSaveError(null);
    setMode("form");
  }

  function startManualFromQuery() {
    setSource("manual");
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
      setSaveError(parsedIsbn.error || "Neplatné ISBN.");
      return;
    }
    const isbn13 = parsedIsbn?.isbn13 ?? null;

    const publishYear = publishYearText.trim() ? Number(publishYearText.trim()) : null;
    if (publishYear !== null && (!Number.isInteger(publishYear) || publishYear < 1400 || publishYear > 2100)) {
      setSaveError("Rok vydání musí být celé číslo mezi 1400 a 2100.");
      return;
    }

    const pages = pagesText.trim() ? Number(pagesText.trim()) : null;
    if (pages !== null && (!Number.isInteger(pages) || pages <= 0)) {
      setSaveError("Počet stran musí být kladné celé číslo.");
      return;
    }

    const seriesIndex = seriesIndexText.trim()
      ? Number(seriesIndexText.trim().replace(",", "."))
      : null;
    if (
      seriesIndex !== null &&
      (!Number.isFinite(seriesIndex) || seriesIndex < 0 || seriesIndex > 9999.99)
    ) {
      setSaveError("Pořadí v sérii musí být číslo od 0 do 9999,99.");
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
        language: language.trim() || "cze",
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
            throw new Error("Knihu s tímto ISBN-13 už v knihovně máš.");
          }
          throw error;
        }
      } else {
        const { data: inserted, error } = await supabase
          .from("books")
          .insert(bookPayload)
          .select("id")
          .single();

        if (error) {
          if (error.code === "23505") {
            throw new Error("Knihu s tímto ISBN-13 už v knihovně máš.");
          }
          throw error;
        }

        if (startReadingNow && inserted?.id) {
          const { error: readErr } = await supabase.from("readings").insert({
            book_id: inserted.id,
            status: "reading",
            started_on: todayIsoString(),
            date_precision: "day",
          });
          if (readErr) throw readErr;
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
      setSaveError(e instanceof Error ? e.message : "Nepodařilo se uložit knihu.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div
        className="modal-backdrop"
        onClick={() => {
          if (!saving) onClose();
        }}
      >
        <div
          className="modal-sheet"
          style={{ maxWidth: 640 }}
          onClick={(e) => e.stopPropagation()}
        >
        <div className="modal-navbar">
          <button
            type="button"
            className="nav-btn"
            disabled={saving}
            onClick={() => {
              if (!saving) onClose();
            }}
          >
            Zrušit
          </button>
          <div className="nav-title">{isEditing ? "Upravit knihu" : "Přidat knihu"}</div>
          {mode === "form" ? (
            <button
              type="button"
              className="nav-btn bold"
              disabled={!title.trim() || saving || coverBusy}
              onClick={() => void saveBook()}
            >
              {saving ? "Ukládám…" : isEditing ? "Uložit změny" : "Uložit"}
            </button>
          ) : (
            <span className="nav-btn-placeholder" />
          )}
        </div>

        <div className="modal-body">
          {/* Přepínač Vyhledat / Ruční zadání */}
          {!isEditing && (
            <div className="segmented-control" style={{ marginBottom: 16 }}>
              <button
                type="button"
                className={`segment-btn ${mode === "search" ? "active" : ""}`}
                onClick={() => setMode("search")}
              >
                <Search size={15} style={{ marginRight: 6, verticalAlign: "-2px" }} />
                Vyhledat knihu
              </button>
              <button
                type="button"
                className={`segment-btn ${mode === "form" ? "active" : ""}`}
                onClick={openFormTab}
              >
                <Edit3 size={15} style={{ marginRight: 6, verticalAlign: "-2px" }} />
                Ruční zadání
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
                    placeholder="Název, autor nebo ISBN…"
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
                  {searching ? "Hledám…" : "Hledat"}
                </button>
              </form>

              <div className="scanner-trigger-row">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => openScanner("camera")}
                >
                  <ScanBarcode size={17} className="shrink-0" />
                  <span>Skenovat kód</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => openScanner("manual")}
                >
                  <Keyboard size={17} className="shrink-0" />
                  <span>Zadat ISBN</span>
                </button>
              </div>

              {searchError && (
                <div className="ios-section">
                  <div className="ios-card">
                    <div className="ios-row" style={{ flexDirection: "column", gap: 10, alignItems: "stretch" }}>
                      <span className="error-text">{searchError}</span>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={startManualFromQuery}
                      >
                        <BookPlus size={17} />
                        <span>Zadat ručně</span>
                      </button>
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
                    Nalezené knihy ({results.length}) — kliknutím předvyplníš formulář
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
                              c.pages ? `${c.pages} s.` : null,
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
                                {sourceBadgeLabel(s)}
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

              {searchedOnce && results.length === 0 && !searching && !searchError && (
                <div className="ios-section">
                  <div className="ios-card">
                    <div className="ios-row" style={{ flexDirection: "column", gap: 10 }}>
                      <span className="secondary-text">
                        Kniha nebyla nalezena v katalozích. Můžeš ji zadat ručně:
                      </span>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={startManualFromQuery}
                      >
                        <BookPlus size={17} />
                        <span>Zadat ručně</span>
                      </button>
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
                        Open Library hlásí nekonzistentní záznam pro toto ISBN — zkontroluj prosím
                        údaje před uložením.
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {saveError && (
                <div className="ios-section">
                  <div className="ios-card">
                    <div className="ios-row error-text">{saveError}</div>
                  </div>
                </div>
              )}

              <div className="cover-upload-header">
                <BookCover
                  coverUrl={pendingCover?.previewUrl || coverUrl.trim() || null}
                  title={title.trim() || "Nová kniha"}
                  author={authorsText.split(",")[0]?.trim()}
                  size="thumb"
                />
                <div className="cover-upload-info">
                  <div style={{ fontWeight: 600, fontSize: 15 }}>
                    {title.trim() || "Nová kniha"}
                  </div>
                  <div className="secondary-text" style={{ fontSize: 13 }}>
                    Zdroj: {sourceBadgeLabel(source)}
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
                        {coverBusy ? "Zpracovávám…" : "Nahrát / vyfotit obálku"}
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
                        <span>Zrušit vybranou fotku</span>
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
                          <span>Odebrat obálku</span>
                        </button>
                      )
                    )}
                  </div>
                  {pendingCover && (
                    <div className="cover-upload-meta">
                      Připraveno k uložení: {pendingCover.width}×{pendingCover.height} px ·{" "}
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
                <div className="ios-section-header">Základní údaje</div>
                <div className="ios-card">
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder="Název knihy *"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder="Autoři (oddělení čárkou)"
                      value={authorsText}
                      onChange={(e) => setAuthorsText(e.target.value)}
                    />
                  </div>
                  <div className="ios-row space-between">
                    <span>Formát</span>
                    <Select<BookFormat>
                      value={format}
                      options={[
                        { value: "print", label: "Tištěná" },
                        { value: "ebook", label: "E-kniha" },
                        { value: "audio", label: "Audiokniha" },
                      ]}
                      onChange={setFormat}
                    />
                  </div>
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder="ISBN-10 nebo ISBN-13 (např. 9788027508112)"
                      value={isbnText}
                      onChange={(e) => setIsbnText(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="ios-section">
                <div className="ios-section-header">Vydání a zařazení</div>
                <div className="ios-card">
                  <div className="ios-row" style={{ gap: 10 }}>
                    <input
                      type="number"
                      className="ios-input"
                      placeholder="Rok vydání"
                      value={publishYearText}
                      onChange={(e) => setPublishYearText(e.target.value)}
                    />
                    <input
                      type="number"
                      className="ios-input"
                      placeholder="Počet stran"
                      value={pagesText}
                      onChange={(e) => setPagesText(e.target.value)}
                    />
                  </div>
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder="Nakladatel"
                      value={publisher}
                      onChange={(e) => setPublisher(e.target.value)}
                    />
                  </div>
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder="Překladatel"
                      value={translator}
                      onChange={(e) => setTranslator(e.target.value)}
                    />
                  </div>
                  <div className="ios-row" style={{ gap: 10 }}>
                    <input
                      type="text"
                      className="ios-input"
                      placeholder="Série (např. Zaklínač)"
                      value={series}
                      onChange={(e) => setSeries(e.target.value)}
                    />
                    <input
                      type="text"
                      className="ios-input"
                      style={{ maxWidth: 110 }}
                      placeholder="Díl (1, 2.5)"
                      value={seriesIndexText}
                      onChange={(e) => setSeriesIndexText(e.target.value)}
                    />
                  </div>
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder="Žánry (oddělené čárkou)"
                      value={genresText}
                      onChange={(e) => setGenresText(e.target.value)}
                    />
                  </div>
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder="Vlastní poličky / štítky (např. Oblíbené, Na dovolenou)"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                    />
                  </div>
                  <div className="ios-row">
                    <input
                      type="url"
                      className="ios-input"
                      placeholder="URL obálky (https://...)"
                      value={coverUrl}
                      onChange={(e) => {
                        setCoverUrl(e.target.value);
                        if (pendingCover) clearPendingCover();
                        else setCoverError(null);
                      }}
                    />
                  </div>
                </div>
              </div>

              <div className="ios-section">
                <div className="ios-section-header">Stav v knihovně</div>
                <div className="ios-card">
                  <div className="ios-row space-between">
                    <span>Zařadit do „Chci číst“</span>
                    <input
                      type="checkbox"
                      className="ios-switch"
                      checked={wantToRead}
                      disabled={startReadingNow}
                      onChange={(e) => setWantToRead(e.target.checked)}
                    />
                  </div>
                  {!isEditing && (
                    <div className="ios-row space-between">
                      <span>Rovnou začít číst dnes</span>
                      <input
                        type="checkbox"
                        className="ios-switch"
                        checked={startReadingNow}
                        onChange={(e) => {
                          setStartReadingNow(e.target.checked);
                          if (e.target.checked) setWantToRead(false);
                        }}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="ios-section">
                <div className="ios-section-header">Anotace a poznámka</div>
                <div className="ios-card">
                  <div className="ios-row">
                    <textarea
                      className="ios-textarea"
                      rows={3}
                      placeholder="Anotace knihy"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>
                  <div className="ios-row">
                    <textarea
                      className="ios-textarea"
                      rows={2}
                      placeholder="Vlastní poznámka"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>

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
