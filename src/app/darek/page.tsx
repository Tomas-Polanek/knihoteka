import type { Metadata, Viewport } from "next";
import { GiftOpening } from "@/components/GiftOpening";

export const metadata: Metadata = {
  title: "Dárek pro tebe",
  description: "Rozbal si ho",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0b1233",
};

// Údaje z kartičky musí z adresy zmizet dřív, než se spustí Next.js. Ten si adresu i s částí
// za `#` ukládá do historie prohlížeče.
const HIDE_CODE = `if(location.hash.length>1){window.__giftCode=location.hash;history.replaceState(null,"",location.pathname)}`;

export default function GiftPage() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: HIDE_CODE }} />
      <GiftOpening />
    </>
  );
}
