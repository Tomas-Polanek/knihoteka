"use client";

import React, { useEffect, useMemo, useState } from "react";
import { BookOpen } from "lucide-react";

/**
 * Zvýší rozlišení externích náhledů obálek pro velké karty a detail:
 * - Google Books: výchozí `zoom=1` má jen ~128 px → `zoom=0` bez `edge=curl` vrací ostrý náhled.
 * - Open Library: `-S.jpg` / `-M.jpg` → `-L.jpg`.
 */
function upgradeCoverUrl(rawUrl: string, wantHighRes: boolean): string {
  if (!wantHighRes) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (
      (parsed.hostname === "books.google.com" || parsed.hostname === "books.googleusercontent.com") &&
      parsed.pathname.includes("/books/content")
    ) {
      parsed.protocol = "https:";
      const z = parsed.searchParams.get("zoom");
      if (!z || z === "1" || z === "5") {
        parsed.searchParams.set("zoom", "0");
      }
      parsed.searchParams.delete("edge");
      return parsed.toString();
    }
    if (parsed.hostname === "covers.openlibrary.org") {
      parsed.pathname = parsed.pathname.replace(/-(S|M)\.jpg$/i, "-L.jpg");
      return parsed.toString();
    }
  } catch {
    // neplatné URL necháme beze změny
  }
  return rawUrl;
}

export function BookCover({
  coverUrl,
  title,
  author,
  size = "card",
  className = "",
}: {
  coverUrl: string | null | undefined;
  title: string;
  author?: string | null;
  size?: "mini" | "thumb" | "card" | "detail";
  className?: string;
}) {
  const wantHighRes = size === "card" || size === "detail";
  const preferredUrl = useMemo(
    () => (coverUrl ? upgradeCoverUrl(coverUrl, wantHighRes) : null),
    [coverUrl, wantHighRes]
  );

  const [activeSrc, setActiveSrc] = useState<string | null>(preferredUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(preferredUrl);
    setFailed(false);
  }, [preferredUrl]);

  const dims =
    size === "mini"
      ? { width: 36, height: 54, borderRadius: 6 }
      : size === "thumb"
      ? { width: 48, height: 72, borderRadius: 8 }
      : size === "detail"
      ? { width: 132, height: 198, borderRadius: 14 }
      : { width: "100%", aspectRatio: "2 / 3", borderRadius: 14 };

  function handleFallbackOrFail() {
    if (coverUrl && activeSrc && activeSrc !== coverUrl) {
      setActiveSrc(coverUrl);
      return;
    }
    setFailed(true);
  }

  if (activeSrc && !failed) {
    return (
      <div
        className={className || undefined}
        style={{
          ...dims,
          overflow: "hidden",
          flexShrink: 0,
          background: "var(--glass-bg-subtle)",
          boxShadow: "var(--poster-shadow)",
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={activeSrc}
          alt={title}
          loading="lazy"
          decoding="async"
          onError={handleFallbackOrFail}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth < 20 || img.naturalHeight < 20) {
              handleFallbackOrFail();
            }
          }}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            display: "block",
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={className || undefined}
      style={{
        ...dims,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: size === "mini" ? 2 : size === "thumb" ? 4 : 12,
        textAlign: "center",
        gap: 6,
        background:
          "linear-gradient(155deg, color-mix(in srgb, var(--accent) 32%, var(--bg)) 0%, color-mix(in srgb, var(--accent) 12%, var(--bg)) 100%)",
        border: "1px solid var(--glass-border)",
        boxShadow: "var(--poster-shadow)",
        color: "var(--text)",
      }}
    >
      <BookOpen size={size === "mini" ? 14 : size === "thumb" ? 18 : 28} style={{ opacity: 0.7 }} />
      {size !== "thumb" && size !== "mini" && (
        <>
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              lineHeight: 1.25,
              display: "-webkit-box",
              WebkitLineClamp: 3,
              WebkitBoxOrient: "vertical",
              overflow: "hidden",
            }}
          >
            {title}
          </div>
          {author && (
            <div
              style={{
                fontSize: 11,
                color: "var(--text-secondary)",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
                maxWidth: "100%",
              }}
            >
              {author}
            </div>
          )}
        </>
      )}
    </div>
  );
}
