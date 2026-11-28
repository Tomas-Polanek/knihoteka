"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, BookPlus, Camera, Keyboard, Search } from "lucide-react";
import type { IScannerControls } from "@zxing/browser";
import {
  extractIsbnFromBarcode,
  getCameraUnavailableReason,
  mapCameraErrorMessage,
  parseManualIsbnInput,
  resolveManualFallbackPrefill,
} from "@/lib/isbnScanner.mjs";

export interface BarcodeScannerModalProps {
  onDetected: (isbn13: string) => void;
  onManualFallback: (prefill?: string) => void;
  onClose: () => void;
  initialMode?: "camera" | "manual";
}

type ScannerViewMode = "camera" | "manual";

function safeStopControls(ctrl: IScannerControls | null | undefined) {
  if (!ctrl) return;
  try {
    void Promise.resolve(ctrl.stop()).catch(() => {});
  } catch {
    // Ignoruj chyby při opakovaném zastavení čtečky
  }
}

function stopVideoElementStream(videoEl: HTMLVideoElement | null) {
  if (!videoEl) return;
  const stream = videoEl.srcObject as MediaStream | null;
  if (stream) {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        // Ignoruj chyby při uvolnění stopy
      }
    });
  }
  videoEl.srcObject = null;
}

export function BarcodeScannerModal({
  onDetected,
  onManualFallback,
  onClose,
  initialMode = "camera",
}: BarcodeScannerModalProps) {
  const [viewMode, setViewMode] = useState<ScannerViewMode>(initialMode);
  const [cameraStarting, setCameraStarting] = useState(initialMode === "camera");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraPaused, setCameraPaused] = useState(false);
  const [statusNote, setStatusNote] = useState<string>(
    "Namiř fotoaparát na čárový kód ISBN na zadní straně knihy."
  );
  const [retryToken, setRetryToken] = useState(0);

  const [manualIsbn, setManualIsbn] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const handledRef = useRef(false);
  const sessionIdRef = useRef(0);

  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const stopScanner = useCallback(() => {
    sessionIdRef.current += 1;
    const ctrl = controlsRef.current;
    controlsRef.current = null;
    safeStopControls(ctrl);
    stopVideoElementStream(videoRef.current);
  }, []);

  const handleClose = useCallback(() => {
    stopScanner();
    onCloseRef.current();
  }, [stopScanner]);

  const switchToManual = useCallback(() => {
    stopScanner();
    setManualError(null);
    setViewMode("manual");
  }, [stopScanner]);

  const switchToCamera = useCallback(() => {
    handledRef.current = false;
    setCameraError(null);
    setCameraPaused(false);
    setStatusNote("Namiř fotoaparát na čárový kód ISBN na zadní straně knihy.");
    setViewMode("camera");
    setRetryToken((n) => n + 1);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        stopScanner();
        setCameraStarting(false);
        setCameraPaused(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [stopScanner]);

  useEffect(() => {
    if (viewMode !== "camera") {
      stopScanner();
      setCameraStarting(false);
      return;
    }

    let cancelled = false;
    const sessionId = ++sessionIdRef.current;
    handledRef.current = false;
    setCameraStarting(true);
    setCameraError(null);
    setCameraPaused(false);

    async function startCamera() {
      const unavailableReason = getCameraUnavailableReason({
        isSecureContext: typeof window !== "undefined" ? window.isSecureContext : false,
        hasMediaDevices: typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia),
      });
      if (unavailableReason) {
        if (!cancelled && sessionId === sessionIdRef.current) {
          setCameraError(unavailableReason);
          setCameraStarting(false);
        }
        return;
      }

      const videoEl = videoRef.current;
      if (!videoEl) {
        if (!cancelled && sessionId === sessionIdRef.current) setCameraStarting(false);
        return;
      }
      // Pojistka pro iOS Safari / standalone PWA, aby video neotevřelo nativní fullscreen přehrávač
      videoEl.setAttribute("playsinline", "true");
      videoEl.muted = true;

      try {
        const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
          import("@zxing/browser"),
          import("@zxing/library"),
        ]);

        if (cancelled || sessionId !== sessionIdRef.current) return;

        const hints = new Map<typeof DecodeHintType[keyof typeof DecodeHintType], unknown>();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints);
        const constraints: MediaStreamConstraints = {
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        };

        const controls = await reader.decodeFromConstraints(constraints, videoEl, (result, err, ctrl) => {
          if (cancelled || sessionId !== sessionIdRef.current || handledRef.current) return;
          if (result) {
            const isbn13 = extractIsbnFromBarcode(result.getText());
            if (isbn13) {
              handledRef.current = true;
              stopScanner();
              safeStopControls(ctrl);
              onDetectedRef.current(isbn13);
            } else {
              setStatusNote("Naskenovaný kód není ISBN knihy (očekáváno 978 nebo 979).");
            }
            return;
          }
          if (err) {
            const errName = err.name || "";
            if (
              errName === "NotFoundException" ||
              errName === "ChecksumException" ||
              errName === "FormatException"
            ) {
              return;
            }
          }
        });

        if (cancelled || sessionId !== sessionIdRef.current) {
          // Nikdy nevolej sdílený stopScanner(), který by mohl zničit novější aktivní relaci
          const activeStream =
            videoRef.current === videoEl && controlsRef.current ? videoEl.srcObject : null;
          if (!activeStream) {
            stopVideoElementStream(videoEl);
          }
          safeStopControls(controls);
          if (activeStream && videoEl.srcObject !== activeStream) {
            videoEl.srcObject = activeStream;
          } else if (!activeStream) {
            videoEl.srcObject = null;
          }
          return;
        }

        controlsRef.current = controls;
        setCameraStarting(false);
      } catch (err) {
        if (!cancelled && sessionId === sessionIdRef.current) {
          stopScanner();
          setCameraError(mapCameraErrorMessage(err));
          setCameraStarting(false);
        }
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopScanner();
    };
  }, [viewMode, retryToken, stopScanner]);

  function handleManualSearch(e: React.FormEvent) {
    e.preventDefault();
    const parsed = parseManualIsbnInput(manualIsbn);
    if (!parsed.valid || !parsed.isbn13) {
      setManualError(parsed.error || "Neplatné ISBN.");
      return;
    }
    setManualError(null);
    stopScanner();
    onDetected(parsed.isbn13);
  }

  function handleManualFormFallback() {
    stopScanner();
    const prefill = resolveManualFallbackPrefill(manualIsbn);
    onManualFallback(prefill || undefined);
  }

  const modalContent = (
    <div className="modal-backdrop scanner-backdrop" onClick={handleClose}>
      <div
        className="modal-sheet scanner-sheet"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={viewMode === "camera" ? "Skenování čárového kódu ISBN" : "Ruční zadání ISBN"}
      >
        <div className="modal-navbar">
          <button type="button" className="nav-btn" onClick={handleClose}>
            Zavřít
          </button>
          <div className="nav-title">
            {viewMode === "camera" ? "Sken čárového kódu" : "Zadat ISBN ručně"}
          </div>
          <span className="nav-btn-placeholder" />
        </div>

        <div className="modal-body">
          {viewMode === "camera" ? (
            <>
              <div className="scanner-viewport">
                <video
                  key={`${viewMode}-${retryToken}`}
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="scanner-video"
                />
                {!cameraError && !cameraPaused && (
                  <div className="scanner-overlay">
                    <div className="scanner-reticle">
                      <div className="scanner-laser" />
                    </div>
                  </div>
                )}
                <div className="scanner-status-pill">
                  {cameraStarting
                    ? "Spouštím zadní kameru…"
                    : cameraPaused
                    ? "Kamera byla pozastavena na pozadí."
                    : statusNote}
                </div>
              </div>

              {cameraError && (
                <div className="ios-section" style={{ marginTop: 14, marginBottom: 0 }}>
                  <div className="ios-card">
                    <div className="ios-row error-text" style={{ gap: 10, alignItems: "flex-start" }}>
                      <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span style={{ fontSize: 14 }}>{cameraError}</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="scanner-actions">
                {(cameraError || cameraPaused) && (
                  <button type="button" className="btn-secondary" onClick={switchToCamera}>
                    <Camera size={17} />
                    <span>Zkusit kameru znovu</span>
                  </button>
                )}
                <button type="button" className="btn-primary" onClick={switchToManual}>
                  <Keyboard size={17} />
                  <span>Zadat ISBN ručně</span>
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleManualSearch}>
              <div className="ios-section" style={{ marginBottom: 10 }}>
                <div className="ios-section-header">Kód ISBN-10 nebo ISBN-13</div>
                <div className="ios-card">
                  <div className="ios-row">
                    <input
                      type="text"
                      className="ios-input"
                      inputMode="text"
                      autoComplete="off"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="Např. 9788027508112 nebo 80-7203-..."
                      value={manualIsbn}
                      onChange={(e) => {
                        setManualIsbn(e.target.value);
                        if (manualError) setManualError(null);
                      }}
                      autoFocus
                    />
                  </div>
                </div>
                <div className="ios-section-footer">
                  Čárový kód EAN-13 na zadní straně knihy začíná číslem 978 nebo 979. Můžeš zadat i
                  starší 10místné ISBN (včetně X).
                </div>
              </div>

              {manualError && (
                <div className="ios-section" style={{ marginBottom: 10 }}>
                  <div className="ios-card">
                    <div className="ios-row error-text">{manualError}</div>
                  </div>
                </div>
              )}

              <div className="scanner-actions">
                <button type="submit" className="btn-primary">
                  <Search size={17} />
                  <span>Vyhledat podle ISBN</span>
                </button>
                <button type="button" className="btn-secondary" onClick={handleManualFormFallback}>
                  <BookPlus size={17} />
                  <span>Vyplnit knihu ručně</span>
                </button>
                <button type="button" className="btn-secondary" onClick={switchToCamera}>
                  <Camera size={17} />
                  <span>Skenovat kamerou</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document === "undefined") return modalContent;
  return createPortal(modalContent, document.body);
}
