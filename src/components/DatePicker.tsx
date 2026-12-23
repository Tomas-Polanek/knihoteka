"use client";

import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatDay, monthName, todayIsoString } from "@/lib/models";
import { t, weekdays } from "@/lib/i18n.mjs";

function iso(y: number, m0: number, d: number): string {
  return `${y}-${String(m0 + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function parseIsoDate(raw?: string): { y: number; m0: number; d: number } | null {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const [y, m, d] = raw.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  return { y, m0: m - 1, d };
}

function clampMonthView(
  target: { y: number; m0: number },
  minParsed: { y: number; m0: number } | null,
  maxParsed: { y: number; m0: number } | null
): { y: number; m0: number } {
  let { y, m0 } = target;
  if (minParsed && (y < minParsed.y || (y === minParsed.y && m0 < minParsed.m0))) {
    y = minParsed.y;
    m0 = minParsed.m0;
  }
  if (maxParsed && (y > maxParsed.y || (y === maxParsed.y && m0 > maxParsed.m0))) {
    y = maxParsed.y;
    m0 = maxParsed.m0;
  }
  return { y, m0 };
}

export interface DatePickerProps {
  label: string;
  value: string;
  min?: string;
  max?: string;
  onChange: (value: string) => void;
}

/**
 * iOS/Liquid Glass výběr data (Po–Ne, omezení `min`/`max`).
 */
export function DatePicker({ label, value, min, max, onChange }: DatePickerProps) {
  const [open, setOpen] = useState(false);

  const today = todayIsoString();
  const minParsed = parseIsoDate(min);
  const maxParsed = parseIsoDate(max);
  const valParsed = parseIsoDate(value);
  const fallbackParsed = parseIsoDate(max) ?? parseIsoDate(today)!;
  const initialView = clampMonthView(
    valParsed ? { y: valParsed.y, m0: valParsed.m0 } : { y: fallbackParsed.y, m0: fallbackParsed.m0 },
    minParsed,
    maxParsed
  );

  const [view, setView] = useState(initialView);

  const atMinMonth = minParsed
    ? view.y < minParsed.y || (view.y === minParsed.y && view.m0 <= minParsed.m0)
    : false;
  const atMaxMonth = maxParsed
    ? view.y > maxParsed.y || (view.y === maxParsed.y && view.m0 >= maxParsed.m0)
    : false;

  const firstWeekday = (new Date(view.y, view.m0, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(view.y, view.m0 + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array<null>(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  function shift(delta: number) {
    setView(({ y, m0 }) => {
      const d = new Date(y, m0 + delta, 1);
      return clampMonthView({ y: d.getFullYear(), m0: d.getMonth() }, minParsed, maxParsed);
    });
  }

  return (
    <>
      <div className="ios-row space-between">
        <span>{label}</span>
        <button
          type="button"
          className={`date-picker-value ${open ? "open" : ""}`}
          aria-expanded={open}
          onClick={() => {
            const nextBase = valParsed
              ? { y: valParsed.y, m0: valParsed.m0 }
              : { y: fallbackParsed.y, m0: fallbackParsed.m0 };
            setView(clampMonthView(nextBase, minParsed, maxParsed));
            setOpen((o) => !o);
          }}
        >
          {valParsed ? formatDay(value) : t("Vybrat datum", "Pick a date")}
        </button>
      </div>
      {open && (
        <div className="ios-row date-picker-panel">
          <div className="date-picker-head">
            <button
              type="button"
              className="icon-subtle-btn"
              onClick={() => shift(-1)}
              disabled={atMinMonth}
              aria-label={t("Předchozí měsíc", "Previous month")}
            >
              <ChevronLeft size={20} />
            </button>
            <span className="date-picker-month">
              {monthName(view.m0 + 1)} {view.y}
            </span>
            <button
              type="button"
              className="icon-subtle-btn"
              onClick={() => shift(1)}
              disabled={atMaxMonth}
              aria-label={t("Další měsíc", "Next month")}
            >
              <ChevronRight size={20} />
            </button>
          </div>
          <div className="date-picker-grid">
            {weekdays().map((w) => (
              <span key={w} className="date-picker-weekday">
                {w}
              </span>
            ))}
            {cells.map((d, i) => {
              if (d === null) return <span key={`e${i}`} />;
              const day = iso(view.y, view.m0, d);
              const disabled =
                (minParsed != null && day < min!) || (maxParsed != null && day > max!);
              return (
                <button
                  key={day}
                  type="button"
                  className={`date-picker-day ${day === value ? "selected" : ""} ${
                    day === today ? "today" : ""
                  }`}
                  disabled={disabled}
                  onClick={() => {
                    onChange(day);
                    setOpen(false);
                  }}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
