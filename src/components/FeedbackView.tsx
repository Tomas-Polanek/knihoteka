"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronLeft, Star, Trash2 } from "lucide-react";
import { errorText } from "@/lib/errorText.mjs";
import {
  deleteFeedback,
  FEEDBACK_MAX_LENGTH,
  feedbackPages,
  FeedbackEntry,
  FeedbackPage,
  feedbackPageLabel,
  listFeedback,
  sendFeedback,
} from "@/lib/feedback";
import { formatDay } from "@/lib/models";
import { supabase } from "@/lib/supabase";
import { ConfirmDialog, Modal } from "./Modal";
import { Select } from "./Select";
import { t } from "@/lib/i18n.mjs";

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
      setError(errorText(e, t(
        "Zpětnou vazbu se nepodařilo odeslat.",
        "Couldn’t send your feedback."
      )));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Modal title={t("Zpětná vazba", "Feedback")} closeLabel={t("Hotovo", "Done")} closeOnRight onClose={onClose}>
        <div className="ios-section">
          <div className="ios-card">
            <div role="status" className="ios-row row-with-icon">
              <CheckCircle2 size={20} style={{ color: "var(--success)", flexShrink: 0 }} />
              <span>
                {t(
                  "Děkujeme, zpětná vazba je odeslaná.",
                  "Thanks, your feedback has been sent."
                )}
              </span>
            </div>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title={t("Zpětná vazba", "Feedback")}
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
          {busy ? t("Odesílám…", "Sending…") : t("Odeslat", "Send")}
        </button>
      }
    >
      <div className="ios-section">
        <div className="ios-section-footer">
          {t(
            "Napiš, co ti nesedí nebo co by šlo udělat líp. Stačí vyplnit jedno pole. Vzkaz uvidí jen správce, spolu s verzí aplikace a typem prohlížeče.",
            "Tell us what bothers you or what could be better. Filling in one field is enough. Only the admin will see your message, along with the app version and browser type."
          )}
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">
          {t(
            "Co bys udělal(a) jinak?",
            "What would you do differently?"
          )}
        </div>
        <div className="ios-card">
          <div className="ios-row">
            <textarea
              className="ios-textarea"
              aria-label={t("Co bys udělal(a) jinak?", "What would you do differently?")}
              placeholder={t(
                "Např. „Kalendář bych dal jako první záložku.“",
                "E.g. “I’d make Calendar the first tab.”"
              )}
              rows={4}
              maxLength={FEEDBACK_MAX_LENGTH}
              value={doDifferently}
              onChange={(e) => setDoDifferently(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">
          {t(
            "Co upravit nebo opravit?",
            "What should we change or fix?"
          )}
        </div>
        <div className="ios-card">
          <div className="ios-row">
            <textarea
              className="ios-textarea"
              aria-label={t("Co upravit nebo opravit?", "What should we change or fix?")}
              placeholder={t("Chyby, nejasnosti, co chybí…", "Bugs, unclear bits, what’s missing…")}
              rows={4}
              maxLength={FEEDBACK_MAX_LENGTH}
              value={changeRequest}
              onChange={(e) => setChangeRequest(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("Nepovinné", "Optional")}</div>
        <div className="ios-card">
          <div className="ios-row space-between">
            <span>{t("Týká se", "About")}</span>
            <Select<FeedbackPage>
              value={page}
              options={feedbackPages()}
              onChange={setPage}
              ariaLabel={t("Čeho se vzkaz týká", "What the message is about")}
            />
          </div>
          <div className="ios-row space-between">
            <span>{t("Celkový dojem", "Rating")}</span>
            <span className="feedback-stars" role="group" aria-label={t("Celkový dojem", "Rating")}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={rating === n}
                  aria-label={t(`${n} z 5`, `${n} out of 5`)}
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
  const day = formatDay(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`);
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
      setError(errorText(e, t(
        "Zpětnou vazbu se nepodařilo načíst.",
        "Couldn’t load the feedback."
      )));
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
      setError(errorText(e, t("Vzkaz se nepodařilo smazat.", "Couldn’t delete the message.")));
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
          <span>{t("Nastavení", "Settings")}</span>
        </button>
        <div className="nav-inline-title">{isAdmin ? t("Vzkazy uživatelů", "Messages from users") : t("Moje vzkazy", "My messages")}</div>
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
                {t("Zkusit znovu", "Try again")}
              </button>
            )}
          </div>
        </div>
      )}

      {!error && !items?.length && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row secondary-text">
              {items ? t("Zatím tu nic není.", "Nothing here yet.") : t("Načítám…", "Loading…")}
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
              {item.rating !== null && t(` · ${item.rating} z 5`, ` · ${item.rating} out of 5`)}
            </span>
            <span>{formatDateTime(item.created_at)}</span>
          </div>
          <div className="ios-card">
            {item.do_differently && (
              <div className="ios-row feedback-text">
                <span className="secondary-text">{t("Jinak:", "Differently:")} </span>
                {item.do_differently}
              </div>
            )}
            {item.change_request && (
              <div className="ios-row feedback-text">
                <span className="secondary-text">{t("Upravit:", "Change:")} </span>
                {item.change_request}
              </div>
            )}
            <button
              type="button"
              className="ios-row ios-button-row destructive-text row-with-icon"
              onClick={() => setRemoving(item)}
            >
              <Trash2 size={16} />
              <span>{t("Smazat", "Delete")}</span>
            </button>
          </div>
          {item.app_version && <div className="ios-section-footer">{t("Verze", "Version")} {item.app_version}</div>}
        </div>
      ))}

      {removing && (
        <ConfirmDialog
          title={t("Smazat vzkaz?", "Delete this message?")}
          text={t("Smazaný vzkaz nejde vrátit.", "You can’t undo this.")}
          confirmLabel={t("Smazat", "Delete")}
          busy={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={() => void remove(removing)}
        />
      )}
    </div>
  );
}
