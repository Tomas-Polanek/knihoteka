"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getNav } from "@/lib/nav";
import { t } from "@/lib/i18n.mjs";

const FOCUSABLE =
  'button:not(:disabled), a[href], input:not(:disabled):not([type="hidden"]):not([hidden]), textarea:not(:disabled), [tabindex="0"]';

/** Otevřené dialogy odspodu nahoru. Klávesnici obsluhuje jen ten horní. */
const openDialogs: HTMLElement[] = [];

/** `true`, pokud se hodnoty formuláře od otevření změnily. */
export function useFormChanged(values: unknown[]): boolean {
  const current = JSON.stringify(values);
  const [initial] = useState(current);
  return current !== initial;
}

interface DialogProps {
  role?: "dialog" | "alertdialog";
  className?: string;
  backdropClassName?: string;
  style?: React.CSSProperties;
  /** Právě se ukládá, dialog nejde zavřít. */
  busy?: boolean;
  /** Formulář má neuložené změny, zavření se nejdřív zeptá. */
  changed?: boolean;
  onClose: () => void;
  children: (ids: { titleId: string; requestClose: () => boolean }) => React.ReactNode;
}

export function Dialog({
  role = "dialog",
  className = "modal-sheet",
  backdropClassName = "",
  style,
  busy = false,
  changed = false,
  onClose,
  children,
}: DialogProps) {
  const titleId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const pressedBackdropRef = useRef(false);
  // Čte se při vykreslení, `autoFocus` uvnitř dialogu by ho do efektu stihl přepsat.
  const [returnFocusTo] = useState(() => document.activeElement as HTMLElement | null);
  const [askDiscard, setAskDiscard] = useState(false);

  const requestClose = useCallback(() => {
    if (busy) return false;
    if (changed) {
      setAskDiscard(true);
      return false;
    }
    onClose();
    return true;
  }, [busy, changed, onClose]);
  const requestCloseRef = useRef(requestClose);
  useEffect(() => {
    requestCloseRef.current = requestClose;
  }, [requestClose]);

  useEffect(() => getNav().addLayer(() => requestCloseRef.current()), []);

  useEffect(() => {
    const root = rootRef.current!;
    const sheet = sheetRef.current!;
    openDialogs.push(root);
    if (!root.contains(document.activeElement)) sheet.focus();

    const isTop = () => openDialogs[openDialogs.length - 1] === root;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTop()) return;
      if (e.key === "Escape") {
        e.preventDefault();
        requestCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (el) => el.getClientRects().length > 0
      );
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!first) {
        e.preventDefault();
      } else if (e.shiftKey && (active === first || active === sheet)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      if (isTop() && !root.contains(e.target as Node)) sheet.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      openDialogs.splice(openDialogs.indexOf(root), 1);
      if (returnFocusTo?.isConnected) returnFocusTo.focus({ preventScroll: true });
    };
  }, [returnFocusTo]);

  return createPortal(
    <>
      <div
        ref={rootRef}
        data-modal-root=""
        className={`modal-backdrop ${backdropClassName}`}
        // Tažení myší z pole ven (výběr textu) skončí kliknutím na pozadí, ale zavírat nemá.
        onPointerDown={(e) => {
          pressedBackdropRef.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget && pressedBackdropRef.current) requestClose();
        }}
      >
        <div
          ref={sheetRef}
          role={role}
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={className}
          style={style}
        >
          {children({ titleId, requestClose })}
        </div>
      </div>
      {askDiscard && (
        <ConfirmDialog
          title={t("Zahodit změny?", "Discard changes?")}
          text={t("Vyplněné údaje se neuloží.", "What you’ve filled in won’t be saved.")}
          cancelLabel={t("Pokračovat v úpravách", "Keep editing")}
          confirmLabel={t("Zahodit", "Discard")}
          onCancel={() => setAskDiscard(false)}
          onConfirm={onClose}
        />
      )}
    </>,
    document.body
  );
}

/** Dialog s lištou nahoře. Chyba se ukazuje hned pod ní, aby byla vidět při každém posunu. */
export function Modal({
  title,
  closeLabel = t("Zrušit", "Cancel"),
  closeOnRight = false,
  action,
  error,
  children,
  ...dialog
}: Omit<DialogProps, "role" | "className" | "children"> & {
  title: string;
  closeLabel?: string;
  closeOnRight?: boolean;
  action?: React.ReactNode;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <Dialog {...dialog}>
      {({ titleId, requestClose }) => {
        const close = (
          <button
            type="button"
            className={`nav-btn ${closeOnRight ? "bold" : ""}`}
            disabled={dialog.busy}
            onClick={requestClose}
          >
            {closeLabel}
          </button>
        );
        const placeholder = <span className="nav-btn-placeholder" />;
        return (
          <>
            <div className="modal-navbar">
              {closeOnRight ? placeholder : close}
              <h2 id={titleId} className="nav-title">
                {title}
              </h2>
              {closeOnRight ? close : action || placeholder}
            </div>
            {error && (
              <div role="alert" className="modal-error">
                {error}
              </div>
            )}
            <div className="modal-body">{children}</div>
          </>
        );
      }}
    </Dialog>
  );
}

export function ConfirmDialog({
  title,
  text,
  cancelLabel = t("Zrušit", "Cancel"),
  confirmLabel,
  busy = false,
  onCancel,
  onConfirm,
}: {
  title: string;
  text: string;
  cancelLabel?: string;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog role="alertdialog" className="ios-alert" busy={busy} onClose={onCancel}>
      {({ titleId }) => (
        <>
          <h3 id={titleId}>{title}</h3>
          <p>{text}</p>
          <div className="ios-alert-actions">
            <button type="button" className="ios-alert-btn" disabled={busy} onClick={onCancel}>
              {cancelLabel}
            </button>
            <button
              type="button"
              className="ios-alert-btn destructive bold"
              disabled={busy}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}
