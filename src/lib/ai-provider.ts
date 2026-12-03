export type AiTaskKind = 'support' | 'admin_review'

type GatewayConfig =
  | { kind: 'based'; apiKey: string; baseUrl: string; model: string }
  | { kind: 'anthropic'; apiKey: string; model: string }
  | { kind: 'gemini'; apiKey: string; model: string }

function defaultBasedModel(task: AiTaskKind): string {
  if (task === 'admin_review') {
    return process.env.ADMIN_AI_REVIEW_MODEL?.trim() || 'anthropic/claude-opus-4.6'
  }
  return process.env.SUPPORT_AI_MODEL?.trim() || 'anthropic/claude-sonnet-4.6'
}

function defaultAnthropicModel(task: AiTaskKind): string {
  if (task === 'admin_review') {
    return process.env.ADMIN_AI_REVIEW_MODEL?.trim() || 'claude-opus-4-6'
  }
  return process.env.SUPPORT_AI_MODEL?.trim() || 'claude-sonnet-4-6'
}

export function configuredAiRoutes(task: AiTaskKind): GatewayConfig[] {
  const routes: GatewayConfig[] = []
  const basedKey = process.env.BASED_AI_API_KEY?.trim()
  if (basedKey) {
    routes.push({
      kind: 'based',
      apiKey: basedKey,
      baseUrl: (process.env.AI_GATEWAY_BASE_URL?.trim() || 'https://ai.based.one/v1').replace(/\/$/u, ''),
      model: defaultBasedModel(task),
    })
  }
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim()
  if (anthropicKey) {
    routes.push({
      kind: 'anthropic',
      apiKey: anthropicKey,
      model: defaultAnthropicModel(task),
    })
  }
  const geminiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim()
  if (geminiKey) {
    routes.push({
      kind: 'gemini',
      apiKey: geminiKey,
      model: process.env.GEMINI_SUPPORT_MODEL?.trim() || 'gemini-3.5-flash-lite',
    })
  }
  return routes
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
  if (route.kind === 'based') {
    const res = await fetch(`${route.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${route.apiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: route.model,
        temperature: 0.25,
        max_tokens: params.maxTokens,
        messages: [
          { role: 'system', content: params.system },
          { role: 'user', content: params.user },
        ],
      }),
      signal,
    })
    if (!res.ok) {
      throw new Error(`Based AI HTTP ${res.status}: ${(await res.text()).slice(0, 240)}`)
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = json.choices?.[0]?.message?.content
    if (!content) throw new Error('Based AI returned empty content')
    return content
  }

  if (route.kind === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': route.apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: route.model,
        max_tokens: params.maxTokens,
        temperature: 0.25,
        system: params.system,
        messages: [{ role: 'user', content: params.user }],
      }),
      signal,
    })
    if (!res.ok) {
      throw new Error(`Anthropic HTTP ${res.status}: ${(await res.text()).slice(0, 240)}`)
    }
    const json = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>
    }
    const text = json.content?.find((c) => c.type === 'text')?.text
    if (!text) throw new Error('Anthropic returned empty content')
    return text
  }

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
