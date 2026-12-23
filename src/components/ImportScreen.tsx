"use client";

import React, { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronLeft, FileUp, Sparkles, Upload } from "lucide-react";
import { getMyUserId, requireSession, supabase } from "@/lib/supabase";
import { BookFormat, formatReadingDate } from "@/lib/models";
import { saveBooks } from "@/lib/saveBooks";
import { errorText } from "@/lib/errorText.mjs";
import { fetchAllRows } from "@/lib/fetchAllRows.mjs";
import { ImportOptions, importBook, planReading, ReadingPlanOptions } from "@/lib/importBook.mjs";
import { searchBooksApi } from "@/lib/bookSearch";
import {
  ImportedBookItem,
  ImportFormat,
  markDuplicateImportItems,
  parseImportText,
  validateImportFile,
} from "@/lib/kindleImport.mjs";
import { Select } from "./Select";
import { formatPercent, plural, t } from "@/lib/i18n.mjs";

function formatBadge(fmt: ImportFormat): string {
  switch (fmt) {
    case "goodreads-csv":
      return "Goodreads CSV";
    case "kindle-clippings":
      return "Kindle My Clippings.txt";
    case "amazon-kindle-csv":
      return "Amazon Kindle CSV";
    default:
      return t("Neznámý formát", "Unknown format");
  }
}

function statusText(item: ImportedBookItem, options: ReadingPlanOptions): string {
  const plan = planReading(item, options);
  if (plan?.status === "finished") {
    return `${t("Dočteno", "Finished")} (${formatReadingDate(plan.finished_on, plan.date_precision)})`;
  }
  if (plan) return t("Rozečteno", "Reading");
  if (item.wantToRead) return t("Chci číst", "Want to read");
  return item.status === "finished" ? t(
    "Bez čtení (chybí datum)",
    "No reading (date missing)"
  ) : t("Bez čtení", "No reading");
}

/** Kniha už v knihovně je, ze souboru se k ní jen doplní výpisky. */
const addsQuotes = (i: ImportedBookItem) => i.existingId !== undefined && Boolean(i.quotes?.length);
const hasNews = (i: ImportedBookItem) => !i.isDuplicate || addsQuotes(i);

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 80 }, (_, i) => CURRENT_YEAR - i);

export function ImportScreen({ onBack }: { onBack: () => void }) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [detectedFormat, setDetectedFormat] = useState<ImportFormat | null>(null);
  const [items, setItems] = useState<ImportedBookItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [parseError, setParseError] = useState<string | null>(null);

  const [enrichOnline, setEnrichOnline] = useState(true);
  const [defaultFormat, setDefaultFormat] = useState<BookFormat>("ebook");

  const [unknownAs, setUnknownAs] = useState<"none" | "finished">("none");
  const [undatedYear, setUndatedYear] = useState(0);

  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number; title: string } | null>(
    null
  );
  const [summary, setSummary] = useState<{
    imported: number;
    skipped: number;
    enriched: number;
    /** Knihy z knihovny, ke kterým se doplnily výpisky. */
    quoted: number;
    problems: { id: string; title: string; error: string }[];
  } | null>(null);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setParseError(null);
    setSummary(null);
    const check = validateImportFile({ name: file.name, size: file.size });
    if (!check.ok) {
      setParseError(check.error || t("Neplatný soubor.", "Invalid file."));
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseImportText(text, file.name);
      if (parsed.items.length === 0) {
        setParseError(
          t(
            "V souboru se nepodařilo rozpoznat žádné knihy. Podporovány jsou Goodreads CSV, Amazon Kindle CSV a My Clippings.txt.",
            "No books recognised in the file. Goodreads CSV, Amazon Kindle CSV and My Clippings.txt are supported."
          )
        );
        setItems([]);
        setSelectedIds(new Set());
        return;
      }

      const uid = await getMyUserId();
      await requireSession();
      const existing = await fetchAllRows<{
        id: number;
        title: string;
        authors: string[];
        isbn13: string | null;
      }>((from, to) =>
        supabase
          .from("books")
          .select("id, title, authors, isbn13", { count: "exact" })
          .eq("user_id", uid)
          .order("id")
          .range(from, to)
      );

      const marked = markDuplicateImportItems(parsed.items, existing);
      setFileName(file.name);
      setDetectedFormat(parsed.format);
      setItems(marked);
      setSelectedIds(new Set(marked.filter(hasNews).map((i) => i.id)));
    } catch (err) {
      setParseError(err instanceof Error ? err.message : t(
        "Soubor se nepodařilo načíst.",
        "Couldn’t read the file."
      ));
    }
  }

  const selectedCount = selectedIds.size;
  const planOptions: ReadingPlanOptions = { unknownAs, undatedYear: undatedYear || null };
  const unknownCount = useMemo(() => items.filter((i) => !i.statusKnown).length, [items]);
  const undatedCount = useMemo(
    () =>
      items.filter((i) => (i.statusKnown ? i.status : unknownAs) === "finished" && !i.finishedOn)
        .length,
    [items, unknownAs]
  );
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
    setSelectedIds(new Set(items.filter(hasNews).map((i) => i.id)));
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

    const options: ImportOptions = { ...planOptions, enrich: enrichOnline, defaultFormat };
    const inLibrary = new Set<string>();
    const problems: { id: string; title: string; error: string }[] = [];
    let imported = 0;
    let skipped = 0;
    let enriched = 0;
    let quoted = 0;

    try {
      await requireSession();
      for (let i = 0; i < toImport.length; i++) {
        const item = toImport[i];
        setProgress({ current: i + 1, total: toImport.length, title: item.title });
        if (addsQuotes(item)) {
          const { error: err } = await saveBooks([{ book_id: item.existingId, quotes: item.quotes }]);
          if (err) {
            problems.push({ id: item.id, title: item.title, error: errorText(err, t(
              "Výpisky se neuložily.",
              "The highlights weren’t saved."
            )) });
          } else {
            quoted++;
            inLibrary.add(item.id);
          }
          continue;
        }
        const result = await importBook(item, options, {
          search: async (query) => (await searchBooksApi(query, 5)).results,
          save: (book, readings, quotes) => saveBooks([{ book, readings, quotes }]),
        });
        if (result.outcome === "duplicate") skipped++;
        else if (result.outcome !== "failed") imported++;
        if (result.outcome !== "failed") inLibrary.add(item.id);
        if (result.enriched) enriched++;
        if (result.error) problems.push({ id: item.id, title: item.title, error: result.error });
      }
      setSummary({ imported, skipped, enriched, quoted, problems });
      // Neuložené knihy zůstanou vybrané, aby šly zkusit znovu.
      setItems((prev) =>
        prev.map((it) => (inLibrary.has(it.id) ? { ...it, isDuplicate: true, quotes: undefined } : it))
      );
      setSelectedIds((prev) => new Set([...prev].filter((id) => !inLibrary.has(id))));
    } catch (err) {
      setParseError(err instanceof Error ? err.message : t(
        "Import se nepodařilo spustit.",
        "Couldn’t start the import."
      ));
    } finally {
      setProgress(null);
      setImporting(false);
    }
  }

  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack} disabled={importing}>
          <ChevronLeft size={22} />
          <span>{t("Nastavení", "Settings")}</span>
        </button>
        <div className="nav-inline-title">{t("Import z Kindle", "Kindle import")}</div>
        <span className="nav-btn-placeholder" />
      </div>

      <div className="ios-section">
        <div className="ios-section-header">
          {t(
            "Vybrat soubor (max. 10 MB)",
            "Choose a file (max. 10 MB)"
          )}
        </div>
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
              <span>
                {fileName
                  ? t(`Změnit soubor (${fileName})`, `Change file (${fileName})`)
                  : t("Vybrat CSV nebo My Clippings.txt", "Choose CSV or My Clippings.txt")}
              </span>
            </button>
            <div className="secondary-text" style={{ fontSize: 13, lineHeight: 1.5 }}>
              {t("Podporováno:", "Supported:")} <strong>Goodreads CSV</strong>{" "}
              {t("(export celé Kindle knihovny),", "(export of your whole Kindle library),")}{" "}
              <strong>Amazon Kindle GDPR CSV</strong> {t("i", "and")}{" "}
              <strong>My Clippings.txt</strong>{" "}
              {t(
                "z Kindle přes USB. Parsování běží lokálně v prohlížeči bez omezení počtu knih.",
                "from a Kindle over USB. The file is read locally in your browser, with no limit on the number of books."
              )}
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
              {summary.problems.length > 0 ? (
                <AlertTriangle size={20} style={{ color: "var(--warning)", flexShrink: 0, marginTop: 2 }} />
              ) : (
                <CheckCircle2 size={20} style={{ color: "var(--success)", flexShrink: 0, marginTop: 2 }} />
              )}
              <div style={{ fontSize: 14, lineHeight: 1.5 }}>
                <strong>
                  {summary.problems.length > 0 ? t(
                    "Import dokončen s chybami:",
                    "Import finished with errors:"
                  ) : t("Import dokončen:", "Import finished:")}
                </strong> {t("přidáno", "added")}{" "}
                <strong>
                  {summary.imported}{" "}
                  {plural(summary.imported, "kniha", "knihy", "knih", "book", "books")}
                </strong>
                {summary.enriched > 0 && t(
                  ` (${summary.enriched} s doplněnou obálkou/metadaty)`,
                  ` (${summary.enriched} with cover/details added)`
                )}
                {summary.quoted > 0 &&
                  `${t(", výpisky doplněny u", ", highlights added to")} ${summary.quoted} ${plural(
                    summary.quoted,
                    "knihy, kterou už máš",
                    "knih, které už máš",
                    "knih, které už máš",
                    "book you already have",
                    "books you already have"
                  )}`}
                {summary.skipped > 0 && t(
                  `, ${summary.skipped} přeskočeno (duplicita)`,
                  `, ${summary.skipped} skipped (duplicates)`
                )}
                .
                {summary.problems.length > 0 && (
                  <ul className="error-text" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                    {summary.problems.map((p) => (
                      <li key={p.id}>
                        {p.title}: {p.error}
                      </li>
                    ))}
                  </ul>
                )}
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
                  {t("Importuji", "Importing")} {progress.current} / {progress.total}
                </span>
                <span className="secondary-text">
                  {formatPercent(Math.round((progress.current / progress.total) * 100))}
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
            <div className="ios-section-header">{t("Možnosti importu", "Import options")}</div>
            <div className="ios-card">
              <div className="ios-row space-between">
                <span>{t("Rozpoznaný formát", "Detected format")}</span>
                <span className="role-badge">{formatBadge(detectedFormat ?? "unknown")}</span>
              </div>
              <div className="ios-row space-between">
                <span>{t("Výchozí formát knih", "Default book format")}</span>
                <Select<BookFormat>
                  value={defaultFormat}
                  options={[
                    { value: "ebook", label: t("E-kniha", "E-book") },
                    { value: "print", label: t("Tištěná", "Print") },
                    { value: "audio", label: t("Audiokniha", "Audiobook") },
                  ]}
                  onChange={setDefaultFormat}
                />
              </div>
              {unknownCount > 0 && (
                <div className="ios-row space-between">
                  <span>
                    {detectedFormat === "kindle-clippings"
                      ? t("Knihy s výpisky uložit jako", "Save books with highlights as")
                      : t("Knihy z Amazonu uložit jako", "Save books from Amazon as")}
                  </span>
                  <Select<"none" | "finished">
                    value={unknownAs}
                    options={[
                      { value: "none", label: t("Bez čtení", "No reading") },
                      { value: "finished", label: t("Dočtené", "Finished") },
                    ]}
                    onChange={setUnknownAs}
                  />
                </div>
              )}
              {undatedCount > 0 && (
                <div className="ios-row space-between">
                  <span>{t("Dočtené bez data", "Finished, no date")} ({undatedCount})</span>
                  <Select<number>
                    value={undatedYear}
                    options={[
                      { value: 0, label: t("Uložit bez čtení", "Save without a reading") },
                      ...YEARS.map((y) => ({ value: y, label: t(`Rok ${y}`, `Year ${y}`) })),
                    ]}
                    onChange={setUndatedYear}
                  />
                </div>
              )}
              <div className="ios-row space-between">
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Sparkles size={15} className="accent-text" />
                  <span>
                    {t(
                      "Dohledat obálky a metadata online",
                      "Look up covers and details online"
                    )}
                  </span>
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
                {t("Nalezeno", "Found")} {items.length}{" "}
                {plural(items.length, "kniha", "knihy", "knih", "book", "books")}
                {duplicateCount > 0 ? t(
                  ` (${duplicateCount} už máš)`,
                  ` (${duplicateCount} already yours)`
                ) : ""}
              </span>
              <span style={{ display: "flex", gap: 10 }}>
                <button
                  type="button"
                  className="text-nav-btn accent-text"
                  style={{ fontSize: 12 }}
                  disabled={importing}
                  onClick={selectAllNew}
                >
                  {t("Vybrat nové", "Select new")}
                </button>
                <button
                  type="button"
                  className="text-nav-btn secondary-text"
                  style={{ fontSize: 12 }}
                  disabled={importing}
                  onClick={clearSelection}
                >
                  {t("Zrušit", "Clear")}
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
                            {t("Už v knihovně", "Already in library")}
                          </span>
                        )}
                      </div>
                      <div className="secondary-text" style={{ fontSize: 12 }}>
                        {[
                          item.authors.join(", "),
                          addsQuotes(item)
                            ? t(
                              "Doplní se jen chybějící výpisky",
                              "Only missing highlights will be added"
                            )
                            : statusText(item, planOptions),
                          item.quotes?.length
                            ? `${item.quotes.length} ${plural(
                                item.quotes.length,
                                "výpisek",
                                "výpisky",
                                "výpisků",
                                "highlight",
                                "highlights"
                              )}`
                            : null,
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
                  ? t("Importuji…", "Importing…")
                  : `${t("Importovat vybrané", "Import selected")} (${selectedCount} ${plural(
                      selectedCount,
                      "kniha",
                      "knihy",
                      "knih",
                      "book",
                      "books"
                    )})`}
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
