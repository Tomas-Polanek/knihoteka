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

/** Barvy obálky knihy bez obrázku: podklad a písmo. Kniha má podle názvu pořád stejnou. */
const MADE_COVERS = [
  ["#26356f", "#ffdf9e"],
  ["#b8391f", "#fff1d6"],
  ["#f0ad3a", "#141d45"],
  ["#1f5b4f", "#f7e7c1"],
  ["#5a2c50", "#ffd9b8"],
  ["#3f6fa3", "#fff6e3"],
];

function coverColors(title: string) {
  let hash = 2166136261;
  for (const ch of title) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619) >>> 0;
  return MADE_COVERS[(hash >>> 8) % MADE_COVERS.length];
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
  size?: "mini" | "thumb" | "reading" | "card" | "detail";
  className?: string;
}) {
  const wantHighRes = size === "reading" || size === "card" || size === "detail";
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
      ? { width: 36, height: 54, borderRadius: "2px 4px 4px 2px" }
      : size === "thumb"
      ? { width: 48, height: 72, borderRadius: "2px 5px 5px 2px" }
      : size === "reading"
      ? { width: 84, height: 126, borderRadius: "3px 7px 7px 3px" }
      : size === "detail"
      ? { width: 132, height: 198, borderRadius: "3px 8px 8px 3px" }
      : { width: "100%", aspectRatio: "2 / 3", borderRadius: "3px 7px 7px 3px" };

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
        className={`book-cover ${className}`}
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

  const small = size === "mini" || size === "thumb";
  const [bg, ink] = coverColors(title);
  return (
    <div
      className={`book-cover made-cover ${small ? "small" : size} ${className}`}
      style={
        {
          ...dims,
          flexShrink: 0,
          padding: small ? 2 : size === "reading" ? "14px 8px 10px 12px" : "42px 10px 12px 15px",
          fontSize: size === "mini" ? 17 : 24,
          "--cover-bg": bg,
          "--cover-ink": ink,
        } as unknown as React.CSSProperties
      }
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
