export function KiviloMark({
  size = 28,
  outline = false,
  className,
}: {
  size?: number
  outline?: boolean
  className?: string
}) {
  if (outline) {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <path
          d="M28 10 H72 Q86 10 86 24 V83 Q86 90 79 90 H21 Q14 90 14 83 V24 Q14 10 28 10 Z"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M28 15 L58 24 Q62 25.5 62 29.5 V74 Q62 77.5 58 78.5 L28 85"
          stroke="currentColor"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="51" cy="52" r="4.8" fill="currentColor" />
      </svg>
    )
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <rect width="100" height="100" rx="26" fill="#DB2777" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        fill="#FFFFFF"
        d="M32.84 15.68 H67.16 Q81.2 15.68 81.2 29.72 V78.08 Q81.2 84.32 74.96 84.32 H25.04 Q18.8 84.32 18.8 78.08 V29.72 Q18.8 15.68 32.84 15.68 Z M35.18 24.26 H64.82 Q71.84 24.26 71.84 31.28 V74.96 Q71.84 77.30 69.50 77.30 H30.50 Q28.16 77.30 28.16 74.96 V31.28 Q28.16 24.26 35.18 24.26 Z"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        fill="#FFFFFF"
        d="M29.72 26.60 L54.68 32.45 Q57.80 33.23 57.80 36.35 V68.72 Q57.80 71.06 55.07 71.45 L29.72 75.74 Z M54.05 52.34 A4.05 4.05 0 1 0 45.95 52.34 A4.05 4.05 0 1 0 54.05 52.34 Z"
      />
    </svg>
  )
}
