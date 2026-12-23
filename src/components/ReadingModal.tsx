"use client";

import React, { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { saveBooks } from "@/lib/saveBooks";
import { DEFAULT_PLACES, OTHER_PLACE, placeLabel } from "@/lib/account";
import {
  Book,
  monthName,
  DatePrecision,
  formatReadingDate,
  Reading,
  ReadingStatus,
  todayIsoString,
} from "@/lib/models";
import {
  buildDateForPrecision,
  computeProgressPct,
  mapReadingDbError,
  normalizeReadingPayload,
  resolveHasStartedOn,
  shouldClearWantToRead,
  syncProgressFromPages,
  syncProgressFromPct,
} from "@/lib/readingLogic.mjs";
import { BookCover } from "./BookCover";
import { DatePicker } from "./DatePicker";
import { Modal, useFormChanged } from "./Modal";
import { Select } from "./Select";
import { getLang, t } from "@/lib/i18n.mjs";

const NO_PLACE = "";
const LAST_PLACE_KEY = "knihoteka_lastPlace";

export interface ReadingModalProps {
  book: Book;
  places: string[];
  editing?: Reading | null;
  hasActiveReading?: boolean;
  initialStatus?: ReadingStatus;
  onClose: () => void;
  onSaved: () => void;
}

export function ReadingModal({
  book,
  places,
  editing = null,
  hasActiveReading = false,
  initialStatus,
  onClose,
  onSaved,
}: ReadingModalProps) {
  const today = todayIsoString();
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));

  const hasOtherActiveReading = Boolean(hasActiveReading && editing?.status !== "reading");

  const [status, setStatus] = useState<ReadingStatus>(() => {
    const base = initialStatus ?? editing?.status ?? (hasOtherActiveReading ? "finished" : "reading");
    if (base === "reading" && hasOtherActiveReading) return "finished";
    return base;
  });

  const [progressPagesText, setProgressPagesText] = useState<string>(
    editing?.progress_pages != null ? String(editing.progress_pages) : ""
  );
  const [progressPctText, setProgressPctText] = useState<string>(() => {
    const pct = editing ? computeProgressPct(editing, book.pages) : null;
    return pct != null ? String(pct) : "";
  });

  const [startChoice, setStartChoice] = useState<boolean | null>(null);
  const hasStartedOn = resolveHasStartedOn({ choice: startChoice, editing, status });
  const [startedOn, setStartedOn] = useState<string>(editing?.started_on ?? today);

  const initialFinished = editing?.finished_on ?? today;
  const [precision, setPrecision] = useState<DatePrecision>(editing?.date_precision ?? "day");
  const [finishedDateStr, setFinishedDateStr] = useState<string>(initialFinished);
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    const y = Number(initialFinished.slice(0, 4));
    return Number.isInteger(y) && y >= 1900 ? y : currentYear;
  });
  const [selectedMonth, setSelectedMonth] = useState<number>(() => {
    const m = Number(initialFinished.slice(5, 7));
    return Number.isInteger(m) && m >= 1 && m <= 12 ? m : currentMonth;
  });

  const placeOptions = useMemo(() => {
    const base = places.length > 0 ? places : DEFAULT_PLACES;
    const filtered = base.filter((p) => p !== OTHER_PLACE);
    return [...filtered, OTHER_PLACE];
  }, [places]);

  const [initialPlace] = useState(() => {
    const raw = editing ? editing.place ?? "" : localStorage.getItem(LAST_PLACE_KEY) ?? "";
    // Uložené čtení bez místa musí zůstat bez místa.
    if (!raw) return { place: editing ? NO_PLACE : placeOptions[0], custom: "" };
    return placeOptions.includes(raw)
      ? { place: raw, custom: "" }
      : { place: OTHER_PLACE, custom: raw };
  });
  const [place, setPlace] = useState<string>(initialPlace.place);
  const [customPlace, setCustomPlace] = useState<string>(initialPlace.custom);

  const [rate, setRate] = useState<boolean>(editing?.rating != null);
  const [rating, setRating] = useState<number>(editing?.rating ?? 7);
  const [note, setNote] = useState<string>(editing?.note ?? "");
  const [saving, setSaving] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const minYear = useMemo(() => {
    if (hasStartedOn && /^\d{4}/.test(startedOn)) {
      const y = Number(startedOn.slice(0, 4));
      if (Number.isInteger(y) && y >= 1900 && y <= currentYear) return y;
    }
    return 1900;
  }, [hasStartedOn, startedOn, currentYear]);

  const effectiveYear = Math.min(Math.max(selectedYear, minYear), currentYear);
  const minMonth =
    hasStartedOn && /^\d{4}-\d{2}/.test(startedOn) && effectiveYear === Number(startedOn.slice(0, 4))
      ? Number(startedOn.slice(5, 7))
      : 1;
  const maxMonth = effectiveYear === currentYear ? currentMonth : 12;
  const effectiveMonth = Math.min(Math.max(selectedMonth, minMonth), maxMonth);

  const storedFinishedStr = useMemo(
    () =>
      buildDateForPrecision(precision, {
        dayIso: finishedDateStr,
        year: effectiveYear,
        month: effectiveMonth,
        todayIso: today,
      }),
    [precision, finishedDateStr, effectiveYear, effectiveMonth, today]
  );

  const years = useMemo(() => {
    const arr: number[] = [];
    for (let y = currentYear; y >= minYear; y--) arr.push(y);
    return arr;
  }, [currentYear, minYear]);

  const lang = getLang();
  const monthOptions = useMemo(() => {
    const opts: { value: number; label: string }[] = [];
    for (let m = minMonth; m <= maxMonth; m++) {
      opts.push({ value: m, label: monthName(m) });
    }
    return opts;
  }, [minMonth, maxMonth, lang]);

  const changed = useFormChanged([
    status,
    progressPagesText,
    progressPctText,
    startChoice,
    startedOn,
    precision,
    storedFinishedStr,
    place,
    customPlace,
    rate,
    rating,
    note,
  ]);

  function toggleStartedOn(on: boolean) {
    setStartChoice(on);
    // Dnešní začátek by u dřívějšího dočtení nešel uložit.
    if (on && status === "finished" && startedOn > storedFinishedStr) {
      setStartedOn(storedFinishedStr);
    }
  }

  function handlePagesChange(val: string) {
    setProgressPagesText(val);
    const synced = syncProgressFromPages(val, book.pages);
    if (synced.progress_pct !== undefined) {
      setProgressPctText(synced.progress_pct != null ? String(synced.progress_pct) : "");
    }
  }

  function handlePctChange(val: string) {
    setProgressPctText(val);
    const synced = syncProgressFromPct(val, book.pages);
    if (synced.progress_pages !== undefined) {
      setProgressPagesText(synced.progress_pages != null ? String(synced.progress_pages) : "");
    }
  }

  async function save() {
    if (saving) return;
    setSaveError(null);

    const chosenPlace = place === OTHER_PLACE ? customPlace.trim() : place;

    const normalized = normalizeReadingPayload(
      {
        book_id: book.id,
        status,
        started_on: hasStartedOn ? startedOn : null,
        finished_on: status === "finished" ? storedFinishedStr : null,
        date_precision: status === "finished" ? precision : "day",
        progress_pages: status === "finished" ? null : progressPagesText,
        progress_pct: status === "finished" ? null : progressPctText,
        place: chosenPlace,
        rating: rate ? rating : null,
        note,
      },
      {
        bookPages: book.pages,
        hasOtherActiveReading,
        todayIso: today,
      }
    );

    if (!normalized.ok) {
      setSaveError(normalized.error);
      return;
    }

    setSaving(true);
    const clearWantToRead =
      book.want_to_read && shouldClearWantToRead(status, editing?.status ?? null);
    try {
      if (editing) {
        const { error } = await supabase
          .from("readings")
          .update(normalized.payload)
          .eq("id", editing.id);
        if (error) throw error;
        if (clearWantToRead) {
          const { error: bookErr } = await supabase
            .from("books")
            .update({ want_to_read: false })
            .eq("id", book.id);
          if (bookErr) throw bookErr;
        }
      } else {
        const { error } = await saveBooks([
          {
            book_id: book.id,
            readings: [normalized.payload],
            clear_want_to_read: clearWantToRead,
          },
        ]);
        if (error) throw error;
        if (normalized.payload.place && typeof window !== "undefined") {
          try {
            localStorage.setItem(LAST_PLACE_KEY, normalized.payload.place);
          } catch {
            // ignore storage errors
          }
        }
      }

      onSaved();
      onClose();
    } catch (e) {
      setSaveError(mapReadingDbError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={editing ? t("Upravit čtení", "Edit reading") : t("Nové čtení", "New reading")}
      busy={saving}
      changed={changed}
      error={saveError}
      onClose={onClose}
      action={
        <button
          type="button"
          className="nav-btn bold"
          disabled={saving}
          onClick={() => void save()}
        >
          {saving ? t("Ukládám…", "Saving…") : editing ? t("Uložit změny", "Save changes") : t("Uložit", "Save")}
        </button>
      }
    >
      <div className="ios-section">
        <div className="ios-card">
          <div className="ios-row media-row">
            <BookCover
              coverUrl={book.cover_url}
              title={book.title}
              author={book.authors?.[0]}
              size="thumb"
            />
            <div className="media-info">
              <div className="media-title">{book.title}</div>
              <div className="media-sub">
                {[
                  book.authors?.join(", "),
                  book.pages ? t(
                    `${book.pages} stran`,
                    `${book.pages} ${book.pages === 1 ? "page" : "pages"}`
                  ) : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || t("Kniha", "Book")}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("Stav čtení", "Reading status")}</div>
        <div className="ios-card">
          <div className="ios-row">
            <div className="segmented-control">
              {(
                [
                  { id: "reading", label: t("Rozečteno", "Reading") },
                  { id: "finished", label: t("Dočteno", "Finished") },
                  { id: "abandoned", label: t("Odloženo", "Set aside") },
                ] as { id: ReadingStatus; label: string }[]
              ).map((opt) => {
                const disabled = opt.id === "reading" && hasOtherActiveReading;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    aria-pressed={status === opt.id}
                    className={`segment-btn ${status === opt.id ? "active" : ""}`}
                    onClick={() => setStatus(opt.id)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
          {hasOtherActiveReading && (
            <div className="ios-row">
              <span className="secondary-text" style={{ fontSize: 13 }}>
                {t(
                  "Tato kniha už má jedno aktivní čtení — nové můžeš uložit jako Dočteno nebo Odloženo.",
                  "You’re already reading this book — you can save a new reading as Finished or Set aside."
                )}
              </span>
            </div>
          )}
        </div>
      </div>

      {(status === "reading" || status === "abandoned") && (
        <div className="ios-section">
          <div className="ios-section-header">{t("Průběh čtení", "Reading progress")}</div>
          <div className="ios-card">
            <div className="ios-row" style={{ gap: 12 }}>
              <div style={{ flex: 1 }}>
                <label htmlFor="reading-pages" className="field-label">
                  {t("Strana", "Page")}{book.pages ? t(
                    ` (z ${book.pages})`,
                    ` (of ${book.pages})`
                  ) : ""}
                </label>
                <input
                  id="reading-pages"
                  type="number"
                  min={0}
                  max={book.pages ?? undefined}
                  className="ios-input"
                  placeholder={book.pages ? `0–${book.pages}` : t("Strana", "Page")}
                  value={progressPagesText}
                  onChange={(e) => handlePagesChange(e.target.value)}
                />
              </div>
              <div style={{ flex: 1 }}>
                <label htmlFor="reading-pct" className="field-label">
                  {t("Procenta (%)", "Percent (%)")}
                </label>
                <input
                  id="reading-pct"
                  type="number"
                  min={0}
                  max={100}
                  className="ios-input"
                  placeholder="0–100"
                  value={progressPctText}
                  onChange={(e) => handlePctChange(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="ios-section">
        <div className="ios-section-header">{t("Kdy", "When")}</div>
        <div className="ios-card">
          <label className="ios-row space-between">
            <span>{t("Datum začátku", "Start date")}</span>
            <input
              type="checkbox"
              className="ios-switch"
              checked={hasStartedOn}
              onChange={(e) => toggleStartedOn(e.target.checked)}
            />
          </label>
          {hasStartedOn && (
            <DatePicker
              label={t("Začátek čtení", "Started reading")}
              value={startedOn}
              max={today}
              onChange={(nextStart) => {
                setStartedOn(nextStart);
                if (finishedDateStr < nextStart) {
                  setFinishedDateStr(nextStart);
                }
              }}
            />
          )}
        </div>
      </div>

      {status === "finished" && (
        <div className="ios-section">
          <div className="ios-section-header">{t("Datum dočtení", "Finish date")}</div>
          <div className="ios-card">
            <div className="ios-row">
              <div className="segmented-control">
                {(
                  [
                    { id: "day", label: t("Den", "Day") },
                    { id: "month", label: t("Měsíc", "Month") },
                    { id: "year", label: t("Rok", "Year") },
                  ] as { id: DatePrecision; label: string }[]
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={precision === p.id}
                    className={`segment-btn ${precision === p.id ? "active" : ""}`}
                    onClick={() => setPrecision(p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {precision === "day" && (
              <DatePicker
                label={t("Dočteno", "Finished")}
                value={finishedDateStr}
                min={hasStartedOn ? startedOn : undefined}
                max={today}
                onChange={setFinishedDateStr}
              />
            )}

            {(precision === "month" || precision === "year") && (
              <div className="ios-row space-between">
                <span>{t("Rok", "Year")}</span>
                <Select
                  ariaLabel={t("Rok dočtení", "Year finished")}
                  value={effectiveYear}
                  options={years.map((y) => ({ value: y, label: String(y) }))}
                  onChange={setSelectedYear}
                />
              </div>
            )}

            {precision === "month" && (
              <div className="ios-row space-between">
                <span>{t("Měsíc", "Month")}</span>
                <Select
                  ariaLabel={t("Měsíc dočtení", "Month finished")}
                  value={effectiveMonth}
                  options={monthOptions}
                  onChange={setSelectedMonth}
                />
              </div>
            )}

            {precision !== "day" && (
              <div className="ios-row space-between">
                <span>{t("Uloží se jako", "Will be saved as")}</span>
                <span className="secondary-text">
                  {formatReadingDate(storedFinishedStr, precision)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="ios-section">
        <div className="ios-section-header">{t("Kde", "Where")}</div>
        <div className="ios-card">
          <div className="ios-row space-between">
            <span>{t("Místo / zdroj", "Place / source")}</span>
            <Select
              ariaLabel={t("Místo nebo zdroj", "Place or source")}
              value={place}
              options={[
                { value: NO_PLACE, label: t("Bez místa", "No place") },
                ...placeOptions.map((opt) => ({ value: opt, label: placeLabel(opt) })),
              ]}
              onChange={setPlace}
            />
          </div>
          {place === OTHER_PLACE && (
            <div className="ios-row">
              <input
                type="text"
                className="ios-input"
                aria-label={t("Jiné místo", "Another place")}
                placeholder={t("Kde jinde", "Where else")}
                value={customPlace}
                onChange={(e) => setCustomPlace(e.target.value)}
              />
            </div>
          )}
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("Hodnocení", "Rating")}</div>
        <div className="ios-card">
          <label className="ios-row space-between">
            <span>{t("Hodnotit", "Rate it")}</span>
            <input
              type="checkbox"
              className="ios-switch"
              checked={rate}
              onChange={(e) => setRate(e.target.checked)}
            />
          </label>
          {rate && (
            <div className="ios-row space-between">
              <span>★ {rating}/10</span>
              <div className="stepper">
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={rating <= 1}
                  onClick={() => setRating((r) => Math.max(1, r - 1))}
                  aria-label={t("Snížit hodnocení", "Lower rating")}
                >
                  <Minus size={16} />
                </button>
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={rating >= 10}
                  onClick={() => setRating((r) => Math.min(10, r + 1))}
                  aria-label={t("Zvýšit hodnocení", "Raise rating")}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("Poznámka", "Note")}</div>
        <div className="ios-card">
          <div className="ios-row">
            <textarea
              className="ios-textarea"
              aria-label={t("Poznámka ke čtení", "Note about this reading")}
              placeholder={t("Poznámka ke čtení", "Note about this reading")}
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
