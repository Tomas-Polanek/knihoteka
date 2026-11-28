"use client";

import React, { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";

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
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl]);

  const dims =
    size === "mini"
      ? { width: 36, height: 54, borderRadius: 6 }
      : size === "thumb"
      ? { width: 48, height: 72, borderRadius: 8 }
      : size === "detail"
      ? { width: 132, height: 198, borderRadius: 14 }
      : { width: "100%", aspectRatio: "2 / 3", borderRadius: 14 };

  if (coverUrl && !failed) {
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
          src={coverUrl}
          alt={title}
          loading="lazy"
          onError={() => setFailed(true)}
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
