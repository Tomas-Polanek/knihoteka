import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extractIsbnFromBarcode,
  parseManualIsbnInput,
  resolveManualFallbackPrefill,
  getCameraUnavailableReason,
  mapCameraErrorMessage,
} from "./isbnScanner.mjs";

test("extractIsbnFromBarcode přijme platné EAN-13 978 i 979", () => {
  assert.equal(extractIsbnFromBarcode("9788024606835"), "9788024606835");
  assert.equal(extractIsbnFromBarcode("9791032305690"), "9791032305690");
});

test("extractIsbnFromBarcode normalizuje prefix ISBN, mezery, vícenásobné i Unicode pomlčky", () => {
  assert.equal(extractIsbnFromBarcode("  ISBN 978--80  246-0683-5  "), "9788024606835");
  assert.equal(extractIsbnFromBarcode("ISBN-13: 978–80–246—0683−5"), "9788024606835");
  assert.equal(extractIsbnFromBarcode("Kniha ISBN 978-80-246-0683-5 (1. vyd.)"), "9788024606835");
  assert.equal(extractIsbnFromBarcode("Kniha ISBN 978--80-246-0683-5"), "9788024606835");
  assert.equal(extractIsbnFromBarcode("Kniha 978  80  246  0683  5 (vyd. 1)"), "9788024606835");
});

test("extractIsbnFromBarcode podporuje Bookland EAN-13+2 a EAN-13+5 (spojené i oddělené)", () => {
  assert.equal(extractIsbnFromBarcode("9780141036144 51499"), "9780141036144");
  assert.equal(extractIsbnFromBarcode("9780141036144+51499"), "9780141036144");
  assert.equal(extractIsbnFromBarcode("978-0-14-103614-4 51499"), "9780141036144");
  assert.equal(extractIsbnFromBarcode("978-80-246-0683-5 51995"), "9788024606835");
  assert.equal(extractIsbnFromBarcode("9788024606835+51995"), "9788024606835");
  assert.equal(extractIsbnFromBarcode("978014103614451499"), "9780141036144");
  assert.equal(extractIsbnFromBarcode("ISBN 978014103614451499"), "9780141036144");
  assert.equal(extractIsbnFromBarcode("9788024606835 12"), "9788024606835");
  assert.equal(extractIsbnFromBarcode("978802460683512"), "9788024606835");
});

test("extractIsbnFromBarcode převede platné ISBN-10 včetně x/X na ISBN-13", () => {
  assert.equal(extractIsbnFromBarcode("0-8044-2957-x"), "9780804429573");
  assert.equal(extractIsbnFromBarcode("ISBN-10: 080442957X"), "9780804429573");
});

test("extractIsbnFromBarcode odmítne cizí EAN, neplatnou kontrolní číslici, 14místnou/16místnou sekvenci i neplatný text", () => {
  assert.equal(extractIsbnFromBarcode("8594001234567"), null);
  assert.equal(extractIsbnFromBarcode("5901234567890"), null);
  assert.equal(extractIsbnFromBarcode("8599788024606835"), null);
  assert.equal(extractIsbnFromBarcode("9788024606836"), null);
  assert.equal(extractIsbnFromBarcode("97880246068351"), null); // 14 číslic odmítnuto
  assert.equal(extractIsbnFromBarcode("978-80-246-0683-5-1"), null);
  assert.equal(extractIsbnFromBarcode("978-80-246-0683-5-123"), null);
  assert.equal(extractIsbnFromBarcode("859-978-80-246-0683-5"), null);
  assert.equal(extractIsbnFromBarcode("978802460683A"), null);
  assert.equal(extractIsbnFromBarcode("978-80-ABC-0683-5"), null);
  assert.equal(extractIsbnFromBarcode(""), null);
  assert.equal(extractIsbnFromBarcode("   "), null);
  assert.equal(extractIsbnFromBarcode(null), null);
  assert.equal(extractIsbnFromBarcode(undefined), null);
});

test("parseManualIsbnInput validuje správné ISBN-13 a ISBN-10 včetně Unicode pomlček", () => {
  assert.deepEqual(parseManualIsbnInput("978–80–246–0683–5"), {
    valid: true,
    isbn13: "9788024606835",
    error: null,
  });
  assert.deepEqual(parseManualIsbnInput("  ISBN 0-8044-2957-x "), {
    valid: true,
    isbn13: "9780804429573",
    error: null,
  });
  assert.deepEqual(parseManualIsbnInput("9791032305690"), {
    valid: true,
    isbn13: "9791032305690",
    error: null,
  });
});

test("parseManualIsbnInput vrací konkrétní české chybové hlášky pro neplatné vstupy", () => {
  assert.deepEqual(parseManualIsbnInput(""), {
    valid: false,
    isbn13: null,
    error: "Zadej ISBN-10 nebo ISBN-13.",
  });
  assert.deepEqual(parseManualIsbnInput("   "), {
    valid: false,
    isbn13: null,
    error: "Zadej ISBN-10 nebo ISBN-13.",
  });
  assert.deepEqual(parseManualIsbnInput("ISBN ---"), {
    valid: false,
    isbn13: null,
    error: "Zadej ISBN-10 nebo ISBN-13.",
  });
  assert.deepEqual(parseManualIsbnInput("8594001234567"), {
    valid: false,
    isbn13: null,
    error: "ISBN-13 musí začínat číslem 978 nebo 979.",
  });
  assert.deepEqual(parseManualIsbnInput("9788024606836"), {
    valid: false,
    isbn13: null,
    error: "Neplatná kontrolní číslice ISBN — zkontroluj prosím zadané číslice.",
  });
  assert.deepEqual(parseManualIsbnInput("0804429570"), {
    valid: false,
    isbn13: null,
    error: "Neplatná kontrolní číslice ISBN — zkontroluj prosím zadané číslice.",
  });
  assert.deepEqual(parseManualIsbnInput("978014103614451499"), {
    valid: false,
    isbn13: null,
    error: "Neplatný formát ISBN. Zadej 10 nebo 13 číslic (ISBN-10 může končit X).",
  });
  assert.deepEqual(parseManualIsbnInput("978-80-ABC"), {
    valid: false,
    isbn13: null,
    error: "Neplatný formát ISBN. Zadej 10 nebo 13 číslic (ISBN-10 může končit X).",
  });
});

test("resolveManualFallbackPrefill připraví kanonické ISBN-13 nebo oříznutý text pro formulář", () => {
  assert.equal(resolveManualFallbackPrefill(undefined), "");
  assert.equal(resolveManualFallbackPrefill("   "), "");
  assert.equal(resolveManualFallbackPrefill("0-8044-2957-x"), "9780804429573");
  assert.equal(resolveManualFallbackPrefill("  978-80-246-0683-5 "), "9788024606835");
  assert.equal(resolveManualFallbackPrefill("  978-80-nekompletni  "), "978-80-nekompletni");
});

test("getCameraUnavailableReason a mapCameraErrorMessage vrací přesné české hlášky pro iOS/PWA fallback", () => {
  assert.match(
    getCameraUnavailableReason({ isSecureContext: false, hasMediaDevices: true }) ?? "",
    /HTTPS/
  );
  assert.match(
    getCameraUnavailableReason({ isSecureContext: true, hasMediaDevices: false }) ?? "",
    /nepodporuje/
  );
  assert.equal(
    getCameraUnavailableReason({ isSecureContext: true, hasMediaDevices: true }),
    null
  );

  assert.match(mapCameraErrorMessage({ name: "NotAllowedError" }), /zamítnut/);
  assert.match(mapCameraErrorMessage({ name: "PermissionDeniedError" }), /zamítnut/);
  assert.match(mapCameraErrorMessage({ name: "NotFoundError" }), /Nebyla nalezena/);
  assert.match(mapCameraErrorMessage({ name: "OverconstrainedError" }), /Nebyla nalezena/);
  assert.match(mapCameraErrorMessage({ name: "NotReadableError" }), /jiná aplikace/);
  assert.match(mapCameraErrorMessage(new Error("Unknown")), /Nepodařilo se spustit/);
});
