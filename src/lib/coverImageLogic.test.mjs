import test from "node:test";
import assert from "node:assert/strict";
import {
  ALLOWED_COVER_MIME_TYPES,
  COVER_BUCKET_NAME,
  COVER_PUBLIC_PATH_PREFIX,
  DEFAULT_MAX_COVER_HEIGHT,
  DEFAULT_MAX_COVER_WIDTH,
  MAX_COVER_INPUT_BYTES,
  MAX_COVER_UPLOAD_BYTES,
  buildCoverStoragePath,
  computeCoverTargetDimensions,
  extractCoverStoragePathFromUrl,
  resolveCoverExtension,
  validateCoverFile,
} from "./coverImageLogic.mjs";

test("konstanty coverImageLogic jsou sladěné se Storage limity", () => {
  assert.equal(COVER_BUCKET_NAME, "covers");
  assert.equal(COVER_PUBLIC_PATH_PREFIX, "/storage/v1/object/public/covers/");
  assert.equal(MAX_COVER_INPUT_BYTES, 15 * 1024 * 1024);
  assert.equal(MAX_COVER_UPLOAD_BYTES, 2097152);
  assert.equal(DEFAULT_MAX_COVER_WIDTH, 800);
  assert.equal(DEFAULT_MAX_COVER_HEIGHT, 1200);
  assert.deepEqual(ALLOWED_COVER_MIME_TYPES, [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
  ]);
});

test("validateCoverFile přijme podporované MIME typy, aliasy i fallback podle přípony", () => {
  assert.deepEqual(
    validateCoverFile({ name: "obalka.jpg", type: "image/jpeg", size: 1024 }),
    { ok: true, mimeType: "image/jpeg", isHeicLike: false }
  );
  assert.deepEqual(
    validateCoverFile({ name: "obalka.jpg", type: "image/jpg; charset=binary", size: 1024 }),
    { ok: true, mimeType: "image/jpeg", isHeicLike: false }
  );
  assert.deepEqual(
    validateCoverFile({ name: "obalka.png", type: "image/png", size: 2048 }),
    { ok: true, mimeType: "image/png", isHeicLike: false }
  );
  assert.deepEqual(
    validateCoverFile({ name: "obalka.webp", type: "image/webp", size: 2048 }),
    { ok: true, mimeType: "image/webp", isHeicLike: false }
  );
  assert.deepEqual(
    validateCoverFile({ name: "IMG_1234.HEIC", type: "", size: 500_000 }),
    { ok: true, mimeType: "image/heic", isHeicLike: true }
  );
  assert.deepEqual(
    validateCoverFile({ name: "fotka.heif", type: "application/octet-stream", size: 500_000 }),
    { ok: true, mimeType: "image/heif", isHeicLike: true }
  );
  assert.deepEqual(
    validateCoverFile({ name: "scan.JPEG", type: "", size: 1000 }),
    { ok: true, mimeType: "image/jpeg", isHeicLike: false }
  );
});

test("validateCoverFile odmítne prázdný, příliš velký nebo nepovolený soubor s českou chybou", () => {
  const missing = validateCoverFile(null);
  assert.equal(missing.ok, false);
  assert.match(missing.error, /Nebyl vybrán/);

  const empty = validateCoverFile({ name: "a.jpg", type: "image/jpeg", size: 0 });
  assert.equal(empty.ok, false);
  assert.match(empty.error, /prázdný/);

  const tooBig = validateCoverFile({
    name: "big.jpg",
    type: "image/jpeg",
    size: MAX_COVER_INPUT_BYTES + 1,
  });
  assert.equal(tooBig.ok, false);
  assert.match(tooBig.error, /15 MB/);

  for (const invalid of [
    { name: "doc.pdf", type: "application/pdf", size: 1000 },
    { name: "vector.svg", type: "image/svg+xml", size: 1000 },
    { name: "beznazvu", type: "", size: 1000 },
    { name: "script.exe", type: "application/octet-stream", size: 1000 },
  ]) {
    const res = validateCoverFile(invalid);
    assert.equal(res.ok, false);
    assert.match(res.error, /Nepodporovaný formát/);
  }
});

test("computeCoverTargetDimensions zmenšuje proporcionálně a nikdy nezvětšuje", () => {
  assert.deepEqual(computeCoverTargetDimensions(1600, 2400), {
    width: 800,
    height: 1200,
    resized: true,
  });
  assert.deepEqual(computeCoverTargetDimensions(2000, 1000), {
    width: 800,
    height: 400,
    resized: true,
  });
  assert.deepEqual(computeCoverTargetDimensions(1000, 2000), {
    width: 600,
    height: 1200,
    resized: true,
  });
  assert.deepEqual(computeCoverTargetDimensions(400, 600), {
    width: 400,
    height: 600,
    resized: false,
  });
  assert.deepEqual(computeCoverTargetDimensions(800, 1200), {
    width: 800,
    height: 1200,
    resized: false,
  });

  for (const args of [
    [0, 100],
    [100, -5],
    [Number.NaN, 100],
    [100, Number.POSITIVE_INFINITY],
    [100, 100, 0, 100],
  ]) {
    assert.throws(() => computeCoverTargetDimensions(...args), RangeError);
  }
});

test("resolveCoverExtension a buildCoverStoragePath vytváří bezpečné cesty", () => {
  assert.equal(resolveCoverExtension("image/webp"), "webp");
  assert.equal(resolveCoverExtension("image/jpeg; charset=utf-8"), "jpg");
  assert.equal(resolveCoverExtension(".PNG"), "png");
  assert.throws(() => resolveCoverExtension("image/svg+xml"), RangeError);

  const uid = "11111111-1111-1111-1111-111111111111";
  assert.equal(
    buildCoverStoragePath(uid, "book-42", "image/webp"),
    `${uid}/book-42.webp`
  );
  assert.equal(
    buildCoverStoragePath(uid, "Příliš žluťoučký ../..\\test", "image/jpeg"),
    `${uid}/Prilis-zlutoucky-test.jpg`
  );
  assert.equal(
    buildCoverStoragePath(uid, "...", "image/png"),
    `${uid}/cover.png`
  );
  assert.equal(
    buildCoverStoragePath(uid, null, "webp"),
    `${uid}/cover.webp`
  );

  for (const badUid of ["", "../other", "a/b", "user with space", "u\\x"]) {
    assert.throws(() => buildCoverStoragePath(badUid, "book"), RangeError);
  }
});

test("extractCoverStoragePathFromUrl přijme jen vlastní bucket covers a odmítne externí URL i traversal", () => {
  const projectUrl = "https://mojiprojekt.supabase.co";
  const valid =
    "https://mojiprojekt.supabase.co/storage/v1/object/public/covers/11111111-1111-1111-1111-111111111111/book-12.webp?t=123";
  assert.equal(
    extractCoverStoragePathFromUrl(valid, projectUrl),
    "11111111-1111-1111-1111-111111111111/book-12.webp"
  );
  assert.equal(
    extractCoverStoragePathFromUrl(valid),
    "11111111-1111-1111-1111-111111111111/book-12.webp"
  );

  // Jiný Supabase projekt při předaném supabaseUrl
  assert.equal(
    extractCoverStoragePathFromUrl(
      "https://ciziprojekt.supabase.co/storage/v1/object/public/covers/u1/a.webp",
      projectUrl
    ),
    null
  );

  // Externí katalogy, jiný bucket, signed URL, neplatný formát
  for (const rejected of [
    "",
    null,
    undefined,
    "not-a-url",
    "ftp://mojiprojekt.supabase.co/storage/v1/object/public/covers/u1/a.webp",
    "https://books.google.com/books/content?id=123&printsec=frontcover",
    "https://covers.openlibrary.org/b/id/12345-L.jpg",
    "https://evil.example.com/storage/v1/object/public/covers/u1/a.webp",
    "https://mojiprojekt.supabase.co/storage/v1/object/public/avatars/u1/a.webp",
    "https://mojiprojekt.supabase.co/storage/v1/object/sign/covers/u1/a.webp",
    "https://mojiprojekt.supabase.co/storage/v1/object/public/covers/file.webp",
    "https://mojiprojekt.supabase.co/storage/v1/object/public/covers/u1/sub/file.webp",
    "https://mojiprojekt.supabase.co/storage/v1/object/public/covers/u1/../u2/a.webp",
    "https://mojiprojekt.supabase.co/storage/v1/object/public/covers/u1/%2e%2e/u2/a.webp",
    "https://mojiprojekt.supabase.co/storage/v1/object/public/covers/u1/%2f..%2fu2/a.webp",
    "https://mojiprojekt.supabase.co/storage/v1/object/public/covers/.hidden/a.webp",
    "https://evil.com@mojiprojekt.supabase.co/storage/v1/object/public/covers/u1/a.webp",
    "https://user:pass@mojiprojekt.supabase.co/storage/v1/object/public/covers/u1/a.webp",
  ]) {
    assert.equal(extractCoverStoragePathFromUrl(rejected, projectUrl), null);
    assert.equal(extractCoverStoragePathFromUrl(rejected), null);
  }

  // Stejné chování i bez supabaseUrl pro cizí host
  assert.equal(
    extractCoverStoragePathFromUrl(
      "https://evil.example.com/storage/v1/object/public/covers/u1/a.webp"
    ),
    null
  );
});
