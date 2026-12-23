import { normalizeIsbn, toIsbn13 } from "../../prototype/src/isbn.mjs";
import { t } from "./i18n.mjs";

const UNICODE_DASHES_RE = /[\u2010-\u2015\u2212]/g;
const ISBN_PREFIX_RE = /^\s*ISBN(?:-1[03])?:?\s*/i;

/**
 * Normalizuje různé Unicode pomlčky na klasický spojovník `-`.
 * @param {string} raw
 * @returns {string}
 */
function sanitizeDashes(raw) {
  return raw.replace(UNICODE_DASHES_RE, "-");
}

/**
 * Extrahuje a ověří ISBN-13 z textu přečteného čárovým kódem (EAN-13 / Bookland EAN-13+2 / EAN-13+5)
 * nebo ze zkopírovaného řetězce s ISBN.
 * @param {string} raw
 * @returns {string | null}
 */
export function extractIsbnFromBarcode(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return null;

  const sanitized = sanitizeDashes(raw);

  // 1. Přímé ověření celého řetězce (pokryje čisté EAN-13 978/979, formátované ISBN-13, prefix ISBN i ISBN-10)
  const direct = toIsbn13(sanitized);
  if (direct) return direct;

  // 2. Spojený Bookland EAN-13 + 2místný nebo 5místný add-on (přesně 15 nebo 18 číslic po odstranění prefixu, mezer a pomlček)
  const compact = sanitized.replace(ISBN_PREFIX_RE, "").replace(/[\s-]/g, "");
  if (/^97[89]\d{10}(?:\d{2}|\d{5})$/.test(compact)) {
    const base13 = toIsbn13(compact.slice(0, 13));
    if (base13) return base13;
  }

  // 3. Oddělený add-on (mezera, '+') nebo ISBN-13 v delším textu, ale nikoli uvnitř cizího čísla ani pomlčkou připojeného k číslicím (např. 859-978... nebo ...-5-1)
  const candidateRe = /(97[89](?:[\s-]*\d){10})(?!\d)(?!-+\d)/g;
  for (const match of sanitized.matchAll(candidateRe)) {
    const before = sanitized.slice(0, match.index ?? 0);
    if (/(?:\d|\d-+)$/.test(before)) continue;
    const candidate = match[1].replace(/[\s-]/g, "");
    const parsed = toIsbn13(candidate);
    if (parsed) return parsed;
  }

  return null;
}

/**
 * Validuje a převede ručně zadané ISBN-10 nebo ISBN-13 na kanonické ISBN-13
 * se srozumitelnou českou chybovou hláškou.
 * @param {string} raw
 * @returns {{ valid: boolean; isbn13: string | null; error: string | null }}
 */
export function parseManualIsbnInput(raw) {
  if (typeof raw !== "string" || raw.trim() === "") {
    return {
      valid: false,
      isbn13: null,
      error: t("Zadej ISBN-10 nebo ISBN-13.", "Enter an ISBN-10 or ISBN-13."),
    };
  }

  const sanitized = sanitizeDashes(raw);
  const normalized = normalizeIsbn(sanitized);

  if (normalized === "") {
    return {
      valid: false,
      isbn13: null,
      error: t("Zadej ISBN-10 nebo ISBN-13.", "Enter an ISBN-10 or ISBN-13."),
    };
  }

  const isbn13 = toIsbn13(normalized);
  if (isbn13) {
    return {
      valid: true,
      isbn13,
      error: null,
    };
  }

  if (/^\d{13}$/.test(normalized) && !/^97[89]/.test(normalized)) {
    return {
      valid: false,
      isbn13: null,
      error: t(
        "ISBN-13 musí začínat číslem 978 nebo 979.",
        "An ISBN-13 must start with 978 or 979."
      ),
    };
  }

  if (/^97[89]\d{10}$/.test(normalized) || /^\d{9}[\dX]$/.test(normalized)) {
    return {
      valid: false,
      isbn13: null,
      error: t(
        "Neplatná kontrolní číslice ISBN — zkontroluj prosím zadané číslice.",
        "The ISBN check digit doesn’t match — please check the digits."
      ),
    };
  }

  return {
    valid: false,
    isbn13: null,
    error: t(
      "Neplatný formát ISBN. Zadej 10 nebo 13 číslic (ISBN-10 může končit X).",
      "Invalid ISBN format. Enter 10 or 13 digits (an ISBN-10 can end in X)."
    ),
  };
}

/**
 * Připraví hodnotu pro předvyplnění pole ISBN při přechodu z ručního fallbacku skeneru do formuláře.
 * @param {string | undefined | null} prefill
 * @returns {string}
 */
export function resolveManualFallbackPrefill(prefill) {
  if (typeof prefill !== "string") return "";
  const trimmed = prefill.trim();
  if (!trimmed) return "";
  const parsed = parseManualIsbnInput(trimmed);
  if (parsed.valid && parsed.isbn13) return parsed.isbn13;
  return trimmed;
}

/**
 * Zkontroluje dostupnost zabezpečeného kontextu a MediaDevices API před spuštěním kamery.
 * @param {{ isSecureContext?: boolean; hasMediaDevices?: boolean }} env
 * @returns {string | null}
 */
export function getCameraUnavailableReason(env) {
  if (!env || env.isSecureContext === false) {
    return t(
      "Kamerový skener vyžaduje zabezpečené připojení (HTTPS). Zadej prosím ISBN ručně.",
      "The camera scanner needs a secure connection (HTTPS). Please enter the ISBN manually."
    );
  }
  if (!env.hasMediaDevices) {
    return t(
      "Tento prohlížeč nepodporuje přístup ke kameře. Zadej prosím ISBN ručně.",
      "This browser can’t access the camera. Please enter the ISBN manually."
    );
  }
  return null;
}

/**
 * Převede chybu `getUserMedia` / ZXing na srozumitelnou českou hlášku (`cs-CZ`).
 * @param {unknown} err
 * @returns {string}
 */
export function mapCameraErrorMessage(err) {
  const name =
    err && typeof err === "object" && "name" in err && typeof err.name === "string"
      ? err.name
      : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return t(
      "Přístup ke kameře byl zamítnut. Povol kameru v nastavení prohlížeče nebo iOS (Nastavení → Safari / Knihotéka → Kamera), případně zadej ISBN ručně.",
      "Camera access was denied. Allow it in your browser or iOS settings (Settings → Safari / Knihotéka → Camera), or enter the ISBN manually."
    );
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") {
    return t(
      "Nebyla nalezena žádná použitelná zadní kamera. Můžeš zadat ISBN ručně.",
      "No usable rear camera found. You can enter the ISBN manually."
    );
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return t(
      "Kameru právě používá jiná aplikace nebo ji nelze spustit. Zkus to znovu nebo zadej ISBN ručně.",
      "Another app is using the camera or it can’t be started. Try again or enter the ISBN manually."
    );
  }
  return t(
    "Nepodařilo se spustit kamerový skener. Zadej prosím ISBN ručně.",
    "Couldn’t start the camera scanner. Please enter the ISBN manually."
  );
}
