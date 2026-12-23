import {
  COVER_BUCKET_NAME,
  DEFAULT_MAX_COVER_HEIGHT,
  DEFAULT_MAX_COVER_WIDTH,
  MAX_COVER_UPLOAD_BYTES,
  buildCoverStoragePath,
  computeCoverTargetDimensions,
  extractCoverStoragePathFromUrl,
  validateCoverFile,
} from "./coverImageLogic.mjs";
import { SUPABASE_URL, isSupabaseConfigured, supabase } from "./supabase";
import { t } from "./i18n.mjs";

export interface CompressedCoverResult {
  blob: Blob;
  contentType: string;
  width: number;
  height: number;
  originalSize: number;
  compressedSize: number;
}

interface DecodedImageHandle {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

function loadImageElement(file: File): Promise<DecodedImageHandle> {
  return new Promise((resolve, reject) => {
    if (typeof URL === "undefined" || typeof Image === "undefined") {
      reject(new Error(t(
        "Prohlížeč nepodporuje dekódování obrázků.",
        "This browser can’t decode images."
      )));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      if (!width || !height) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error(t("Obrázek má neplatné rozměry.", "The image has invalid dimensions.")));
        return;
      }
      resolve({
        source: img,
        width,
        height,
        cleanup: () => {
          URL.revokeObjectURL(objectUrl);
        },
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(t("Obrázek se nepodařilo dekódovat.", "Couldn’t decode the image.")));
    };
    img.src = objectUrl;
  });
}

async function decodeImageFile(file: File, isHeicLike: boolean): Promise<DecodedImageHandle> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => {
            bitmap.close();
          },
        };
      }
      bitmap.close();
    } catch {
      // Fallback na HTMLImageElement níže
    }
  }

  try {
    return await loadImageElement(file);
  } catch {
    if (isHeicLike) {
      throw new Error(
        t(
          "Formát HEIC/HEIF tento prohlížeč neumí převést. Na iPhonu vyber fotku přes Safari nebo ji na počítači nejprve ulož jako JPEG či PNG.",
          "This browser can’t convert HEIC/HEIF. On an iPhone pick the photo in Safari, or save it as JPEG or PNG on a computer first."
        )
      );
    }
    throw new Error(t(
      "Obrázek se nepodařilo načíst nebo je poškozený.",
      "The image couldn’t be read or is damaged."
    ));
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function renderCoverBlob(
  decoded: DecodedImageHandle,
  maxWidth: number,
  maxHeight: number,
  quality: number
): Promise<{ blob: Blob; contentType: string; width: number; height: number; resized: boolean }> {
  const target = computeCoverTargetDimensions(
    decoded.width,
    decoded.height,
    maxWidth,
    maxHeight
  );

  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error(t(
      "Nepodařilo se připravit plátno pro kompresi obálky.",
      "Couldn’t prepare the cover for compression."
    ));
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(decoded.source, 0, 0, target.width, target.height);

  const webpBlob = await canvasToBlob(canvas, "image/webp", quality);
  if (webpBlob && webpBlob.type === "image/webp") {
    return {
      blob: webpBlob,
      contentType: "image/webp",
      width: target.width,
      height: target.height,
      resized: target.resized,
    };
  }

  // Fallback na JPEG s bílým podkladem (ochrana proti černým artefaktům u průhledných PNG)
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.drawImage(decoded.source, 0, 0, target.width, target.height);

  const jpegBlob = await canvasToBlob(canvas, "image/jpeg", quality);
  if (!jpegBlob) {
    throw new Error(t(
      "Nepodařilo se zkomprimovat obrázek obálky.",
      "Couldn’t compress the cover image."
    ));
  }

  return {
    blob: jpegBlob,
    contentType: "image/jpeg",
    width: target.width,
    height: target.height,
    resized: target.resized,
  };
}

export async function compressCoverImage(file: File): Promise<CompressedCoverResult> {
  if (typeof document === "undefined") {
    throw new Error(t(
      "Komprese obrázků je dostupná pouze v prohlížeči.",
      "Image compression only works in a browser."
    ));
  }

  const validation = validateCoverFile({
    name: file?.name,
    type: file?.type,
    size: file?.size,
  });
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const decoded = await decodeImageFile(file, validation.isHeicLike);
  try {
    let best = await renderCoverBlob(
      decoded,
      DEFAULT_MAX_COVER_WIDTH,
      DEFAULT_MAX_COVER_HEIGHT,
      0.82
    );

    // Pokud se malý už komprimovaný WebP/JPEG bez zmenšení nafoukl, zkusíme o stupeň nižší kvalitu
    if (
      !best.resized &&
      best.blob.size > file.size &&
      (validation.mimeType === "image/webp" || validation.mimeType === "image/jpeg")
    ) {
      const gentler = await renderCoverBlob(
        decoded,
        DEFAULT_MAX_COVER_WIDTH,
        DEFAULT_MAX_COVER_HEIGHT,
        0.72
      );
      if (gentler.blob.size <= best.blob.size) {
        best = gentler;
      }
    }

    const fallbackAttempts: Array<[number, number, number]> = [
      [DEFAULT_MAX_COVER_WIDTH, DEFAULT_MAX_COVER_HEIGHT, 0.7],
      [DEFAULT_MAX_COVER_WIDTH, DEFAULT_MAX_COVER_HEIGHT, 0.56],
      [600, 900, 0.72],
      [480, 720, 0.65],
    ];

    for (const [maxW, maxH, q] of fallbackAttempts) {
      if (best.blob.size <= MAX_COVER_UPLOAD_BYTES) break;
      best = await renderCoverBlob(decoded, maxW, maxH, q);
    }

    if (best.blob.size > MAX_COVER_UPLOAD_BYTES) {
      throw new Error(t(
        "Obrázek je i po zmenšení příliš velký. Zkus prosím jinou fotografii.",
        "The image is too big even after shrinking. Please try another photo."
      ));
    }

    return {
      blob: best.blob,
      contentType: best.contentType,
      width: best.width,
      height: best.height,
      originalSize: file.size,
      compressedSize: best.blob.size,
    };
  } finally {
    decoded.cleanup();
  }
}

function mapStorageUploadError(err: unknown): string {
  const msg =
    err && typeof err === "object" && "message" in err && typeof err.message === "string"
      ? err.message
      : "";
  const lower = msg.toLowerCase();

  if (
    lower.includes("row-level security") ||
    lower.includes("unauthorized") ||
    lower.includes("permission") ||
    lower.includes("403")
  ) {
    return t(
      "Nemáš oprávnění nahrát obálku do úložiště. Zkus se znovu přihlásit.",
      "You don’t have permission to upload the cover. Try signing in again."
    );
  }
  if (
    lower.includes("payload too large") ||
    lower.includes("exceeded") ||
    lower.includes("maximum") ||
    lower.includes("413")
  ) {
    return t(
      "Obrázek překročil povolenou velikost v úložišti (max 2 MB).",
      "The image is over the storage size limit (max 2 MB)."
    );
  }
  if (lower.includes("mime") || lower.includes("content-type")) {
    return t(
      "Úložiště nepodporuje formát vybraného obrázku.",
      "The storage doesn’t support this image format."
    );
  }
  if (lower.includes("fetch") || lower.includes("network") || lower.includes("failed to fetch")) {
    return t(
      "Nahrání obálky selhalo kvůli chybě sítě. Zkontroluj připojení.",
      "The cover upload failed because of a network problem. Check your connection."
    );
  }
  return msg
    ? t(`Nepodařilo se nahrát obálku: ${msg}`, `Couldn’t upload the cover: ${msg}`)
    : t("Nepodařilo se nahrát obálku do úložiště.", "Couldn’t upload the cover to storage.");
}

export async function uploadCompressedCover(
  userId: string,
  compressed: CompressedCoverResult,
  bookKey?: string | number
): Promise<string> {
  if (!isSupabaseConfigured) {
    throw new Error(t(
      "Aplikace nemá nastavené připojení k Supabase.",
      "The app has no Supabase connection set up."
    ));
  }
  if (!compressed?.blob || compressed.blob.size <= 0) {
    throw new Error(t(
      "Komprimovaný obrázek obálky je prázdný.",
      "The compressed cover image is empty."
    ));
  }
  if (compressed.blob.size > MAX_COVER_UPLOAD_BYTES) {
    throw new Error(t(
      "Obrázek je i po zmenšení příliš velký (maximum je 2 MB).",
      "The image is too big even after shrinking (the maximum is 2 MB)."
    ));
  }

  const randomSuffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  const safePrefix = String(bookKey ?? "cover").trim().slice(0, 40) || "cover";
  const uniqueKey = `${safePrefix}-${Date.now()}-${randomSuffix}`;
  const path = buildCoverStoragePath(userId, uniqueKey, compressed.contentType);

  const { error } = await supabase.storage.from(COVER_BUCKET_NAME).upload(path, compressed.blob, {
    contentType: compressed.contentType,
    cacheControl: "31536000",
    upsert: false,
  });

  if (error) {
    throw new Error(mapStorageUploadError(error));
  }

  const { data } = supabase.storage.from(COVER_BUCKET_NAME).getPublicUrl(path);
  if (!data?.publicUrl) {
    throw new Error(t(
      "Nepodařilo se získat veřejnou adresu nahrané obálky.",
      "Couldn’t get the address of the uploaded cover."
    ));
  }
  return data.publicUrl;
}

export async function uploadBookCover(
  userId: string,
  file: File,
  bookKey?: string | number
): Promise<string> {
  const compressed = await compressCoverImage(file);
  return uploadCompressedCover(userId, compressed, bookKey);
}

export async function deleteBookCoverByUrl(
  url: string | null | undefined,
  expectedUserId?: string
): Promise<void> {
  if (!url || !isSupabaseConfigured) return;

  const path = extractCoverStoragePathFromUrl(url, SUPABASE_URL);
  if (!path) return;
  if (expectedUserId && !path.startsWith(`${expectedUserId}/`)) {
    return;
  }

  try {
    const { error } = await supabase.storage.from(COVER_BUCKET_NAME).remove([path]);
    if (error) {
      console.warn("Nepodařilo se smazat starou obálku ze Storage:", error.message);
    }
  } catch (err) {
    console.warn("Chyba při mazání staré obálky ze Storage:", err);
  }
}
