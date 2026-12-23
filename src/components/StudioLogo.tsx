interface StudioLogoProps {
  className?: string;
  size?: number;
}

export function StudioLogo({ className = '', size = 36 }: StudioLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="husBlueRedBorder" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="50%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#EF4444" />
        </linearGradient>
        <linearGradient id="husBlueGrad" x1="12" y1="14" x2="24" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#93C5FD" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id="husRedGrad" x1="27" y1="14" x2="40" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FCA5A5" />
          <stop offset="100%" stopColor="#DC2626" />
        </linearGradient>
      </defs>
      <rect
        x="1.5"
        y="1.5"
        width="45"
        height="45"
        rx="11"
        fill="#070A10"
        stroke="url(#husBlueRedBorder)"
        strokeWidth="1.75"
      />
      {/* Electric blue H */}
      <path
        d="M12.5 14V34M12.5 24H23.5M23.5 14V34"
        stroke="url(#husBlueGrad)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Crimson red U */}
      <path
        d="M27.5 14V27.5C27.5 31.1 30.2 34 33.5 34C36.8 34 39.5 31.1 39.5 27.5V14"
        stroke="url(#husRedGrad)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
