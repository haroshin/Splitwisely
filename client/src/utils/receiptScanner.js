import { parseReceiptText } from './receiptParser';

/**
 * Enhances a receipt image on an offscreen canvas (resize + grayscale + contrast boost)
 * so Tesseract.js reads thermal receipts and phone photos much more accurately.
 */
async function preprocessReceiptImage(file) {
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

    // Convert to high-contrast grayscale to make printed receipt ink pop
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

/**
 * Dynamically loads tesseract.js (code-split so initial app load stays fast),
 * runs on-device OCR on the receipt photo, and returns structured bill items.
 */
export async function scanReceiptImage(file, onProgress) {
  onProgress?.({ status: 'Enhancing receipt image...', progress: 10 });
  const processedBlob = await preprocessReceiptImage(file);

  onProgress?.({ status: 'Loading OCR engine...', progress: 20 });
  const { createWorker } = await import('tesseract.js');

  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        const pct = Math.round(30 + (m.progress || 0) * 65);
        onProgress?.({ status: 'Reading items & prices...', progress: pct });
      } else if (m.status) {
        onProgress?.({ status: 'Preparing OCR model...', progress: 25 });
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
      rawText: text || '',
      ...parsed,
    };
  } finally {
    await worker.terminate();
  }
}

