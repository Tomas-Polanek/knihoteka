"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export type SelectOption<T extends string | number> = { value: T; label: string };

export function Select<T extends string | number>({
  value,
  options,
  onChange,
  className = "ios-select",
  ariaLabel,
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{
    top: number;
    left: number;
    minWidth: number;
    maxHeight: number;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value);

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    const r = triggerRef.current.getBoundingClientRect();
    const margin = 8;
    const below = window.innerHeight - r.bottom - margin;
    const above = r.top - margin;
    const wanted = Math.min(options.length * 42 + 12, 340);
    const openUp = below < wanted && above > below;
    const maxHeight = Math.max(120, Math.min(wanted, openUp ? above : below));
    const width = Math.max(r.width, 180);
    const left = Math.min(Math.max(margin, r.right - width), window.innerWidth - width - margin);
    setPos({
      top: openUp ? r.top - maxHeight - 4 : r.bottom + 4,
      left,
      minWidth: width,
      maxHeight,
    });
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    listRef.current
      ?.querySelector<HTMLElement>(".select-option.selected")
      ?.scrollIntoView({ block: "nearest" });
    const close = (e: Event) => {
      const t = e.target as Node;
      if (listRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      setOpen(false);
    };
    const items = [
      ...(listRef.current?.querySelectorAll<HTMLElement>(".select-option") ?? []),
    ];
    const selected = items.findIndex((el) => el.classList.contains("selected"));
    items[Math.max(0, selected)]?.focus({ preventScroll: true });
    // Zachytává se dřív než v dialogu, Escape má zavřít jen seznam.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const at = items.indexOf(document.activeElement as HTMLElement);
        items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    const onResize = () => setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("scroll", close, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("scroll", close, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, pos]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`select-trigger ${className}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel && `${ariaLabel}: ${current?.label ?? ""}`}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{current?.label ?? ""}</span>
        <ChevronDown size={15} className={`select-chevron ${open ? "open" : ""}`} />
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={listRef}
            className="select-popover"
            role="listbox"
            style={{
              top: pos.top,
              left: pos.left,
              minWidth: pos.minWidth,
              maxHeight: pos.maxHeight,
            }}
          >
            {options.map((o) => (
              <button
                key={String(o.value)}
                type="button"
                role="option"
                aria-selected={o.value === value}
                className={`select-option ${o.value === value ? "selected" : ""}`}
                onClick={() => {
                  onChange(o.value);
                  setOpen(false);
                  triggerRef.current?.focus({ preventScroll: true });
                }}
              >
                <span>{o.label}</span>
                {o.value === value && <Check size={16} />}
              </button>
            ))}
          </div>,
          // V dialogu patří seznam do něj, jinak by ho odřízlo hlídání fokusu.
          triggerRef.current?.closest("[data-modal-root]") ?? document.body
        )}
    </>
  );
}
