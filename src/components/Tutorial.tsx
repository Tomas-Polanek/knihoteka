"use client";

import React, { useEffect, useRef, useState } from "react";
import { Barcode, Bookmark, Check, Plus, Search, Share, SquarePlus, Target } from "lucide-react";
import { Dialog } from "./Modal";
import { t } from "@/lib/i18n.mjs";

function MiniCover({ title, hue }: { title: string; hue: number }) {
  return (
    <span
      className="tour-cover"
      style={{ background: `linear-gradient(150deg, hsl(${hue} 58% 52%), hsl(${hue + 18} 62% 30%))` }}
    >
      {title}
    </span>
  );
}

const AddArt = () => (
  <>
    <span className="ios-card tour-field">
      <Search size={17} className="secondary-text" />
      <span>saturnin</span>
      <span className="quick-step-btn">
        <Barcode size={15} />
        {t("Skenovat", "Scan")}
      </span>
    </span>
    <span className="ios-card tour-row">
      <MiniCover title="Saturnin" hue={150} />
      <span className="media-info">
        <span className="media-title">Saturnin</span>
        <span className="media-sub">Zdeněk Jirotka</span>
      </span>
      <span className="tour-round">
        <Plus size={18} />
      </span>
    </span>
  </>
);

const ReadingArt = () => (
  <span className="ios-card tour-stack">
    <span className="tour-line">
      <MiniCover title="Babička" hue={12} />
      <span className="media-info">
        <span className="media-title">Babička</span>
        <span className="media-sub">Božena Němcová</span>
        <span className="reading-now-status">
          {t(
            "Strana 120 z 250 · 48 %",
            "Page 120 of 250 · 48%"
          )}
        </span>
      </span>
    </span>
    <span className="reading-progress-track">
      <span className="reading-progress-fill" style={{ display: "block", width: "48%" }} />
    </span>
    <span className="tour-line">
      <span className="quick-step-btn">{t("+10 str.", "+10 p.")}</span>
      <span className="quick-step-btn">{t("+25 str.", "+25 p.")}</span>
      <span className="flex-spacer" />
      <span className="pill-action-btn success">
        <Check size={14} />
        {t("Dočíst", "Finish")}
      </span>
    </span>
  </span>
);

const WantArt = () => (
  <span className="tour-line tour-shelf">
    {(
      [
        ["Hobit", 95],
        ["R.U.R.", 210],
        ["Duna", 28],
      ] as const
    ).map(([title, hue]) => (
      <span key={title} className="tour-poster">
        <MiniCover title={title} hue={hue} />
        <span className="tour-badge">
          <Bookmark size={13} fill="currentColor" />
        </span>
      </span>
    ))}
  </span>
);

const CALENDAR_HUES: Record<number, number> = { 3: 210, 9: 12, 12: 150, 17: 280 };

const CalendarArt = () => (
  <span className="ios-card tour-stack">
    <span className="tour-calendar">
      {Array.from({ length: 21 }, (_, i) => (
        <span
          key={i}
          className={i in CALENDAR_HUES ? "has-book" : ""}
          style={
            i in CALENDAR_HUES
              ? { background: `linear-gradient(150deg, hsl(${CALENDAR_HUES[i]} 58% 52%), hsl(${CALENDAR_HUES[i]} 62% 32%))` }
              : undefined
          }
        >
          {i + 1}
        </span>
      ))}
    </span>
    <span className="tour-line tour-goal">
      <Target size={17} className="accent-text" />
      <span>{t("12 z 20 knih", "12 of 20 books")}</span>
    </span>
    <span className="reading-progress-track">
      <span className="reading-progress-fill" style={{ display: "block", width: "60%" }} />
    </span>
  </span>
);

const QuotesArt = () => (
  <span className="ios-card tour-stack">
    <span className="quote-text">
      {t(
        "Kniha je přítel, který počká, až na něj budeš mít čas.",
        "A book is a friend who waits until you have time."
      )}
    </span>
    <span className="tour-line secondary-text" style={{ fontSize: 13 }}>
      <span>{t("str. 42", "p. 42")}</span>
      <span className="flex-spacer" />
      <span className="quick-step-btn">{t("z Kindle", "from Kindle")}</span>
    </span>
  </span>
);

const HomeArt = () => (
  <span className="tour-home">
    {Array.from({ length: 4 }, (_, i) =>
      i === 1 ? (
        <span key={i} className="tour-home-app">
          <span className="app-icon">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" />
          </span>
          Knihotéka
        </span>
      ) : (
        <span key={i} className="tour-home-blank" />
      )
    )}
  </span>
);

const slides = (): { title: string; text: React.ReactNode; art: () => React.ReactNode }[] => [
  {
    title: t("Přidej první knihu", "Add your first book"),
    text: t(
      "V Knihovně klepni na plus. Knihu najdeš podle názvu, autora nebo ISBN, případně naskenuj čárový kód na zadní straně.",
      "Tap the plus in Library. Find a book by title, author or ISBN, or scan the barcode on the back."
    ),
    art: AddArt,
  },
  {
    title: t("Zapisuj, kde jsi", "Keep track of your page"),
    text: t(
      "Rozečtené knihy jsou nahoře v Knihovně. Postup posuneš jedním klepnutím, a až bude konec, dej Dočíst a knihu ohodnoť.",
      "The books you’re reading are at the top of Library. Update your progress with one tap, and when you’re done, hit Finish and rate the book."
    ),
    art: ReadingArt,
  },
  {
    title: t("Odkládej si tipy", "Save books for later"),
    text: t(
      "Co tě zaujme, ulož do záložky Chci číst. Až se do knihy pustíš, přesuneš ji mezi rozečtené.",
      "When something catches your eye, save it to Want to read. Once you start it, move it to the books you’re reading."
    ),
    art: WantArt,
  },
  {
    title: t("Sleduj svůj rok", "Follow your year"),
    text: t(
      "Kalendář ukazuje, kdy byla která kniha dočtená. Můžeš si v něm nastavit i cíl, kolik knih chceš za rok přečíst.",
      "Calendar shows when you finished each book. You can also set a goal for how many books you want to read this year."
    ),
    art: CalendarArt,
  },
  {
    title: t("Schovej si citáty", "Keep your favourite quotes"),
    text: t(
      "Větu, kterou nechceš zapomenout, uložíš v detailu knihy. Výpisky ze čtečky Kindle nahraješ najednou v Nastavení.",
      "Save a line you don’t want to forget in the book’s details. You can import all your Kindle highlights at once in Settings."
    ),
    art: QuotesArt,
  },
];

/** Krátký průvodce aplikací. Spustí se po rozbalení dárku a jde pustit znovu z Nastavení. */
export function Tutorial({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [platform, setPlatform] = useState<"iphone" | "android">("iphone");
  const trackRef = useRef<HTMLDivElement>(null);
  const pages = slides();
  const count = pages.length + 1;
  const last = index === count - 1;

  useEffect(() => {
    if (/android/i.test(navigator.userAgent)) setPlatform("android");
  }, []);

  function goTo(next: number) {
    const track = trackRef.current!;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({ left: next * track.clientWidth, behavior: calm ? "auto" : "smooth" });
  }

  const slide = (i: number, title: string, art: React.ReactNode, body: React.ReactNode) => (
    <section
      key={title}
      className={`tour-slide ${i === count - 1 ? "long" : ""}`}
      aria-label={t(`${i + 1} z ${count}: ${title}`, `${i + 1} of ${count}: ${title}`)}
      inert={i !== index}
    >
      <div className="tour-art" aria-hidden="true">
        {art}
      </div>
      <h3>{title}</h3>
      {body}
    </section>
  );

  return (
    <Dialog className="modal-sheet tour-sheet" onClose={onClose}>
      {({ titleId, requestClose }) => (
        <>
          <div className="modal-navbar">
            <span className="nav-btn-placeholder" />
            <h2 id={titleId} className="nav-title">
              {t("Průvodce", "Tour")}
            </h2>
            <button type="button" className="nav-btn" onClick={requestClose}>
              {last ? t("Zavřít", "Close") : t("Přeskočit", "Skip")}
            </button>
          </div>
          <div
            ref={trackRef}
            className="tour-track"
            onScroll={(e) => {
              const { scrollLeft, clientWidth } = e.currentTarget;
              setIndex(Math.min(count - 1, Math.max(0, Math.round(scrollLeft / clientWidth))));
            }}
          >
            {pages.map(({ title, text, art: Art }, i) => slide(i, title, <Art />, <p>{text}</p>))}
            {slide(
              count - 1,
              t("Přidej si Knihotéku na plochu", "Add Knihotéka to your home screen"),
              <HomeArt />,
              <>
                <div className="segmented-control" role="group" aria-label={t("Telefon", "Phone")}>
                  {(["iphone", "android"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={platform === p}
                      className={`segment-btn ${platform === p ? "active" : ""}`}
                      onClick={() => setPlatform(p)}
                    >
                      {p === "iphone" ? "iPhone" : "Android"}
                    </button>
                  ))}
                </div>
                {platform === "iphone" ? (
                  <>
                    <ol className="tour-steps">
                      <li>
                        {t("Otevři Knihotéku v", "Open Knihotéka in")} <strong>Safari</strong>.
                      </li>
                      <li>
                        {t("Klepni na", "Tap")} <strong>{t("Sdílet", "Share")}</strong> <Share size={16} aria-hidden="true" />
                      </li>
                      <li>
                        {t("Vyber", "Choose")}{" "}
                        <strong>{t("Přidat na plochu", "Add to Home Screen")}</strong>{" "}
                        <SquarePlus size={16} aria-hidden="true" />
                      </li>
                    </ol>
                    <p className="secondary-text">
                      {t(
                        "Aplikace z plochy se jednou zeptá na přihlášení. Jméno a heslo najdeš na kartičce.",
                        "The app on your home screen will ask you to sign in once. Your username and password are on the card."
                      )}
                    </p>
                  </>
                ) : (
                  <ol className="tour-steps">
                    <li>
                      {t("Otevři Knihotéku v", "Open Knihotéka in")}{" "}
                      <strong>{t("Chromu", "Chrome")}</strong>.
                    </li>
                    <li>
                      {t("Klepni vpravo nahoře na", "In the top right, tap the")}{" "}
                      <strong>{t("tři tečky", "three dots")}</strong>.
                    </li>
                    <li>
                      {t("Vyber", "Choose")}{" "}
                      <strong>{t("Přidat na plochu", "Add to Home screen")}</strong>{" "}
                      {t("nebo Instalovat aplikaci.", "or Install app.")}
                    </li>
                  </ol>
                )}
              </>
            )}
          </div>
          <div className="tour-footer">
            <div className="tour-dots">
              {Array.from({ length: count }, (_, i) => (
                <button
                  key={i}
                  type="button"
                  aria-label={t(`Karta ${i + 1} z ${count}`, `Card ${i + 1} of ${count}`)}
                  aria-current={i === index ? "step" : undefined}
                  onClick={() => goTo(i)}
                />
              ))}
            </div>
            <button
              type="button"
              className="btn-primary"
              onClick={() => (last ? requestClose() : goTo(index + 1))}
            >
              {last ? t("Začít", "Start") : t("Další", "Next")}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
