"use client";

import React, { useEffect, useMemo, useState } from "react";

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
      ? { width: 36, height: 54, borderRadius: 4 }
      : size === "thumb"
      ? { width: 48, height: 72, borderRadius: 6 }
      : size === "detail"
      ? { width: 132, height: 198, borderRadius: 8 }
      : { width: "100%", aspectRatio: "2 / 3", borderRadius: 8 };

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
          background: "var(--surface-subtle)",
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

  const small = size === "mini" || size === "thumb";
  return (
    <div
      className={`made-cover ${small ? "small" : ""} ${className}`}
      style={{ ...dims, padding: small ? 4 : 12 }}
    >
      {small ? (
        <span aria-hidden="true">{title.trim().charAt(0).toUpperCase()}</span>
      ) : (
        <>
          <div className="made-cover-title">{title}</div>
          {author && <div className="made-cover-author">{author}</div>}
        </>
      )}
    </div>
  );
}
