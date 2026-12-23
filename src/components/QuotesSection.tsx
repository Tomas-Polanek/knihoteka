"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { errorText } from "@/lib/errorText.mjs";
import { fetchAllRows } from "@/lib/fetchAllRows.mjs";
import { BookQuote, QuoteInput } from "@/lib/models";
import { supabase } from "@/lib/supabase";
import { ConfirmDialog, Modal, useFormChanged } from "./Modal";
import { t } from "@/lib/i18n.mjs";

const COLLAPSED = 5;
const kinds = () => [
  ["quote", t("Citát", "Quote")],
  ["note", t("Poznámka", "Note")],
] as const;

function byPlace(a: BookQuote, b: BookQuote): number {
  const at = (q: BookQuote) => [q.page ?? Infinity, q.location ?? Infinity, q.id];
  const [x, y] = [at(a), at(b)];
  const i = x.findIndex((v, k) => v !== y[k]);
  return i < 0 ? 0 : x[i] < y[i] ? -1 : 1;
}

/** Citáty a poznámky u knihy, zadané ručně nebo z Kindle. */
export function QuotesSection({ bookId }: { bookId: number }) {
  const [quotes, setQuotes] = useState<BookQuote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [editing, setEditing] = useState<BookQuote | "new" | null>(null);
  const [removing, setRemoving] = useState<BookQuote | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const rows = await fetchAllRows<BookQuote>((from, to) =>
        supabase
          .from("book_quotes")
          .select("*", { count: "exact" })
          .eq("book_id", bookId)
          .order("id")
          .range(from, to)
      );
      setQuotes(rows.sort(byPlace));
      setError(null);
    } catch (e) {
      setError(errorText(e, t("Citáty se nepodařilo načíst.", "Couldn’t load the quotes.")));
    }
  }, [bookId]);

  useEffect(() => {
    void load();
    const onOnline = () => void load();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [load]);

  async function remove(quote: BookQuote) {
    setBusy(true);
    const { error: err } = await supabase.from("book_quotes").delete().eq("id", quote.id);
    setBusy(false);
    setRemoving(null);
    if (err) setError(errorText(err, t("Smazat se nepodařilo.", "Couldn’t delete it.")));
    else {
      setError(null);
      setQuotes((prev) => prev?.filter((q) => q.id !== quote.id) ?? null);
    }
  }

  const shown = showAll ? quotes : quotes?.slice(0, COLLAPSED);

  return (
    <div className="ios-section">
      <div className="ios-section-header">
        {t("Citáty a poznámky", "Quotes and notes")}{quotes?.length ? ` (${quotes.length})` : ""}
      </div>
      <div className="ios-card">
        {error && (
          <div role="alert" className="ios-row error-text">
            {error}
          </div>
        )}
        {shown?.map((q) => (
          <div key={q.id} className="ios-row viewing-item-row quote-row">
            <div className="media-info">
              <div className={q.kind === "quote" ? "quote-text" : "quote-text note"}>{q.text}</div>
              <div className="secondary-text" style={{ fontSize: 13, marginTop: 4 }}>
                {[
                  q.kind === "note" ? t("Poznámka", "Note") : null,
                  q.page != null ? t(`str. ${q.page}`, `p. ${q.page}`) : null,
                  q.page == null && q.location != null ? t(
                    `pozice ${q.location}`,
                    `location ${q.location}`
                  ) : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </div>
            <button
              type="button"
              className="icon-subtle-btn edit-btn"
              aria-label={q.kind === "note" ? t("Upravit poznámku", "Edit note") : t("Upravit citát", "Edit quote")}
              onClick={() => setEditing(q)}
            >
              <Pencil size={17} />
            </button>
            <button
              type="button"
              className="icon-danger-btn"
              aria-label={q.kind === "note" ? t("Smazat poznámku", "Delete note") : t("Smazat citát", "Delete quote")}
              onClick={() => setRemoving(q)}
            >
              <Trash2 size={17} />
            </button>
          </div>
        ))}
        {!quotes && !error && <div className="ios-row secondary-text">{t("Načítám…", "Loading…")}</div>}
        {quotes && quotes.length > COLLAPSED && (
          <button
            type="button"
            className="ios-row ios-button-row accent-text"
            aria-expanded={showAll}
            onClick={() => setShowAll((v) => !v)}
          >
            {showAll
              ? t("Zobrazit méně", "Show less")
              : t(`Zobrazit všechny (${quotes.length})`, `Show all (${quotes.length})`)}
          </button>
        )}
        <button
          type="button"
          className="ios-row ios-button-row accent-text"
          onClick={() => setEditing("new")}
        >
          <Plus size={16} style={{ marginRight: 8 }} />
          {t("Přidat citát nebo poznámku", "Add a quote or note")}
        </button>
      </div>

      {editing && (
        <QuoteModal
          bookId={bookId}
          quote={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={removing.kind === "note" ? t("Smazat poznámku?", "Delete this note?") : t("Smazat citát?", "Delete this quote?")}
          text={removing.text.length > 120 ? `${removing.text.slice(0, 120)}…` : removing.text}
          confirmLabel={t("Smazat", "Delete")}
          busy={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={() => void remove(removing)}
        />
      )}
    </div>
  );
}

function QuoteModal({
  bookId,
  quote,
  onClose,
  onSaved,
}: {
  bookId: number;
  quote: BookQuote | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [kind, setKind] = useState<QuoteInput["kind"]>(quote?.kind ?? "quote");
  const [text, setText] = useState(quote?.text ?? "");
  const [pageText, setPageText] = useState(quote?.page != null ? String(quote.page) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = useFormChanged([kind, text, pageText]);

  async function save() {
    const page = pageText.trim();
    if (page && !/^\d{1,6}$/.test(page)) {
      setError(t("Strana musí být celé číslo.", "The page must be a whole number."));
      return;
    }
    setBusy(true);
    setError(null);
    const values = { kind, text: text.trim(), page: page ? Number(page) : null };
    const table = supabase.from("book_quotes");
    const { error: err } = quote
      ? await table.update(values).eq("id", quote.id)
      : await table.insert({ ...values, book_id: bookId });
    if (!err) return onSaved();
    setBusy(false);
    setError(
      err.code === "23505"
        ? t("Stejný text už u téhle knihy máš.", "You already have the same text for this book.")
        : errorText(err, t("Uložit se nepodařilo.", "Couldn’t save it."))
    );
  }

  return (
    <Modal
      title={quote ? t("Upravit", "Edit") : t("Nový citát", "New quote")}
      busy={busy}
      changed={changed}
      error={error}
      onClose={onClose}
      action={
        <button
          type="button"
          className="nav-btn bold"
          disabled={busy || !text.trim()}
          onClick={() => void save()}
        >
          {busy ? t("Ukládám…", "Saving…") : t("Uložit", "Save")}
        </button>
      }
    >
      <div className="ios-section">
        <div className="segmented-control" role="group" aria-label={t("Druh", "Type")}>
          {kinds().map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              className={`segment-btn ${kind === id ? "active" : ""}`}
              onClick={() => setKind(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="ios-section">
        <div className="ios-card">
          <div className="ios-row">
            <textarea
              className="ios-textarea"
              aria-label={t("Text", "Text")}
              placeholder={kind === "quote" ? t(
                "Opiš větu z knihy",
                "Copy a line from the book"
              ) : t(
                "Co si chceš zapamatovat",
                "What you want to remember"
              )}
              rows={6}
              maxLength={10000}
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div className="ios-row space-between">
            <label htmlFor="quote-page">{t("Strana (nepovinné)", "Page (optional)")}</label>
            <input
              id="quote-page"
              type="number"
              inputMode="numeric"
              min={0}
              className="ios-input"
              style={{ width: 96 }}
              value={pageText}
              onChange={(e) => setPageText(e.target.value)}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
