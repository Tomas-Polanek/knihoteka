"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { authErrorMessage, EMAIL_DOMAIN, internalEmail, normalizeUsername } from "@/lib/account";
import { loadGift, markGiftOpened, Gift, START_TUTORIAL_KEY } from "@/lib/gift";
import { decodeGiftCode } from "@/lib/giftCode.mjs";
import { clearOfflineCaches, isNetworkLikeError } from "@/lib/offlineCache.mjs";
import { getStoredUser, isSupabaseConfigured, supabase } from "@/lib/supabase";
import { GiftScene } from "./GiftScene";

const DEFAULT_LETTER =
  "V téhle krabici je Knihotéka, tvůj osobní čtenářský deník.\n\nZapíšeš si do ní, co čteš, co máš za sebou a na co se teprve chystáš.\n\nAť se ti s ní dobře čte.";

declare global {
  interface Window {
    __giftCode?: string;
  }
}

type Status =
  | { type: "loading" }
  | { type: "ready"; userId: string; gift: Gift | null }
  | { type: "otherUser"; username: string }
  | { type: "error"; text: string; canRetry: boolean };

/** Stránka z kartičky: přihlásí příjemce podle údajů za `#` a nechá ho rozbalit dopis. */
export function GiftOpening() {
  // Údaje z kartičky zůstávají jen v paměti stránky.
  const codeRef = useRef<ReturnType<typeof decodeGiftCode>>(null);
  const brokenCodeRef = useRef(false);
  const [status, setStatus] = useState<Status>({ type: "loading" });

  const start = useCallback(async (replaceUser = false) => {
    setStatus({ type: "loading" });
    const code = codeRef.current;
    const stored = getStoredUser();
    try {
      let userId = stored?.id;
      if (code) {
        const username = normalizeUsername(code.username);
        const email = username && internalEmail(username);
        const isOther = stored !== null && stored.email !== email;
        if (isOther && !replaceUser) {
          setStatus({ type: "otherUser", username: stored.email.replace(`@${EMAIL_DOMAIN}`, "") });
          return;
        }
        // Platné přihlášení stačí, heslo z kartičky už mezitím může být změněné.
        const session = isOther ? null : (await supabase.auth.getSession()).data.session;
        if (!session) {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: email ?? "",
            password: code.password,
          });
          if (error) throw error;
          if (isOther) clearOfflineCaches(localStorage);
          userId = data.user.id;
        }
      } else if (brokenCodeRef.current) {
        setStatus({
          type: "error",
          text: "Kód z kartičky se nenačetl celý. Zkus ho naskenovat znovu.",
          canRetry: false,
        });
        return;
      }
      if (!userId) {
        window.location.replace("/");
        return;
      }
      const gift = await loadGift(userId).catch((e) => {
        if (isNetworkLikeError(e)) throw e;
        return null; // Bez tabulky nebo dopisu se rozbalí jen aplikace.
      });
      if (!gift && !code) {
        window.location.replace("/");
        return;
      }
      setStatus({ type: "ready", userId, gift });
    } catch (e) {
      const wrongLogin = (e as { code?: string } | null)?.code === "invalid_credentials";
      setStatus({
        type: "error",
        text: isNetworkLikeError(e)
          ? "Dárek se nedaří načíst. Zkontroluj připojení k internetu a zkus to znovu."
          : wrongLogin
          ? "Jméno nebo heslo z kartičky už neplatí. Možná je heslo mezitím změněné."
          : authErrorMessage(e),
        canRetry: !wrongLogin,
      });
    }
  }, []);

  useEffect(() => {
    // Z adresy kód přesunul skript v app/darek/page.tsx.
    if (window.__giftCode) {
      codeRef.current = decodeGiftCode(window.__giftCode);
      brokenCodeRef.current = !codeRef.current;
      delete window.__giftCode;
    }
    if (!isSupabaseConfigured) {
      window.location.replace("/");
      return;
    }
    void start();

    // Kód otevřený znovu na stejné stránce ji sám nenačte.
    const onHashChange = () => {
      if (window.location.hash.length > 1) window.location.reload();
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [start]);

  const gift = status.type === "ready" ? status.gift : null;

  return (
    <GiftScene
      toName={gift?.to_name ?? null}
      fromName={gift?.from_name ?? null}
      letter={gift?.letter ?? DEFAULT_LETTER}
      ready={status.type === "ready"}
      problem={
        status.type === "error" ? (
          <>
            <p role="alert">{status.text}</p>
            {status.canRetry && (
              <button type="button" onClick={() => void start(true)}>
                Zkusit znovu
              </button>
            )}
            <a className="quiet" href="/?login=1">
              Přejít na přihlášení
            </a>
          </>
        ) : status.type === "otherUser" ? (
          <>
            <p role="alert">
              V tomhle zařízení je přihlášený účet <strong>{status.username}</strong>. Dárek patří
              někomu jinému. Rozbalením se účet přepne.
            </p>
            <button type="button" onClick={() => void start(true)}>
              Přepnout a rozbalit
            </button>
            <a className="quiet" href="/">
              Zůstat u svého účtu
            </a>
          </>
        ) : null
      }
      onOpened={() => {
        if (status.type === "ready" && status.gift && !status.gift.opened_at) {
          void markGiftOpened(status.userId);
        }
      }}
      onFinish={() => {
        sessionStorage.setItem(START_TUTORIAL_KEY, "1");
        window.location.replace("/");
      }}
    />
  );
}
