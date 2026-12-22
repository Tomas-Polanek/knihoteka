"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { DEFAULT_PLACES, OTHER_PLACE } from "@/lib/account";
import {
  Book,
  CZECH_MONTHS_STANDALONE,
  DatePrecision,
  formatReadingDateCzech,
  Reading,
  ReadingStatus,
  todayIsoString,
} from "@/lib/models";
import {
  buildDateForPrecision,
  mapReadingDbError,
  normalizeReadingPayload,
  shouldClearWantToRead,
  syncProgressFromPages,
  syncProgressFromPct,
} from "@/lib/readingLogic.mjs";
import { BookCover } from "./BookCover";
import { DatePicker } from "./DatePicker";
import { Select } from "./Select";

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
  const [progressPctText, setProgressPctText] = useState<string>(
    editing?.progress_pct != null ? String(editing.progress_pct) : ""
  );

  const [hasStartedOn, setHasStartedOn] = useState<boolean>(
    editing ? editing.started_on != null : true
  );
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

  const [place, setPlace] = useState<string>("");
  const [customPlace, setCustomPlace] = useState<string>("");

  useEffect(() => {
    const rawPlace =
      editing !== null
        ? editing.place ?? ""
        : typeof window !== "undefined"
        ? localStorage.getItem(LAST_PLACE_KEY) ?? ""
        : "";

    if (!rawPlace) {
      // Uložené čtení bez místa musí zůstat bez místa.
      setPlace(editing !== null ? NO_PLACE : placeOptions[0] ?? OTHER_PLACE);
      setCustomPlace("");
    } else if (placeOptions.includes(rawPlace)) {
      setPlace(rawPlace);
      setCustomPlace("");
    } else {
      setPlace(OTHER_PLACE);
      setCustomPlace(rawPlace);
    }
  }, [editing, placeOptions]);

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

  const monthOptions = useMemo(() => {
    const opts: { value: number; label: string }[] = [];
    for (let m = minMonth; m <= maxMonth; m++) {
      opts.push({ value: m, label: CZECH_MONTHS_STANDALONE[m - 1] });
    }
    return opts;
  }, [minMonth, maxMonth]);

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
    try {
      if (editing) {
        const { error } = await supabase
          .from("readings")
          .update(normalized.payload)
          .eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("readings").insert(normalized.payload);
        if (error) throw error;
        if (normalized.payload.place && typeof window !== "undefined") {
          try {
            localStorage.setItem(LAST_PLACE_KEY, normalized.payload.place);
          } catch {
            // ignore storage errors
          }
        }
      }

      if (book.want_to_read && shouldClearWantToRead(status, editing?.status ?? null)) {
        const { error: bookErr } = await supabase
          .from("books")
          .update({ want_to_read: false })
          .eq("id", book.id);
        if (bookErr) throw bookErr;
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
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-navbar">
          <button type="button" className="nav-btn" onClick={onClose}>
            Zrušit
          </button>
          <div className="nav-title">{editing ? "Upravit čtení" : "Nové čtení"}</div>
          <button
            type="button"
            className="nav-btn bold"
            disabled={saving}
            onClick={() => void save()}
          >
            {saving ? "Ukládám…" : editing ? "Uložit změny" : "Uložit"}
          </button>
        </div>

        <div className="modal-body">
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
                      book.pages ? `${book.pages} stran` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Kniha"}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="ios-section">
            <div className="ios-section-header">Stav čtení</div>
            <div className="ios-card">
              <div className="ios-row">
                <div className="segmented-control">
                  {(
                    [
                      { id: "reading", label: "Rozečteno" },
                      { id: "finished", label: "Dočteno" },
                      { id: "abandoned", label: "Odloženo" },
                    ] as { id: ReadingStatus; label: string }[]
                  ).map((opt) => {
                    const disabled = opt.id === "reading" && hasOtherActiveReading;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={disabled}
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
                    Tato kniha už má jedno aktivní čtení — nové můžeš uložit jako Dočteno nebo Odloženo.
                  </span>
                </div>
              )}
            </div>
          </div>

          {(status === "reading" || status === "abandoned") && (
            <div className="ios-section">
              <div className="ios-section-header">Průběh čtení</div>
              <div className="ios-card">
                <div className="ios-row" style={{ gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <label
                      className="secondary-text"
                      style={{ display: "block", fontSize: 12, marginBottom: 4 }}
                    >
                      Strana{book.pages ? ` (z ${book.pages})` : ""}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={book.pages ?? undefined}
                      className="ios-input"
                      placeholder={book.pages ? `0–${book.pages}` : "Strana"}
                      value={progressPagesText}
                      onChange={(e) => handlePagesChange(e.target.value)}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label
                      className="secondary-text"
                      style={{ display: "block", fontSize: 12, marginBottom: 4 }}
                    >
                      Procenta (%)
                    </label>
                    <input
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
            <div className="ios-section-header">Kdy</div>
            <div className="ios-card">
              <div className="ios-row space-between">
                <span>Datum začátku</span>
                <input
                  type="checkbox"
                  className="ios-switch"
                  checked={hasStartedOn}
                  onChange={(e) => setHasStartedOn(e.target.checked)}
                />
              </div>
              {hasStartedOn && (
                <DatePicker
                  label="Začátek čtení"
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
              <div className="ios-section-header">Datum dočtení</div>
              <div className="ios-card">
                <div className="ios-row">
                  <div className="segmented-control">
                    {(
                      [
                        { id: "day", label: "Den" },
                        { id: "month", label: "Měsíc" },
                        { id: "year", label: "Rok" },
                      ] as { id: DatePrecision; label: string }[]
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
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
                    label="Dočteno"
                    value={finishedDateStr}
                    min={hasStartedOn ? startedOn : undefined}
                    max={today}
                    onChange={setFinishedDateStr}
                  />
                )}

                {(precision === "month" || precision === "year") && (
                  <div className="ios-row space-between">
                    <span>Rok</span>
                    <Select
                      value={effectiveYear}
                      options={years.map((y) => ({ value: y, label: String(y) }))}
                      onChange={setSelectedYear}
                    />
                  </div>
                )}

                {precision === "month" && (
                  <div className="ios-row space-between">
                    <span>Měsíc</span>
                    <Select
                      value={effectiveMonth}
                      options={monthOptions}
                      onChange={setSelectedMonth}
                    />
                  </div>
                )}

                {precision !== "day" && (
                  <div className="ios-row space-between">
                    <span>Uloží se jako</span>
                    <span className="secondary-text">
                      {formatReadingDateCzech(storedFinishedStr, precision)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="ios-section">
            <div className="ios-section-header">Kde</div>
            <div className="ios-card">
              <div className="ios-row space-between">
                <span>Místo / zdroj</span>
                <Select
                  value={place}
                  options={[
                    { value: NO_PLACE, label: "Bez místa" },
                    ...placeOptions.map((opt) => ({ value: opt, label: opt })),
                  ]}
                  onChange={setPlace}
                />
              </div>
              {place === OTHER_PLACE && (
                <div className="ios-row">
                  <input
                    type="text"
                    className="ios-input"
                    placeholder="Kde jinde"
                    value={customPlace}
                    onChange={(e) => setCustomPlace(e.target.value)}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="ios-section">
            <div className="ios-section-header">Hodnocení</div>
            <div className="ios-card">
              <div className="ios-row space-between">
                <span>Hodnotit</span>
                <input
                  type="checkbox"
                  className="ios-switch"
                  checked={rate}
                  onChange={(e) => setRate(e.target.checked)}
                />
              </div>
              {rate && (
                <div className="ios-row space-between">
                  <span>★ {rating}/10</span>
                  <div className="stepper">
                    <button
                      type="button"
                      className="stepper-btn"
                      disabled={rating <= 1}
                      onClick={() => setRating((r) => Math.max(1, r - 1))}
                      aria-label="Snížit hodnocení"
                    >
                      <Minus size={16} />
                    </button>
                    <button
                      type="button"
                      className="stepper-btn"
                      disabled={rating >= 10}
                      onClick={() => setRating((r) => Math.min(10, r + 1))}
                      aria-label="Zvýšit hodnocení"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="ios-section">
            <div className="ios-section-header">Poznámka</div>
            <div className="ios-card">
              <div className="ios-row">
                <textarea
                  className="ios-textarea"
                  placeholder="Poznámka ke čtení"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
            </div>
          </div>

          {saveError && (
            <div className="ios-section">
              <div className="ios-card">
                <div className="ios-row error-text">{saveError}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
