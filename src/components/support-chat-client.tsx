'use client'

import { useEffect, useRef, useState } from 'react'

type SupportMessageDto = {
  id: string
  author: string
  body: string
  createdAt: string
}

type SupportCaseDto = {
  id: string
  subject: string
  status: string
  handedOff: boolean
  messages: SupportMessageDto[]
}

const STARTERS = [
  'How does virtual staging work?',
  'My inspection photos are still queued',
  'I want to report a bug or ask for a feature',
]

export function SupportChatClient({
  initialAssistantEnabled,
  initialCase,
}: {
  initialAssistantEnabled: boolean
  initialCase: SupportCaseDto | null
}) {
  const [activeCase, setActiveCase] = useState<SupportCaseDto | null>(initialCase)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [waitingAi, setWaitingAi] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(() => {
    if (!waitingAi) return
    let ticks = 0
    pollRef.current = setInterval(async () => {
      ticks += 1
      if (ticks > 12) {
        setWaitingAi(false)
        if (pollRef.current) clearInterval(pollRef.current)
        return
      }
      try {
        const res = await fetch('/api/v1/support', { cache: 'no-store' })
        if (!res.ok) return
        const data = (await res.json()) as { activeCase?: SupportCaseDto | null }
        if (data.activeCase) {
          setActiveCase(data.activeCase)
          const last = data.activeCase.messages.at(-1)
          if (last && last.author !== 'CUSTOMER') {
            setWaitingAi(false)
            if (pollRef.current) clearInterval(pollRef.current)
          }
        }
      } catch {
        // Ignore transient poll errors.
      }
    }, 2500)
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [waitingAi])

  async function sendMessage(text?: string) {
    const body = (text ?? draft).trim()
    if (!body || sending) return
    setSending(true)
    setError(null)
    try {
      const res = await fetch('/api/v1/support/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          body,
          caseId: activeCase?.id ?? null,
          clientId: crypto.randomUUID(),
          source: 'web',
        }),
      })
      if (!res.ok) throw new Error('Could not send message right now.')
      const data = (await res.json()) as { activeCase?: SupportCaseDto | null }
      if (!text) setDraft('')
      if (data.activeCase) {
        setActiveCase(data.activeCase)
        const last = data.activeCase.messages.at(-1)
        if (last?.author === 'CUSTOMER' && initialAssistantEnabled && !data.activeCase.handedOff) {
          setWaitingAi(true)
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send message.')
    } finally {
      setSending(false)
    }
  }

  const messages = activeCase?.messages ?? []

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-xs">
      <div className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-gray-900">Chat with Kivilo Support</h2>
            <span className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-semibold text-gray-600">
              {initialAssistantEnabled ? 'Kivilo AI + Team' : 'Kivilo Team'}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-gray-600">
            Instant answers from Kivilo guides, and our team jumps in directly whenever needed.
          </p>
        </div>
        {activeCase && (
          <span className="rounded-full bg-[#fde8f1] px-2.5 py-0.5 text-xs font-semibold text-brand-700">
            {activeCase.handedOff ? 'With Kivilo team' : activeCase.status}
          </span>
        )}
      </div>

      <div className="mt-4 max-h-96 space-y-3 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <div className="max-w-[85%] rounded-2xl bg-[#f5f5f7] px-4 py-3 text-sm text-gray-800">
              <p className="mb-1 text-xs font-semibold text-gray-500">
                Kivilo AI
              </p>
              Hi! Ask anything about check-ins, virtual staging, team access, or report a bug and I will get the team if needed.
            </div>
            <div className="flex flex-wrap gap-2">
              {STARTERS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => {
            const mine = msg.author === 'CUSTOMER'
            return (
              <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    mine ? 'bg-brand-600 text-white' : 'bg-[#f5f5f7] text-gray-900'
                  }`}
                >
                  {!mine && (
                    <p className="mb-1 text-xs font-semibold text-gray-500">
                      {msg.author === 'STAFF' ? 'Kivilo Team (Staff)' : 'Kivilo AI'}
                    </p>
                  )}
                  {msg.body}
                </div>
              </div>
            )
          })
        )}

        {waitingAi && (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-[#f5f5f7] px-4 py-2 text-xs font-medium text-gray-500">
              Kivilo AI is checking guides...
            </div>
          </div>
        )}
      </div>

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void sendMessage()
        }}
        className="mt-4 flex gap-2 border-t border-gray-100 pt-3"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Message Kivilo Support..."
          className="min-w-0 flex-1 rounded-full border border-gray-200 px-4 py-2 text-sm text-gray-900 outline-none focus:border-brand-600"
        />
        <button
          type="submit"
          disabled={sending || !draft.trim()}
          className="action-primary w-auto shrink-0 px-5"
        >
          {sending ? 'Sending' : 'Send'}
        </button>
      </form>
    </section>
  )
}
