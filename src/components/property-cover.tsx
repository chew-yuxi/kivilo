'use client'

import { useState } from 'react'
import { propertyMonogram, propertyMonogramTone } from '@/lib/property-display'

export function PropertyCover({
  url,
  address,
  seed,
}: {
  url: string | null
  address: string
  seed: string
}) {
  const [failed, setFailed] = useState(false)
  const tone = propertyMonogramTone(seed)

  if (!url || failed) {
    return (
      <div
        aria-hidden="true"
        className="flex h-[54px] w-[72px] shrink-0 items-center justify-center rounded-xl text-[15px] font-bold tracking-tight select-none"
        style={{
          backgroundColor: tone.bg,
          color: tone.fg,
          border: `1px solid ${tone.border}`,
        }}
      >
        {propertyMonogram(address)}
      </div>
    )
  }

  return (
    <div className="relative h-[54px] w-[72px] shrink-0 overflow-hidden rounded-xl bg-[#f5f5f7] ring-1 ring-inset ring-black/[0.08]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt=""
        width={72}
        height={54}
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full object-cover"
      />
    </div>
  )
}
