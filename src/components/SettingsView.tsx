"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Github,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Gift, loadGift } from "@/lib/gift";
import { loadBackupRows, loadLibraryRows } from "@/lib/libraryData";
import { supabase, getMyUserId } from "@/lib/supabase";
import { buildCsvExport, buildJsonBackup } from "@/lib/exportLibrary.mjs";
import {
  authErrorMessage,
  DEFAULT_PLACES,
  isValidPassword,
  normalizeUsername,
  OTHER_PLACE,
  placeLabel,
  passwordHint,
  Profile,
  Role,
  roleLabel,
  usernameHint,
  canPrepareGift,
} from "@/lib/account";
import { ACCENTS, AccentOption, formatDay, ThemeOption } from "@/lib/models";
import { AdminAPI, AdminUser } from "@/lib/admin";
import { APP_VERSION, BUILD_NUMBER, IS_BETA, RELEASES } from "@/lib/changelog";
import { Select } from "./Select";
import { ImportScreen } from "./ImportScreen";
import { RestoreScreen } from "./RestoreScreen";
import { FeedbackListScreen } from "./FeedbackView";
import { LetterModal } from "./LetterModal";
import { getLang, t } from "@/lib/i18n.mjs";
import { changeLang, LANGUAGES } from "@/lib/lang";

const GiftPrepareScreen = dynamic(() =>
  import("./GiftPrepareScreen").then((m) => m.GiftPrepareScreen)
);

type SubScreen =
  | { type: "root" }
  | { type: "password" }
  | { type: "places" }
  | { type: "import" }
  | { type: "restore" }
  | { type: "users" }
  | { type: "userDetail"; user: AdminUser; isLastAdmin: boolean }
  | { type: "userPassword"; user: AdminUser }
  | { type: "feedback" }
  | { type: "gift" }
  | { type: "changelog" };

export function SettingsView({
  profile,
  profileError,
  onReloadProfile,
  onSavePlaces,
  theme,
  onChangeTheme,
  accent,
  onChangeAccent,
  onOpenFeedback,
  onOpenTutorial,
}: {
  profile: Profile | null;
  profileError: string | null;
  onReloadProfile: () => Promise<void>;
  onSavePlaces: (places: string[] | null) => Promise<void>;
  theme: ThemeOption;
  onChangeTheme: (t: ThemeOption) => void;
  accent: AccentOption;
  onChangeAccent: (a: AccentOption) => void;
  onOpenFeedback: () => void;
  onOpenTutorial: () => void;
}) {
  const [sub, setSub] = useState<SubScreen>({ type: "root" });
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"json" | "csv" | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const [gift, setGift] = useState<Gift | null>(null);
  const [showLetter, setShowLetter] = useState(false);
  const userId = profile?.user_id;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    loadGift(userId)
      .then((g) => {
        // Nerozbalený dárek by nabídka prozradila.
        if (active) setGift(g?.opened_at ? g : null);
      })
      .catch(() => {
        // Bez spojení nebo bez tabulky se dopis jen nenabídne.
      });
    return () => {
      active = false;
    };
  }, [userId]);

  async function handleExport(kind: "json" | "csv") {
    if (exporting) return;
    setExporting(kind);
    setExportError(null);
    try {
      const uid = profile?.user_id ?? (await getMyUserId());
      const newestFirst = (a: { created_at: string }, b: { created_at: string }) =>
        b.created_at.localeCompare(a.created_at);

      const datePart = new Date().toISOString().slice(0, 10);
      let content: string;
      if (kind === "json") {
        const rows = await loadBackupRows(uid);
        rows.readings.sort(newestFirst);
        content = buildJsonBackup({ ...rows, username: profile?.username ?? null });
      } else {
        const rows = await loadLibraryRows(uid);
        rows.readings.sort(newestFirst);
        content = buildCsvExport(rows);
      }
      const mime = kind === "json" ? "application/json;charset=utf-8" : "text/csv;charset=utf-8";
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `knihoteka-${t("zaloha", "backup")}-${datePart}.${kind}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : t(
        "Export se nepodařil.",
        "The export didn’t work."
      ));
    } finally {
      setExporting(null);
    }
  }

  async function signOut() {
    setConfirmSignOut(false);
    try {
      await supabase.auth.signOut({ scope: "local" });
    } catch (e) {
      setSignOutError(e instanceof Error ? e.message : t(
        "Nepodařilo se odhlásit.",
        "Couldn’t sign you out."
      ));
    }
  }

  if (sub.type === "password") {
    return (
      <NewPasswordScreen
        title={t("Změnit heslo", "Change password")}
        onBack={() => setSub({ type: "root" })}
        onSave={async (password) => {
          const { error } = await supabase.auth.updateUser({ password });
          if (error) throw error;
        }}
      />
    );
  }

  if (sub.type === "places") {
    return (
      <PlacesScreen
        profile={profile}
        onBack={() => setSub({ type: "root" })}
        onSavePlaces={onSavePlaces}
      />
    );
  }

  if (sub.type === "import") {
    return <ImportScreen onBack={() => setSub({ type: "root" })} />;
  }

  if (sub.type === "restore") {
    return (
      <RestoreScreen username={profile?.username ?? null} onBack={() => setSub({ type: "root" })} />
    );
  }

  if (sub.type === "users") {
    return (
      <UsersScreen
        onBack={() => setSub({ type: "root" })}
        onSelectUser={(u, isLastAdmin) =>
          setSub({ type: "userDetail", user: u, isLastAdmin })
        }
      />
    );
  }

  if (sub.type === "userDetail") {
    return (
      <UserDetailScreen
        user={sub.user}
        isSelf={sub.user.user_id === profile?.user_id}
        isLastAdmin={sub.isLastAdmin}
        onBack={() => setSub({ type: "users" })}
        onSetPassword={() => setSub({ type: "userPassword", user: sub.user })}
        onSelfRoleChanged={onReloadProfile}
      />
    );
  }

  if (sub.type === "userPassword") {
    return (
      <NewPasswordScreen
        title={t("Nastavit heslo", "Set password")}
        onBack={() =>
          setSub({ type: "userDetail", user: sub.user, isLastAdmin: false })
        }
        onSave={async (password) => {
          await AdminAPI.setPassword(sub.user.user_id, password);
        }}
      />
    );
  }

  if (sub.type === "feedback") {
    return (
      <FeedbackListScreen
        isAdmin={profile?.role === "admin"}
        onBack={() => setSub({ type: "root" })}
      />
    );
  }

  if (sub.type === "gift" && canPrepareGift(profile)) {
    return <GiftPrepareScreen onBack={() => setSub({ type: "root" })} />;
  }

  if (sub.type === "changelog") {
    return <ChangelogScreen onBack={() => setSub({ type: "root" })} />;
  }

  return (
    <div className="screen-container">
      <div className="top-header-row">
        <h1 className="large-title">{t("Nastavení", "Settings")}</h1>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("Účet", "Account")}</div>
        <div className="ios-card">
          {profile ? (
            <>
              <div className="ios-row space-between">
                <span>{t("Uživatelské jméno", "Username")}</span>
                <span className="secondary-text">{profile.username}</span>
              </div>
              <div className="ios-row space-between">
                <span>{t("Role", "Role")}</span>
                <span className="secondary-text">{roleLabel(profile.role)}</span>
              </div>
            </>
          ) : profileError ? (
            <>
              <div className="ios-row error-text">{profileError}</div>
              <button
                type="button"
                className="ios-row ios-button-row accent-text"
                onClick={() => void onReloadProfile()}
              >
                {t("Zkusit znovu", "Try again")}
              </button>
            </>
          ) : (
            <div className="ios-row secondary-text">{t("Načítám profil…", "Loading profile…")}</div>
          )}
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={() => setSub({ type: "password" })}
          >
            <span>{t("Změnit heslo", "Change password")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("Vzhled", "Appearance")}</div>
        <div className="ios-card">
          <div className="ios-row space-between">
            <span>{t("Motiv", "Theme")}</span>
            <Select<ThemeOption>
              value={theme}
              options={[
                { value: "system", label: t("Podle systému", "System") },
                { value: "light", label: t("Světlý", "Light") },
                { value: "dark", label: t("Tmavý", "Dark") },
              ]}
              onChange={onChangeTheme}
            />
          </div>
          <div className="ios-row space-between">
            <span>{t("Jazyk", "Language")}</span>
            <Select
              ariaLabel={t("Jazyk", "Language")}
              value={getLang()}
              options={LANGUAGES}
              onChange={changeLang}
            />
          </div>
          <div className="ios-row space-between">
            <span>{t("Barva", "Colour")}</span>
            <div className="accent-swatches">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="swatch-btn"
                  style={{ backgroundColor: a.hex }}
                  onClick={() => onChangeAccent(a.id)}
                  aria-label={a.label()}
                  title={a.label()}
                >
                  {accent === a.id && <Check size={14} color="#fff" strokeWidth={3} />}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("Místa čtení", "Reading places")}</div>
        <div className="ios-card">
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={() => setSub({ type: "places" })}
          >
            <span>{t("Moje místa", "My places")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("Import a export dat", "Import and export")}</div>
        <div className="ios-card">
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={() => setSub({ type: "import" })}
          >
            <span>{t("Import z Kindle / Goodreads", "Import from Kindle / Goodreads")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            disabled={exporting !== null}
            onClick={() => void handleExport("json")}
          >
            <span className="row-with-icon">
              <Download size={17} className="accent-text" />
              <span>
                {exporting === "json"
                  ? t("Připravuji JSON…", "Preparing JSON…")
                  : t("Stáhnout zálohu (JSON)", "Download backup (JSON)")}
              </span>
            </span>
          </button>
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={() => setSub({ type: "restore" })}
          >
            <span>{t("Obnovit ze zálohy", "Restore from backup")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            disabled={exporting !== null}
            onClick={() => void handleExport("csv")}
          >
            <span className="row-with-icon">
              <Download size={17} className="accent-text" />
              <span>
                {exporting === "csv"
                  ? t("Připravuji CSV…", "Preparing CSV…")
                  : t("Stáhnout tabulku pro Excel (CSV)", "Download Excel table (CSV)")}
              </span>
            </span>
          </button>
        </div>
        {exportError && <div className="ios-section-footer error-text">{exportError}</div>}
      </div>

      {profile?.role === "admin" && (
        <div className="ios-section">
          <div className="ios-section-header">{t("Správa uživatelů", "User management")}</div>
          <div className="ios-card">
            <button
              type="button"
              className="ios-row ios-button-row space-between"
              onClick={() => setSub({ type: "users" })}
            >
              <span>{t("Uživatelé", "Users")}</span>
              <ChevronRight size={18} className="chevron-icon" />
            </button>
          </div>
        </div>
      )}

      {canPrepareGift(profile) && (
        <div className="ios-section">
          <div className="ios-section-header">{t("Dárek", "Gift")}</div>
          <div className="ios-card">
            <button
              type="button"
              className="ios-row ios-button-row space-between"
              onClick={() => setSub({ type: "gift" })}
            >
              <span>{t("Připravit dárek", "Prepare a gift")}</span>
              <ChevronRight size={18} className="chevron-icon" />
            </button>
          </div>
        </div>
      )}

      <div className="ios-section">
        <div className="ios-section-header">{t("Zpětná vazba", "Feedback")}</div>
        <div className="ios-card">
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={onOpenFeedback}
          >
            <span>{t("Napsat, co zlepšit", "Suggest an improvement")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={() => setSub({ type: "feedback" })}
          >
            <span>{profile?.role === "admin" ? t("Vzkazy uživatelů", "Messages from users") : t("Moje vzkazy", "My messages")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">{t("O aplikaci", "About")}</div>
        <div className="ios-card">
          <div className="ios-row space-between">
            <span>{t("Verze", "Version")}</span>
            <span className="version-wrap">
              <span className="secondary-text">
                {APP_VERSION} ({BUILD_NUMBER})
              </span>
              {IS_BETA && <span className="beta-badge">BETA</span>}
            </span>
          </div>
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={() => setSub({ type: "changelog" })}
          >
            <span>{t("Co je nového", "What’s new")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={onOpenTutorial}
          >
            <span>{t("Jak Knihotéka funguje", "How Knihotéka works")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
          {gift && (
            <button
              type="button"
              className="ios-row ios-button-row space-between"
              onClick={() => setShowLetter(true)}
            >
              <span>{t("Přečíst dopis znovu", "Read the letter again")}</span>
              <ChevronRight size={18} className="chevron-icon" />
            </button>
          )}
          <a
            className="ios-row ios-button-row space-between"
            href="https://github.com/Tomas-Polanek/knihoteka"
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="row-with-icon">
              <Github size={18} />
              <span>{t("Zdrojový kód na GitHubu", "Source code on GitHub")}</span>
            </span>
            <ExternalLink size={16} className="chevron-icon" />
          </a>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-card">
          <button
            type="button"
            className="ios-row ios-button-row destructive-text"
            onClick={() => setConfirmSignOut(true)}
          >
            {t("Odhlásit", "Sign out")}
          </button>
        </div>
        {signOutError && <div className="ios-section-footer error-text">{signOutError}</div>}
      </div>

      {gift && showLetter && <LetterModal gift={gift} onClose={() => setShowLetter(false)} />}

      {confirmSignOut && (
        <div className="modal-backdrop" onClick={() => setConfirmSignOut(false)}>
          <div className="ios-alert" onClick={(e) => e.stopPropagation()}>
            <h3>{t("Odhlásit se?", "Sign out?")}</h3>
            <div className="ios-alert-actions">
              <button
                type="button"
                className="ios-alert-btn"
                onClick={() => setConfirmSignOut(false)}
              >
                {t("Zrušit", "Cancel")}
              </button>
              <button
                type="button"
                className="ios-alert-btn destructive bold"
                onClick={() => void signOut()}
              >
                {t("Odhlásit", "Sign out")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NewPasswordScreen({
  title,
  onBack,
  onSave,
}: {
  title: string;
  onBack: () => void;
  onSave: (password: string) => Promise<void>;
}) {
  const [password, setPassword] = useState("");
  const [repeated, setRepeated] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const problem = !isValidPassword(password)
    ? passwordHint()
    : password !== repeated
    ? t("Hesla se neshodují.", "The passwords don’t match.")
    : null;

  async function submit() {
    if (saving || problem) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(password);
      setDone(true);
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack}>
          <ChevronLeft size={22} />
          <span>{t("Zpět", "Back")}</span>
        </button>
        <div className="nav-inline-title">{title}</div>
        <button
          type="button"
          className="nav-action-btn bold"
          disabled={problem !== null || saving}
          onClick={() => void submit()}
        >
          {t("Uložit", "Save")}
        </button>
      </div>

      <div className="ios-section">
        <div className="ios-card">
          <div className="ios-row">
            <input
              type="password"
              className="ios-input"
              placeholder={t("Nové heslo", "New password")}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <div className="ios-row">
            <input
              type="password"
              className="ios-input"
              placeholder={t("Nové heslo znovu", "New password again")}
              autoComplete="new-password"
              value={repeated}
              onChange={(e) => setRepeated(e.target.value)}
            />
          </div>
        </div>
        {password.length > 0 && repeated.length > 0 && problem && (
          <div className="ios-section-footer">{problem}</div>
        )}
      </div>

      {error && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row error-text">{error}</div>
          </div>
        </div>
      )}

      {done && (
        <div className="modal-backdrop" onClick={onBack}>
          <div className="ios-alert" onClick={(e) => e.stopPropagation()}>
            <h3>{t("Heslo je změněné", "Password changed")}</h3>
            <div className="ios-alert-actions">
              <button type="button" className="ios-alert-btn bold" onClick={onBack}>
                OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PlacesScreen({
  profile,
  onBack,
  onSavePlaces,
}: {
  profile: Profile | null;
  onBack: () => void;
  onSavePlaces: (places: string[] | null) => Promise<void>;
}) {
  const [newPlace, setNewPlace] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const places = profile?.book_places ?? DEFAULT_PLACES;
  const trimmed = newPlace.trim();
  const canAdd =
    trimmed.length > 0 &&
    ![...places, OTHER_PLACE].some((p) =>
      [p, placeLabel(p)].some((name) => name.toLowerCase() === trimmed.toLowerCase())
    );

  async function save(updated: string[] | null) {
    try {
      await onSavePlaces(updated);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t(
        "Nepodařilo se uložit místa.",
        "Couldn’t save your places."
      ));
    }
  }

  function add() {
    if (!canAdd) return;
    void save([...places, trimmed]);
    setNewPlace("");
  }

  function move(idx: number, delta: number) {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= places.length) return;
    const copy = [...places];
    const [removed] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, removed);
    void save(copy);
  }

  function removeAt(idx: number) {
    const copy = places.filter((_, i) => i !== idx);
    void save(copy);
  }

  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack}>
          <ChevronLeft size={22} />
          <span>{t("Nastavení", "Settings")}</span>
        </button>
        <div className="nav-inline-title">{t("Moje místa", "My places")}</div>
        <span className="nav-btn-placeholder" />
      </div>

      <div className="ios-section">
        <div className="ios-card">
          <div className="ios-row space-between">
            <input
              type="text"
              className="ios-input"
              placeholder={t(
                "Nové místo (např. Knihovna, Kindle…)",
                "New place (e.g. Library, Kindle…)"
              )}
              value={newPlace}
              onChange={(e) => setNewPlace(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") add();
              }}
            />
            <button
              type="button"
              className="text-nav-btn accent-text bold"
              disabled={!canAdd}
              onClick={add}
            >
              {t("Přidat", "Add")}
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row error-text">{error}</div>
          </div>
        </div>
      )}

      <div className="ios-section">
        <div className="ios-card">
          {places.map((p, idx) => (
            <div key={p} className="ios-row space-between">
              <span>{placeLabel(p)}</span>
              <div className="row-actions">
                <button
                  type="button"
                  className="icon-subtle-btn"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                  title={t("Posunout nahoru", "Move up")}
                >
                  <ArrowUp size={16} />
                </button>
                <button
                  type="button"
                  className="icon-subtle-btn"
                  disabled={idx === places.length - 1}
                  onClick={() => move(idx, 1)}
                  title={t("Posunout dolů", "Move down")}
                >
                  <ArrowDown size={16} />
                </button>
                <button
                  type="button"
                  className="icon-danger-btn"
                  onClick={() => removeAt(idx)}
                  title={t("Smazat", "Delete")}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="ios-section-footer">
          {t(
            `„${OTHER_PLACE}“ s vlastním textem je při přidávání čtení k dispozici vždy.`,
            `“${placeLabel(OTHER_PLACE)}” with your own text is always available when you add a reading.`
          )}
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-card">
          <button
            type="button"
            className="ios-row ios-button-row accent-text"
            disabled={profile?.book_places == null}
            onClick={() => setConfirmReset(true)}
          >
            {t("Obnovit výchozí", "Restore defaults")}
          </button>
        </div>
      </div>

      {confirmReset && (
        <div className="modal-backdrop" onClick={() => setConfirmReset(false)}>
          <div className="ios-alert" onClick={(e) => e.stopPropagation()}>
            <h3>{t("Obnovit výchozí místa?", "Restore the default places?")}</h3>
            <div className="ios-alert-actions">
              <button
                type="button"
                className="ios-alert-btn"
                onClick={() => setConfirmReset(false)}
              >
                {t("Zrušit", "Cancel")}
              </button>
              <button
                type="button"
                className="ios-alert-btn destructive bold"
                onClick={() => {
                  setConfirmReset(false);
                  void save(null);
                }}
              >
                {t("Obnovit", "Restore")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function UsersScreen({
  onBack,
  onSelectUser,
}: {
  onBack: () => void;
  onSelectUser: (user: AdminUser, isLastAdmin: boolean) => void;
}) {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const [newUsername, setNewUsername] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newIsAdmin, setNewIsAdmin] = useState(false);
  const [savingUser, setSavingUser] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await AdminAPI.list();
      setUsers(list);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : t(
        "Chyba při načítání uživatelů.",
        "Couldn’t load the users."
      ));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const adminCount = users.filter((u) => u.role === "admin").length;

  const createProblem =
    normalizeUsername(newUsername) === null
      ? usernameHint()
      : !isValidPassword(newPassword)
      ? passwordHint()
      : null;

  async function createUser() {
    const normalized = normalizeUsername(newUsername);
    if (savingUser || !normalized || !isValidPassword(newPassword)) return;
    setSavingUser(true);
    setCreateError(null);
    try {
      const created = await AdminAPI.create(
        normalized,
        newPassword,
        newIsAdmin ? "admin" : "user"
      );
      setUsers((prev) =>
        [...prev, created].sort((a, b) => a.username.localeCompare(b.username))
      );
      setCreating(false);
      setNewUsername("");
      setNewPassword("");
      setNewIsAdmin(false);
    } catch (e) {
      setCreateError(e instanceof Error ? e.message : t(
        "Nepodařilo se vytvořit účet.",
        "Couldn’t create the account."
      ));
    } finally {
      setSavingUser(false);
    }
  }

  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack}>
          <ChevronLeft size={22} />
          <span>{t("Nastavení", "Settings")}</span>
        </button>
        <div className="nav-inline-title">{t("Uživatelé", "Users")}</div>
        <button
          type="button"
          className="nav-action-btn"
          onClick={() => {
            setCreateError(null);
            setCreating(true);
          }}
        >
          <Plus size={18} />
          <span>{t("Nový", "New")}</span>
        </button>
      </div>

      {error && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row error-text">{error}</div>
          </div>
        </div>
      )}

      {!loaded && !error && (
        <div className="center-pad secondary-text">{t("Načítám uživatele…", "Loading users…")}</div>
      )}

      {users.length > 0 && (
        <div className="ios-section">
          <div className="ios-card">
            {users.map((u) => (
              <button
                key={u.user_id}
                type="button"
                className="ios-row ios-button-row space-between"
                onClick={() =>
                  onSelectUser(u, u.role === "admin" && adminCount === 1)
                }
              >
                <span>{u.username}</span>
                <div className="row-actions">
                  {u.role === "admin" && (
                    <span className="role-badge">{roleLabel(u.role)}</span>
                  )}
                  <ChevronRight size={18} className="chevron-icon" />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {creating && (
        <div className="modal-backdrop" onClick={() => setCreating(false)}>
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="modal-navbar">
              <button
                type="button"
                className="nav-btn"
                onClick={() => setCreating(false)}
              >
                {t("Zrušit", "Cancel")}
              </button>
              <div className="nav-title">{t("Nový uživatel", "New user")}</div>
              <button
                type="button"
                className="nav-btn bold"
                disabled={createProblem !== null || savingUser}
                onClick={() => void createUser()}
              >
                {t("Uložit", "Save")}
              </button>
            </div>
            <div className="modal-body">
              <div className="ios-section">
                <div className="ios-card">
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      placeholder={t("Uživatelské jméno", "Username")}
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                    />
                  </div>
                  <div className="ios-row">
                    <input
                      type="password"
                      className="ios-input"
                      placeholder={t("Heslo", "Password")}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                    />
                  </div>
                  <div className="ios-row space-between">
                    <span>{t("Správce", "Admin")}</span>
                    <input
                      type="checkbox"
                      className="ios-switch"
                      checked={newIsAdmin}
                      onChange={(e) => setNewIsAdmin(e.target.checked)}
                    />
                  </div>
                </div>
                {newUsername.length > 0 && newPassword.length > 0 && createProblem && (
                  <div className="ios-section-footer">{createProblem}</div>
                )}
              </div>

              {createError && (
                <div className="ios-section">
                  <div className="ios-card">
                    <div className="ios-row error-text">{createError}</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function UserDetailScreen({
  user,
  isSelf,
  isLastAdmin,
  onBack,
  onSetPassword,
  onSelfRoleChanged,
}: {
  user: AdminUser;
  isSelf: boolean;
  isLastAdmin: boolean;
  onBack: () => void;
  onSetPassword: () => void;
  onSelfRoleChanged: () => Promise<void>;
}) {
  const [role, setRole] = useState<Role>(user.role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function toggleRole(nextAdmin: boolean) {
    const newRole: Role = nextAdmin ? "admin" : "user";
    if (busy || newRole === role) return;
    setBusy(true);
    setError(null);
    try {
      await AdminAPI.setRole(user.user_id, newRole);
      setRole(newRole);
      if (isSelf) await onSelfRoleChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : t(
        "Nepodařilo se změnit roli.",
        "Couldn’t change the role."
      ));
    } finally {
      setBusy(false);
    }
  }

  async function deleteUser() {
    if (busy) return;
    setConfirmDelete(false);
    setBusy(true);
    setError(null);
    try {
      await AdminAPI.remove(user.user_id);
      onBack();
    } catch (e) {
      setError(e instanceof Error ? e.message : t(
        "Nepodařilo se smazat účet.",
        "Couldn’t delete the account."
      ));
      setBusy(false);
    }
  }

  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack}>
          <ChevronLeft size={22} />
          <span>{t("Uživatelé", "Users")}</span>
        </button>
        <div className="nav-inline-title">{user.username}</div>
        <span className="nav-btn-placeholder" />
      </div>

      <div className="ios-section">
        <div className="ios-card">
          <div className="ios-row space-between">
            <span>{t("Uživatelské jméno", "Username")}</span>
            <span className="secondary-text">{user.username}</span>
          </div>
          {isLastAdmin ? (
            <div className="ios-row space-between">
              <span>{t("Role", "Role")}</span>
              <span className="secondary-text">{roleLabel(role)}</span>
            </div>
          ) : (
            <div className="ios-row space-between">
              <span>{t("Správce", "Admin")}</span>
              <input
                type="checkbox"
                className="ios-switch"
                disabled={busy}
                checked={role === "admin"}
                onChange={(e) => void toggleRole(e.target.checked)}
              />
            </div>
          )}
        </div>
        {isLastAdmin && (
          <div className="ios-section-footer">
            {t("Poslední správce nemůže o roli přijít.", "The last admin can’t lose the role.")}
          </div>
        )}
      </div>

      <div className="ios-section">
        <div className="ios-card">
          <button
            type="button"
            className="ios-row ios-button-row space-between"
            onClick={onSetPassword}
          >
            <span>{t("Nastavit heslo", "Set password")}</span>
            <ChevronRight size={18} className="chevron-icon" />
          </button>
        </div>
      </div>

      {error && (
        <div className="ios-section">
          <div className="ios-card">
            <div className="ios-row error-text">{error}</div>
          </div>
        </div>
      )}

      {!isSelf && (
        <div className="ios-section">
          <div className="ios-card">
            <button
              type="button"
              disabled={busy}
              className="ios-row ios-button-row destructive-text"
              onClick={() => setConfirmDelete(true)}
            >
              {t("Smazat účet", "Delete account")}
            </button>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div className="modal-backdrop" onClick={() => setConfirmDelete(false)}>
          <div className="ios-alert" onClick={(e) => e.stopPropagation()}>
            <h3>{t("Smazat účet", "Delete account")} {user.username}?</h3>
            <p>
              {t(
                "Účet zmizí z Knihotéky i Filmotéky. Smažou se všechny jeho knihy, čtení, seznam Chci číst, zhlédnutí filmů a seriálů, seznam Chci vidět i nahrané obálky.",
                "The account will disappear from both Knihotéka and Filmotéka. All its books, readings, Want to read list, watched films and series, Want to watch list and uploaded covers will be deleted."
              )}
            </p>
            <div className="ios-alert-actions">
              <button
                type="button"
                className="ios-alert-btn"
                onClick={() => setConfirmDelete(false)}
              >
                {t("Zrušit", "Cancel")}
              </button>
              <button
                type="button"
                className="ios-alert-btn destructive bold"
                onClick={() => void deleteUser()}
              >
                {t("Smazat", "Delete")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ChangelogScreen({ onBack }: { onBack: () => void }) {
  return (
    <div className="screen-container">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack}>
          <ChevronLeft size={22} />
          <span>{t("Nastavení", "Settings")}</span>
        </button>
        <div className="nav-inline-title">{t("Co je nového", "What’s new")}</div>
        <span className="nav-btn-placeholder" />
      </div>

      {RELEASES.map((rel) => (
        <div key={rel.version} className="ios-section">
          <div className="ios-section-header space-between">
            <span>{t("Verze", "Version")} {rel.version}</span>
            {rel.date && <span>{formatDay(rel.date)}</span>}
          </div>
          <div className="ios-card">
            {rel.items.map((item, idx) => (
              <div key={idx} className="ios-row changelog-item-row">
                <Sparkles size={15} className="accent-text shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
