import { logUsage } from '@/lib/ai-usage';
import { GoogleGenAI } from '@google/genai';

export class GeminiApiError extends Error {
  statusCode: number;
  userMessage: string;

  constructor(message: string, statusCode: number, userMessage: string) {
    super(message);
    this.name = 'GeminiApiError';
    this.statusCode = statusCode;
    this.userMessage = userMessage;
  }
}

function getApiKey(): string {
  const apiKey = process.env.AI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiApiError(
      'Missing AI_API_KEY',
      503,
      'Layanan ekstraksi belum siap digunakan. Silakan hubungi administrator.'
    );
  }
  return apiKey;
}

function getAiApiUrl(): string | null {
  const url = (process.env.AI_API_URL || process.env.AI_BASE_URL || '').trim();
  return url ? url.replace(/\/+$/, '') : null;
}

export function getGemini(baseUrl?: string): GoogleGenAI {
  const apiKey = getApiKey();
  if (baseUrl) {
    return new GoogleGenAI({ apiKey, httpOptions: { baseUrl } });
  }
  return new GoogleGenAI({ apiKey });
}

export interface GenerateStructuredParams {
  prompt: string;
  schema: Record<string, unknown>;
  image?: {
    base64: string;
    mimeType: string;
  };
}

export interface GenerateStructuredResult {
  data: unknown;
  latency_ms: number;
  model: string;
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  return (
    lower.includes('503') ||
    lower.includes('429') ||
    lower.includes('500') ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  );
}

function parseJsonResponse(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  return JSON.parse(candidate);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(normalizeJsonSchema);
  }
  if (!node || typeof node !== 'object') {
    return node;
  }
  const obj = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (key === 'type' && typeof value === 'string') {
      out[key] = value.toLowerCase();
    } else if (key === 'nullable') {
      continue;
    } else {
      out[key] = normalizeJsonSchema(value);
    }
  }
  return out;
}

async function callOpenAiCompatible({
  apiUrl,
  apiKey,
  model,
  prompt,
  schema,
  image,
}: {
  apiUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
  schema: Record<string, unknown>;
  image?: { base64: string; mimeType: string };
}): Promise<string> {
  const endpoint = apiUrl.endsWith('/chat/completions')
    ? apiUrl
    : `${apiUrl}/chat/completions`;

  const jsonSchema = normalizeJsonSchema(schema);
  const fullPrompt = `${prompt}\n\nBalas HANYA dalam format JSON valid tanpa markdown sesuai struktur skema berikut:\n${JSON.stringify(jsonSchema)}`;

  const userContent:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      > = image
    ? [
        { type: 'text', text: fullPrompt },
        {
          type: 'image_url',
          image_url: {
            url: `data:${image.mimeType};base64,${image.base64}`,
          },
        },
      ]
    : fullPrompt;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'system',
          content:
            'Anda adalah asisten ekstraksi data terstruktur. Selalu keluarkan JSON valid sesuai skema yang diminta.',
        },
        {
          role: 'user',
          content: userContent,
        },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.1,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errText.slice(0, 300)}`);
  }

  const json = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; text?: string }>;
      };
    }>;
  };

const usage = (
    json as {
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
        input_tokens_details?: { cached_tokens?: number };
      };
    }
  ).usage;

  const cachedTokens =
    usage?.prompt_tokens_details?.cached_tokens ??
    usage?.input_tokens_details?.cached_tokens ??
    0;

  const promptTokensPure = Math.max(0, (usage?.prompt_tokens ?? 0) - cachedTokens);
  const completionTokens = Math.max(0, usage?.completion_tokens ?? 0);

  await logUsage('baca_foto_teks', model, promptTokensPure, completionTokens);

  const content = json.choices?.[0]?.message?.content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

export async function generateStructured({
  prompt,
  schema,
  image,
}: GenerateStructuredParams): Promise<GenerateStructuredResult> {
  const apiKey = getApiKey();
  const apiUrl = getAiApiUrl();
  const provider = process.env.AI_PROVIDER?.trim().toLowerCase();
  const model = process.env.AI_MODEL?.trim() || 'gemini-3.5-flash-lite';
  const start = Date.now();

  const useOpenAiCompat = Boolean(apiUrl && provider !== 'gemini');
  const maxAttempts = 3;
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      let rawText: string | undefined;

      if (useOpenAiCompat && apiUrl) {
        rawText = await callOpenAiCompatible({
          apiUrl,
          apiKey,
          model,
          prompt,
          schema,
          image,
        });
      } else {
        const ai = getGemini(apiUrl ?? undefined);
        const parts: Array<
          | { text: string }
          | { inlineData: { data: string; mimeType: string } }
        > = [{ text: prompt }];

        if (image) {
          parts.push({
            inlineData: {
              data: image.base64,
              mimeType: image.mimeType,
            },
          });
        }

        const response = await ai.models.generateContent({
          model,
          contents: [{ role: 'user', parts }],
          config: {
            responseMimeType: 'application/json',
            responseSchema: schema,
          },
        });
        rawText = response.text;
        await logUsage('baca_foto_teks', model, response.usageMetadata?.promptTokenCount, response.usageMetadata?.candidatesTokenCount);
      }

      const latency_ms = Date.now() - start;

      if (!rawText) {
        throw new GeminiApiError(
          'Empty response text from AI provider',
          502,
          'Layanan ekstraksi tidak memberikan hasil yang valid. Silakan coba lagi.'
        );
      }

      let data: unknown;
      try {
        data = parseJsonResponse(rawText);
      } catch {
        throw new GeminiApiError(
          `Invalid JSON response: ${rawText.slice(0, 200)}`,
          502,
          'Format hasil ekstraksi tidak dapat dibaca. Silakan coba lagi.'
        );
      }

      return {
        data,
        latency_ms,
        model,
      };
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        await sleep(attempt === 1 ? 800 : 1800);
        continue;
      }
      break;
    }
  }

  if (lastError instanceof GeminiApiError) {
    throw lastError;
  }

  const rawMessage =
    lastError instanceof Error ? lastError.message : String(lastError);
  const lower = rawMessage.toLowerCase();

  if (
    lower.includes('503') ||
    lower.includes('429') ||
    lower.includes('high demand') ||
    lower.includes('resource_exhausted') ||
    lower.includes('rate limit') ||
    lower.includes('unavailable')
  ) {
    throw new GeminiApiError(
      rawMessage,
      503,
      'Layanan AI sedang sibuk sementara. Silakan coba lagi beberapa saat lagi.'
    );
  }

  throw new GeminiApiError(
    rawMessage,
    502,
    'Pembacaan otomatis gagal diproses. Silakan coba lagi atau gunakan input manual.'
  );
}