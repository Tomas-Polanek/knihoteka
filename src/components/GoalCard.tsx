"use client";

import React, { useEffect, useState } from "react";
import { Target } from "lucide-react";
import { errorText } from "@/lib/errorText.mjs";
import { loadGoals } from "@/lib/libraryData";
import { czechPlural, todayIsoString } from "@/lib/models";
import { goalProgress, parseGoal } from "@/lib/readingGoal.mjs";
import { getMyUserId, supabase } from "@/lib/supabase";
import { Modal, useFormChanged } from "./Modal";

/** Roční čtenářský cíl u statistik v Kalendáři. */
export function GoalCard({
  year,
  finished,
  userId,
}: {
  year: number;
  finished: number;
  userId: string | null;
}) {
  const [goals, setGoals] = useState<Record<number, number> | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rows = await loadGoals(userId ?? (await getMyUserId()));
        if (active) setGoals(Object.fromEntries(rows.map((g) => [g.year, g.target])));
      } catch {
        // Bez spojení se cíl neukáže, statistiky fungují dál.
      }
    })();
    return () => {
      active = false;
    };
  }, [userId]);

  if (!goals) return null;
  const target = goals[year];
  const progress = target
    ? goalProgress({ target, finished, year, todayIso: todayIsoString() })
    : null;

  return (
    <div className="goal-card">
      {progress ? (
        <>
          <div className="goal-head">
            <span className="stat-label">Cíl na rok {year}</span>
            <button type="button" className="text-nav-btn accent-text" onClick={() => setEditing(true)}>
              Upravit cíl
            </button>
          </div>
          <div className="goal-count">
            {finished} z {target} {czechPlural(target, "knihy", "knih", "knih")}
          </div>
          <div
            className="reading-progress-track"
            role="progressbar"
            aria-label={`Cíl na rok ${year}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.pct}
          >
            <div className="reading-progress-fill" style={{ width: `${progress.pct}%` }} />
          </div>
          <div className={progress.done ? "success-text" : "secondary-text"} style={{ fontSize: 13 }}>
            {progress.text}
          </div>
        </>
      ) : (
        <button type="button" className="secondary-pill-btn" onClick={() => setEditing(true)}>
          <Target size={15} />
          <span>Nastavit cíl na rok {year}</span>
        </button>
      )}
      {editing && (
        <GoalModal
          year={year}
          target={target}
          onClose={() => setEditing(false)}
          onSaved={(next) => {
            setGoals((prev) => {
              const rest = { ...prev };
              if (next === null) delete rest[year];
              else rest[year] = next;
              return rest;
            });
            setEditing(false);
          }}
        />
      )}
    </div>
  );
}

function GoalModal({
  year,
  target,
  onClose,
  onSaved,
}: {
  year: number;
  target: number | undefined;
  onClose: () => void;
  onSaved: (target: number | null) => void;
}) {
  const [text, setText] = useState(target ? String(target) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = useFormChanged([text]);

  async function save(next: number | null) {
    setBusy(true);
    setError(null);
    const table = supabase.from("reading_goals");
    try {
      const { error: err } =
        next === null
          ? await table.delete().eq("year", year).eq("user_id", await getMyUserId())
          : await table.upsert({ year, target: next });
      if (err) throw err;
      onSaved(next);
    } catch (e) {
      setError(errorText(e, "Cíl se nepodařilo uložit."));
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    const next = parseGoal(text);
    if (next === null) setError("Zadej počet knih od 1 do 1 000.");
    else void save(next);
  }

  return (
    <Modal
      title={`Cíl na rok ${year}`}
      busy={busy}
      changed={changed}
      error={error}
      onClose={onClose}
      action={
        <button type="submit" form="goal-form" className="nav-btn bold" disabled={busy}>
          {busy ? "Ukládám…" : "Uložit"}
        </button>
      }
    >
      <form id="goal-form" className="ios-section" onSubmit={submit} noValidate>
        <div className="ios-card">
          <div className="ios-row space-between">
            <label htmlFor="goal-target">Kolik knih chceš dočíst</label>
            <input
              id="goal-target"
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              autoFocus
              className="ios-input"
              style={{ width: 96 }}
              placeholder="20"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        </div>
        <div className="ios-section-footer">Počítá se každé dočtení, i když knihu čteš znovu.</div>
      </form>
      {target !== undefined && (
        <div className="ios-section">
          <div className="ios-card">
            <button
              type="button"
              className="ios-row ios-button-row destructive-text"
              disabled={busy}
              onClick={() => void save(null)}
            >
              Zrušit cíl
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
