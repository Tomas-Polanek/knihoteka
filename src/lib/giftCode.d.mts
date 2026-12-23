export const QR_QUIET_ZONE: number;
export function encodeGiftCode(username: string, password: string): string;
export function decodeGiftCode(code: string): { username: string; password: string } | null;
export function qrPath(text: string): Promise<{ size: number; path: string }>;
