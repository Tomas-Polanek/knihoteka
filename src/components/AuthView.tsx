"use client";

import React, { useEffect, useState } from "react";
import { HelpCircle, Lock, LogIn, User, X } from "lucide-react";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { authErrorMessage, internalEmail, normalizeUsername } from "@/lib/account";
import { getLang, t } from "@/lib/i18n.mjs";
import { LanguageButton } from "./LanguageButton";

interface AuthViewProps {
  onClose?: () => void;
}

export function AuthView({ onClose }: AuthViewProps = {}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotten, setForgotten] = useState(false);

  // Uložená hláška je v původním jazyce.
  const lang = getLang();
  useEffect(() => setError(null), [lang]);

  const canSubmit =
    isSupabaseConfigured && username.trim().length > 0 && password.length > 0 && !busy;

  async function submit() {
    setError(null);
    const name = normalizeUsername(username);
    if (!name) {
      setError(t("Špatné jméno nebo heslo", "Wrong username or password"));
      return;
    }
    setBusy(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: internalEmail(name),
        password,
      });
      if (signInErr) throw signInErr;
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const cardContent = (
    <div className="auth-card" onClick={(e) => e.stopPropagation()}>
      {onClose && (
        <button
          type="button"
          className="auth-modal-close"
          onClick={onClose}
          aria-label={t("Zavřít přihlášení", "Close sign-in")}
        >
          <X size={18} />
        </button>
      )}
      <div className="auth-header">
        <span className="app-icon auth-logo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="Knihotéka" />
        </span>
        <h1 className="auth-title">Knihotéka</h1>
        <p className="secondary-text">
          {t(
            "Přihlášení do soukromého účtu",
            "Sign in to your private account"
          )}
        </p>
      </div>

      {!isSupabaseConfigured && (
        <div className="auth-message error">
          {t(
            "Chybí nastavení Supabase (`NEXT_PUBLIC_SUPABASE_URL` a `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` v `.env.local`).",
            "Supabase isn’t set up (`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`)."
          )}
        </div>
      )}

      <form
        className="auth-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) void submit();
        }}
      >
        <div className="auth-field">
          <label htmlFor="auth-username" className="auth-label">
            {t("Uživatelské jméno", "Username")}
          </label>
          <div className="auth-input-wrap">
            <User size={18} className="auth-field-icon" />
            <input
              id="auth-username"
              type="text"
              placeholder={t("např. bohumil", "e.g. bohumil")}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="username"
              autoFocus={Boolean(onClose)}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
        </div>

        <div className="auth-field">
          <label htmlFor="auth-password" className="auth-label">
            {t("Heslo", "Password")}
          </label>
          <div className="auth-input-wrap">
            <Lock size={18} className="auth-field-icon" />
            <input
              id="auth-password"
              type="password"
              placeholder="••••••••"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div role="alert" className="auth-message error">
            {error}
          </div>
        )}

        <div className="auth-buttons">
          <button type="submit" disabled={!canSubmit} className="btn-primary">
            <LogIn size={18} />
            <span>{busy ? t("Přihlašování…", "Signing in…") : t("Přihlásit se", "Sign in")}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setForgotten(true)}
          className="auth-forgot-link"
        >
          <HelpCircle size={15} />
          <span>{t("Zapomenuté heslo?", "Forgot your password?")}</span>
        </button>
        <LanguageButton className="auth-forgot-link" />
      </form>
    </div>
  );

  const forgottenModal = forgotten && (
    <div className="modal-backdrop" style={{ zIndex: 130 }} onClick={() => setForgotten(false)}>
      <div className="ios-alert" onClick={(e) => e.stopPropagation()}>
        <h3>{t("Zapomenuté heslo", "Forgotten password")}</h3>
        <p>
          {t(
            <>
              Účty nemají e-mail, takže heslo nejde poslat. Požádej správce, ať ti v{" "}
              <strong>Nastavení → Uživatelé</strong> nastaví nové. Pak se přihlásíš a můžeš si ho v
              Nastavení změnit.
            </>,
            <>
              Accounts have no email, so we can’t send you a password. Ask an admin to set a new one
              in <strong>Settings → Users</strong>. Then sign in and change it in Settings.
            </>
          )}
        </p>
        <div className="ios-alert-actions">
          <button
            type="button"
            className="ios-alert-btn bold"
            onClick={() => setForgotten(false)}
          >
            {t("Rozumím", "Got it")}
          </button>
        </div>
      </div>
    </div>
  );

  if (onClose) {
    return (
      <>
        <div className="modal-backdrop auth-modal-backdrop" onClick={onClose}>
          {cardContent}
        </div>
        {forgottenModal}
      </>
    );
  }

  return (
    <div className="auth-page-wrapper">
      {cardContent}
      {forgottenModal}
    </div>
  );
}
