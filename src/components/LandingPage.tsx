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
import { AuthView } from "@/components/AuthView";

type DeviceMode = "desktop" | "iphone";

interface DemoSlide {
  id: string;
  label: string;
  src: string;
  caption: string;
}

const DESKTOP_SLIDES: DemoSlide[] = [
  {
    id: "knihovna",
    label: "Knihovna",
    src: "/demo/desktop-knihovna.webp",
    caption: "Přehledná mřížka i seznam knih s rychlým vyhledáváním, štítky a filtry stavu čtení.",
  },
  {
    id: "detail",
    label: "Detail knihy",
    src: "/demo/desktop-detail.webp",
    caption: "Kompletní metadata, ostré obálky, historie všech přečtení, poznámky a knihy ze série.",
  },
  {
    id: "chci-cist",
    label: "Chci číst",
    src: "/demo/desktop-chci-cist.webp",
    caption: "Seznam knih v pořadníku připravený k okamžitému zahájení čtení jedním kliknutím.",
  },
  {
    id: "kalendar",
    label: "Kalendář",
    src: "/demo/desktop-kalendar.webp",
    caption: "Měsíční kalendář dočtených knih, časová osa a rozšířené statistiky Rok v knihách.",
  },
];

const IPHONE_SLIDES: DemoSlide[] = [
  {
    id: "knihovna",
    label: "Knihovna",
    src: "/demo/iphone-knihovna.webp",
    caption: "PWA rozhraní pro iPhone se spodní navigací pro pohodlné ovládání jednou rukou.",
  },
  {
    id: "detail",
    label: "Detail knihy",
    src: "/demo/iphone-detail.webp",
    caption: "Detail knihy, průběh čtení, hodnocení i vlastní obálka nahraná z telefonu.",
  },
  {
    id: "pridat",
    label: "Přidat knihu",
    src: "/demo/iphone-pridat.webp",
    caption: "Vyhledávání v českých katalozích i skenování čárového kódu ISBN zadní kamerou.",
  },
  {
    id: "chci-cist",
    label: "Chci číst",
    src: "/demo/iphone-chci-cist.webp",
    caption: "Tvůj seznam Chci číst vždy po ruce v knihkupectví nebo v knihovně.",
  },
  {
    id: "kalendar",
    label: "Kalendář",
    src: "/demo/iphone-kalendar.webp",
    caption: "Přehled přečtených knih a stran po měsících i celém roce na jedné obrazovce.",
  },
];

const FEATURES = [
  {
    icon: ScanBarcode,
    title: "Skenování ISBN kamerou",
    desc: "Namiř telefon na čárový kód na zadní straně knihy (EAN-13) a Knihotéka sama doplní název, autora, anotaci i počet stran.",
  },
  {
    icon: BookOpen,
    title: "České katalogy a ostré obálky",
    desc: "Kombinuje Knihovny.cz, Apple Books (Retina 600×900 obálky), Google Books a Open Library. Vlastní obálku lze i vyfotit.",
  },
  {
    icon: Sparkles,
    title: "Čtenářský deník a re-ready",
    desc: "Sleduj stav čtení, aktuální stránku, hodnocení 1–10, formát (papír, e-kniha, audiokniha), místo čtení i opakovaná čtení.",
  },
  {
    icon: Calendar,
    title: "Kalendář a „Rok v knihách“",
    desc: "Měsíční kalendář, časová osa, sloupcový graf po měsících, top autoři, top žánry, nejdelší kniha a rychlost stran za den.",
  },
  {
    icon: Download,
    title: "Import z Kindle & export dat",
    desc: "Jednorázový import z Goodreads CSV, Amazon Kindle i My Clippings.txt. Kdykoliv si stáhneš zálohu v JSON nebo Excel CSV.",
  },
  {
    icon: Tag,
    title: "Vlastní štítky a offline PWA",
    desc: "Roztřiď knihovnu vlastními štítky (půjčeno, oblíbené, série). Nainstaluj na plochu iPhonu s bezpečnou offline cache.",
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

  const slides = device === "desktop" ? DESKTOP_SLIDES : IPHONE_SLIDES;
  const activeSlide = slides[slideIdx] ?? slides[0];

  function handleDeviceChange(next: DeviceMode) {
    setDevice(next);
    setSlideIdx(0);
  }

  return (
    <div className="landing-page">
      <div className="cinema-ambient-bg" aria-hidden="true" />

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
              <span>Přihlásit se</span>
            </button>
          </div>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="landing-badge">
            <ShieldCheck size={14} />
            <span>Soukromý čtenářský deník • Open-source (MIT)</span>
          </div>

          <h1 className="landing-title">
            Tvůj osobní čtenářský deník <span className="landing-title-accent">a seznam Chci číst</span>
          </h1>

          <p className="landing-subtitle">
            Rychlá česká PWA aplikace pro evidenci přečtených knih, skenování ISBN kamerou,
            roční statistiky i import z Kindle — bez reklam, bez sledování a s ostrými obálkami.
          </p>

          <div className="landing-cta-row">
            <button
              type="button"
              className="btn-primary landing-cta-primary"
              onClick={() => setShowLogin(true)}
            >
              <LogIn size={18} />
              <span>Přihlásit se do účtu</span>
            </button>
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="landing-cta-secondary"
            >
              <Github size={18} />
              <span>Zdrojový kód na GitHubu</span>
              <ExternalLink size={14} />
            </a>
          </div>

          <div className="landing-pills">
            <span>PWA pro iPhone i PC</span>
            <span>Knihovny.cz + Apple Books</span>
            <span>Export JSON / CSV</span>
          </div>
        </section>

        <section className="landing-showcase" aria-label="Ukázka rozhraní">
          <div className="landing-showcase-bar">
            <div className="landing-segmented" role="tablist" aria-label="Zařízení">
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

            <div className="landing-slide-tabs" role="tablist" aria-label="Obrazovky">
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
            <h2>Co všechno Knihotéka umí</h2>
            <p>Navržená pro každodenní používání na telefonu i počítači v Liquid Glass designu.</p>
          </div>

          <div className="landing-bento">
            {FEATURES.map((f) => {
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
              <h2>Soukromý provoz bez veřejné registrace</h2>
              <p>
                Tato instance slouží pro soukromé použití — <strong>veřejná registrace je vypnutá</strong>{" "}
                a nové účty zakládá výhradně administrátor. Celý projekt je ale open-source pod{" "}
                <strong>MIT licencí</strong>, takže si vlastní Knihotéku zdarma nasadíš během pár
                minut na Vercel a Supabase.
              </p>
              <div className="landing-private-actions">
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setShowLogin(true)}
                >
                  <LogIn size={16} />
                  <span>Mám účet — přihlásit se</span>
                </button>
                <a
                  href={`${GITHUB_URL}#rychl%C3%A9-spu%C5%A1t%C4%9Bn%C3%AD-lok%C3%A1ln%C4%9B`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="landing-cta-secondary"
                >
                  <Github size={16} />
                  <span>Návod k vlastnímu nasazení</span>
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
