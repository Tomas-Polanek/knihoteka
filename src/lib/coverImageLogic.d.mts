export const COVER_BUCKET_NAME: "covers";
export const COVER_PUBLIC_PATH_PREFIX: "/storage/v1/object/public/covers/";
export const MAX_COVER_INPUT_BYTES: number;
export const MAX_COVER_UPLOAD_BYTES: number;
export const DEFAULT_MAX_COVER_WIDTH: number;
export const DEFAULT_MAX_COVER_HEIGHT: number;
export const ALLOWED_COVER_MIME_TYPES: readonly string[];

export type CoverOutputExtension = "webp" | "jpg" | "png";

export interface CoverFileMeta {
  name?: string | null;
  type?: string | null;
  size?: number | null;
}

export type CoverValidationResult =
  | { ok: true; mimeType: string; isHeicLike: boolean }
  | { ok: false; error: string };

export interface CoverTargetDimensions {
  width: number;
  height: number;
  resized: boolean;
}

export function validateCoverFile(
  fileMeta: CoverFileMeta | null | undefined
): CoverValidationResult;

export function computeCoverTargetDimensions(
  width: number,
  height: number,
  maxWidth?: number,
  maxHeight?: number
): CoverTargetDimensions;

export function resolveCoverExtension(contentTypeOrExt: string): CoverOutputExtension;

export function buildCoverStoragePath(
  userId: string,
  bookKey?: string | number | null,
  contentTypeOrExt?: string
): string;

export function extractCoverStoragePathFromUrl(
  url: string | null | undefined,
  supabaseUrl?: string
): string | null;
