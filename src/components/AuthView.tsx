"use client";

import React, { useState } from "react";
import { HelpCircle, Lock, LogIn, User, X } from "lucide-react";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { authErrorMessage, internalEmail, normalizeUsername } from "@/lib/account";

interface AuthViewProps {
  onClose?: () => void;
}

export function AuthView({ onClose }: AuthViewProps = {}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotten, setForgotten] = useState(false);

  const canSubmit =
    isSupabaseConfigured && username.trim().length > 0 && password.length > 0 && !busy;

  async function submit() {
    setError(null);
    const name = normalizeUsername(username);
    if (!name) {
      setError("Špatné jméno nebo heslo");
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
          aria-label="Zavřít přihlášení"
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
        <p className="secondary-text">Přihlášení do soukromého účtu</p>
      </div>

      {!isSupabaseConfigured && (
        <div className="auth-message error">
          Chybí nastavení Supabase (`NEXT_PUBLIC_SUPABASE_URL` a{" "}
          `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` v `.env.local`).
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
            Uživatelské jméno
          </label>
          <div className="auth-input-wrap">
            <User size={18} className="auth-field-icon" />
            <input
              id="auth-username"
              type="text"
              placeholder="např. bohumil"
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
            Heslo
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
            <span>{busy ? "Přihlašování…" : "Přihlásit se"}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setForgotten(true)}
          className="auth-forgot-link"
        >
          <HelpCircle size={15} />
          <span>Zapomenuté heslo?</span>
        </button>
      </form>
    </div>
  );

  const forgottenModal = forgotten && (
    <div className="modal-backdrop" style={{ zIndex: 130 }} onClick={() => setForgotten(false)}>
      <div className="ios-alert" onClick={(e) => e.stopPropagation()}>
        <h3>Zapomenuté heslo</h3>
        <p>
          Účty nemají e-mail, takže heslo nejde poslat. Požádej správce, ať ti v{" "}
          <strong>Nastavení → Uživatelé</strong> nastaví nové. Pak se přihlásíš a můžeš si ho v
          Nastavení změnit.
        </p>
        <div className="ios-alert-actions">
          <button
            type="button"
            className="ios-alert-btn bold"
            onClick={() => setForgotten(false)}
          >
            Rozumím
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
      <div className="cinema-ambient-bg" aria-hidden="true" />
      {cardContent}
      {forgottenModal}
    </div>
  );
}
