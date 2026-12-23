"use client";

import React, { useEffect, useRef, useState } from "react";
import { BowKnot, BowLoop, BowTail, WrapDefs } from "./GiftArt";
import "./gift.css";
import { t } from "@/lib/i18n.mjs";

/**
 * Po klepnutí se dárek rozbalí sám až k obálce: 1 rozvázaná stuha, 2 otevřené víko a obálka.
 * Obálka čeká na druhé klepnutí, to otevře 3 dopis. Čísla říkají, jak dlouho krok trvá. Délky pohybů jsou v gift.css.
 */
const STEP_MS = [0, 3000, 4700];
const STEP_MS_REDUCED = [0, 900, 1200];

const CONFETTI_COLORS = ["#f7dc92", "#e8485c", "#7cc7f2", "#fff6e0", "#8bd3a0"];
// Rozložení je pevné, náhoda by se lišila mezi serverem a prohlížečem.
const CONFETTI = Array.from({ length: 34 }, (_, i) => {
  const side = i % 2 ? 1 : -1;
  const spread = ((i * 37) % 100) / 100;
  return {
    "--x": `${side * (12 + spread * 150)}px`,
    "--y": `${-130 - ((i * 53) % 100) * 1.7}px`,
    "--r": `${side * (200 + ((i * 71) % 100) * 5)}deg`,
    "--d": `${((i * 29) % 100) * 2.2}ms`,
    "--c": CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  } as React.CSSProperties;
});

const BULBS = Array.from({ length: 15 }, (_, i) => {
  const t = (i + 0.5) / 15;
  return { x: t * 900, y: 14 + Math.abs(Math.sin(t * Math.PI * 3)) * 34 };
});
const BULB_COLORS = ["#ffd98a", "#ff8f8f", "#9fdcff"];

/** Dárek, který se po klepnutí pomalu rozbalí až k obálce. Dopis otevře klepnutí na ni. */
export function GiftScene({
  toName,
  fromName,
  letter,
  ready = true,
  problem,
  finishLabel = t("Otevřít Knihotéku", "Open Knihotéka"),
  onOpened,
  onFinish,
}: {
  toName: string | null;
  fromName: string | null;
  letter: string;
  /** Dopis je načtený. Dokud není, obálka počká. */
  ready?: boolean;
  /** Místo nápovědy: chyba nebo otázka, na kterou je potřeba odpovědět. */
  problem?: React.ReactNode;
  finishLabel?: string;
  onOpened?: () => void;
  onFinish: () => void;
}) {
  const [step, setStep] = useState(0);
  const [stepDone, setStepDone] = useState(false);
  const [envelopeTapped, setEnvelopeTapped] = useState(false);
  const letterRef = useRef<HTMLDivElement>(null);
  const opened = step === 3;
  const blocked = Boolean(problem);

  useEffect(() => {
    if (step !== 1 && step !== 2) return;
    setStepDone(false);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setTimeout(() => setStepDone(true), (reduced ? STEP_MS_REDUCED : STEP_MS)[step]);
    return () => clearTimeout(timer);
  }, [step]);

  const envelopeOut = step === 2 && stepDone;
  // Klepnutí na obálku, které předběhlo načtení dopisu, se dokončí samo.
  const waiting = envelopeTapped && !ready;
  useEffect(() => {
    if (!stepDone || blocked || (step === 2 && !(envelopeTapped && ready))) return;
    setStepDone(false);
    setStep(step + 1);
  }, [step, stepDone, envelopeTapped, ready, blocked]);

  const onOpenedRef = useRef(onOpened);
  onOpenedRef.current = onOpened;
  useEffect(() => {
    if (!opened) return;
    onOpenedRef.current?.();
    letterRef.current?.focus({ preventScroll: true });
  }, [opened]);

  const hint = waiting
    ? t("Ještě chvilku, dopis je na cestě…", "Just a moment, the letter is on its way…")
    : step === 0
      ? t("Klepni na dárek", "Tap the gift")
      : envelopeOut
        ? t("Klepni na obálku", "Tap the envelope")
        : null;

  return (
    <div className="gift-scene" data-step={step}>
      <div className="gift-sky" aria-hidden="true">
        <div className="gift-snow far" />
        <Lights />
        <Ground />
      </div>

      <p className="sr-only" aria-live="polite">
        {opened
          ? t("Obálka je otevřená, tady je dopis.", "The envelope is open, here’s the letter.")
          : hint ?? t("Dárek se rozbaluje.", "The gift is unwrapping.")}
      </p>

      <div className="gift-stage" inert={opened}>
        <h1 className={`gift-title ${(toName?.length ?? 0) > 22 ? "long" : ""}`}>
          {toName ? t(`Pro ${toName}`, `For ${toName}`) : t("Dárek pro tebe", "A gift for you")}
        </h1>
        <button
          type="button"
          className="gift-box-btn"
          aria-label={
            step === 0
              ? t("Zabalený dárek. Rozbalit", "Wrapped gift. Unwrap")
              : envelopeOut
              ? t("Obálka s dopisem. Otevřít", "Envelope with a letter. Open")
              : t("Dárek se rozbaluje", "The gift is unwrapping")
          }
          aria-disabled={step > 0 && !envelopeOut}
          onClick={() => {
            if (blocked) return;
            if (step === 0) setStep(1);
            else if (envelopeOut) setEnvelopeTapped(true);
          }}
        >
          <span className="gift-box" aria-hidden="true">
            <span className="gift-layer gift-glow" />
            <span className="gift-layer gift-rays" />
            <GiftBox />
            {step >= 2 && (
              <span className="gift-confetti">
                {CONFETTI.map((style, i) => (
                  <i key={i} style={style} />
                ))}
              </span>
            )}
          </span>
          {!problem && (
            <span className={`gift-hint ${hint ? "" : "hidden"}`} key={hint} aria-hidden="true">
              {hint ?? t("Klepni na dárek", "Tap the gift")}
            </span>
          )}
        </button>
        {problem && <div className="gift-problem">{problem}</div>}
      </div>

      {opened && (
        <div className="gift-letter-wrap">
          <div
            ref={letterRef}
            className="gift-paper"
            role="region"
            aria-label={t("Dopis", "Letter")}
            tabIndex={0}
          >
            <LetterText letter={letter} fromName={fromName} />
          </div>
          <button type="button" className="gift-cta" onClick={onFinish}>
            {finishLabel}
          </button>
        </div>
      )}
      <div className="gift-snow near" aria-hidden="true" />
    </div>
  );
}

export function LetterText({ letter, fromName }: { letter: string; fromName: string | null }) {
  return (
    <>
      <p className="letter-text">{letter}</p>
      {fromName && <p className="letter-from">{fromName}</p>}
    </>
  );
}

function Lights() {
  return (
    <div className="gift-lights">
      <svg viewBox="0 0 900 80">
        <path
          d={`M0 14 ${Array.from({ length: 91 }, (_, i) => `L${i * 10} ${14 + Math.abs(Math.sin((i / 90) * Math.PI * 3)) * 34}`).join("")}`}
          fill="none"
          stroke="#2c3a68"
          strokeWidth="2"
        />
        {BULBS.map((b, i) => (
          <ellipse key={i} cx={b.x} cy={b.y + 8} rx="4.5" ry="7" fill={BULB_COLORS[i % 3]} />
        ))}
      </svg>
      {[0, 1].map((odd) => (
        <svg key={odd} viewBox="0 0 900 80" className={`gift-lights-glow ${odd ? "odd" : ""}`}>
          <defs>
            {BULB_COLORS.map((c, i) => (
              <radialGradient key={c} id={`bulb-${odd}-${i}`}>
                <stop offset="0" stopColor={c} stopOpacity="0.75" />
                <stop offset="1" stopColor={c} stopOpacity="0" />
              </radialGradient>
            ))}
          </defs>
          {BULBS.map(
            (b, i) =>
              i % 2 === odd && (
                <circle key={i} cx={b.x} cy={b.y + 8} r="26" fill={`url(#bulb-${odd}-${i % 3})`} />
              )
          )}
        </svg>
      ))}
    </div>
  );
}

const TREES = [
  [34, 98, 1.25], [112, 104, 0.85], [184, 96, 0.55], [258, 100, 1.05], [312, 100, 0.6],
  [506, 122, 0.7], [556, 126, 1.15], [628, 120, 0.6], [690, 122, 0.95], [768, 122, 1.35],
];

function Ground() {
  return (
    <svg className="gift-ground" viewBox="0 0 800 300" preserveAspectRatio="xMidYMin slice">
      <defs>
        <linearGradient id="snow-back" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7f93cf" />
          <stop offset="0.5" stopColor="#3b4a86" />
        </linearGradient>
        <linearGradient id="snow-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dfe8ff" />
          <stop offset="0.45" stopColor="#8fa2da" />
          <stop offset="1" stopColor="#4a5a99" />
        </linearGradient>
      </defs>
      <path d="M0 110Q200 60 420 104T800 88V300H0Z" fill="url(#snow-back)" fillOpacity="0.55" />
      {TREES.map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
          <path d="M0-92 22-52H12L32-20H18L40 12H-40L-18-20H-32L-12-52H-22Z" fill="#111b48" />
          <path d="M0-92 10-74Q5-69 0-74T-10-74Z" fill="#c9d6fb" fillOpacity="0.55" />
        </g>
      ))}
      <path d="M0 132Q230 78 430 112T800 118V300H0Z" fill="url(#snow-front)" />
    </svg>
  );
}

/** Vrstvy dárku, každá zvlášť, aby se při pohybu nepřekreslovaly. */
function GiftBox() {
  return (
    <>
      <svg className="gift-layer" viewBox="0 0 320 360">
        <defs>
          <radialGradient id="gift-shadow">
            <stop offset="0" stopColor="#101a45" stopOpacity="0.6" />
            <stop offset="1" stopColor="#101a45" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="gift-inside" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5d0f20" />
            <stop offset="1" stopColor="#ffdf94" />
          </linearGradient>
        </defs>
        <ellipse cx="160" cy="330" rx="158" ry="24" fill="url(#gift-shadow)" />
        <path d="M46 172 64 140H256L274 172Z" fill="url(#gift-inside)" />
      </svg>

      <span className="gift-layer gift-envelope">
        <svg className="gift-layer" viewBox="0 0 320 360">
          <defs>
            <linearGradient id="gift-env" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#fffaf0" />
              <stop offset="1" stopColor="#efdfbf" />
            </linearGradient>
          </defs>
          <rect x="74" y="176" width="172" height="116" rx="7" fill="#e3cfa8" />
          <path d="M74 183 160 246 246 183V285a7 7 0 0 1-7 7H81a7 7 0 0 1-7-7Z" fill="url(#gift-env)" />
          <path d="M77 289 146 236M243 289 174 236" stroke="#cdb58a" strokeWidth="1.4" fill="none" />
        </svg>
        <svg className="gift-layer gift-flap" viewBox="0 0 320 360">
          <path d="M76 178Q160 172 244 178L166 246Q160 251 154 246Z" fill="#fff6e3" stroke="#d9c49b" strokeWidth="1.2" />
          <circle cx="160" cy="236" r="14" fill="#b3243a" />
          <path d="M160 232c-3-2-6-2-8-1v9c2-1 5-1 8 1 3-2 6-2 8-1v-9c-2-1-5-1-8 1zM160 232v9" fill="none" stroke="#ffd9a0" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      </span>

      <svg className="gift-layer" viewBox="0 0 320 360">
        <WrapDefs id="scene" />
        <rect x="46" y="166" width="228" height="164" rx="7" fill="url(#scene-red)" />
        <rect x="46" y="166" width="228" height="164" rx="7" fill="url(#scene-paper)" />
        <rect x="46" y="166" width="228" height="16" fill="#4d0b1b" fillOpacity="0.35" />
      </svg>
      <svg className="gift-layer gift-band" viewBox="0 0 320 360">
        <rect x="142" y="168" width="36" height="162" fill="url(#scene-band)" />
      </svg>

      <span className="gift-layer gift-lid">
        <svg className="gift-layer" viewBox="0 0 320 360">
          <rect x="34" y="122" width="252" height="50" rx="7" fill="url(#scene-red)" />
          <rect x="34" y="122" width="252" height="50" rx="7" fill="url(#scene-paper)" />
          <rect x="34" y="122" width="252" height="9" rx="4.5" fill="#fff" fillOpacity="0.16" />
        </svg>
        <svg className="gift-layer gift-lid-band" viewBox="0 0 320 360">
          <rect x="142" y="122" width="36" height="50" fill="url(#scene-band)" />
        </svg>
      </span>

      <svg className="gift-layer gift-bow left" viewBox="0 0 320 360">
        <g transform="translate(160 116) scale(1.12)">
          <BowTail id="scene" />
          <BowLoop id="scene" />
        </g>
      </svg>
      <svg className="gift-layer gift-bow right" viewBox="0 0 320 360">
        <g transform="translate(160 116) scale(-1.12 1.12)">
          <BowTail id="scene" />
          <BowLoop id="scene" />
        </g>
      </svg>
      <svg className="gift-layer gift-bow knot" viewBox="0 0 320 360">
        <g transform="translate(160 116) scale(1.12)">
          <BowKnot id="scene" />
        </g>
      </svg>
    </>
  );
}
