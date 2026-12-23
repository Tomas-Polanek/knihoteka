"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bookmark, BookOpen, Calendar, MessageSquare, Settings, Sparkles, UserCheck } from "lucide-react";
import { getStoredUserId, isSupabaseConfigured, supabase } from "@/lib/supabase";
import { DEFAULT_PLACES, Profile, roleLabel } from "@/lib/account";
import { accentTextOnLight, textOnAccent } from "@/lib/accentText.mjs";
import { getNav, useNavEntry } from "@/lib/nav";
import { ACCENTS, AccentOption, formatDayCzech, ThemeOption } from "@/lib/models";
import { APP_VERSION, IS_BETA, RELEASES } from "@/lib/changelog";
import { LandingPage } from "@/components/LandingPage";
import { SettingsView } from "@/components/SettingsView";
import { LibraryView } from "@/components/LibraryView";
import { TimelineView } from "@/components/TimelineView";
import { Modal } from "@/components/Modal";
import { FeedbackModal } from "@/components/FeedbackView";
import { Tutorial } from "@/components/Tutorial";
import { START_TUTORIAL_KEY } from "@/lib/gift";
import type { FeedbackPage } from "@/lib/feedback";
import type { TabId } from "@/lib/navHistory.mjs";

const SESSION_CACHE_KEYS = [
  "knihoteka_cached_library",
  "knihoteka_cached_readings",
  "knihoteka_cached_timeline",
];

function clearClientCaches() {
  for (const key of SESSION_CACHE_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
  }
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const ctrl = navigator.serviceWorker.controller;
      if (ctrl) {
        ctrl.postMessage({ type: "CLEAR_RUNTIME_CACHE" });
      } else {
        void navigator.serviceWorker.ready
          .then((reg) => {
            reg.active?.postMessage({ type: "CLEAR_RUNTIME_CACHE" });
          })
          .catch(() => {
            // ignore SW errors
          });
      }
    } catch {
      // ignore SW errors
    }
  }
}

export default function HomePage() {
  const [signedIn, setSignedIn] = useState<boolean | null>(
    isSupabaseConfigured ? null : false
  );
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const { tab } = useNavEntry();

  const [theme, setTheme] = useState<ThemeOption>("system");
  const [accent, setAccent] = useState<AccentOption>("owl");
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [feedbackPage, setFeedbackPage] = useState<FeedbackPage | null>(null);

  useEffect(() => {
    const storedTheme = localStorage.getItem("theme") as ThemeOption | null;
    if (storedTheme === "system" || storedTheme === "light" || storedTheme === "dark") {
      setTheme(storedTheme);
    }
    // Modrá se dřív ukládala sama jako výchozí, proto ji pod starým klíčem nebereme jako volbu.
    const oldAccent = localStorage.getItem("accent");
    const storedAccent = (localStorage.getItem("knihoteka_accent") ??
      (oldAccent === "blue" ? null : oldAccent)) as AccentOption | null;
    if (storedAccent && ACCENTS.some((a) => a.id === storedAccent)) {
      setAccent(storedAccent);
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") {
      root.removeAttribute("data-theme");
    } else {
      root.setAttribute("data-theme", theme);
    }
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    const found = ACCENTS.find((a) => a.id === accent) ?? ACCENTS[0];
    const night = found.night ?? found.hex;
    const { style } = document.documentElement;
    style.setProperty("--accent-day", found.hex);
    style.setProperty("--accent-night", night);
    style.setProperty("--on-accent-day", textOnAccent(found.hex));
    style.setProperty("--on-accent-night", textOnAccent(night));
    style.setProperty("--accent-on-light", accentTextOnLight(found.hex));
    localStorage.setItem("knihoteka_accent", accent);
  }, [accent]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    // Uložené přihlášení ukáže knihovnu hned, bez čekání na obnovení tokenu.
    const storedUserId = getStoredUserId();
    if (storedUserId) {
      setSignedIn(true);
      setUserId(storedUserId);
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // Bez signálu přijde `session = null`, i když uživatel zůstává přihlášený.
      const uid = session?.user?.id ?? (event === "SIGNED_OUT" ? null : getStoredUserId());
      if (!uid) {
        clearClientCaches();
        setProfile(null);
        setProfileError(null);
        getNav().reset();
      }
      setSignedIn(uid != null);
      setUserId(uid);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const loadProfile = useCallback(async () => {
    if (!userId || !isSupabaseConfigured) {
      setProfile(null);
      setProfileError(null);
      return;
    }
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("user_id, username, role, book_places")
        .eq("user_id", userId)
        .single();
      if (error) throw error;
      setProfile(data as Profile);
      setProfileError(null);
    } catch (e) {
      setProfileError(e instanceof Error ? e.message : "Chyba při načítání profilu.");
    }
  }, [userId]);

  useEffect(() => {
    void loadProfile();
    const onOnline = () => void loadProfile();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [loadProfile]);

  // Posun obnovují obrazovky samy, prohlížeč by ho po „Zpět“ nastavil dřív, než jsou načtené.
  useEffect(() => {
    if (!signedIn) return;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = "auto";
    };
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    const lastSeen = localStorage.getItem("knihoteka_lastSeenVersion");
    localStorage.setItem("knihoteka_lastSeenVersion", APP_VERSION);
    if (sessionStorage.getItem(START_TUTORIAL_KEY)) {
      setShowTutorial(true);
    } else if (lastSeen && lastSeen !== APP_VERSION) {
      // Kdo aplikaci v tomhle zařízení otevřel poprvé, pro toho je nové všechno.
      setShowWhatsNew(true);
    }
  }, [signedIn]);

  async function savePlaces(places: string[] | null) {
    if (!userId) throw new Error("Nejsi přihlášen.");
    const { data, error } = await supabase
      .from("profiles")
      .update({ book_places: places })
      .eq("user_id", userId)
      .select("user_id, username, role, book_places")
      .single();
    if (error) throw error;
    setProfile(data as Profile);
  }

  if (signedIn === null) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
      </div>
    );
  }

  if (!signedIn) {
    return <LandingPage />;
  }

  const currentRelease = RELEASES.find((r) => r.version === APP_VERSION);

  const navItems: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: "library", label: "Knihovna", icon: <BookOpen size={20} /> },
    { id: "want", label: "Chci číst", icon: <Bookmark size={20} /> },
    { id: "calendar", label: "Kalendář", icon: <Calendar size={20} /> },
    { id: "settings", label: "Nastavení", icon: <Settings size={20} /> },
  ];

  return (
    <div className="app-layout">
      <aside className="desktop-sidebar">
        <div className="sidebar-brand" onClick={() => getNav().openTab("library")}>
          <span className="app-icon sidebar-logo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="Knihotéka" />
          </span>
          <div>
            <div className="sidebar-title">Knihotéka</div>
            <div className="sidebar-version">
              v{APP_VERSION} {IS_BETA && <span className="beta-badge-sm">BETA</span>}
            </div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Hlavní navigace">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={tab === item.id ? "page" : undefined}
              className={`sidebar-nav-item ${tab === item.id ? "active" : ""}`}
              onClick={() => getNav().openTab(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <button
          type="button"
          className="sidebar-nav-item sidebar-feedback"
          onClick={() => setFeedbackPage(tab)}
        >
          <MessageSquare size={20} />
          <span>Zpětná vazba</span>
        </button>

        {profile && (
          <button
            type="button"
            className="sidebar-user-card"
            onClick={() => getNav().openTab("settings")}
          >
            <div className="sidebar-user-avatar">
              {profile.username.slice(0, 2).toUpperCase()}
            </div>
            <div className="sidebar-user-info">
              <div className="sidebar-username">{profile.username}</div>
              <div className="sidebar-role">
                <UserCheck size={12} />
                <span>{roleLabel(profile.role)}</span>
              </div>
            </div>
          </button>
        )}
      </aside>

      <div className="app-shell">
        <main className="app-main">
          {tab === "library" && (
            <LibraryView
              key={`lib-${userId}`}
              mode="library"
              places={profile?.book_places ?? DEFAULT_PLACES}
              userId={userId}
            />
          )}
          {tab === "want" && (
            <LibraryView
              key={`want-${userId}`}
              mode="want"
              places={profile?.book_places ?? DEFAULT_PLACES}
              userId={userId}
            />
          )}
          {tab === "calendar" && (
            <TimelineView
              key={`cal-${userId}`}
              userId={userId}
              places={profile?.book_places ?? DEFAULT_PLACES}
            />
          )}
          {tab === "settings" && (
            <SettingsView
              profile={profile}
              profileError={profileError}
              onReloadProfile={loadProfile}
              onSavePlaces={savePlaces}
              theme={theme}
              onChangeTheme={setTheme}
              accent={accent}
              onChangeAccent={setAccent}
              onOpenFeedback={() => setFeedbackPage("general")}
              onOpenTutorial={() => setShowTutorial(true)}
            />
          )}
        </main>
      </div>

      <nav className="tab-bar" aria-label="Hlavní navigace">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-current={tab === item.id ? "page" : undefined}
            className={`tab-item ${tab === item.id ? "active" : ""}`}
            onClick={() => getNav().openTab(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      {feedbackPage && (
        <FeedbackModal initialPage={feedbackPage} onClose={() => setFeedbackPage(null)} />
      )}

      {showTutorial && (
        <Tutorial
          onClose={() => {
            sessionStorage.removeItem(START_TUTORIAL_KEY);
            setShowTutorial(false);
          }}
        />
      )}

      {showWhatsNew && currentRelease && (
        <Modal
          title="Co je nového"
          closeLabel="Hotovo"
          closeOnRight
          onClose={() => setShowWhatsNew(false)}
        >
          <div className="ios-section">
            <div className="ios-section-header space-between">
              <span>Verze {currentRelease.version}</span>
              {currentRelease.date && (
                <span>{formatDayCzech(currentRelease.date)}</span>
              )}
            </div>
            <div className="ios-card">
              {currentRelease.items.map((item, idx) => (
                <div key={idx} className="ios-row changelog-item-row">
                  <Sparkles size={15} className="accent-text shrink-0" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
