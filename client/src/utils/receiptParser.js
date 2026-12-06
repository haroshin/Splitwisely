const SKIP_LINE_REGEX =
  /\b(sub\s*total|subtotal|grand\s*total|net\s*total|total\s*amount|total\s*qty|total\s*items|total\s*payable|amount\s*payable|to\s*pay|bill\s*total|final\s*total|^total\b|cgst|sgst|igst|gst\b|gstin|fssai|vat\b|tax\b|round\s*off|rounding|discount|savings|you\s*saved|coupon|promo|delivery\s*fee|handling\s*charge|packing\s*charge|platform\s*fee|cash\b|change\b|balance\b|upi\b|card\b|paid\b|payment|invoice|receipt|bill\s*no|order\s*id|order\s*#|date\b|time\b|phone|tel\b|mob\b|thank\s*you|visit\s*again|welcome|www\.|http|@|qty\s+rate|item\s+qty|particulars|description\s+qty|hsn\b)\b/i;

const KNOWN_STORES = [
  { match: /blinkit/i, name: 'Blinkit Groceries', category: 'Groceries' },
  { match: /zepto/i, name: 'Zepto Groceries', category: 'Groceries' },
  { match: /instamart/i, name: 'Swiggy Instamart', category: 'Groceries' },
  { match: /bigbasket|bb\s*now/i, name: 'BigBasket', category: 'Groceries' },
  { match: /dmart|d-mart/i, name: 'DMart', category: 'Groceries' },
  { match: /reliance\s*(fresh|smart|retail)/i, name: 'Reliance Fresh', category: 'Groceries' },
  { match: /lulu/i, name: 'LuLu Hypermarket', category: 'Groceries' },
  { match: /more\s*(supermarket|megastore|retail)/i, name: 'More Supermarket', category: 'Groceries' },
  { match: /licious|fresh\s*to\s*home/i, name: 'Meat & Fish Order', category: 'Vegetables & Meat' },
  { match: /swiggy|zomato/i, name: 'Food Order', category: 'Food & Dining' },
];

const MEAT_VEG_KEYWORDS =
  /\b(chicken|mutton|fish|prawn|beef|pork|egg|eggs|mango|tomato|onion|potato|carrot|beans|chilli|coriander|ginger|garlic|banana|apple|orange|spinach|cabbage|cauliflower|brinjal|okra|lady\s*finger|lemon|cucumber|veg|vegetable|meat|fruit)\b/i;

function normalizeLine(raw) {
  return raw
    .replace(/[|¦]/g, ' ')
    .replace(/\u20B9/g, '₹')
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePriceToken(token) {
  if (!token) return null;
  const cleaned = token
    .replace(/[₹$€]/g, '')
    .replace(/^(?:rs\.?|inr)\s*/i, '')
    .replace(/\/-$/, '')
    .replace(/,/g, '')
    .trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const val = Number(cleaned);
  // Ignore unrealistic receipt item values (e.g. phone numbers, PIN codes, ₹0)
  if (!Number.isFinite(val) || val <= 0 || val > 50000) return null;
  return Math.round(val * 100) / 100;
}

function cleanItemName(name) {
  return name
    // Strip leading serial numbers or bullets like "1.", "2)", "•", "-"
    .replace(/^[\s•*\-–—]+/, '')
    .replace(/^\d{1,2}[.)]\s+/, '')
    // Strip trailing quantity/rate columns like "2 x 50", "1kg", "500g", "2 pcs" when hanging at end with punctuation
    .replace(/\s+\d+(?:\.\d+)?\s*[xX×]\s*\d+(?:\.\d+)?\s*$/, '')
    .replace(/[-:–—.,\s]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectDate(text) {
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2}|\d{2})\b/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 2020 && year <= 2035) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  // YYYY-MM-DD
  const ymd = text.match(/\b(20\d{2})[/-](\d{1,2})[/-](\d{1,2})\b/);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return null;
}

/**
 * Parses raw OCR text (from Tesseract.js or pasted from Google Lens)
 * into structured Splitwisely bill fields: { title, category, purchaseDate, items }.
 */
export function parseReceiptText(rawText = '') {
  const lines = rawText
    .split(/\r?\n/)
    .map(normalizeLine)
    .filter((line) => line.length >= 2);

  // Detect store title & category
  let title = '';
  let category = 'Groceries';
  const fullText = lines.join('\n');

  for (const store of KNOWN_STORES) {
    if (store.match.test(fullText)) {
      title = store.name;
      category = store.category;
      break;
    }
  }

  const purchaseDate = detectDate(fullText);

  const items = [];
  const priceOnlyRegex = /^(?:₹|rs\.?|inr)?\s*(\d{1,5}(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:\/-)?$/i;
  // Matches item name followed by optional qty/unit/rate and final amount at end of line
  const itemWithTrailingPriceRegex =
    /^(.+?)\s+(?:₹|rs\.?|inr)?\s*(\d{1,5}(?:,\d{3})*(?:\.\d{1,2})?)\s*(?:\/-)?$/i;
  // Matches compact format like "Mango 100rs" or "Chicken 200/-"
  const itemWithSuffixRsRegex =
    /^(.+?)\s+(\d{1,5}(?:\.\d{1,2})?)\s*(?:rs\.?|inr|\/-)\b/i;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Skip totals, taxes, headers, phone numbers, dates
    if (SKIP_LINE_REGEX.test(line)) continue;
    if (/^\+?\d[\d\s\-()]{7,}$/.test(line)) continue; // phone number / barcode

    // Case 1: Single line with item + trailing price (e.g., "Chicken 200", "Tomato 1kg ₹30.00", "Mango 100rs")
    let match = line.match(itemWithSuffixRsRegex) || line.match(itemWithTrailingPriceRegex);
    if (match) {
      let rawName = match[1];
      let amount = parsePriceToken(match[2]);

      // Handle multi-column supermarket rows like "CHICKEN 1.00 200.00 200.00" (qty rate amount)
      // Strip trailing numeric columns (qty/rate/MRP) from rawName
      const multiColMatch = rawName.match(/^(.+?)(?:\s+(?:₹|rs\.?)?\d+(?:\.\d{1,2})?){1,3}$/i);
      if (multiColMatch && /[a-zA-Z]{2,}/.test(multiColMatch[1])) {
        rawName = multiColMatch[1];
      }

      const name = cleanItemName(rawName);
      if (amount && name.length >= 2 && /[a-zA-Z]/.test(name) && !SKIP_LINE_REGEX.test(name)) {
        items.push({ name, amount: String(amount) });
        continue;
      }
    }

    // Case 2: Two-line delivery app format (Blinkit / Zepto / Instamart):
    // Line i: "Fresh Farm Tomatoes (500 g)"
    // Line i+1: "₹30" or "₹45 ₹30" (strikethrough MRP then selling price)
    const nextLine = lines[i + 1];
    if (nextLine && /[a-zA-Z]{2,}/.test(line) && !priceOnlyRegex.test(line)) {
      // Check if next line is just 1 or 2 prices (e.g. "₹30" or "₹40 ₹30")
      const multiPrice = nextLine.match(
        /^(?:₹|rs\.?|inr)?\s*(\d{1,5}(?:\.\d{1,2})?)(?:\s+(?:₹|rs\.?|inr)?\s*(\d{1,5}(?:\.\d{1,2})?))?\s*(?:\/-)?$/i
      );
      if (multiPrice) {
        // If two prices on same line (MRP + final price), pick the lower/last price
        const p1 = parsePriceToken(multiPrice[1]);
        const p2 = multiPrice[2] ? parsePriceToken(multiPrice[2]) : null;
        const chosen = p2 && p1 ? Math.min(p1, p2) : p2 || p1;
        const name = cleanItemName(line);
        if (chosen && name.length >= 2 && !SKIP_LINE_REGEX.test(name)) {
          items.push({ name, amount: String(chosen) });
          i += 1; // consume nextLine
          continue;
        }
      }
    }
  }

  // Pick a fallback title from top non-numeric header line if no known store matched
  if (!title) {
    const headerCandidate = lines.slice(0, 3).find(
      (l) =>
        l.length >= 3 &&
        l.length <= 45 &&
        /[a-zA-Z]{3,}/.test(l) &&
        !SKIP_LINE_REGEX.test(l) &&
        !items.some((it) => l.toLowerCase().includes(it.name.toLowerCase()))
    );
    title = headerCandidate ? cleanItemName(headerCandidate) : 'Scanned Bill';
  }

  // Refine category if most items look like vegetables / meat
  if (category === 'Groceries' && items.length > 0) {
    const vegMeatHits = items.filter((it) => MEAT_VEG_KEYWORDS.test(it.name)).length;
    if (vegMeatHits >= Math.ceil(items.length / 2)) {
      category = 'Vegetables & Meat';
    }
  }

  return {
    title,
    category,
    purchaseDate,
    items,
  };
}

