export interface ManualIsbnParseResult {
  valid: boolean;
  isbn13: string | null;
  error: string | null;
}

export interface CameraEnvironmentCheck {
  isSecureContext?: boolean;
  hasMediaDevices?: boolean;
}

export function extractIsbnFromBarcode(raw: string): string | null;
export function parseManualIsbnInput(raw: string): ManualIsbnParseResult;
export function resolveManualFallbackPrefill(prefill?: string | null): string;
export function getCameraUnavailableReason(env: CameraEnvironmentCheck): string | null;
export function mapCameraErrorMessage(err: unknown): string;
