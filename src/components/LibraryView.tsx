"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bookmark,
  BookOpen,
  LayoutGrid,
  List,
  Plus,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { getMyUserId, supabase } from "@/lib/supabase";
import { Book, czechPlural, formatLabel, LibraryItem } from "@/lib/models";
import { BookCover } from "./BookCover";
import { Select } from "./Select";
import { AddBookModal } from "./AddBookModal";

type FilterType = "all" | "reading" | "finished" | "want";
type SortType = "newest" | "title" | "year" | "pages";
type ViewMode = "grid" | "list";

interface BookRow extends Book {
  summary?: LibraryItem;
}

export function LibraryView({ mode }: { mode: "library" | "want" }) {
  const [books, setBooks] = useState<BookRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterType>(mode === "want" ? "want" : "all");
  const [sort, setSort] = useState<SortType>("newest");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<BookRow | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setFilter(mode === "want" ? "want" : "all");
  }, [mode]);

  const load = useCallback(async () => {
    try {
      const uid = await getMyUserId();
      const [booksRes, libRes] = await Promise.all([
        supabase
          .from("books")
          .select("*")
          .eq("user_id", uid)
          .order("created_at", { ascending: false }),
        supabase.from("library").select("*").eq("user_id", uid),
      ]);
      if (booksRes.error) throw booksRes.error;
      if (libRes.error) throw libRes.error;

      const summaryMap = new Map<number, LibraryItem>();
      for (const row of (libRes.data as LibraryItem[]) ?? []) {
        summaryMap.set(row.book_id, row);
      }
      const merged: BookRow[] = ((booksRes.data as Book[]) ?? []).map((b) => ({
        ...b,
        summary: summaryMap.get(b.id),
      }));
      setBooks(merged);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chyba při načítání knihovny.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return books
      .filter((b) => {
        if (mode === "want" || filter === "want") return b.want_to_read;
        if (filter === "reading") return Boolean(b.summary?.is_reading);
        if (filter === "finished") return (b.summary?.finished_count ?? 0) > 0;
        return true;
      })
      .filter((b) => {
        if (!q) return true;
        const hay = [
          b.title,
          ...(b.authors || []),
          ...(b.genres || []),
          b.series || "",
          b.isbn13 || "",
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (sort === "title") return a.title.localeCompare(b.title, "cs");
        if (sort === "year") return (b.publish_year ?? 0) - (a.publish_year ?? 0);
        if (sort === "pages") return (b.pages ?? 0) - (a.pages ?? 0);
        return b.created_at.localeCompare(a.created_at);
      });
  }, [books, mode, filter, search, sort]);

  async function toggleWantToRead(book: BookRow) {
    const next = !book.want_to_read;
    const { error: err } = await supabase
      .from("books")
      .update({ want_to_read: next })
      .eq("id", book.id);
    if (!err) {
      setSelected((prev) => (prev && prev.id === book.id ? { ...prev, want_to_read: next } : prev));
      void load();
    }
  }

  async function deleteBook(book: BookRow) {
    const { error: err } = await supabase.from("books").delete().eq("id", book.id);
    if (!err) {
      setConfirmDelete(false);
      setSelected(null);
      void load();
    }
  }

  return (
    <div className="screen-container">
      <div className="top-header-row">
        <div>
          <h1 className="large-title">{mode === "want" ? "Chci číst" : "Knihovna"}</h1>
          <div className="secondary-text" style={{ fontSize: 14, marginTop: 2 }}>
            {shown.length} {czechPlural(shown.length, "kniha", "knihy", "knih")}
          </div>
        </div>
        <button
          type="button"
          className="btn-primary"
          style={{ width: "auto", padding: "10px 16px" }}
          onClick={() => setAdding(true)}
        >
          <Plus size={18} />
          <span>Přidat knihu</span>
        </button>
      </div>

      {/* Vyhledávání + řazení + přepínač zobrazení */}
      <div
        style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap",
          alignItems: "center",
          marginBottom: 14,
        }}
      >
        <div className="search-bar" style={{ flex: 1, minWidth: 220, marginBottom: 0 }}>
          <Search size={17} className="search-icon" />
          <input
            type="text"
            placeholder="Hledat v knihovně (název, autor, žánr, ISBN)…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="icon-subtle-btn"
              onClick={() => setSearch("")}
              aria-label="Vymazat hledání"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <Select<SortType>
          value={sort}
          options={[
            { value: "newest", label: "Nejnovější" },
            { value: "title", label: "Podle názvu" },
            { value: "year", label: "Rok vydání" },
            { value: "pages", label: "Počet stran" },
          ]}
          onChange={setSort}
        />

        <div className="view-toggle">
          <button
            type="button"
            className={`view-toggle-btn ${viewMode === "grid" ? "active" : ""}`}
            onClick={() => setViewMode("grid")}
            title="Mřížka"
          >
            <LayoutGrid size={17} />
          </button>
          <button
            type="button"
            className={`view-toggle-btn ${viewMode === "list" ? "active" : ""}`}
            onClick={() => setViewMode("list")}
            title="Seznam"
          >
            <List size={17} />
          </button>
        </div>
      </div>

      {mode === "library" && (
        <div className="segmented-control" style={{ marginBottom: 18 }}>
          {(
            [
              ["all", "Vše"],
              ["reading", "Rozečteno"],
              ["finished", "Dočteno"],
              ["want", "Chci číst"],
            ] as [FilterType, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`segment-btn ${filter === id ? "active" : ""}`}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row error-text">{error}</div>
          </div>
        </div>
      )}

      {!loaded && !error && (
        <div className="center-pad secondary-text">Načítám knihovnu…</div>
      )}

      {loaded && !error && shown.length === 0 && (
        <div className="ios-section">
          <div className="ios-card">
            <div
              className="ios-row"
              style={{
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                padding: "36px 20px",
                gap: 12,
              }}
            >
              <BookOpen size={36} style={{ opacity: 0.45 }} />
              <div style={{ fontWeight: 600 }}>
                {search
                  ? "Žádná kniha neodpovídá hledání"
                  : mode === "want"
                  ? "Seznam „Chci číst“ je zatím prázdný"
                  : "Knihovna je zatím prázdná"}
              </div>
              <div className="secondary-text" style={{ fontSize: 14, maxWidth: 360 }}>
                Přidej první knihu vyhledáním podle názvu, autora nebo ISBN — obálka, žánry i anotace
                se předvyplní automaticky.
              </div>
              <button
                type="button"
                className="btn-primary"
                style={{ width: "auto", padding: "10px 18px", marginTop: 4 }}
                onClick={() => setAdding(true)}
              >
                <Plus size={17} />
                <span>Přidat první knihu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {loaded && shown.length > 0 && viewMode === "grid" && (
        <div className="poster-grid">
          {shown.map((b) => (
            <button
              key={b.id}
              type="button"
              className="poster-card"
              style={{ textAlign: "left", background: "transparent", border: "none", padding: 0, cursor: "pointer" }}
              onClick={() => setSelected(b)}
            >
              <div style={{ position: "relative" }}>
                <BookCover
                  coverUrl={b.cover_url}
                  title={b.title}
                  author={b.authors?.[0]}
                  size="card"
                />
                {b.summary?.is_reading && (
                  <span
                    className="role-badge"
                    style={{
                      position: "absolute",
                      top: 8,
                      left: 8,
                      background: "var(--accent)",
                      color: "#fff",
                    }}
                  >
                    Čtu
                  </span>
                )}
                {b.summary?.avg_rating != null && (
                  <span
                    className="role-badge"
                    style={{
                      position: "absolute",
                      top: 8,
                      right: 8,
                      background: "rgba(0,0,0,0.72)",
                      color: "#ffcc00",
                    }}
                  >
                    <Star size={11} fill="#ffcc00" style={{ marginRight: 3 }} />
                    {b.summary.avg_rating}
                  </span>
                )}
              </div>
              <div style={{ marginTop: 8 }}>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 14,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {b.title}
                </div>
                <div
                  className="secondary-text"
                  style={{
                    fontSize: 12,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {b.authors?.join(", ") || b.publish_year || formatLabel(b.format)}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {loaded && shown.length > 0 && viewMode === "list" && (
        <div className="ios-section">
          <div className="ios-card">
            {shown.map((b) => (
              <button
                key={b.id}
                type="button"
                className="ios-row ios-button-row"
                style={{ gap: 12, textAlign: "left" }}
                onClick={() => setSelected(b)}
              >
                <BookCover
                  coverUrl={b.cover_url}
                  title={b.title}
                  author={b.authors?.[0]}
                  size="thumb"
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{b.title}</div>
                  <div className="secondary-text" style={{ fontSize: 13 }}>
                    {[
                      b.authors?.join(", "),
                      b.publish_year,
                      b.pages ? `${b.pages} s.` : null,
                      formatLabel(b.format),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  {b.genres?.length > 0 && (
                    <div className="secondary-text" style={{ fontSize: 12, opacity: 0.85 }}>
                      {b.genres.slice(0, 3).join(", ")}
                    </div>
                  )}
                </div>
                {b.want_to_read && <Bookmark size={16} className="accent-text shrink-0" />}
              </button>
            ))}
          </div>
        </div>
      )}

      {adding && (
        <AddBookModal
          defaultWantToRead={mode === "want"}
          onClose={() => setAdding(false)}
          onSaved={() => void load()}
        />
      )}

      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <div
            className="modal-sheet"
            style={{ maxWidth: 560 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-navbar">
              <span className="nav-btn-placeholder" />
              <div className="nav-title">Detail knihy</div>
              <button
                type="button"
                className="nav-btn bold"
                onClick={() => setSelected(null)}
              >
                Zavřít
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: "flex", gap: 16, marginBottom: 16 }}>
                <BookCover
                  coverUrl={selected.cover_url}
                  title={selected.title}
                  author={selected.authors?.[0]}
                  size="detail"
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h2 style={{ margin: "0 0 4px", fontSize: 20 }}>{selected.title}</h2>
                  {selected.authors?.length > 0 && (
                    <div className="secondary-text" style={{ marginBottom: 8 }}>
                      {selected.authors.join(", ")}
                    </div>
                  )}
                  <div className="secondary-text" style={{ fontSize: 13, lineHeight: 1.6 }}>
                    {[
                      selected.publish_year && `Rok: ${selected.publish_year}`,
                      selected.pages && `${selected.pages} stran`,
                      formatLabel(selected.format),
                      selected.publisher,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                  {selected.series && (
                    <div style={{ fontSize: 13, marginTop: 4 }}>
                      Série: <strong>{selected.series}</strong>
                      {selected.series_index != null ? ` #${selected.series_index}` : ""}
                    </div>
                  )}
                  {selected.isbn13 && (
                    <div className="secondary-text" style={{ fontSize: 12, marginTop: 4 }}>
                      ISBN-13: {selected.isbn13}
                    </div>
                  )}
                  {selected.genres?.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                      {selected.genres.map((g) => (
                        <span key={g} className="role-badge" style={{ fontSize: 11 }}>
                          {g}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {selected.description && (
                <div className="ios-section">
                  <div className="ios-section-header">Anotace</div>
                  <div className="ios-card">
                    <div className="ios-row" style={{ fontSize: 14, lineHeight: 1.55 }}>
                      {selected.description}
                    </div>
                  </div>
                </div>
              )}

              {selected.note && (
                <div className="ios-section">
                  <div className="ios-section-header">Moje poznámka</div>
                  <div className="ios-card">
                    <div className="ios-row" style={{ fontSize: 14 }}>
                      {selected.note}
                    </div>
                  </div>
                </div>
              )}

              <div className="ios-section">
                <div className="ios-card">
                  <button
                    type="button"
                    className="ios-row ios-button-row accent-text"
                    onClick={() => void toggleWantToRead(selected)}
                  >
                    {selected.want_to_read ? "Odebrat z „Chci číst“" : "Přidat do „Chci číst“"}
                  </button>
                  <button
                    type="button"
                    className="ios-row ios-button-row destructive-text"
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={16} style={{ marginRight: 8 }} />
                    Smazat knihu
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && selected && (
        <div className="modal-backdrop" onClick={() => setConfirmDelete(false)}>
          <div className="ios-alert" onClick={(e) => e.stopPropagation()}>
            <h3>Smazat „{selected.title}“?</h3>
            <p>Smaže se kniha i celá její historie čtení.</p>
            <div className="ios-alert-actions">
              <button
                type="button"
                className="ios-alert-btn"
                onClick={() => setConfirmDelete(false)}
              >
                Zrušit
              </button>
              <button
                type="button"
                className="ios-alert-btn destructive bold"
                onClick={() => void deleteBook(selected)}
              >
                Smazat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
