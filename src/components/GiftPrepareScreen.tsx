"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, Play, Printer } from "lucide-react";
import { normalizeUsername, USERNAME_HINT } from "@/lib/account";
import { errorText } from "@/lib/errorText.mjs";
import { GIFT_DRAFT_KEY, GIFT_LETTER_MAX, GIFT_NAME_MAX, isMissingTable, saveGift } from "@/lib/gift";
import { encodeGiftCode, qrPath } from "@/lib/giftCode.mjs";
import { BowKnot, BowLoop, BowTail, WrapDefs } from "./GiftArt";
import { GiftScene } from "./GiftScene";
import { Dialog } from "./Modal";

interface Card {
  toName: string;
  username: string;
  password: string;
  qr: { size: number; path: string };
}

function prepareError(e: unknown): string {
  if (isMissingTable(e)) {
    return "V databázi chybí tabulka pro dárky. V Supabase → SQL Editor spusť skript supabase/migrations/0009_gifts.sql a zkus to znovu.";
  }
  if ((e as { code?: string } | null)?.code === "invalid_credentials") {
    return "S tímhle jménem a heslem se nejde přihlásit. Pokud účet ještě není, založ ho v Nastavení → Uživatelé.";
  }
  return errorText(e, "Dárek se nepodařilo uložit.");
}

/** Příprava dárku: ověří účet příjemce, uloží mu dopis a vytvoří kartičku s QR kódem. */
export function GiftPrepareScreen({ onBack }: { onBack: () => void }) {
  const [toName, setToName] = useState("");
  const [fromName, setFromName] = useState("");
  const [letter, setLetter] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [showLogin, setShowLogin] = useState(true);
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    try {
      const draft = JSON.parse(localStorage.getItem(GIFT_DRAFT_KEY) ?? "{}");
      setToName(String(draft.toName ?? ""));
      setFromName(String(draft.fromName ?? ""));
      setLetter(String(draft.letter ?? ""));
    } catch {
      // Poškozený koncept, začne se s prázdným.
    }
  }, []);

  /** Rozepsaný dopis přežije odchod ze stránky. Jméno a heslo k účtu se neukládají. */
  function saveDraft(change: { toName?: string; fromName?: string; letter?: string }) {
    try {
      localStorage.setItem(GIFT_DRAFT_KEY, JSON.stringify({ toName, fromName, letter, ...change }));
    } catch {
      // Bez místa v úložišti se jen neuloží koncept.
    }
  }

  const canSubmit = Boolean(letter.trim() && username.trim() && password) && !busy;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const name = normalizeUsername(username);
    if (!name) {
      setError(USERNAME_HINT);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveGift(name, password, {
        to_name: toName.trim() || null,
        from_name: fromName.trim() || null,
        letter: letter.trim(),
      });
      const url = `${window.location.origin}/darek#${encodeGiftCode(name, password)}`;
      setCard({ toName: toName.trim(), username: name, password, qr: await qrPath(url) });
      window.scrollTo(0, 0);
    } catch (err) {
      setError(prepareError(err));
    } finally {
      setBusy(false);
    }
  }

  const preview = previewing && (
    <Dialog className="gift-preview" onClose={() => setPreviewing(false)}>
      {({ titleId, requestClose }) => (
        <>
          <h2 id={titleId} className="sr-only">
            Zkouška dárku
          </h2>
          <GiftScene
            toName={toName.trim() || null}
            fromName={fromName.trim() || null}
            letter={letter.trim() || "Tady bude tvůj dopis."}
            finishLabel="Konec zkoušky"
            onFinish={requestClose}
          />
          <button type="button" className="gift-preview-close" onClick={requestClose}>
            Zavřít
          </button>
        </>
      )}
    </Dialog>
  );

  if (card) {
    const faces = { ...card, showLogin };
    return (
      <div className="screen-container">
        <div className="top-navbar">
          <button type="button" className="nav-back-btn" onClick={() => setCard(null)}>
            <ChevronLeft size={22} />
            <span>Upravit</span>
          </button>
          <div className="nav-inline-title">Kartička</div>
          <span className="nav-btn-placeholder" />
        </div>

        <div className="ios-section">
          <div className="ios-section-header">Dárek je připravený</div>
          <div className="card-preview">
            <CoverFace toName={card.toName} />
            <OwlFace id="owl" />
            <CodeFace {...faces} id="code" />
          </div>
          <div className="ios-section-footer">
            Vytiskni na jeden list A4 na výšku, ve 100% velikosti. Horní půlku přelož dozadu a pak
            list ještě jednou napůl, titulní strana zůstane vepředu.
          </div>
        </div>

        <div className="ios-section gift-actions">
          <button type="button" className="btn-primary" onClick={() => window.print()}>
            <Printer size={18} />
            <span>Vytisknout</span>
          </button>
          <button type="button" className="btn-secondary" onClick={() => setPreviewing(true)}>
            <Play size={18} />
            <span>Vyzkoušet</span>
          </button>
        </div>

        <div className="ios-section">
          <div className="ios-card">
            <label className="ios-row space-between">
              <span>Vytisknout i jméno a heslo</span>
              <input
                type="checkbox"
                className="ios-switch"
                checked={showLogin}
                onChange={(e) => setShowLogin(e.target.checked)}
              />
            </label>
          </div>
          <div className="ios-section-footer">
            Kdo kartičku naskenuje, může se do účtu přihlásit. Heslo si jde potom změnit v
            Nastavení, QR kód tím přestane platit.
          </div>
        </div>

        <PrintSheet {...faces} />
        {preview}
      </div>
    );
  }

  return (
    <form className="screen-container" onSubmit={submit} autoComplete="off">
      <div className="top-navbar">
        <button type="button" className="nav-back-btn" onClick={onBack}>
          <ChevronLeft size={22} />
          <span>Nastavení</span>
        </button>
        <div className="nav-inline-title">Připravit dárek</div>
        <span className="nav-btn-placeholder" />
      </div>

      <div className="ios-section">
        <div className="ios-section-footer">
          Vznikne kartička s QR kódem. Po naskenování se rozbalí dárek s dopisem, otevře se
          Knihotéka a ukáže krátkého průvodce.
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">Věnování</div>
        <div className="ios-card">
          <div className="ios-row">
            <div className="form-field">
              <label className="field-label" htmlFor="gift-to">
                Pro koho
              </label>
              <input
                id="gift-to"
                type="text"
                className="ios-input"
                placeholder="Např. Janu"
                maxLength={GIFT_NAME_MAX}
                value={toName}
                onChange={(e) => {
                  setToName(e.target.value);
                  saveDraft({ toName: e.target.value });
                }}
              />
            </div>
          </div>
          <div className="ios-row">
            <div className="form-field">
              <label className="field-label" htmlFor="gift-from">
                Podpis pod dopisem
              </label>
              <input
                id="gift-from"
                type="text"
                className="ios-input"
                placeholder="Např. Tvůj Petr"
                maxLength={GIFT_NAME_MAX}
                value={fromName}
                onChange={(e) => {
                  setFromName(e.target.value);
                  saveDraft({ fromName: e.target.value });
                }}
              />
            </div>
          </div>
          <div className="ios-row">
            <div className="form-field">
              <label className="field-label" htmlFor="gift-letter">
                Dopis
              </label>
              <textarea
                id="gift-letter"
                className="ios-textarea"
                rows={9}
                maxLength={GIFT_LETTER_MAX}
                value={letter}
                onChange={(e) => {
                  setLetter(e.target.value);
                  saveDraft({ letter: e.target.value });
                }}
              />
            </div>
          </div>
        </div>
        <div className="ios-section-footer space-between" style={{ display: "flex", gap: 12 }}>
          <span>Na kartičce bude „Pro {toName.trim() || "…"}“.</span>
          <span>
            {letter.length.toLocaleString("cs")} / {GIFT_LETTER_MAX.toLocaleString("cs")}
          </span>
        </div>
      </div>

      <div className="ios-section">
        <div className="ios-section-header">Účet, který dáváš</div>
        <div className="ios-card">
          <div className="ios-row">
            <div className="form-field">
              <label className="field-label" htmlFor="gift-username">
                Uživatelské jméno
              </label>
              <input
                id="gift-username"
                type="text"
                className="ios-input"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
          </div>
          <div className="ios-row">
            <div className="form-field">
              <label className="field-label" htmlFor="gift-password">
                Heslo
              </label>
              <input
                id="gift-password"
                type="text"
                className="ios-input"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          </div>
        </div>
        <div className="ios-section-footer">
          Účet už musí existovat, založíš ho v Nastavení → Uživatelé. Heslo je tu vidět schválně,
          aby v něm nebyl překlep.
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

      <div className="ios-section gift-actions">
        <button type="submit" className="btn-primary" disabled={!canSubmit}>
          <span>{busy ? "Ověřuji účet…" : "Uložit a vytvořit kartičku"}</span>
        </button>
        <button type="button" className="btn-secondary" onClick={() => setPreviewing(true)}>
          <Play size={18} />
          <span>Vyzkoušet</span>
        </button>
      </div>
      {preview}
    </form>
  );
}

/** Titulní strana. Při tisku (`wrap`) pokračuje papír i stuha doleva na zadní stranu. */
function CoverFace({ toName, id = "cover", wrap = false }: { toName: string; id?: string; wrap?: boolean }) {
  const text = toName ? `Pro ${toName}` : "Pro tebe";
  const paper = { x: wrap ? -285 : 0, width: wrap ? 570 : 285, height: 402 };
  return (
    <div className="card-face">
      <svg
        className={`card-art ${wrap ? "wrap" : ""}`}
        viewBox={`${paper.x} 0 ${paper.width} 402`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <WrapDefs id={id} />
        <rect {...paper} fill={`url(#${id}-red)`} />
        <rect {...paper} fill={`url(#${id}-paper)`} />
        {wrap && <rect x="-161" width="37" height="402" fill={`url(#${id}-band)`} />}
        <rect x="124" width="37" height="402" fill={`url(#${id}-band)`} />
        <rect {...paper} y="140" height="37" fill={`url(#${id}-gold)`} />
        <g transform="translate(142.5 158)">
          <g transform="scale(1.35)">
            <BowTail id={id} />
            <BowLoop id={id} />
          </g>
          <g transform="scale(-1.35 1.35)">
            <BowTail id={id} />
            <BowLoop id={id} />
          </g>
          <g transform="scale(1.35)">
            <BowKnot id={id} />
          </g>
        </g>
        <rect x="31" y="257" width="223" height="87" rx="9" fill="#fcf6e8" stroke="#c9a24a" strokeWidth="1.5" />
        <rect x="36" y="262" width="213" height="77" rx="6" fill="none" stroke="#c9a24a" strokeWidth="0.7" />
      </svg>
      <div className="card-tag" style={{ fontSize: text.length > 34 ? "5cqw" : text.length > 16 ? "7cqw" : "10.5cqw" }}>
        {text}
      </div>
    </div>
  );
}

/** Vnitřní strana: balicí papír jako rám u vnějších krajů, u hřbetu rám není. */
function InsideFace({ id, side, children }: { id: string; side: "left" | "right"; children: React.ReactNode }) {
  return (
    <div className="card-face">
      <svg
        className="card-art"
        viewBox={`${side === "left" ? 0 : 285} 0 285 402`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <WrapDefs id={id} />
        <rect width="570" height="402" fill={`url(#${id}-red)`} />
        <rect width="570" height="402" fill={`url(#${id}-paper)`} />
      </svg>
      <div className={`card-inside ${side}`}>{children}</div>
    </div>
  );
}

function CodeFace({ username, password, qr, showLogin, id }: Card & { showLogin: boolean; id: string }) {
  return (
    <InsideFace id={id} side="right">
        <h3>Krásné Vánoce</h3>
        <svg
          className="card-qr"
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          shapeRendering="crispEdges"
          role="img"
          aria-label="QR kód dárku"
        >
          <rect width={qr.size} height={qr.size} fill="#fcf6e8" />
          <path d={qr.path} fill="#000" />
        </svg>
        {showLogin && (
          <div className="card-login">
            <p>Kdyby se aplikace ptala na přihlášení:</p>
            <dl>
              <dt>Jméno</dt>
              <dd>{username}</dd>
              <dt>Heslo</dt>
              <dd>{password}</dd>
            </dl>
          </div>
        )}
    </InsideFace>
  );
}

/** Hvězdy kolem sovy: x, y, velikost. */
const STARS = [
  [46, 48, 1], [104, 30, 0.45], [172, 58, 0.6], [222, 34, 0.95], [28, 112, 0.5], [236, 104, 0.45],
  [38, 206, 0.55], [240, 182, 0.7], [60, 284, 0.9], [118, 318, 0.5], [166, 280, 0.45], [214, 302, 1.05],
  [24, 334, 0.45], [140, 78, 0.35], [84, 250, 0.35], [238, 250, 0.4],
];

/** Levá vnitřní strana: sova na noční obloze. */
function OwlFace({ id }: { id: string }) {
  return (
    <InsideFace id={id} side="left">
        <svg className="card-stars" viewBox="0 0 263 358" aria-hidden="true">
          {STARS.map(([x, y, r]) => (
            <path
              key={`${x}-${y}`}
              transform={`translate(${x} ${y}) scale(${r})`}
              d="M0-10Q1.2-1.2 10 0 1.2 1.2 0 10-1.2 1.2-10 0-1.2-1.2 0-10Z"
              fill="#f7dc92"
            />
          ))}
        </svg>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="card-icon" src="/icon.svg" alt="" />
    </InsideFace>
  );
}

/** List A4: dole zadní a titulní strana, nahoře vnitřek otočený o 180°. Vidět je jen při tisku. */
function PrintSheet(card: Card & { showLogin: boolean }) {
  return createPortal(
    <div className="card-print" aria-hidden="true">
      <style>{"@page { size: A4 portrait; margin: 0; }"}</style>
      <div className="card-half flipped">
        <OwlFace id="print-owl" />
        <CodeFace {...card} id="print-code" />
      </div>
      <div className="card-half">
        <div className="card-face" />
        <CoverFace toName={card.toName} id="print" wrap />
      </div>
    </div>,
    document.body
  );
}
