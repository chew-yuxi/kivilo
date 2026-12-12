'use client'

import Link from 'next/link'
import { ViewTabs } from '@/components/view-tabs'
import { usePathname } from 'next/navigation'

export function MainNavigation({ label, properties, repairs, studio, myWork }: {
  label: string
  properties: string
  repairs: string
  studio: string
  myWork: string
}) {
  const pathname = usePathname()
  return (
    <div className="border-b border-black/[0.06] bg-white">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <ViewTabs label={label} className="border-b-0">
          {([
            ['/properties', properties],
            ['/repairs', repairs],
            ['/studio', studio],
            ['/inspections', myWork],
          ] as const).map(([href, text]) => (
            <Link key={href} href={href}
              aria-current={pathname === href ? 'page' : pathname.startsWith(href + '/') ? 'location' : undefined}>
              {text}
            </Link>
          ))}
        </ViewTabs>
      </div>
    </div>
  )
}
