export function WhatsAppIcon({ className = 'size-4 shrink-0' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12.04 2C6.55 2 2.1 6.45 2.1 11.94c0 1.94.56 3.82 1.62 5.44L2 22l4.77-1.64a9.9 9.9 0 0 0 5.27 1.51h.01c5.48 0 9.94-4.45 9.95-9.93C22 6.45 17.54 2 12.04 2Zm5.78 14.07c-.24.69-1.42 1.31-1.97 1.39-.51.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.29.59-.37.79-.37.2 0 .39 0 .56.01.18.01.42-.07.66.5.24.59.83 2.04.9 2.19.08.15.13.32.03.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.61.17.3.77 1.27 1.66 2.06 1.14 1.02 2.11 1.33 2.41 1.48.3.15.47.12.64-.08.18-.2.74-.86.94-1.16.2-.3.39-.25.67-.15.27.1 1.72.81 2.02.96.29.15.49.22.56.34.08.13.08.73-.17 1.42Z" />
    </svg>
  )
}

export function WhatsAppShareButton({
  href,
  label = 'Share on WhatsApp',
  compact = false,
  className,
}: {
  href: string
  label?: string
  compact?: boolean
  className?: string
}) {
  const resolvedClass =
    className ??
    (compact ? 'action-secondary min-h-11 shrink-0 px-3 py-2 text-xs' : 'action-secondary')

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={resolvedClass}
    >
      <WhatsAppIcon className={compact ? 'size-3.5 shrink-0' : 'size-4 shrink-0'} />
      <span>{label}</span>
    </a>
  )
}
