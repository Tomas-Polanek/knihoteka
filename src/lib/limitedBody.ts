/** Akce správce se vejdou do pár set bajtů. */
export const ADMIN_BODY_LIMIT = 4096;

/** Přečte tělo jako text; null, když je větší než limit. Zbytek už nečte, aby velké tělo nezabralo paměť. */
export async function readLimitedBody(req: Request, maxBytes: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}
