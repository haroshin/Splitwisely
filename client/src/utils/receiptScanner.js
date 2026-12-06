import { billsApi } from '../api/client';
import { parseReceiptText } from './receiptParser';

/**
 * Compresses & resizes a receipt photo into a clean JPEG data URL (under ~300 KB)
 * for fast Gemini Vision upload, even on mobile 4G networks.
 */
async function compressImageToBase64(file) {
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image'));
      el.src = imageUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    const imageBase64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
    return { imageBase64, mimeType: 'image/jpeg' };
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

/**
 * Enhances a receipt image on an offscreen canvas (resize + grayscale + contrast boost)
 * for on-device Tesseract.js OCR fallback.
 */
async function preprocessForOcr(file) {
  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image'));
      el.src = imageUrl;
    });

    const maxDim = 1800;
    const scale = Math.min(1.5, maxDim / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, width, height);

    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;

    const contrast = 1.45;
    const intercept = 128 * (1 - contrast);
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const boosted = Math.max(0, Math.min(255, gray * contrast + intercept));
      data[i] = boosted;
      data[i + 1] = boosted;
      data[i + 2] = boosted;
    }
    ctx.putImageData(imgData, 0, 0);

    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

async function runLocalOcrFallback(file, onProgress) {
  onProgress?.({ status: 'Enhancing receipt for on-device OCR...', progress: 30 });
  const processedBlob = await preprocessForOcr(file);

  onProgress?.({ status: 'Loading on-device OCR...', progress: 40 });
  const { createWorker } = await import('tesseract.js');

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        const pct = Math.round(45 + (m.progress || 0) * 50);
        onProgress?.({ status: 'Reading items & prices (OCR)...', progress: pct });
      }
    },
  });

  try {
    const {
      data: { text },
    } = await worker.recognize(processedBlob || file);
    onProgress?.({ status: 'Extracting bill items...', progress: 98 });
    const parsed = parseReceiptText(text || '');
    return {
      engine: 'ocr',
      rawText: text || '',
      ...parsed,
    };
  } finally {
    await worker.terminate();
  }
}

/**
 * Hybrid Bill Scanner:
 * 1. Tries Gemini Vision AI on the backend (high accuracy on thermal, crumpled, handwritten & app receipts).
 * 2. Automatically falls back to on-device Tesseract.js OCR if GEMINI_API_KEY is not configured or unavailable.
 */
export async function scanReceiptImage(file, onProgress) {
  onProgress?.({ status: 'Optimizing receipt photo...', progress: 15 });
  const { imageBase64, mimeType } = await compressImageToBase64(file);

  try {
    onProgress?.({ status: 'Reading bill with AI Vision...', progress: 55 });
    const aiResult = await billsApi.scanReceipt({ imageBase64, mimeType });
    onProgress?.({ status: 'Done!', progress: 100 });
    return {
      engine: aiResult.engine || 'ai',
      model: aiResult.model || 'AI Vision',
      rawText: '',
      title: aiResult.title || 'Scanned Bill',
      category: aiResult.category || 'Groceries',
      purchaseDate: aiResult.purchaseDate || null,
      items: aiResult.items || [],
    };
  } catch (err) {
    const status = err?.response?.status;
    const serverMsg = err?.response?.data?.message || err?.message || '';
    // Fallback cleanly to on-device OCR when Gemini is not configured (503) or unreachable
    if (status === 503 || status === 502 || !status) {
      const fallback = await runLocalOcrFallback(file, onProgress);
      return {
        ...fallback,
        fallbackFromGemini: status !== 503,
        geminiError: status !== 503 ? serverMsg : '',
      };
    }
    throw err;
  }
}
