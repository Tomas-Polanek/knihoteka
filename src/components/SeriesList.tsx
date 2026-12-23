"use client";

import React from "react";
import { ChevronRight } from "lucide-react";
import { BookWithSummary, SeriesSummary } from "@/lib/libraryLogic.mjs";
import { Book, czechPlural } from "@/lib/models";
import { getNav } from "@/lib/nav";
import { BookCover } from "./BookCover";

const partTitle = (b: Book) => (b.series_index != null ? `${b.series_index}. ${b.title}` : b.title);

/** Co v sérii teď: rozečtený díl, další na řadě, nebo díl, který chybí. */
export function seriesNextText(s: SeriesSummary<Book>): string | null {
  if (s.reading) return `Čteš: ${partTitle(s.reading)}`;
  if (s.missing !== null) return `Na řadě je ${s.missing}. díl, v knihovně ho nemáš`;
  if (s.next) return `Na řadě: ${partTitle(s.next)}`;
  return s.finished === s.total ? "Všechny díly z knihovny máš přečtené" : null;
}

export function seriesCountText(s: SeriesSummary<Book>): string {
  return `Přečteno ${s.finished} z ${s.total} ${czechPlural(s.total, "dílu", "dílů", "dílů")}`;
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
