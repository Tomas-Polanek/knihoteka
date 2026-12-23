"use client";

import React from "react";
import type { Gift } from "@/lib/gift";
import { LetterText } from "./GiftScene";
import { Modal } from "./Modal";
import { t } from "@/lib/i18n.mjs";

/** Dopis z dárku k opětovnému přečtení. */
export function LetterModal({ gift, onClose }: { gift: Gift; onClose: () => void }) {
  return (
    <Modal title={t("Dopis", "Letter")} closeLabel={t("Hotovo", "Done")} closeOnRight onClose={onClose}>
      <div className="ios-section letter-paper">
        <LetterText letter={gift.letter} fromName={gift.from_name} />
      </div>
      <button
        type="button"
        className="btn-secondary"
        style={{ width: "100%" }}
        onClick={() => window.location.assign("/darek")}
      >
        {t("Rozbalit dárek znovu", "Unwrap the gift again")}
      </button>
    </Modal>
  );
}
