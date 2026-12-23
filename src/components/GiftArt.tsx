import React from "react";

/** Barvy a balicí papír společné pro dárek na obrazovce i na kartičce. `id` odlišuje kopie na stránce. */
export function WrapDefs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#fff0c2" />
        <stop offset="0.45" stopColor="#ecc25c" />
        <stop offset="1" stopColor="#b9801d" />
      </linearGradient>
      <linearGradient id={`${id}-band`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#c8912c" />
        <stop offset="0.25" stopColor="#f7dc92" />
        <stop offset="0.6" stopColor="#e6b94f" />
        <stop offset="1" stopColor="#b9801d" />
      </linearGradient>
      <linearGradient id={`${id}-red`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#cf3345" />
        <stop offset="1" stopColor="#8d1730" />
      </linearGradient>
      <pattern id={`${id}-paper`} width="46" height="46" patternUnits="userSpaceOnUse">
        <g fill="none" stroke="#f6d88e" strokeOpacity="0.5" strokeWidth="1.6" strokeLinejoin="round">
          <path d="M12 9c-3-2-6-2-8-1v9c2-1 5-1 8 1 3-2 6-2 8-1V8c-2-1-5-1-8 1zM12 9v9" />
          <path d="M35 32c-3-2-6-2-8-1v9c2-1 5-1 8 1 3-2 6-2 8-1v-9c-2-1-5-1-8 1zM35 32v9" />
        </g>
        <g fill="#f6d88e" fillOpacity="0.55">
          <circle cx="35" cy="12" r="1.8" />
          <circle cx="12" cy="36" r="1.8" />
        </g>
      </pattern>
    </defs>
  );
}

const LOOP = "M0 0C-10-34-54-56-76-38-94-22-52 14 0 0Z";
const LOOP_INSIDE = "M-10-4C-22-24-50-38-62-28-70-18-42 0-10-4Z";

/** Půlka mašle, levá. Střed uzlu je v bodě 0,0. */
export function BowLoop({ id }: { id: string }) {
  return (
    <>
      <path d={LOOP} fill={`url(#${id}-gold)`} stroke="#a8721a" strokeWidth="1" />
      <path d={LOOP_INSIDE} fill="#8f5f14" fillOpacity="0.75" />
    </>
  );
}

export function BowTail({ id }: { id: string }) {
  return (
    <path
      d="M-2 2C-12 18-32 28-48 50l15-1 6 13C-15 42 0 26 6 6Z"
      fill={`url(#${id}-gold)`}
      stroke="#a8721a"
      strokeWidth="1"
    />
  );
}

export function BowKnot({ id }: { id: string }) {
  return (
    <rect x="-13" y="-13" width="26" height="25" rx="9" fill={`url(#${id}-gold)`} stroke="#a8721a" />
  );
}
