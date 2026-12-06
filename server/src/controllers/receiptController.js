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
Extract the purchased line items from this receipt image as strict JSON.

Rules:
- Extract every individual purchased product/item and its final line price in INR (rupees, number).
- If an item shows both MRP (crossed out / higher) and selling price (lower), use the actual selling price paid.
- If quantity > 1 (e.g. 2 x ₹40 = ₹80), use the final line total (80).
- DO NOT include summary rows such as Subtotal, Grand Total, Total, Tax, CGST, SGST, GST, Round Off, Discount, Savings, Cash Paid, Change, or Balance as items.
- Keep item names short, clean, and human-readable (e.g. "Mango", "Chicken Curry Cut", "Tomato").
- Pick the best matching category from: ${ALLOWED_CATEGORIES.join(', ')}.
- If a date is visible on the receipt, format purchaseDate as YYYY-MM-DD, otherwise return an empty string "".
- Give a short, clean store or bill title (e.g., "Blinkit Groceries", "Fresh Mart", "Vegetables & Meat").`;

const RESPONSE_SCHEMA = {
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

let cachedWorkingModel = null;

async function discoverFlashModels(apiKey) {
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

    // Prefer newest version numbers first (reverse lexicographical works well for gemini-3.x > gemini-2.5)
    models.sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    return models;
  } catch {
    return [];
  }
}

async function callGeminiModel({ apiKey, model, imageBase64, mimeType }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: RECEIPT_PROMPT },
            {
              inline_data: {
                mime_type: mimeType,
                data: imageBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    }),
  });

  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, data };
}

export const scanReceipt = asyncHandler(async (req, res) => {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new AppError('Gemini AI scanner is not configured (missing GEMINI_API_KEY)', 503);
  }

  const cleanBase64 = req.body.imageBase64.replace(/^data:[^;]+;base64,/, '');
  const mimeType = req.body.mimeType || 'image/jpeg';

  const preferredModel = (process.env.GEMINI_MODEL || '').trim();
  const initialCandidates = [
    ...(preferredModel ? [preferredModel] : []),
    ...(cachedWorkingModel ? [cachedWorkingModel] : []),
    'gemini-3.8-flash',
    'gemini-2.5-flash',
    'gemini-flash-latest',
  ];

  const tried = new Set();
  let lastErrorMsg = 'Gemini API request failed';
  let resultData = null;
  let usedModel = '';

  const tryList = async (list) => {
    for (const model of list) {
      if (!model || tried.has(model)) continue;
      tried.add(model);

      const attempt = await callGeminiModel({
        apiKey,
        model,
        imageBase64: cleanBase64,
        mimeType,
      });

      if (attempt.ok) {
        resultData = attempt.data;
        usedModel = model;
        cachedWorkingModel = model;
        return true;
      }

      lastErrorMsg =
        attempt.data?.error?.message || `Gemini model ${model} returned HTTP ${attempt.status}`;

      // Stop immediately on invalid API key (400/401/403 with API key error)
      if (attempt.status === 401 || attempt.status === 403) {
        return false;
      }
    }
    return false;
  };

  let succeeded = await tryList(initialCandidates);
  if (!succeeded && !/api key|permission|unauthorized/i.test(lastErrorMsg)) {
    // Auto-discover available Gemini Flash models for this key
    const discovered = await discoverFlashModels(apiKey);
    if (discovered.length > 0) {
      succeeded = await tryList(discovered.slice(0, 5));
    }
  }

  if (!succeeded || !resultData) {
    throw new AppError(lastErrorMsg, 502);
  }

  const rawText = resultData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!rawText) {
    throw new AppError('Gemini returned an empty response for this receipt', 502);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new AppError('Could not parse structured receipt JSON from Gemini', 502);
  }

  const normalizedItems = (Array.isArray(parsed.items) ? parsed.items : [])
    .map((item) => ({
      name: String(item?.name || '').trim().slice(0, 80),
      amount: Math.round(Number(item?.amount || 0) * 100) / 100,
    }))
    .filter((item) => item.name.length > 0 && Number.isFinite(item.amount) && item.amount > 0)
    .map((item) => ({
      name: item.name,
      amount: String(item.amount),
    }));

  const category = ALLOWED_CATEGORIES.includes(parsed.category) ? parsed.category : 'Groceries';
  const purchaseDate = /^\d{4}-\d{2}-\d{2}$/.test(parsed.purchaseDate || '')
    ? parsed.purchaseDate
    : null;

  res.json({
    engine: 'gemini',
    model: usedModel,
    title: String(parsed.title || 'Scanned Bill').trim().slice(0, 120),
    category,
    purchaseDate,
    items: normalizedItems,
  });
});
