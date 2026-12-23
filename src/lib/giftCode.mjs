/** Okraj kolem QR kódu v modulech, bez něj ho některé čtečky nenajdou. */
export const QR_QUIET_ZONE = 4;

/**
 * Přihlašovací údaje do části adresy za `#`, kterou prohlížeč nikam neposílá.
 * @param {string} username
 * @param {string} password
 * @returns {string}
 */
export function encodeGiftCode(username, password) {
  const bytes = new TextEncoder().encode(JSON.stringify([username, password]));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/**
 * @param {string} code s `#` na začátku i bez něj
 * @returns {{ username: string; password: string } | null}
 */
export function decodeGiftCode(code) {
  try {
    const binary = atob(code.replace(/^#/, "").replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!Array.isArray(value) || value.length !== 2) return null;
    const [username, password] = value;
    if (typeof username !== "string" || typeof password !== "string") return null;
    return username && password ? { username, password } : null;
  } catch {
    return null;
  }
}

/**
 * QR kód jako cesta pro SVG, včetně okraje. Vzniká v prohlížeči, údaje nikam neodcházejí.
 * @param {string} text
 * @returns {Promise<{ size: number; path: string }>}
 */
export async function qrPath(text) {
  const zxing = /** @type {any} */ (await import("@zxing/library"));
  // V Node (testy) je knihovna CommonJS a exporty má pod `default`.
  const { QRCodeEncoder, QRCodeDecoderErrorCorrectionLevel } = zxing.default ?? zxing;
  const matrix = QRCodeEncoder.encode(text, QRCodeDecoderErrorCorrectionLevel.M).getMatrix();
  const width = matrix.getWidth();
  let path = "";
  for (let y = 0; y < width; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (matrix.get(x, y) !== 1) continue;
      let run = 1;
      while (x + run < width && matrix.get(x + run, y) === 1) run += 1;
      path += `M${x + QR_QUIET_ZONE} ${y + QR_QUIET_ZONE}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { size: width + 2 * QR_QUIET_ZONE, path };
}
