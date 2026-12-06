import { z } from 'zod';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';

const ALLOWED_CATEGORIES = [
  'Groceries',
  'Vegetables & Meat',
  'Food & Dining',
  'Household',
  'Transport',
  'Bills & Utilities',
  'Shopping',
  'Health',
  'Entertainment',
  'Other',
];

export const scanReceiptSchema = z.object({
  imageBase64: z.string().min(50, 'Receipt image is required'),
  mimeType: z
    .enum(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
    .default('image/jpeg'),
});

const RECEIPT_PROMPT = `You are an expert Indian grocery, supermarket, meat shop, restaurant, and delivery app (Blinkit, Zepto, Swiggy Instamart, BigBasket, DMart) receipt scanner.
Extract the purchased line items from this receipt image and return ONLY a valid JSON object matching this exact structure:
{
  "title": "Store or Bill Name",
  "category": "One of: ${ALLOWED_CATEGORIES.join(', ')}",
  "purchaseDate": "YYYY-MM-DD or empty string",
  "items": [
    { "name": "Item Name", "amount": 100 }
  ]
}

Rules:
- Extract every individual purchased product/item and its final line price in INR (rupees, number).
- If an item shows both MRP (crossed out / higher) and selling price (lower), use the actual selling price paid.
- If quantity > 1 (e.g. 2 x ₹40 = ₹80), use the final line total (80).
- DO NOT include summary rows such as Subtotal, Grand Total, Total, Tax, CGST, SGST, GST, Round Off, Discount, Savings, Cash Paid, Change, or Balance as items.
- Keep item names short, clean, and human-readable (e.g. "Mango", "Chicken Curry Cut", "Tomato").
- Return ONLY JSON with no extra markdown or commentary.`;

const GEMINI_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    category: { type: 'STRING' },
    purchaseDate: { type: 'STRING' },
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          amount: { type: 'NUMBER' },
        },
        required: ['name', 'amount'],
      },
    },
  },
  required: ['title', 'category', 'items'],
};

let cachedGroqModel = null;
let cachedGeminiModel = null;

function extractJsonObject(rawText) {
  if (!rawText) return null;
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {}
    }
    const braceStart = trimmed.indexOf('{');
    const braceEnd = trimmed.lastIndexOf('}');
    if (braceStart !== -1 && braceEnd > braceStart) {
      try {
        return JSON.parse(trimmed.slice(braceStart, braceEnd + 1));
      } catch {}
    }
    return null;
  }
}

function normalizeParsedReceipt(parsed, engine, model) {
  const normalizedItems = (Array.isArray(parsed?.items) ? parsed.items : [])
    .map((item) => ({
      name: String(item?.name || '').trim().slice(0, 80),
      amount: Math.round(Number(item?.amount || 0) * 100) / 100,
    }))
    .filter((item) => item.name.length > 0 && Number.isFinite(item.amount) && item.amount > 0)
    .map((item) => ({
      name: item.name,
      amount: String(item.amount),
    }));

  const category = ALLOWED_CATEGORIES.includes(parsed?.category) ? parsed.category : 'Groceries';
  const purchaseDate = /^\d{4}-\d{2}-\d{2}$/.test(parsed?.purchaseDate || '')
    ? parsed.purchaseDate
    : null;

  return {
    engine,
    model,
    title: String(parsed?.title || 'Scanned Bill').trim().slice(0, 120),
    category,
    purchaseDate,
    items: normalizedItems,
  };
}

// ---- GROQ VISION (Works globally across all Render regions, Free Tier) ----

async function discoverGroqVisionModels(apiKey) {
  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.data || [])
      .map((m) => m.id)
      .filter(
        (id) =>
          /qwen|muse|vision|\bvl\b|llama-4|pixtral|omni/i.test(id) &&
          !/guard|whisper|tts|audio|safeguard|embed/i.test(id)
      );
  } catch {
    return [];
  }
}

async function callGroqVision({ apiKey, imageBase64, mimeType }) {
  const preferred = (process.env.GROQ_MODEL || '').trim();
  const candidates = [
    ...(preferred ? [preferred] : []),
    ...(cachedGroqModel ? [cachedGroqModel] : []),
    'qwen/qwen3.8-27b',
    'meta-models/muse-spark-open',
  ];

  const tried = new Set();
  let lastErr = 'Groq Vision API request failed';

  const sendRequest = async (model, useJsonFormat = true) => {
    const body = {
      model,
      temperature: 0.1,
      max_tokens: 1500,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: RECEIPT_PROMPT },
            {
              type: 'image_url',
              image_url: {
                url: `data:${mimeType};base64,${imageBase64}`,
              },
            },
          ],
        },
      ],
    };
    if (useJsonFormat) {
      body.response_format = { type: 'json_object' };
    }

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  };

  const tryList = async (list) => {
    for (const model of list) {
      if (!model || tried.has(model)) continue;
      tried.add(model);

      let { res, data } = await sendRequest(model, true);
      // Retry without response_format if the model rejects JSON mode with vision
      if (!res.ok && res.status === 400 && /response_format|json_object/i.test(data?.error?.message || '')) {
        ({ res, data } = await sendRequest(model, false));
      }

      if (res.ok) {
        const rawText = data?.choices?.[0]?.message?.content || '';
        const parsed = extractJsonObject(rawText);
        if (parsed) {
          cachedGroqModel = model;
          return { ok: true, result: normalizeParsedReceipt(parsed, 'groq', model) };
        }
        lastErr = 'Groq returned non-JSON response';
      } else {
        lastErr = data?.error?.message || `Groq model ${model} returned HTTP ${res.status}`;
        if (res.status === 401 || res.status === 403) {
          return { ok: false, error: lastErr };
        }
      }
    }
    return { ok: false, error: lastErr };
  };

  let attempt = await tryList(candidates);
  if (!attempt.ok && !/invalid api key|unauthorized/i.test(attempt.error || '')) {
    const discovered = await discoverGroqVisionModels(apiKey);
    if (discovered.length > 0) {
      attempt = await tryList(discovered.slice(0, 6));
    }
  }
  return attempt;
}

// ---- GEMINI VISION ----

async function discoverGeminiFlashModels(apiKey) {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) return [];
    const data = await res.json();
    const models = (data.models || [])
      .filter(
        (m) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent') &&
          /gemini.*flash/i.test(m.name || '')
      )
      .map((m) => m.name.replace(/^models\//, ''))
      .filter((name) => !/embedding|tts|audio|live|thinking|image-generation/i.test(name));

    models.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    return models;
  } catch {
    return [];
  }
}

async function callGeminiVision({ apiKey, imageBase64, mimeType }) {
  const preferred = (process.env.GEMINI_MODEL || '').trim();
  const candidates = [
    ...(preferred ? [preferred] : []),
    ...(cachedGeminiModel ? [cachedGeminiModel] : []),
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-flash-latest',
  ];

  const tried = new Set();
  let lastErr = 'Gemini API request failed';

  const tryList = async (list) => {
    for (const model of list) {
      if (!model || tried.has(model)) continue;
      tried.add(model);

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                { text: RECEIPT_PROMPT },
                { inline_data: { mime_type: mimeType, data: imageBase64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema: GEMINI_RESPONSE_SCHEMA,
          },
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = extractJsonObject(rawText);
        if (parsed) {
          cachedGeminiModel = model;
          return { ok: true, result: normalizeParsedReceipt(parsed, 'gemini', model) };
        }
        lastErr = 'Gemini returned non-JSON response';
      } else {
        lastErr = data?.error?.message || `Gemini model ${model} returned HTTP ${res.status}`;
        if (res.status === 401 || res.status === 403 || /location is not supported/i.test(lastErr)) {
          return { ok: false, error: lastErr };
        }
      }
    }
    return { ok: false, error: lastErr };
  };

  let attempt = await tryList(candidates);
  if (!attempt.ok && !/api key|permission|unauthorized|location is not supported/i.test(attempt.error || '')) {
    const discovered = await discoverGeminiFlashModels(apiKey);
    if (discovered.length > 0) {
      attempt = await tryList(discovered.slice(0, 4));
    }
  }
  return attempt;
}

export const scanReceipt = asyncHandler(async (req, res) => {
  const groqKey = (process.env.GROQ_API_KEY || '').trim();
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (!groqKey && !geminiKey) {
    throw new AppError(
      'AI receipt scanner is not configured (set GROQ_API_KEY or GEMINI_API_KEY)',
      503
    );
  }

  const cleanBase64 = req.body.imageBase64.replace(/^data:[^;]+;base64,/, '');
  const mimeType = req.body.mimeType || 'image/jpeg';

  const errors = [];

  if (groqKey) {
    const groqAttempt = await callGroqVision({
      apiKey: groqKey,
      imageBase64: cleanBase64,
      mimeType,
    });
    if (groqAttempt.ok) {
      return res.json(groqAttempt.result);
    }
    errors.push(`Groq: ${groqAttempt.error}`);
  }

  if (geminiKey) {
    const geminiAttempt = await callGeminiVision({
      apiKey: geminiKey,
      imageBase64: cleanBase64,
      mimeType,
    });
    if (geminiAttempt.ok) {
      return res.json(geminiAttempt.result);
    }
    errors.push(`Gemini: ${geminiAttempt.error}`);
  }

  throw new AppError(errors.join(' | ') || 'AI receipt scan failed', 502);
});
