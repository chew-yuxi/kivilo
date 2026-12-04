'use client'

import { useMemo, useState } from 'react'
import Image from 'next/image'
import type { GuideCategory, KiviloGuideEntry, SupportPlaybookEntry } from '@/lib/guides-catalog'

const CATEGORIES: { value: GuideCategory; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'handovers', label: 'Handovers' },
  { value: 'marketing', label: 'Marketing' },
  { value: 'tenancy', label: 'Tenancy' },
  { value: 'teams_billing', label: 'Teams & Billing' },
]

export function SupportGuidesClient({
  guides,
  faqs,
}: {
  guides: readonly KiviloGuideEntry[]
  faqs: readonly SupportPlaybookEntry[]
}) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<GuideCategory>('all')
  const [openGuideSlug, setOpenGuideSlug] = useState<string | null>(null)
  const [openFaqSlug, setOpenFaqSlug] = useState<string | null>(null)

  const trimmed = query.trim().toLowerCase()

  const filteredGuides = useMemo(() => {
    return guides.filter((g) => {
      if (category !== 'all' && g.category !== category) return false
      if (!trimmed) return true
      return [g.title, g.summary, ...g.steps, ...g.tips]
        .join(' ')
        .toLowerCase()
        .includes(trimmed)
    })
  }, [guides, category, trimmed])

  const filteredFaqs = useMemo(() => {
    if (!trimmed) return faqs
    return faqs.filter((faq) =>
      [faq.question, faq.answer, faq.imageCaption].join(' ').toLowerCase().includes(trimmed),
    )
  }, [faqs, trimmed])

  function openRelatedGuide(slug: string) {
    setQuery('')
    setCategory('all')
    setOpenGuideSlug(slug)
    requestAnimationFrame(() => {
      document.getElementById(`guide-${slug}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  return (
    <div className="space-y-10">
      <div className="space-y-3">
        <div className="relative">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search guides and FAQs..."
            aria-label="Search guides and FAQs"
            className="w-full rounded-xl border border-gray-200 bg-white py-3 pr-20 pl-4 text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:border-brand-600"
          />
          {query.trim().length > 0 && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute inset-y-1.5 right-2 rounded-lg px-3 text-xs font-medium text-gray-600 hover:bg-gray-100"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Guide categories">
          {CATEGORIES.map((item) => {
            const active = category === item.value
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setCategory(item.value)}
                className={`min-h-9 rounded-full px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-gray-900 text-white'
                    : 'bg-[#f5f5f7] text-gray-700 hover:bg-gray-200/70'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight text-gray-900">
          Kivilo Feature Guides
        </h2>

        {filteredGuides.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center">
            <p className="text-base font-semibold text-gray-900">
              No guides match &ldquo;{query.trim()}&rdquo;
            </p>
            <p className="mt-1 text-sm text-gray-600">
              Try another keyword or reset your filters to view all 10 feature guides.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setCategory('all')
              }}
              className="mt-4 rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              Show all guides
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredGuides.map((guide) => {
              const open = openGuideSlug === guide.slug
              return (
                <div
                  key={guide.slug}
                  id={`guide-${guide.slug}`}
                  className="overflow-hidden rounded-2xl border border-gray-200 bg-white"
                >
                  <button
                    type="button"
                    data-testid="guide-card-button"
                    aria-expanded={open}
                    onClick={() => setOpenGuideSlug(open ? null : guide.slug)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-gray-50/70"
                  >
                    <div className="flex min-w-0 items-start gap-4">
                      <div className="relative h-[88px] w-[66px] shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-[#f5f5f7]">
                        <Image
                          src={guide.thumb}
                          alt={guide.imageCaption}
                          width={600}
                          height={800}
                          unoptimized
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-base font-semibold text-gray-900">{guide.title}</p>
                        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-gray-600">
                          {guide.summary}
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="rounded-full bg-[#f5f5f7] px-2.5 py-1 text-xs font-medium text-gray-600">
                        {guide.readTime}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`text-sm font-medium text-gray-500 transition-transform ${
                          open ? 'rotate-180' : ''
                        }`}
                      >
                        ▾
                      </span>
                    </div>
                  </button>

                  {open && (
                    <div className="space-y-4 border-t border-gray-100 px-5 pt-4 pb-5">
                      <figure>
                        <Image
                          src={guide.image}
                          alt={guide.imageCaption}
                          width={1200}
                          height={760}
                          unoptimized
                          className="aspect-[16/10] w-full rounded-xl border border-gray-200 bg-[#f5f5f7] object-cover"
                        />
                        <figcaption className="mt-2 text-xs leading-relaxed text-gray-500">
                          {guide.imageCaption}
                        </figcaption>
                      </figure>

                      <ol className="space-y-2.5 text-sm leading-relaxed text-gray-700">
                        {guide.steps.map((step, idx) => (
                          <li key={idx} className="flex gap-2.5">
                            <span className="font-semibold text-brand-700">{idx + 1}.</span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ol>

                      {guide.tips.length > 0 && (
                        <div className="space-y-1.5 rounded-xl bg-[#f5f5f7] p-3.5 text-sm leading-relaxed text-gray-600">
                          {guide.tips.map((tip, idx) => (
                            <p key={idx}>Tip: {tip}</p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section id="faqs" className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight text-gray-900">
          Frequently Asked Questions
        </h2>

        {filteredFaqs.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center">
            <p className="text-base font-semibold text-gray-900">
              No FAQs match &ldquo;{query.trim()}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setQuery('')}
              className="mt-3 rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-50"
            >
              Clear search
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFaqs.map((faq) => {
              const open = openFaqSlug === faq.slug
              return (
                <div
                  key={faq.slug}
                  className="overflow-hidden rounded-2xl border border-gray-200 bg-white"
                >
                  <button
                    type="button"
                    data-testid="faq-card-button"
                    aria-expanded={open}
                    onClick={() => setOpenFaqSlug(open ? null : faq.slug)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left hover:bg-gray-50/70"
                  >
                    <p className="text-base font-semibold text-gray-900">{faq.question}</p>
                    <span
                      aria-hidden="true"
                      className={`shrink-0 text-sm font-medium text-gray-500 transition-transform ${
                        open ? 'rotate-180' : ''
                      }`}
                    >
                      ▾
                    </span>
                  </button>

                  {open && (
                    <div className="space-y-4 border-t border-gray-100 px-5 pt-4 pb-5">
                      <p className="text-sm leading-relaxed text-gray-700">{faq.answer}</p>
                      <figure>
                        <Image
                          src={faq.image}
                          alt={faq.imageCaption}
                          width={1200}
                          height={760}
                          unoptimized
                          className="aspect-[16/10] w-full rounded-xl border border-gray-200 bg-[#f5f5f7] object-cover"
                        />
                        <figcaption className="mt-2 text-xs leading-relaxed text-gray-500">
                          {faq.imageCaption}
                        </figcaption>
                      </figure>
                      <button
                        type="button"
                        onClick={() => openRelatedGuide(faq.guideSlug)}
                        className="text-sm font-semibold text-brand-700 hover:underline"
                      >
                        Open related guide
                      </button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
