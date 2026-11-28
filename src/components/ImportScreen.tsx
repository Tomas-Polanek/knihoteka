"use client";

import React, { useMemo, useRef, useState } from "react";
import { CheckCircle2, ChevronLeft, FileUp, Sparkles, Upload } from "lucide-react";
import { getMyUserId, supabase } from "@/lib/supabase";
import { BookFormat, BookSource, czechPlural, todayIsoString } from "@/lib/models";
import { searchBooksApi } from "@/lib/bookSearch";
import {
  ImportedBookItem,
  ImportFormat,
  markDuplicateImportItems,
  parseImportText,
  validateImportFile,
} from "@/lib/kindleImport.mjs";
import { Select } from "./Select";

function formatBadge(fmt: ImportFormat): string {
  switch (fmt) {
    case "goodreads-csv":
      return "Goodreads CSV";
    case "kindle-clippings":
      return "Kindle My Clippings.txt";
    case "amazon-kindle-csv":
      return "Amazon Kindle CSV";
    default:
      return "Neznámý formát";
  }
}

function statusText(item: ImportedBookItem): string {
  if (item.status === "finished") {
    return item.finishedOn ? `Dočteno (${item.finishedOn})` : "Dočteno";
  }
  if (item.status === "reading") return "Rozečteno";
  if (item.wantToRead) return "Chci číst";
  return "Knihovna";
}

export function ImportScreen({ onBack }: { onBack: () => void }) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [detectedFormat, setDetectedFormat] = useState<ImportFormat | null>(null);
  const [items, setItems] = useState<ImportedBookItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [parseError, setParseError] = useState<string | null>(null);

  const [enrichOnline, setEnrichOnline] = useState(true);
  const [defaultFormat, setDefaultFormat] = useState<BookFormat>("ebook");

  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; title: string } | null>(
    null
  );
  const [summary, setSummary] = useState<{
    imported: number;
    skipped: number;
    failed: number;
    enriched: number;
  } | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setParseError(null);
    setSummary(null);
    const check = validateImportFile({ name: file.name, size: file.size });
    if (!check.ok) {
      setParseError(check.error || "Neplatný soubor.");
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseImportText(text, file.name);
      if (parsed.items.length === 0) {
        setParseError(
          "V souboru se nepodařilo rozpoznat žádné knihy. Podporovány jsou Goodreads CSV, Amazon Kindle CSV a My Clippings.txt."
        );
        setItems([]);
        setSelectedIds(new Set());
        return;
      }

      const uid = await getMyUserId();
      const { data: existing } = await supabase
        .from("books")
        .select("title, authors, isbn13")
        .eq("user_id", uid);

      const marked = markDuplicateImportItems(
        parsed.items,
        (existing as Array<{ title: string; authors?: string[]; isbn13?: string | null }>) ?? []
      );
      setFileName(file.name);
      setDetectedFormat(parsed.format);
      setItems(marked);
      setSelectedIds(new Set(marked.filter((i) => !i.isDuplicate).map((i) => i.id)));
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Soubor se nepodařilo načíst.");
    }
  }

  const selectedCount = selectedIds.size;
  const duplicateCount = useMemo(() => items.filter((i) => i.isDuplicate).length, [items]);

  function toggleItem(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAllNew() {
    setSelectedIds(new Set(items.filter((i) => !i.isDuplicate).map((i) => i.id)));
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  async function runImport() {
    if (importing || selectedCount === 0) return;
    const toImport = items.filter((i) => selectedIds.has(i.id));
    setImporting(true);
    setSummary(null);
    setParseError(null);

    let imported = 0;
    let skipped = 0;
    let failed = 0;
    let enriched = 0;

    for (let i = 0; i < toImport.length; i++) {
      const item = toImport[i];
      setProgress({ current: i + 1, total: toImport.length, title: item.title });

      let coverUrl: string | null = null;
      let genres: string[] = [];
      let description: string | null = null;
      let isbn13 = item.isbn13;
      let pages = item.pages;
      let publishYear = item.publishYear;
      let publisher = item.publisher;
      let authors = item.authors;
      let cnb: string | null = null;
      let olWorkKey: string | null = null;
      let olEditionKey: string | null = null;
      let source: BookSource = "manual";

      if (enrichOnline) {
        try {
          const q = isbn13 || [item.title, item.authors[0]].filter(Boolean).join(" ");
          if (q.length >= 2) {
            const res = await searchBooksApi(q, 3);
            const best = res.results[0];
            if (best) {
              coverUrl = best.coverUrl || null;
              genres = (best.subjects || []).slice(0, 6);
              description = best.description || null;
              isbn13 = isbn13 || best.isbn13 || null;
              pages = pages || best.pages || null;
              publishYear = publishYear || best.publishYear || null;
              publisher = publisher || best.publishers?.[0] || null;
              if (authors.length === 0 && best.authors?.length) authors = best.authors;
              cnb = best.cnb || null;
              olWorkKey = best.workKey || null;
              olEditionKey = best.editionKey || null;
              if (best.usedSources.includes("knihovny")) source = "knihovny";
              else if (best.usedSources.includes("google")) source = "google";
              else if (best.usedSources.includes("openlibrary")) source = "openlibrary";
              if (coverUrl || genres.length > 0 || description) enriched++;
            }
          }
        } catch {
          // Dílčí chyba vyhledávání neblokuje import knihy
        }
      }

      try {
        const { data: inserted, error: insertErr } = await supabase
          .from("books")
          .insert({
            source,
            ol_work_key: olWorkKey,
            ol_edition_key: olEditionKey,
            isbn13,
            cnb,
            title: item.title,
            authors,
            publisher,
            publish_year: publishYear,
            pages,
            language: "cze",
            format: defaultFormat,
            genres,
            description,
            cover_url: coverUrl,
            want_to_read: item.wantToRead,
            note: item.status === "none" ? item.note : null,
          })
          .select("id")
          .single();

        if (insertErr) {
          if (insertErr.code === "23505") {
            skipped++;
            continue;
          }
          throw insertErr;
        }

        if (inserted?.id && (item.status === "finished" || item.status === "reading")) {
          const isFinished = item.status === "finished";
          const finishedOn = isFinished ? item.finishedOn || todayIsoString() : null;
          const startedOn =
            item.startedOn && (!finishedOn || item.startedOn <= finishedOn)
              ? item.startedOn
              : null;

          await supabase.from("readings").insert({
            book_id: inserted.id,
            status: item.status,
            started_on: startedOn,
            finished_on: finishedOn,
            date_precision: item.finishedOn ? "day" : "year",
            place: item.place || "Kindle",
            rating: item.rating,
            note: item.note,
          });
        }

        imported++;
      } catch {
        failed++;
      }
    }

    setProgress(null);
    setImporting(false);
    setSummary({ imported, skipped, failed, enriched });
    if (imported > 0) {
      setItems((prev) =>
        prev.map((it) => (selectedIds.has(it.id) ? { ...it, isDuplicate: true } : it))
      );
      setSelectedIds(new Set());
    }
  }

  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack} disabled={importing}>
          <ChevronLeft size={22} />
          <span>Nastavení</span>
        </button>
        <div className="nav-inline-title">Import z Kindle</div>
        <span className="nav-btn-placeholder" />
      </div>

      <div className="ios-section">
        <div className="ios-section-header">Vybrat soubor (max. 10 MB)</div>
        <div className="ios-card">
          <div className="ios-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              hidden
              onChange={(e) => void handleFileSelect(e)}
            />
            <button
              type="button"
              className="btn-primary"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={18} />
              <span>{fileName ? `Změnit soubor (${fileName})` : "Vybrat CSV nebo My Clippings.txt"}</span>
            </button>
            <div className="secondary-text" style={{ fontSize: 13, lineHeight: 1.5 }}>
              Podporováno: <strong>Goodreads CSV</strong> (export celé Kindle knihovny),{" "}
              <strong>Amazon Kindle GDPR CSV</strong> i <strong>My Clippings.txt</strong> z Kindle
              přes USB. Parsování běží lokálně v prohlížeči bez omezení počtu knih.
            </div>
          </div>
        </div>
      </div>

      {parseError && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row error-text">{parseError}</div>
          </div>
        </div>
      )}

      {summary && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row" style={{ gap: 10, alignItems: "flex-start" }}>
              <CheckCircle2 size={20} style={{ color: "var(--success)", flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: 14, lineHeight: 1.5 }}>
                <strong>Import dokončen:</strong> přidáno{" "}
                <strong>
                  {summary.imported}{" "}
                  {czechPlural(summary.imported, "kniha", "knihy", "knih")}
                </strong>
                {summary.enriched > 0 && ` (${summary.enriched} s doplněnou obálkou/metadaty)`}
                {summary.skipped > 0 && `, ${summary.skipped} přeskočeno (duplicita)`}
                {summary.failed > 0 && `, ${summary.failed} chyb`}.
              </div>
            </div>
          </div>
        </div>
      )}

      {progress && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                <span style={{ fontWeight: 600 }}>
                  Importuji {progress.current} / {progress.total}
                </span>
                <span className="secondary-text">
                  {Math.round((progress.current / progress.total) * 100)} %
                </span>
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: "var(--segment-bg)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${Math.round((progress.current / progress.total) * 100)}%`,
                    background: "var(--accent)",
                    transition: "width 0.2s",
                  }}
                />
              </div>
              <div
                className="secondary-text"
                style={{ fontSize: 12, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}
              >
                {progress.title}
              </div>
            </div>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <>
          <div className="ios-section">
            <div className="ios-section-header">Možnosti importu</div>
            <div className="ios-card">
              <div className="ios-row space-between">
                <span>Rozpoznaný formát</span>
                <span className="role-badge">{formatBadge(detectedFormat ?? "unknown")}</span>
              </div>
              <div className="ios-row space-between">
                <span>Výchozí formát knih</span>
                <Select<BookFormat>
                  value={defaultFormat}
                  options={[
                    { value: "ebook", label: "E-kniha" },
                    { value: "print", label: "Tištěná" },
                    { value: "audio", label: "Audiokniha" },
                  ]}
                  onChange={setDefaultFormat}
                />
              </div>
              <div className="ios-row space-between">
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Sparkles size={15} className="accent-text" />
                  <span>Dohledat obálky a metadata online</span>
                </span>
                <input
                  type="checkbox"
                  className="ios-switch"
                  disabled={importing}
                  checked={enrichOnline}
                  onChange={(e) => setEnrichOnline(e.target.checked)}
                />
              </div>
            </div>
          </div>

          <div className="ios-section">
            <div className="ios-section-header space-between">
              <span>
                Nalezeno {items.length}{" "}
                {czechPlural(items.length, "kniha", "knihy", "knih")}
                {duplicateCount > 0 ? ` (${duplicateCount} už máš)` : ""}
              </span>
              <span style={{ display: "flex", gap: 10 }}>
                <button
                  type="button"
                  className="text-nav-btn accent-text"
                  style={{ fontSize: 12 }}
                  disabled={importing}
                  onClick={selectAllNew}
                >
                  Vybrat nové
                </button>
                <button
                  type="button"
                  className="text-nav-btn secondary-text"
                  style={{ fontSize: 12 }}
                  disabled={importing}
                  onClick={clearSelection}
                >
                  Zrušit
                </button>
              </span>
            </div>

            <div className="ios-card" style={{ maxHeight: 360, overflowY: "auto" }}>
              {items.map((item) => {
                const checked = selectedIds.has(item.id);
                return (
                  <label
                    key={item.id}
                    className="ios-row"
                    style={{ gap: 12, cursor: importing ? "default" : "pointer" }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={importing}
                      onChange={() => toggleItem(item.id)}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>
                        {item.title}
                        {item.isDuplicate && (
                          <span
                            className="role-badge"
                            style={{ marginLeft: 8, fontSize: 10, opacity: 0.8 }}
                          >
                            Už v knihovně
                          </span>
                        )}
                      </div>
                      <div className="secondary-text" style={{ fontSize: 12 }}>
                        {[
                          item.authors.join(", "),
                          statusText(item),
                          item.rating ? `★ ${item.rating}/10` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="ios-section">
            <button
              type="button"
              className="btn-primary"
              disabled={importing || selectedCount === 0}
              onClick={() => void runImport()}
            >
              <Upload size={18} />
              <span>
                {importing
                  ? "Importuji…"
                  : `Importovat vybrané (${selectedCount} ${czechPlural(
                      selectedCount,
                      "kniha",
                      "knihy",
                      "knih"
                    )})`}
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
