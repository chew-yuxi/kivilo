import QRCode from 'qrcode'

export async function AppQr({
  size = 96,
  url = 'https://kivilo.app/app',
  className,
}: {
  size?: number
  url?: string
  className?: string
}) {
  const rawSvg = await QRCode.toString(url, {
    type: 'svg',
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#181520',
      light: '#FFFFFF',
    },
  })

  // Strip the XML declaration if present and force crisp responsive sizing inside the badge.
  const svgMarkup = rawSvg
    .replace(/^<\?xml[^>]*>\s*/i, '')
    .replace('<svg ', `<svg width="${size}" height="${size}" style="display:block;width:${size}px;height:${size}px" `)

  return (
    <span
      className={className}
      role="img"
      aria-label="QR code to open the Kivilo app download page"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 8,
        borderRadius: 16,
        background: '#FFFFFF',
        border: '1px solid rgba(24, 21, 32, 0.1)',
        boxShadow: '0 4px 14px rgba(24, 21, 32, 0.08)',
        flexShrink: 0,
      }}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  )
}
