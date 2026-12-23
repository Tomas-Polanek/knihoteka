"use client";

import React from "react";
import { ChevronRight } from "lucide-react";
import { BookWithSummary, SeriesSummary } from "@/lib/libraryLogic.mjs";
import { Book } from "@/lib/models";
import { getNav } from "@/lib/nav";
import { BookCover } from "./BookCover";
import { t } from "@/lib/i18n.mjs";

const partTitle = (b: Book) => (b.series_index != null ? `${b.series_index}. ${b.title}` : b.title);

/** Co v sérii teď: rozečtený díl, další na řadě, nebo díl, který chybí. */
export function seriesNextText(s: SeriesSummary<Book>): string | null {
  if (s.reading) return t(`Čteš: ${partTitle(s.reading)}`, `Reading: ${partTitle(s.reading)}`);
  if (s.missing !== null) return t(
    `Na řadě je ${s.missing}. díl, v knihovně ho nemáš`,
    `Part ${s.missing} is next, but it’s not in your library`
  );
  if (s.next) return t(`Na řadě: ${partTitle(s.next)}`, `Next: ${partTitle(s.next)}`);
  return s.finished === s.total ? t(
    "Všechny díly z knihovny máš přečtené",
    "You’ve read every part in your library"
  ) : null;
}

export function seriesCountText(s: SeriesSummary<Book>): string {
  return t(
    `Přečteno ${s.finished} z ${s.total} ${s.total === 1 ? "dílu" : "dílů"}`,
    `Read ${s.finished} of ${s.total} ${s.total === 1 ? "part" : "parts"}`
  );
}

/** Přehled sérií v Knihovně. Klepnutí otevře díl, který je na řadě. */
export function SeriesList({ series }: { series: SeriesSummary<BookWithSummary>[] }) {
  return (
    <div className="ios-section">
      <div className="ios-card">
        {series.map((s) => {
          const target = s.reading ?? s.next ?? s.books[0];
          return (
            <button
              key={s.name}
              type="button"
              className="ios-row ios-button-row media-row"
              onClick={() => getNav().openBook(target.id)}
            >
              <BookCover
                coverUrl={target.cover_url}
                title={target.title}
                author={target.authors?.[0]}
                size="thumb"
              />
              <span className="media-info">
                <span className="media-title">{s.name}</span>
                <span className="media-sub">{seriesCountText(s)}</span>
                <span className="reading-progress-track series-track" aria-hidden="true">
                  <span
                    className="reading-progress-fill"
                    style={{ width: `${Math.round((s.finished / s.total) * 100)}%` }}
                  />
                </span>
                <span className="series-next">{seriesNextText(s)}</span>
              </span>
              <ChevronRight size={18} className="chevron-icon" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
