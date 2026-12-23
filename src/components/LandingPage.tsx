"use client";

import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Calendar,
  Download,
  ExternalLink,
  Github,
  Lock,
  LogIn,
  Monitor,
  ScanBarcode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
} from "lucide-react";
import { APP_VERSION } from "@/lib/changelog";
import { t } from "@/lib/i18n.mjs";
import { AuthView } from "@/components/AuthView";
import { LanguageButton } from "@/components/LanguageButton";

type DeviceMode = "desktop" | "iphone";

interface DemoSlide {
  id: string;
  label: string;
  src: string;
  caption: string;
}

const desktopSlides = (): DemoSlide[] => [
  {
    id: "knihovna",
    label: t("Knihovna", "Library"),
    src: "/demo/desktop-knihovna.webp",
    caption: t(
      "Přehledná mřížka i seznam knih s rychlým vyhledáváním, štítky a filtry stavu čtení.",
      "Your books as a grid or a list, with quick search, tags and reading status filters."
    ),
  },
  {
    id: "detail",
    label: t("Detail knihy", "Book details"),
    src: "/demo/desktop-detail.webp",
    caption: t(
      "Kompletní metadata, ostré obálky, historie všech přečtení, poznámky a knihy ze série.",
      "Full details, sharp covers, every time you read it, notes and other books in the series."
    ),
  },
  {
    id: "chci-cist",
    label: t("Chci číst", "Want to read"),
    src: "/demo/desktop-chci-cist.webp",
    caption: t(
      "Seznam knih v pořadníku připravený k okamžitému zahájení čtení jedním kliknutím.",
      "The books you have lined up, ready to start with one click."
    ),
  },
  {
    id: "kalendar",
    label: t("Kalendář", "Calendar"),
    src: "/demo/desktop-kalendar.webp",
    caption: t(
      "Měsíční kalendář dočtených knih, časová osa a rozšířené statistiky Rok v knihách.",
      "A monthly calendar of finished books, a timeline and detailed Year in books stats."
    ),
  },
];

const iphoneSlides = (): DemoSlide[] => [
  {
    id: "knihovna",
    label: t("Knihovna", "Library"),
    src: "/demo/iphone-knihovna.webp",
    caption: t(
      "PWA rozhraní pro iPhone se spodní navigací pro pohodlné ovládání jednou rukou.",
      "Made for iPhone as a PWA, with navigation at the bottom for one-handed use."
    ),
  },
  {
    id: "detail",
    label: t("Detail knihy", "Book details"),
    src: "/demo/iphone-detail.webp",
    caption: t(
      "Detail knihy, průběh čtení, hodnocení i vlastní obálka nahraná z telefonu.",
      "Book details, reading progress, rating and your own cover uploaded from your phone."
    ),
  },
  {
    id: "pridat",
    label: t("Přidat knihu", "Add book"),
    src: "/demo/iphone-pridat.webp",
    caption: t(
      "Vyhledávání v českých katalozích i skenování čárového kódu ISBN zadní kamerou.",
      "Search Czech catalogues or scan the ISBN barcode with your camera."
    ),
  },
  {
    id: "chci-cist",
    label: t("Chci číst", "Want to read"),
    src: "/demo/iphone-chci-cist.webp",
    caption: t(
      "Tvůj seznam Chci číst vždy po ruce v knihkupectví nebo v knihovně.",
      "Your Want to read list, always at hand in a bookshop or library."
    ),
  },
  {
    id: "kalendar",
    label: t("Kalendář", "Calendar"),
    src: "/demo/iphone-kalendar.webp",
    caption: t(
      "Přehled přečtených knih a stran po měsících i celém roce na jedné obrazovce.",
      "Books and pages read by month and by year, all on one screen."
    ),
  },
];

const features = () => [
  {
    icon: ScanBarcode,
    title: t("Skenování ISBN kamerou", "ISBN scanning"),
    desc: t(
      "Namiř telefon na čárový kód na zadní straně knihy (EAN-13) a Knihotéka sama doplní název, autora, anotaci i počet stran.",
      "Point your phone at the barcode on the back of a book (EAN-13) and Knihotéka fills in the title, author, description and page count."
    ),
  },
  {
    icon: BookOpen,
    title: t("České katalogy a ostré obálky", "Czech catalogues and sharp covers"),
    desc: t(
      "Kombinuje Knihovny.cz, Apple Books (Retina 600×900 obálky), Google Books a Open Library. Vlastní obálku lze i vyfotit.",
      "Combines Knihovny.cz, Apple Books (600×900 Retina covers), Google Books and Open Library. You can also take a photo of your own cover."
    ),
  },
  {
    icon: Sparkles,
    title: t("Čtenářský deník a re-ready", "Reading diary and rereads"),
    desc: t(
      "Sleduj stav čtení, aktuální stránku, hodnocení 1–10, formát (papír, e-kniha, audiokniha), místo čtení i opakovaná čtení.",
      "Track reading status, current page, a 1–10 rating, format (print, e-book, audiobook), where you read and every reread."
    ),
  },
  {
    icon: Calendar,
    title: t("Kalendář a „Rok v knihách“", "Calendar and “Year in books”"),
    desc: t(
      "Měsíční kalendář, časová osa, sloupcový graf po měsících, top autoři, top žánry, nejdelší kniha a rychlost stran za den.",
      "A monthly calendar, a timeline, a chart by month, top authors, top genres, your longest book and pages per day."
    ),
  },
  {
    icon: Download,
    title: t("Import z Kindle & export dat", "Kindle import & data export"),
    desc: t(
      "Jednorázový import z Goodreads CSV, Amazon Kindle i My Clippings.txt. Kdykoliv si stáhneš zálohu v JSON nebo Excel CSV.",
      "Import from Goodreads CSV, Amazon Kindle or My Clippings.txt. Download a backup as JSON or a CSV for Excel at any time."
    ),
  },
  {
    icon: Tag,
    title: t("Vlastní štítky a offline PWA", "Your own tags and an offline PWA"),
    desc: t(
      "Roztřiď knihovnu vlastními štítky (půjčeno, oblíbené, série). Nainstaluj na plochu iPhonu s bezpečnou offline cache.",
      "Sort your library with your own tags (borrowed, favourites, series). Install it on your iPhone home screen and open it offline too."
    ),
  },
];

const GITHUB_URL = "https://github.com/Tomas-Polanek/knihoteka";

export function LandingPage() {
  const [showLogin, setShowLogin] = useState(false);
  const [device, setDevice] = useState<DeviceMode>("desktop");
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("login") === "1") {
        setShowLogin(true);
      }
      if (window.innerWidth < 768) {
        setDevice("iphone");
      }
    }
  }, []);

  useEffect(() => {
    if (!showLogin) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowLogin(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showLogin]);

  const slides = device === "desktop" ? desktopSlides() : iphoneSlides();
  const activeSlide = slides[slideIdx] ?? slides[0];

  function handleDeviceChange(next: DeviceMode) {
    setDevice(next);
    setSlideIdx(0);
  }

  return (
    <div className="landing-page">

      <header className="landing-header">
        <div className="landing-header-inner">
          <div className="landing-brand">
            <span className="app-icon landing-brand-icon">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="Knihotéka" />
            </span>
            <span className="landing-brand-name">Knihotéka</span>
            <span className="landing-version-pill">v{APP_VERSION}</span>
          </div>

          <div className="landing-header-actions">
            <LanguageButton className="landing-ghost-btn landing-lang-btn" short />
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-ghost-btn"
            >
              <Github size={16} />
              <span className="landing-hide-sm">GitHub</span>
            </a>
            <button
              type="button"
              className="btn-primary landing-login-btn"
              onClick={() => setShowLogin(true)}
            >
              <LogIn size={16} />
              <span>{t("Přihlásit se", "Sign in")}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="landing-badge">
            <ShieldCheck size={14} />
            <span>
              {t(
                "Soukromý čtenářský deník, open source (MIT)",
                "Private reading diary, open source (MIT)"
              )}
            </span>
          </div>

          <h1 className="landing-title">
            {t(
              "Tvůj osobní čtenářský deník a seznam Chci číst",
              "Your personal reading diary and Want to read list"
            )}
          </h1>

          <p className="landing-subtitle">
            {t(
              "Rychlá česká PWA aplikace pro evidenci přečtených knih, skenování ISBN kamerou, roční statistiky i import z Kindle, bez reklam, bez sledování a s ostrými obálkami.",
              "A fast Czech-made PWA for keeping track of the books you read, with ISBN scanning, yearly stats and Kindle import. No ads, no tracking, sharp covers."
            )}
          </p>

          <div className="landing-cta-row">
            <button
              type="button"
              className="btn-primary landing-cta-primary"
              onClick={() => setShowLogin(true)}
            >
              <LogIn size={18} />
              <span>{t("Přihlásit se do účtu", "Sign in to your account")}</span>
            </button>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-cta-secondary"
            >
              <Github size={18} />
              <span>{t("Zdrojový kód na GitHubu", "Source code on GitHub")}</span>
              <ExternalLink size={14} />
            </a>
          </div>

          <div className="landing-pills">
            <span>{t("PWA pro iPhone i PC", "PWA for iPhone and PC")}</span>
            <span>Knihovny.cz + Apple Books</span>
            <span>Export JSON / CSV</span>
          </div>
        </section>

        <section className="landing-showcase" aria-label={t("Ukázka rozhraní", "App preview")}>
          <div className="landing-showcase-bar">
            <div className="landing-segmented" role="tablist" aria-label={t("Zařízení", "Device")}>
              <button
                type="button"
                role="tab"
                aria-selected={device === "desktop"}
                className={device === "desktop" ? "active" : ""}
                onClick={() => handleDeviceChange("desktop")}
              >
                <Monitor size={15} />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={device === "iphone"}
                className={device === "iphone" ? "active" : ""}
                onClick={() => handleDeviceChange("iphone")}
              >
                <Smartphone size={15} />
                <span>iPhone</span>
              </button>
            </div>

            <div className="landing-slide-tabs" role="tablist" aria-label={t("Obrazovky", "Screens")}>
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={slideIdx === idx}
                  className={`landing-slide-tab ${slideIdx === idx ? "active" : ""}`}
                  onClick={() => setSlideIdx(idx)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className={`landing-device-stage ${device === "iphone" ? "is-iphone" : "is-desktop"}`}>
            <div className={device === "iphone" ? "landing-phone-frame" : "landing-desktop-frame"}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={`${device}-${activeSlide.id}`}
                src={activeSlide.src}
                alt={`Knihotéka — ${activeSlide.label} (${device})`}
                className="landing-demo-img"
              />
            </div>
            <p className="landing-slide-caption">{activeSlide.caption}</p>
          </div>
        </section>

        <section className="landing-section">
          <div className="landing-section-head">
            <h2>{t("Co všechno Knihotéka umí", "What Knihotéka can do")}</h2>
            <p>
              {t(
                "Navržená pro každodenní používání na telefonu i počítači.",
                "Designed for everyday use on your phone and computer."
              )}
            </p>
          </div>

          <div className="landing-bento">
            {features().map((f) => {
              const Icon = f.icon;
              return (
                <article key={f.title} className="landing-feature-card">
                  <div className="landing-feature-icon">
                    <Icon size={20} />
                  </div>
                  <h3>{f.title}</h3>
                  <p>{f.desc}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="landing-section">
          <div className="landing-private-card">
            <div className="landing-private-icon">
              <Lock size={22} />
            </div>
            <div className="landing-private-body">
              <h2>
                {t(
                  "Soukromý provoz bez veřejné registrace",
                  "Private, with no public sign-up"
                )}
              </h2>
              <p>
                {t(
                  <>
                    Tato instance slouží pro soukromé použití —{" "}
                    <strong>veřejná registrace je vypnutá</strong> a nové účty zakládá výhradně
                    administrátor. Celý projekt je ale open-source pod <strong>MIT licencí</strong>,
                    takže si vlastní Knihotéku zdarma nasadíš během pár minut na Vercel a Supabase.
                  </>,
                  <>
                    This instance is for private use — <strong>public sign-up is turned off</strong>{" "}
                    and only the administrator creates new accounts. The whole project is open source
                    under the <strong>MIT licence</strong> though, so you can host your own Knihotéka
                    for free on Vercel and Supabase in a few minutes.
                  </>
                )}
              </p>
              <div className="landing-private-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setShowLogin(true)}
                >
                  <LogIn size={16} />
                  <span>{t("Mám účet — přihlásit se", "I have an account — sign in")}</span>
                </button>
                <a
                  href={`${GITHUB_URL}#rychl%C3%A9-spu%C5%A1t%C4%9Bn%C3%AD-lok%C3%A1ln%C4%9B`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="landing-cta-secondary"
                >
                  <Github size={16} />
                  <span>{t("Návod k vlastnímu nasazení", "How to host your own")}</span>
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>Knihotéka v{APP_VERSION} • MIT License</span>
        <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          github.com/Tomas-Polanek/knihoteka
        </a>
      </footer>

      {showLogin && <AuthView onClose={() => setShowLogin(false)} />}
    </div>
  );
}
