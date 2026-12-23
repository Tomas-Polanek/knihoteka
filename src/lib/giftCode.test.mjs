import test from "node:test";
import assert from "node:assert/strict";
import zxing from "@zxing/library";
import { decodeGiftCode, encodeGiftCode, qrPath, QR_QUIET_ZONE } from "./giftCode.mjs";

const { BinaryBitmap, HybridBinarizer, QRCodeReader, RGBLuminanceSource } = zxing;
const PASSWORDS = ["VanoceUKnih24", "Příliš žluťoučký kůň", `a"b\\c#d%e&f=g+h/i?`, "🎄 knihy 📚", "ÿþ>>>???~~~"];

test("údaje z kartičky přežijí cestu adresou i s diakritikou a zvláštními znaky", () => {
  for (const password of PASSWORDS) {
    const code = encodeGiftCode("jana.novakova", password);
    assert.match(code, /^[A-Za-z0-9_-]+$/);
    const hash = new URL(`https://knihoteka.vercel.app/darek#${code}`).hash;
    assert.deepEqual(decodeGiftCode(hash), { username: "jana.novakova", password });
  }
});

test("poškozený nebo cizí kód se odmítne", () => {
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  for (const code of ["", "#", "#nesmysl", "#%%%", b64(["jen jméno"]), b64({ a: 1 }), b64(["", "x"]), b64(["a", 1]), encodeGiftCode("jana", "heslo123456").slice(0, -4)]) {
    assert.equal(decodeGiftCode(code), null, code);
  }
});

/** Vykreslí cestu do obrázku a přečte ji čtečkou, stejně jako telefon. */
function readQr({ size, path }, scale = 4) {
  const width = size * scale;
  const pixels = new Uint8ClampedArray(width * width).fill(255);
  for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
    for (let py = y * scale; py < (Number(y) + 1) * scale; py += 1) {
      pixels.fill(0, py * width + x * scale, py * width + (Number(x) + Number(run)) * scale);
    }
  }
  const source = new RGBLuminanceSource(pixels, width, width);
  return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(source))).getText();
}

test("vytvořený QR kód jde přečíst zpátky a má okraj", async () => {
  for (const password of [...PASSWORDS, "x".repeat(72)]) {
    const url = `https://knihoteka.vercel.app/darek#${encodeGiftCode("jana", password)}`;
    const qr = await qrPath(url);
    assert.equal(readQr(qr), url);
    const starts = [...qr.path.matchAll(/M(\d+) (\d+)/g)].flatMap((m) => [Number(m[1]), Number(m[2])]);
    assert.equal(Math.min(...starts), QR_QUIET_ZONE);
  }
});
