"use client";

import React, { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronLeft, FileUp, RotateCcw } from "lucide-react";
import { errorText } from "@/lib/errorText.mjs";
import { loadBackupRows } from "@/lib/libraryData";
import { formatDay } from "@/lib/models";
import {
  Backup,
  MAX_BACKUP_BYTES,
  parseBackup,
  planRestore,
  RestorePlan,
  RestoreResult,
  runRestore,
} from "@/lib/restoreBackup.mjs";
import { saveBooks } from "@/lib/saveBooks";
import { getMyUserId, supabase } from "@/lib/supabase";
import { formatPercent, plural, t } from "@/lib/i18n.mjs";

const books = (n: number) => `${n} ${plural(n, "kniha", "knihy", "knih", "book", "books")}`;

export function RestoreScreen({
  username,
  onBack,
}: {
  username: string | null;
  onBack: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  const [busy, setBusy] = useState<"read" | "restore" | null>(null);
  const [done, setDone] = useState(0);
  const [result, setResult] = useState<RestoreResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function compare(source: Backup) {
    setPlan(planRestore(source, await loadBackupRows(await getMyUserId())));
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBackup(null);
    setPlan(null);
    setResult(null);
    setError(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setError(t(
        "Soubor je větší než 50 MB, takovou zálohu aplikace nevytváří.",
        "The file is over 50 MB. The app doesn’t make backups that big."
      ));
      return;
    }
    setBusy("read");
    try {
      const parsed = parseBackup(await file.text());
      await compare(parsed);
      setBackup(parsed);
    } catch (err) {
      setError(errorText(err, t("Zálohu se nepodařilo načíst.", "Couldn’t read the backup.")));
    } finally {
      setBusy(null);
    }
  }

  async function restore() {
    if (!plan || !backup || busy) return;
    setBusy("restore");
    setDone(0);
    setResult(null);
    setError(null);
    try {
      const restored = await runRestore(plan.items, saveBooks, setDone);
      if (!restored.stopped && plan.goals.length > 0) {
        const { error: err } = await supabase
          .from("reading_goals")
          .upsert(plan.goals, { ignoreDuplicates: true });
        if (err) restored.stopped = errorText(err, t(
          "Roční cíle se nepodařilo obnovit.",
          "Couldn’t restore the yearly goals."
        ));
      }
      setResult(restored);
      // Nové porovnání ukáže, co ještě chybí, a další pokus nic nezdvojí.
      await compare(backup);
    } catch (err) {
      setPlan(null);
      setError(`${errorText(err, t(
        "Knihovnu se nepodařilo načíst.",
        "Couldn’t load the library."
      ))} ${t("Vyber zálohu znovu.", "Choose the backup again.")}`);
    } finally {
      setBusy(null);
    }
  }

  const total = plan ? plan.items.length + plan.goals.length : 0;
  const failed = result !== null && (result.stopped !== null || result.problems.length > 0);
  const foreign = backup?.username && username && backup.username !== username;

  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button
          type="button"
          className="nav-back-btn"
          onClick={onBack}
          disabled={busy === "restore"}
        >
          <ChevronLeft size={22} />
          <span>{t("Nastavení", "Settings")}</span>
        </button>
        <div className="nav-inline-title">{t("Obnova", "Restore")}</div>
        <span className="nav-btn-placeholder" />
      </div>

      <div className="ios-section">
        <div className="ios-card">
          <div className="ios-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label={t("Soubor zálohy", "Backup file")}
              hidden
              onChange={(e) => void handleFile(e)}
            />
            <button
              type="button"
              className={plan ? "btn-secondary" : "btn-primary"}
              disabled={busy !== null}
              onClick={() => fileInputRef.current?.click()}
            >
              <FileUp size={18} />
              <span>
                {busy === "read"
                  ? t("Porovnávám s knihovnou…", "Comparing with your library…")
                  : backup
                  ? t("Vybrat jinou zálohu", "Choose another backup")
                  : t("Vybrat zálohu (JSON)", "Choose a backup (JSON)")}
              </span>
            </button>
            <div className="secondary-text" style={{ fontSize: 13, lineHeight: 1.5 }}>
              {t(
                "Doplní jen knihy, čtení, citáty a roční cíle, které ti chybí. Nic nepřepíše ani nesmaže. Vlastní fotky obálek v záloze nejsou.",
                "Only adds books, readings, quotes and yearly goals you’re missing. Nothing is overwritten or deleted. Your own cover photos aren’t in the backup."
              )}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="ios-section">
          <div className="ios-card">
            <div role="alert" className="ios-row error-text">
              {error}
            </div>
          </div>
        </div>
      )}

      {result && (
        <div className="ios-section">
          <div className="ios-card">
            <div role="status" className="ios-row" style={{ gap: 10, alignItems: "flex-start" }}>
              {failed ? (
                <AlertTriangle size={20} style={{ color: "var(--warning)", flexShrink: 0, marginTop: 2 }} />
              ) : (
                <CheckCircle2 size={20} style={{ color: "var(--success)", flexShrink: 0, marginTop: 2 }} />
              )}
              <div style={{ fontSize: 14, lineHeight: 1.5, minWidth: 0 }}>
                <strong>{failed ? t(
                  "Obnova není úplná.",
                  "The restore isn’t complete."
                ) : t("Obnova dokončena.", "Restore finished.")}</strong>{" "}
                {t(
                  `Přidáno: ${books(result.books)}, čtení: ${result.readings}, citáty a poznámky: ${result.quotes}.`,
                  `Added: ${books(result.books)}, readings: ${result.readings}, quotes and notes: ${result.quotes}.`
                )}
                {result.stopped && <div className="error-text">{result.stopped}</div>}
                {result.problems.length > 0 && (
                  <ul className="error-text" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                    {result.problems.map((p, i) => (
                      <li key={i}>
                        {p.title}: {p.error}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {backup && plan && (
        <>
          <div className="ios-section">
            <div className="ios-section-header">
              {t(
                "Porovnání se zálohou",
                "Comparison with the backup"
              )}
            </div>
            <div className="ios-card">
              {backup.exportedAt && (
                <div className="ios-row space-between">
                  <span>{t("Záloha ze dne", "Backup from")}</span>
                  <span className="secondary-text">
                    {formatDay(backup.exportedAt.slice(0, 10))}
                  </span>
                </div>
              )}
              {backup.username && (
                <div className="ios-row space-between">
                  <span>{t("Účet", "Account")}</span>
                  <span className="secondary-text">{backup.username}</span>
                </div>
              )}
              <div className="ios-row space-between">
                <span>{t("Knihy k přidání", "Books to add")}</span>
                <strong>{plan.newBooks}</strong>
              </div>
              <div className="ios-row space-between">
                <span>{t("Čtení k přidání", "Readings to add")}</span>
                <strong>{plan.newReadings}</strong>
              </div>
              {plan.newQuotes > 0 && (
                <div className="ios-row space-between">
                  <span>{t("Citáty a poznámky k přidání", "Quotes and notes to add")}</span>
                  <strong>{plan.newQuotes}</strong>
                </div>
              )}
              {plan.goals.length > 0 && (
                <div className="ios-row space-between">
                  <span>{t("Roční cíle k přidání", "Yearly goals to add")}</span>
                  <strong>{plan.goals.length}</strong>
                </div>
              )}
              <div className="ios-row space-between">
                <span>{t("Knihy, které už máš", "Books you already have")}</span>
                <span className="secondary-text">{plan.existingBooks}</span>
              </div>
            </div>
            {foreign && (
              <div className="ios-section-footer error-text">
                {t(
                  `Záloha je z jiného účtu (${backup.username}). Knihy se přidají do účtu ${username}.`,
                  `The backup is from another account (${backup.username}). The books will be added to ${username}.`
                )}
              </div>
            )}
            {backup.maybeTruncated && (
              <div className="ios-section-footer error-text">
                {t(
                  "Záloha má přesně 1 000 záznamů. Starší verze aplikace delší zálohy ořezávaly, takže v ní něco může chybět.",
                  "The backup has exactly 1,000 records. Older versions of the app cut off longer backups, so something may be missing."
                )}
              </div>
            )}
            {plan.orphans > 0 && (
              <div className="ios-section-footer error-text">
                {t(
                  `Čtení bez knihy v záloze: ${plan.orphans}. Ta obnovit nejdou.`,
                  `Readings with no book in the backup: ${plan.orphans}. These can’t be restored.`
                )}
              </div>
            )}
            {plan.skipped.length > 0 && (
              <div className="ios-section-footer">
                {t(
                  "Rozečtené čtení se nepřidá, protože knihu už máš rozečtenou:",
                  "Unfinished readings won’t be added because you’re already reading:"
                )}{" "}
                {plan.skipped.join(", ")}.
              </div>
            )}
          </div>

          <div className="ios-section">
            {total > 0 ? (
              <button
                type="button"
                className="btn-primary"
                disabled={busy !== null}
                onClick={() => void restore()}
              >
                <RotateCcw size={18} />
                <span>
                  {busy === "restore"
                    ? `${t("Obnovuji…", "Restoring…")} ${formatPercent(Math.round((done / total) * 100))}`
                    : result
                    ? t("Zkusit zbytek znovu", "Retry the rest")
                    : t("Obnovit chybějící", "Restore what’s missing")}
                </span>
              </button>
            ) : (
              !result && <div className="center-pad secondary-text">{t(
                "V knihovně nic nechybí.",
                "Nothing is missing from your library."
              )}</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
