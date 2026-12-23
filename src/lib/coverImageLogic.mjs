import { t } from "./i18n.mjs";

export const COVER_BUCKET_NAME = "covers";
export const COVER_PUBLIC_PATH_PREFIX = "/storage/v1/object/public/covers/";
export const MAX_COVER_INPUT_BYTES = 15 * 1024 * 1024;
export const MAX_COVER_UPLOAD_BYTES = 2097152; // 2 MiB — sladěno s SQL file_size_limit
export const DEFAULT_MAX_COVER_WIDTH = 800;
export const DEFAULT_MAX_COVER_HEIGHT = 1200;

export const ALLOWED_COVER_MIME_TYPES = Object.freeze([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

const MIME_ALIASES = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/heic-sequence": "image/heic",
  "image/heif-sequence": "image/heif",
};

const EXT_TO_MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

function inferMimeFromFilename(name) {
  if (typeof name !== "string") return "";
  const clean = name.trim().toLowerCase();
  const dot = clean.lastIndexOf(".");
  if (dot < 0) return "";
  const ext = clean.slice(dot);
  return EXT_TO_MIME[ext] || "";
}

/**
 * Validuje vybraný soubor obálky před klientskou kompresí.
 * @param {{ name?: string | null; type?: string | null; size?: number | null } | null | undefined} fileMeta
 */
export function validateCoverFile(fileMeta) {
  if (!fileMeta || typeof fileMeta !== "object") {
    return { ok: false, error: t("Nebyl vybrán žádný soubor.", "No file selected.") };
  }

  const size = fileMeta.size;
  if (typeof size !== "number" || !Number.isFinite(size) || size <= 0) {
    return { ok: false, error: t("Vybraný soubor je prázdný.", "The selected file is empty.") };
  }

  if (size > MAX_COVER_INPUT_BYTES) {
    return {
      ok: false,
      error: t(
        "Obrázek je příliš velký (maximum je 15 MB před kompresí).",
        "The image is too big (the maximum is 15 MB before compression)."
      ),
    };
  }

  const rawType = (typeof fileMeta.type === "string" ? fileMeta.type : "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  let mimeType = MIME_ALIASES[rawType] || rawType;
  if (!mimeType || mimeType === "application/octet-stream") {
    mimeType = inferMimeFromFilename(fileMeta.name);
  }

  if (!ALLOWED_COVER_MIME_TYPES.includes(mimeType)) {
    return {
      ok: false,
      error: t(
        "Nepodporovaný formát obrázku. Použij JPEG, PNG, WebP nebo HEIC/HEIF.",
        "Unsupported image format. Use JPEG, PNG, WebP or HEIC/HEIF."
      ),
    };
  }

  return {
    ok: true,
    mimeType,
    isHeicLike: mimeType === "image/heic" || mimeType === "image/heif",
  };
}

/**
 * Spočítá cílové rozměry pro resize obálky se zachováním poměru stran a bez zvětšování.
 */
export function computeCoverTargetDimensions(
  width,
  height,
  maxWidth = DEFAULT_MAX_COVER_WIDTH,
  maxHeight = DEFAULT_MAX_COVER_HEIGHT
) {
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    typeof maxWidth !== "number" ||
    typeof maxHeight !== "number" ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    !Number.isFinite(maxWidth) ||
    !Number.isFinite(maxHeight) ||
    width <= 0 ||
    height <= 0 ||
    maxWidth <= 0 ||
    maxHeight <= 0
  ) {
    throw new RangeError(t("Neplatné rozměry obrázku.", "Invalid image dimensions."));
  }

  const boundedMaxWidth = Math.max(1, Math.floor(maxWidth));
  const boundedMaxHeight = Math.max(1, Math.floor(maxHeight));
  const scale = Math.min(1, boundedMaxWidth / width, boundedMaxHeight / height);

  if (scale === 1) {
    return {
      width: Math.min(boundedMaxWidth, Math.max(1, Math.round(width))),
      height: Math.min(boundedMaxHeight, Math.max(1, Math.round(height))),
      resized: false,
    };
  }

  return {
    width: Math.min(boundedMaxWidth, Math.max(1, Math.round(width * scale))),
    height: Math.min(boundedMaxHeight, Math.max(1, Math.round(height * scale))),
    resized: true,
  };
}

/**
 * Převede výstupní MIME typ nebo příponu na bezpečnou příponu pro bucket `covers`.
 */
export function resolveCoverExtension(contentTypeOrExt) {
  if (typeof contentTypeOrExt !== "string") {
    throw new RangeError(t(
      "Nepodporovaný výstupní formát obálky.",
      "Unsupported cover output format."
    ));
  }
  const normalized = contentTypeOrExt.split(";")[0].trim().toLowerCase();
  if (normalized === "image/webp" || normalized === "webp" || normalized === ".webp") {
    return "webp";
  }
  if (
    normalized === "image/jpeg" ||
    normalized === "image/jpg" ||
    normalized === "jpeg" ||
    normalized === "jpg" ||
    normalized === ".jpg" ||
    normalized === ".jpeg"
  ) {
    return "jpg";
  }
  if (normalized === "image/png" || normalized === "png" || normalized === ".png") {
    return "png";
  }
  throw new RangeError(t(
    "Nepodporovaný výstupní formát obálky.",
    "Unsupported cover output format."
  ));
}

/**
 * Vytvoří bezpečnou Storage cestu `<userId>/<safeKey>.<ext>` kompatibilní s RLS politikou.
 */
export function buildCoverStoragePath(userId, bookKey, contentTypeOrExt = "image/webp") {
  if (typeof userId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(userId)) {
    throw new RangeError(t(
      "Neplatný identifikátor uživatele pro cestu obálky.",
      "Invalid user ID for the cover path."
    ));
  }

  const rawKey =
    typeof bookKey === "string" || typeof bookKey === "number" ? String(bookKey) : "";

  const asciiKey = rawKey
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");

  const safeKey = asciiKey || "cover";
  const ext = resolveCoverExtension(contentTypeOrExt);
  return `${userId}/${safeKey}.${ext}`;
}

function isAllowedDefaultSupabaseHost(hostname) {
  const lower = hostname.toLowerCase();
  return (
    lower.endsWith(".supabase.co") ||
    lower.endsWith(".supabase.in") ||
    lower === "localhost" ||
    lower === "127.0.0.1"
  );
}

/**
 * Extrahuje relativní cestu `<userId>/<fileName>` z veřejné URL našeho bucketu `covers`.
 * Pro externí URL (Google Books, Open Library, cizí host, jiný bucket) vrací `null`.
 */
export function extractCoverStoragePathFromUrl(url, supabaseUrl) {
  if (typeof url !== "string" || !url.trim()) return null;
  const trimmed = url.trim();

  // Zachycení dot-segmentů a kódovaného %2e ještě před normalizací v konstruktoru URL
  const schemeIdx = trimmed.indexOf("://");
  if (schemeIdx < 0) return null;
  const afterScheme = trimmed.slice(schemeIdx + 3);
  const firstSlash = afterScheme.indexOf("/");
  if (firstSlash < 0) return null;
  const rawPathAndQuery = afterScheme.slice(firstSlash);
  const rawPathOnly = rawPathAndQuery.split(/[?#]/)[0];
  if (
    rawPathOnly.includes("..") ||
    rawPathOnly.includes("\\") ||
    /%2e/i.test(rawPathOnly)
  ) {
    return null;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.username || parsed.password) {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  if (typeof supabaseUrl === "string" && supabaseUrl.trim()) {
    let expected;
    try {
      expected = new URL(supabaseUrl.trim());
    } catch {
      return null;
    }
    if (parsed.origin !== expected.origin) {
      return null;
    }
  } else if (!isAllowedDefaultSupabaseHost(parsed.hostname)) {
    return null;
  }

  if (!parsed.pathname.startsWith(COVER_PUBLIC_PATH_PREFIX)) {
    return null;
  }

  const rawRel = parsed.pathname.slice(COVER_PUBLIC_PATH_PREFIX.length);
  if (!rawRel) return null;

  let decoded;
  try {
    decoded = decodeURIComponent(rawRel);
  } catch {
    return null;
  }

  if (
    rawRel.includes("..") ||
    decoded.includes("..") ||
    decoded.includes("\\") ||
    decoded.includes("?") ||
    decoded.includes("#") ||
    /[\x00-\x1f\x7f]/.test(decoded)
  ) {
    return null;
  }

  const segments = decoded.split("/");
  if (segments.length !== 2) return null;

  const [folderUserId, fileName] = segments;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(folderUserId)) return null;
  if (!/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}$/.test(fileName)) return null;

  return `${folderUserId}/${fileName}`;
}
