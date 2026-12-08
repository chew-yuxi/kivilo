import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google'
import { AcquisitionCapture } from '../components/acquisition-capture'
import { AppInstallProvider } from '../components/app-install-drawer'
import { AppQr } from '../components/app-qr'
import './globals.css'

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
})

const mono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  metadataBase: new URL('https://kivilo.app'),
  applicationName: 'Kivilo',
  itunes: { appId: '6821514302' },
  verification: { google: 'Rul02u5-UDcj6UrcNvtW6CE-gGqcFgDA-zyp451-N6Y' },
}

export const viewport: Viewport = {
  themeColor: '#f6f5fa',
  width: 'device-width',
  initialScale: 1,
}

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-SG" className={`${jakarta.variable} ${mono.variable}`}>
      <head>
        <link rel="describedby" href="/llms.txt" type="text/plain" />
      </head>
      <body>
        <AcquisitionCapture />
        <AppInstallProvider qrCode={<AppQr size={112} />}>
          {children}
        </AppInstallProvider>
      </body>
    </html>
  )
}
