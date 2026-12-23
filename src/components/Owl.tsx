/** Sova z ikony, jak vykukuje zpoza knihy. Jen ozdoba, čtečky ji přeskočí. */
export function Owl({ size = 132 }: { size?: number }) {
  return (
    <svg className="owl" width={size} height={size * 0.86} viewBox="180 150 664 570" aria-hidden="true">
      <g className="owl-body">
        <path
          d="M290 188L512 324L734 188V690H290Z"
          fill="var(--owl-body)"
          stroke="var(--owl-body)"
          strokeWidth="36"
          strokeLinejoin="round"
        />
        <circle cx="400" cy="486" r="106" fill="#fff6e3" />
        <circle cx="624" cy="486" r="106" fill="#fff6e3" />
        <g className="owl-eyes">
          <circle cx="420" cy="514" r="58" fill="#141d45" />
          <circle cx="604" cy="514" r="58" fill="#141d45" />
          <circle cx="440" cy="492" r="19" fill="#fff6e3" />
          <circle cx="624" cy="492" r="19" fill="#fff6e3" />
        </g>
        <path d="M512 560L554 608L512 672L470 608Z" fill="#f0662f" stroke="#f0662f" strokeWidth="14" strokeLinejoin="round" />
      </g>
      <rect x="180" y="640" width="664" height="44" rx="6" fill="#ffcb5e" />
      <rect x="180" y="676" width="664" height="44" rx="8" fill="#d8452b" />
    </svg>
  );
}
