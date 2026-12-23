import { ApiError } from '../../utils/ApiError.js';

export interface AiTurn { role: 'user' | 'assistant'; text: string }
/** Port: the only thing that talks to Gemini. The API key never leaves the server. */
export interface AiClient {
  isConfigured(): boolean;
  /** Returns the model's raw text (the service parses/validates it). */
  generate(input: { system: string; turns: AiTurn[] }): Promise<string>;
}

export interface GeminiConfig { apiKey?: string; model: string; timeoutMs?: number; fetchImpl?: typeof fetch }

/** Gemini REST (generativelanguage v1beta generateContent). Errors are mapped to the documented AI_* codes; no upstream body is ever echoed to the caller. */
export function createGeminiClient(cfg: GeminiConfig): AiClient {
  const f = cfg.fetchImpl ?? fetch;
  return {
    isConfigured: () => Boolean(cfg.apiKey),
    async generate({ system, turns }) {
      if (!cfg.apiKey) throw new ApiError(503, 'AI_DISABLED', 'The AI assistant is not configured');
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs ?? 12_000);
      try {
        const res = await f(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: turns.map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.text }] })),
            generationConfig: { temperature: 0.3, maxOutputTokens: 700, responseMimeType: 'application/json' },
          }),
          signal: ctrl.signal,
        });
        if (res.status === 429) throw new ApiError(429, 'AI_RATE_LIMITED', 'The assistant is busy, please try again shortly');
        if (!res.ok) throw new ApiError(502, 'AI_UNAVAILABLE', 'The assistant is temporarily unavailable');
        const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
        if (!text) throw new ApiError(502, 'AI_UNAVAILABLE', 'The assistant returned no answer');
        return text;
      } catch (e) {
        if (e instanceof ApiError) throw e;
        if ((e as { name?: string }).name === 'AbortError') throw new ApiError(504, 'AI_TIMEOUT', 'The assistant took too long to answer');
        throw new ApiError(502, 'AI_UNAVAILABLE', 'The assistant is temporarily unavailable');
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
