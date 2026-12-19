// Optional BYOK mode: the visitor's API key is used directly from the browser
// for a single request and is never persisted, logged or sent anywhere else.

const SYSTEM_PROMPT = `You are a document verification component.
Analyze the synthetic document image and return ONLY valid JSON (no markdown, no commentary).
Detect visual presence of a handwritten signature and a stamp/seal, assess image quality,
extract OCR text and key fields. Do NOT decide approval — a separate rules engine does that.
Never claim authenticity or legal validity; only report visual evidence.`;

const USER_PROMPT = `Return JSON with this exact shape:
{
  "ocr_text": "extracted readable text, line breaks allowed",
  "fields": {
    "document_number": "", "document_type": "", "client": "",
    "technician": "", "work_order": "", "service_date": "", "total": ""
  },
  "checks": {
    "signature": { "status": "present | missing | uncertain", "confidence": 0.0, "evidence": "short visual evidence" },
    "stamp": { "status": "present | missing | uncertain", "confidence": 0.0, "evidence": "short visual evidence" },
    "quality": { "status": "pass | poor | uncertain", "confidence": 0.0, "evidence": "short visual evidence" }
  }
}
Rules: confidence is a number from 0 to 1. Use "missing" when the visual element is clearly absent,
"uncertain" when blur or occlusion prevents a reliable visual check. quality is "poor" for blurry,
low-contrast, cropped or unreadable images. The document is a synthetic sample, not a real record.`;

export const PROVIDERS = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    keyHint: 'sk-...',
    defaultModel: 'gpt-5.4-mini',
    models: [
      { id: 'gpt-5.4-nano', label: 'GPT-5.4 Nano', badge: 'Budget', note: 'Low-cost vision model for quick field extraction.' },
      { id: 'gpt-5.4-mini', label: 'GPT-5.4 Mini', badge: 'Recommended', note: 'Balanced OCR quality, JSON adherence and cost.' },
      { id: 'gpt-5.4', label: 'GPT-5.4', badge: 'High quality', note: 'Best for hard-to-read documents; higher cost.' },
    ],
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    keyHint: 'AIza...',
    defaultModel: 'gemini-3.8-flash',
    models: [
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite', badge: 'Budget', note: 'Low-cost OCR and field extraction.' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', badge: 'Recommended', note: 'Balanced multimodal vision and JSON output.' },
      { id: 'gemini-3-flash-preview', label: 'Gemini 3 Flash', badge: 'Preview', note: 'Preview model for comparison; availability may vary.' },
    ],
  },
  openrouter: {
    id: 'openrouter',
    label: 'OpenRouter',
    keyHint: 'sk-or-v1-...',
    defaultModel: 'google/gemini-3.8-flash',
    models: [
      { id: 'qwen/qwen3-vl-8b-instruct', label: 'Qwen3 VL 8B', badge: 'Budget', note: 'Low-cost document vision model (~$0.25/$0.75 per 1M tokens).' },
      { id: 'nvidia/nemotron-3.5-super-vl:free', label: 'Nemotron 3.5 Super VL', badge: 'Free', note: 'Free endpoint · provider rate limits apply · synthetic samples only.' },
      { id: 'google/gemini-3.8-flash', label: 'Gemini 3.8 Flash', badge: 'Recommended', note: 'Strong general vision model via OpenRouter.' },
      { id: 'openai/gpt-5.4-mini', label: 'GPT-5.4 Mini', badge: 'High quality', note: 'Reliable JSON output via OpenRouter.' },
    ],
  },
};

export function getModelOption(provider, modelId) {
  return PROVIDERS[provider]?.models.find((model) => model.id === modelId) || null;
}


function dataUrlParts(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl || '');
  if (!match) throw new Error('Image must be a base64 data URL');
  return { mimeType: match[1], base64: match[2] };
}

function extractJson(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Model returned an empty response');
  let cleaned = text.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(cleaned);
  if (fence) cleaned = fence[1].trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        // fall through
      }
    }
    throw new Error('Model response was not valid JSON. Retry or use a different model.');
  }
}

function errorMessageFromBody(body, status) {
  if (body && typeof body === 'object') {
    const msg = body.error?.message || body.message || body.error;
    if (typeof msg === 'string' && msg.trim()) return `${msg.trim().slice(0, 240)} (HTTP ${status})`;
  }
  if (status === 401 || status === 403) return `Authentication failed — check your API key (HTTP ${status})`;
  if (status === 402) return 'Provider reports insufficient balance / billing required (HTTP 402)';
  if (status === 429) return 'Rate limit or quota exceeded (HTTP 429)';
  return `Provider request failed (HTTP ${status})`;
}

async function requestJson(url, init, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)} s`);
    if (err instanceof TypeError) {
      throw new Error('Network or CORS error — the provider blocked the browser request or is unreachable. Try another provider.');
    }
    throw new Error(err?.message || 'Network error');
  } finally {
    clearTimeout(timer);
  }
  const rawText = await res.text();
  let parsed = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }
  if (!res.ok) {
    throw new Error(errorMessageFromBody(parsed, res.status));
  }
  if (!parsed) throw new Error('Provider returned a non-JSON response');
  return parsed;
}

const adapters = {
  async openai({ model, apiKey, imageDataUrl }) {
    const body = {
      model,
      temperature: 0,
      max_tokens: 1000,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: USER_PROMPT },
            { type: 'image_url', image_url: { url: imageDataUrl, detail: 'low' } },
          ],
        },
      ],
    };
    const data = await requestJson('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
    const content = data?.choices?.[0]?.message?.content;
    const text = Array.isArray(content) ? content.map((part) => part?.text || '').join('') : content;
    return extractJson(text);
  },

  async openrouter({ model, apiKey, imageDataUrl }) {
    const body = {
      model,
      temperature: 0,
      max_tokens: 1000,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            { type: 'text', text: USER_PROMPT },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ],
        },
      ],
    };
    const data = await requestJson('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'HTTP-Referer': 'https://acvid3.com',
        'X-Title': 'DocVerify AI Demo',
      },
      body: JSON.stringify(body),
    });
    if (data?.error) throw new Error(errorMessageFromBody(data, 200));
    const content = data?.choices?.[0]?.message?.content;
    const text = Array.isArray(content) ? content.map((part) => part?.text || '').join('') : content;
    return extractJson(text);
  },

  async gemini({ model, apiKey, imageDataUrl }) {
    const { mimeType, base64 } = dataUrlParts(imageDataUrl);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const body = {
      contents: [
        {
          role: 'user',
          parts: [{ text: `${SYSTEM_PROMPT}\n\n${USER_PROMPT}` }, { inline_data: { mime_type: mimeType, data: base64 } }],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 1200,
        responseMimeType: 'application/json',
      },
    };
    const data = await requestJson(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p?.text || '').join('') || '';
    return extractJson(text);
  },
};

function validateInput({ provider, model, apiKey, imageDataUrl }) {
  if (!PROVIDERS[provider]) throw new Error(`Unsupported provider: ${provider}`);
  if (!apiKey || !apiKey.trim()) throw new Error('Enter your temporary API key first');
  const meta = PROVIDERS[provider];
  if (!meta.models.some((item) => item.id === model)) throw new Error(`Unsupported model "${model}" for ${meta.label}`);
  if (!/^data:image\/(png|jpeg);base64,/.test(imageDataUrl || '')) {
    throw new Error('Image must be a PNG or JPEG data URL');
  }
  if (imageDataUrl.length > 6 * 1024 * 1024) throw new Error('Image is too large (max 3 MB)');
  return { provider, model, apiKey: apiKey.trim(), imageDataUrl };
}

// Direct provider call (used by the optional thin proxy on the server, and as a
// fallback when the static demo is hosted without the proxy).
export async function callVisionProviderDirect(args) {
  const input = validateInput(args);
  const adapter = adapters[input.provider];
  if (!adapter) throw new Error(`Provider ${input.provider} is not available`);
  return adapter(input);
}

async function tryProxy(input) {
  if (typeof window === 'undefined') return null;
  if (!/^https?:$/.test(window.location?.protocol || '')) return null;
  let res;
  try {
    res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch {
    return null;
  }
  if (res.status === 404 || res.status === 405 || res.status === 501) return null;
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message = data?.error || `Proxy request failed (HTTP ${res.status})`;
    throw new Error(message);
  }
  if (!data || typeof data !== 'object') throw new Error('Proxy returned an invalid response');
  return data.result;
}

export async function callVisionProvider(args) {
  const input = validateInput(args);
  const viaProxy = await tryProxy(input);
  if (viaProxy) return viaProxy;
  return callVisionProviderDirect(input);
}
