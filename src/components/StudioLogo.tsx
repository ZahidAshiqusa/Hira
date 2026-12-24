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
        <linearGradient id="husEmeraldBorder" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="55%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <linearGradient id="husSilverGrad" x1="12" y1="14" x2="24" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>
        <linearGradient id="husEmeraldGrad" x1="27" y1="14" x2="40" y2="34" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
      </defs>
      <rect
        x="1.5"
        y="1.5"
        width="45"
        height="45"
        rx="11"
        fill="#0D1116"
        stroke="url(#husEmeraldBorder)"
        strokeWidth="1.6"
      />
      {/* Crisp Silver H */}
      <path
        d="M12.5 14V34M12.5 24H23.5M23.5 14V34"
        stroke="url(#husSilverGrad)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Emerald U */}
      <path
        d="M27.5 14V27.5C27.5 31.1 30.2 34 33.5 34C36.8 34 39.5 31.1 39.5 27.5V14"
        stroke="url(#husEmeraldGrad)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
