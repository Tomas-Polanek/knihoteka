"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronLeft, Star, Trash2 } from "lucide-react";
import { errorText } from "@/lib/errorText.mjs";
import {
  deleteFeedback,
  FEEDBACK_MAX_LENGTH,
  FEEDBACK_PAGES,
  FeedbackEntry,
  FeedbackPage,
  feedbackPageLabel,
  listFeedback,
  sendFeedback,
} from "@/lib/feedback";
import { formatDayCzech } from "@/lib/models";
import { supabase } from "@/lib/supabase";
import { ConfirmDialog, Modal } from "./Modal";
import { Select } from "./Select";

export function FeedbackModal({
  initialPage,
  onClose,
}: {
  initialPage: FeedbackPage;
  onClose: () => void;
}) {
  const [doDifferently, setDoDifferently] = useState("");
  const [changeRequest, setChangeRequest] = useState("");
  const [rating, setRating] = useState<number | null>(null);
  const [page, setPage] = useState<FeedbackPage>(initialPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const empty = !doDifferently.trim() && !changeRequest.trim();

  async function submit() {
    if (busy || empty) return;
    setBusy(true);
    setError(null);
    try {
      await sendFeedback({ doDifferently, changeRequest, rating, page });
      setSent(true);
    } catch (e) {
      setError(errorText(e, "Zpětnou vazbu se nepodařilo odeslat."));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Modal title="Zpětná vazba" closeLabel="Hotovo" closeOnRight onClose={onClose}>
        <div className="ios-section">
          <div className="ios-card">
            <div role="status" className="ios-row row-with-icon">
              <CheckCircle2 size={20} style={{ color: "var(--success)", flexShrink: 0 }} />
              <span>Děkujeme, zpětná vazba je odeslaná.</span>
            </div>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Zpětná vazba"
      busy={busy}
      changed={!empty || rating !== null}
      error={error}
      onClose={onClose}
      action={
        <button
          type="button"
          className="nav-btn bold"
          disabled={busy || empty}
          onClick={() => void submit()}
        >
          {busy ? "Odesílám…" : "Odeslat"}
        </button>
      }
    >
      <div className="ios-section">
        <div className="ios-section-footer">
          Napiš, co ti nesedí nebo co by šlo udělat líp. Stačí vyplnit jedno pole. Vzkaz uvidí jen
          správce, spolu s verzí aplikace a typem prohlížeče.
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">Co bys udělal(a) jinak?</div>
        <div className="ios-card">
          <div className="ios-row">
            <textarea
              className="ios-textarea"
              aria-label="Co bys udělal(a) jinak?"
              placeholder="Např. „Kalendář bych dal jako první záložku.“"
              rows={4}
              maxLength={FEEDBACK_MAX_LENGTH}
              value={doDifferently}
              onChange={(e) => setDoDifferently(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">Co upravit nebo opravit?</div>
        <div className="ios-card">
          <div className="ios-row">
            <textarea
              className="ios-textarea"
              aria-label="Co upravit nebo opravit?"
              placeholder="Chyby, nejasnosti, co chybí…"
              rows={4}
              maxLength={FEEDBACK_MAX_LENGTH}
              value={changeRequest}
              onChange={(e) => setChangeRequest(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">Nepovinné</div>
        <div className="ios-card">
          <div className="ios-row space-between">
            <span>Týká se</span>
            <Select<FeedbackPage>
              value={page}
              options={[...FEEDBACK_PAGES]}
              onChange={setPage}
              ariaLabel="Čeho se vzkaz týká"
            />
          </div>
          <div className="ios-row space-between">
            <span>Celkový dojem</span>
            <span className="feedback-stars" role="group" aria-label="Celkový dojem">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={rating === n}
                  aria-label={`${n} z 5`}
                  className={`feedback-star ${rating !== null && n <= rating ? "on" : ""}`}
                  onClick={() => setRating(rating === n ? null : n)}
                >
                  <Star size={22} />
                </button>
              ))}
            </span>
          </div>
        </div>
      </div>
    </Modal>
  );
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, "0");
  const day = formatDayCzech(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`);
  return `${day} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Odeslané vzkazy: vlastní, správci všechny (rozhoduje databáze). */
export function FeedbackListScreen({ isAdmin, onBack }: { isAdmin: boolean; onBack: () => void }) {
  const [items, setItems] = useState<FeedbackEntry[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<FeedbackEntry | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const list = await listFeedback();
      if (isAdmin) {
        const { data } = await supabase.from("profiles").select("user_id, username");
        setNames(Object.fromEntries((data ?? []).map((p) => [p.user_id, p.username])));
      }
      setItems(list);
    } catch (e) {
      setError(errorText(e, "Zpětnou vazbu se nepodařilo načíst."));
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(entry: FeedbackEntry) {
    setBusy(true);
    setError(null);
    try {
      await deleteFeedback(entry.id);
      setItems((prev) => prev && prev.filter((i) => i.id !== entry.id));
    } catch (e) {
      setError(errorText(e, "Vzkaz se nepodařilo smazat."));
    } finally {
      setBusy(false);
      setRemoving(null);
    }
  }

  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack}>
          <ChevronLeft size={22} />
          <span>Nastavení</span>
        </button>
        <div className="nav-inline-title">{isAdmin ? "Vzkazy uživatelů" : "Moje vzkazy"}</div>
        <span className="nav-btn-placeholder" />
      </div>

      {error && (
        <div className="ios-section">
          <div className="ios-card">
            <div role="alert" className="ios-row error-text">
              {error}
            </div>
            {!items && (
              <button
                type="button"
                className="ios-row ios-button-row accent-text"
                onClick={() => void load()}
              >
                Zkusit znovu
              </button>
            )}
          </div>
        </div>
      )}

      {!error && !items?.length && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row secondary-text">
              {items ? "Zatím tu nic není." : "Načítám…"}
            </div>
          </div>
        </div>
      )}

      {items?.map((item) => (
        <div key={item.id} className="ios-section">
          <div className="ios-section-header space-between">
            <span>
              {isAdmin && `${names[item.user_id] ?? "?"} · `}
              {feedbackPageLabel(item.page)}
              {item.rating !== null && ` · ${item.rating} z 5`}
            </span>
            <span>{formatDateTime(item.created_at)}</span>
          </div>
          <div className="ios-card">
            {item.do_differently && (
              <div className="ios-row feedback-text">
                <span className="secondary-text">Jinak: </span>
                {item.do_differently}
              </div>
            )}
            {item.change_request && (
              <div className="ios-row feedback-text">
                <span className="secondary-text">Upravit: </span>
                {item.change_request}
              </div>
            )}
            <button
              type="button"
              className="ios-row ios-button-row destructive-text row-with-icon"
              onClick={() => setRemoving(item)}
            >
              <Trash2 size={16} />
              <span>Smazat</span>
            </button>
          </div>
          {item.app_version && <div className="ios-section-footer">Verze {item.app_version}</div>}
        </div>
      ))}

      {removing && (
        <ConfirmDialog
          title="Smazat vzkaz?"
          text="Smazaný vzkaz nejde vrátit."
          confirmLabel="Smazat"
          busy={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={() => void remove(removing)}
        />
      )}
    </div>
  );
}
