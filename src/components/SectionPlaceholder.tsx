"use client";

import React from "react";

export function SectionPlaceholder({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div className="screen-container">
      <div className="top-header-row">
        <h1 className="large-title">{title}</h1>
      </div>
      <div className="ios-section">
        <div className="ios-card">
          <div className="ios-row">
            <p className="secondary-text" style={{ margin: 0 }}>
              {subtitle}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
