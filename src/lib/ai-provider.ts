export type AiTaskKind = 'support' | 'admin_review'

type GatewayConfig = { kind: 'gemini'; apiKey: string; model: string }

export function configuredAiRoutes(task: AiTaskKind): GatewayConfig[] {
  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()
  if (!geminiKey) return []
  const model =
    task === 'admin_review'
      ? process.env.GEMINI_ADMIN_REVIEW_MODEL?.trim() ||
        process.env.GEMINI_SUPPORT_MODEL?.trim() ||
        'gemini-3.5-flash-lite'
      : process.env.GEMINI_SUPPORT_MODEL?.trim() || 'gemini-3.5-flash-lite'
  return [{ kind: 'gemini', apiKey: geminiKey, model }]
}

export function isSupportAiConfigured(): boolean {
  return configuredAiRoutes('support').length > 0
}

export function stripEmDashes(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.replace(/\s*\u2014\s*/g, ', ').replace(/\u2013/g, '-')
  }
  if (Array.isArray(value)) {
    return value.map(stripEmDashes)
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = stripEmDashes(v)
    }
    return out
  }
  return value
}

export function extractJsonFromAiText(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new Error('AI response did not contain a JSON object')
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as unknown
}

async function callRoute(
  route: GatewayConfig,
  params: { system: string; user: string; maxTokens: number; timeoutMs: number },
): Promise<string> {
  const signal = AbortSignal.timeout(params.timeoutMs)
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(route.model)}:generateContent?key=${encodeURIComponent(route.apiKey)}`
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: params.system }] },
      contents: [{ role: 'user', parts: [{ text: params.user }] }],
      generationConfig: {
        temperature: 0.25,
        maxOutputTokens: params.maxTokens,
        responseMimeType: 'application/json',
      },
    }),
    signal,
  })
  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}: ${(await res.text()).slice(0, 240)}`)
  }
  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  }
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text
  if (!text) throw new Error('Gemini returned empty content')
  return text
}

/**
 * Calls configured frontier AI routes in priority order and returns strictly
 * validated JSON with zero em dashes.
 */
export async function runStructuredAiJson<T>(options: {
  task: AiTaskKind
  system: string
  user: string
  maxTokens?: number
  timeoutMs?: number
  parse: (value: unknown) => T
}): Promise<{ data: T; model: string }> {
  const routes = configuredAiRoutes(options.task)
  if (routes.length === 0) {
    throw new Error('No AI provider key configured')
  }
  const maxTokens = options.maxTokens ?? 1200
  const timeoutMs = options.timeoutMs ?? 20_000
  let lastError: unknown
  for (const route of routes) {
    try {
      const raw = await callRoute(route, {
        system: options.system,
        user: options.user,
        maxTokens,
        timeoutMs,
      })
      const extracted = stripEmDashes(extractJsonFromAiText(raw))
      const data = options.parse(extracted)
      return { data, model: route.model }
    } catch (error) {
      lastError = error
    }
  }
  throw lastError instanceof Error ? lastError : new Error('AI completion failed')
}
