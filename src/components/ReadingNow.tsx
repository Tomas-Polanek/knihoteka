"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { createLatestSaver, LatestSaver } from "@/lib/latestSaver.mjs";
import { BookWithSummary } from "@/lib/libraryLogic.mjs";
import {
  bumpProgress,
  computeProgressPct,
  mapReadingDbError,
  progressUnit,
  ReadingProgress,
} from "@/lib/readingLogic.mjs";
import { getNav } from "@/lib/nav";
import { supabase } from "@/lib/supabase";
import { BookCover } from "./BookCover";
import { ReadingModal } from "./ReadingModal";
import { formatPercent, t } from "@/lib/i18n.mjs";

/** Rozečtené knihy nahoře v Knihovně, postup jde posunout jedním klepnutím. */
export function ReadingNow({
  books,
  places,
  readOnly,
  onChanged,
}: {
  books: BookWithSummary[];
  places: string[];
  readOnly: boolean;
  onChanged: () => void;
}) {
  if (books.length === 0) return null;
  return (
    <section className="ios-section" aria-label={t("Právě čtu", "Reading now")}>
      <div className="ios-section-header">{t("Právě čtu", "Reading now")}</div>
      <div className="reading-now">
        {books.map((b) => (
          <ReadingNowCard
            key={b.summary.active_reading!.id}
            book={b}
            places={places}
            readOnly={readOnly}
            onChanged={onChanged}
          />
        ))}
      </div>
    </section>
  );
}

function ReadingNowCard({
  book,
  places,
  readOnly,
  onChanged,
}: {
  book: BookWithSummary;
  places: string[];
  readOnly: boolean;
  onChanged: () => void;
}) {
  const reading = book.summary.active_reading!;
  const [progress, setProgress] = useState<ReadingProgress>(reading);
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  // Mimo render, aby druhé rychlé klepnutí navázalo na první.
  const progressRef = useRef<ReadingProgress>(reading);
  const saverRef = useRef<LatestSaver<ReadingProgress> | null>(null);
  const storedRef = useRef<ReadingProgress>(reading);

  function show(next: ReadingProgress) {
    progressRef.current = next;
    setProgress(next);
  }

  useEffect(() => {
    if (saverRef.current?.isBusy()) return;
    storedRef.current = reading;
    show(reading);
  }, [reading]);

  function bump(step: number) {
    const next = bumpProgress(book, progressRef.current, step);
    show(next);
    setError(null);
    saverRef.current ??= createLatestSaver<ReadingProgress>(
      async (value) => {
        const { error: err } = await supabase.from("readings").update(value).eq("id", reading.id);
        if (err) throw err;
      },
      {
        onSettled: ({ saved, error: err }) => {
          if (saved) {
            storedRef.current = saved;
            onChanged();
          }
          if (err) {
            show(storedRef.current);
            setError(t(
              `Postup se neuložil. ${mapReadingDbError(err)}`,
              `Your progress wasn’t saved. ${mapReadingDbError(err)}`
            ));
          }
        },
      }
    );
    saverRef.current.push(next);
  }

  const pct = computeProgressPct({ ...reading, ...progress }, book.pages);
  const inPct = progressUnit(book, progress) === "pct";
  const atEnd = pct === 100;
  const steps = inPct ? [5, 10] : [10, 25];

  return (
    <div className="ios-card reading-now-card">
      <button
        type="button"
        className="reading-now-main"
        onClick={() => getNav().openBook(book.id)}
      >
        <BookCover
          coverUrl={book.cover_url}
          title={book.title}
          author={book.authors?.[0]}
          size="thumb"
        />
        <span className="media-info">
          <span className="media-title">{book.title}</span>
          <span className="media-sub">{book.authors?.join(", ")}</span>
          <span className="reading-now-status" aria-live="polite">
            {progress.progress_pages != null
              ? `${t("Strana", "Page")} ${progress.progress_pages}${book.pages ? ` ${t("z", "of")} ${book.pages}` : ""}`
              : pct == null
              ? t("Zatím bez postupu", "No progress yet")
              : null}
            {pct != null && `${progress.progress_pages != null ? " · " : ""}${formatPercent(pct)}`}
          </span>
        </span>
      </button>
      {pct != null && (
        <div className="reading-progress-track" aria-hidden="true">
          <div className="reading-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      )}
      {!readOnly && (
        <div className="reading-now-actions">
          {!atEnd &&
            steps.map((step) => (
              <button
                key={step}
                type="button"
                className="quick-step-btn"
                aria-label={t(
                  `${book.title}: přidat ${step} ${inPct ? "procent" : "stran"}`,
                  `${book.title}: add ${step} ${inPct ? "percent" : "pages"}`
                )}
                onClick={() => bump(step)}
              >
                +{step} {inPct ? "%" : t("str.", "p.")}
              </button>
            ))}
          <span className="flex-spacer" />
          <button
            type="button"
            className="pill-action-btn success"
            aria-label={t(`${book.title}: dočíst`, `${book.title}: finish`)}
            onClick={() => setFinishing(true)}
          >
            <Check size={14} />
            <span>{t("Dočíst", "Finish")}</span>
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="error-text" style={{ fontSize: 13 }}>
          {error}
        </div>
      )}
      {finishing && (
        <ReadingModal
          book={book}
          places={places}
          editing={{ ...reading, ...progress }}
          hasActiveReading
          initialStatus="finished"
          onClose={() => setFinishing(false)}
          onSaved={onChanged}
        />
      )}
    </div>
  );
}
