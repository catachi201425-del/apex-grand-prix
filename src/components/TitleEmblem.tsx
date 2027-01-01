export function TitleEmblem({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex flex-col items-start select-none">
      <svg
        viewBox="0 0 360 72"
        className={compact ? 'h-9 w-auto' : 'h-14 md:h-16 w-auto'}
        aria-label="Apex Grand Prix"
        role="img"
      >
        {/* Dynamic apex wing chevron */}
        <path
          d="M6 54 L36 14 L58 14 L38 40 L68 40 L57 54 Z"
          fill="#e63946"
        />
        <path
          d="M44 14 L74 14 L67 24 L37 24 Z"
          fill="#f8fafc"
        />
        <text
          x="84"
          y="42"
          fill="#f8fafc"
          fontFamily="Oxanium, sans-serif"
          fontWeight="800"
          fontSize="40"
          letterSpacing="3"
        >
          APEX
        </text>
        <text
          x="212"
          y="42"
          fill="#e63946"
          fontFamily="Oxanium, sans-serif"
          fontWeight="800"
          fontSize="40"
          letterSpacing="2"
        >
          GP
        </text>
        <rect x="84" y="50" width="188" height="3" fill="#e63946" />
        <text
          x="84"
          y="67"
          fill="#cbd5e1"
          fontFamily="Plus Jakarta Sans, sans-serif"
          fontWeight="600"
          fontSize="11.5"
          letterSpacing="4.5"
        >
          GRAND PRIX
        </text>
      </svg>
    </div>
  );
}
