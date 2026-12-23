import { useEffect, useSyncExternalStore } from "react";
import { getLang, Lang, setLang, subscribeLang, t } from "./i18n.mjs";

const LANG_KEY = "knihoteka_lang";

export const LANGUAGES: { value: Lang; label: string }[] = [
  { value: "cs", label: "Čeština" },
  { value: "en", label: "English" },
];

/** Uloží volbu do zařízení a hned přepne celou aplikaci. */
export function changeLang(next: Lang) {
  try {
    localStorage.setItem(LANG_KEY, next);
  } catch {
    // Bez úložiště platí volba do zavření stránky.
  }
  setLang(next);
}

/**
 * Volá ho každá stránka: načte uloženou volbu a po přepnutí překreslí vše pod sebou.
 * Čte se až v efektu jako motiv, první vykreslení se musí shodovat s českým ze serveru.
 */
export function useLang(): Lang {
  const lang = useSyncExternalStore<Lang>(subscribeLang, getLang, () => "cs");
  useEffect(() => {
    try {
      if (localStorage.getItem(LANG_KEY) === "en") setLang("en");
    } catch {
      // Bez úložiště zůstane čeština.
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return lang;
}

/** Hlášky našeho serveru a funkce `admin` v Supabase, kterou sdílí Filmotéka. Obojí je česky. */
const SERVER_MESSAGES: Record<string, string> = {
  "Nejsi přihlášen.": "You’re not signed in.",
  "Přihlas se pro vyhledávání knih.": "Sign in to search for books.",
  "Zadej alespoň 2 znaky nebo ISBN.": "Enter at least 2 characters or an ISBN.",
  "Hledaný text může mít nejvýš 200 znaků.": "The search can be at most 200 characters long.",
  "Supabase proměnné nejsou na serveru nastavené.": "Supabase isn’t set up on the server.",
  "Požadavek je příliš velký.": "The request is too large.",
  "Nepodařilo se spojit s funkcí admin v Supabase.": "Couldn’t reach the admin function in Supabase.",
  "Uživatel neexistuje.": "This user doesn’t exist.",
  "Uživatelské jméno je už obsazené.": "That username is taken.",
  "Heslo je příliš slabé.": "The password is too weak.",
  "Sám sebe smazat nemůžeš.": "You can’t delete yourself.",
  "Nahrané obálky se nepodařilo smazat, účet proto zůstal. Zkus to znovu.":
    "Couldn’t delete the uploaded covers, so the account was kept. Try again.",
  "Musí zůstat aspoň jeden správce.": "There must be at least one admin.",
  "Tohle může jen správce.": "Only an admin can do this.",
  "Něco se pokazilo, zkus to znovu.": "Something went wrong, try again.",
};

/** Hláška ze serveru v jazyce rozhraní; neznámou nahradí anglicky `fallback`. */
export function serverMessage(message: unknown, fallback: string): string {
  if (typeof message !== "string" || !message) return fallback;
  return t(message, SERVER_MESSAGES[message] ?? fallback);
}
