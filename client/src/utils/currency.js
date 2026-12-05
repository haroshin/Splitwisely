export const EXPENSE_CATEGORIES = [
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

export const CATEGORY_COLORS = {
  Groceries: '#059669',
  'Vegetables & Meat': '#10b981',
  'Food & Dining': '#f59e0b',
  Household: '#0284c7',
  Transport: '#6366f1',
  'Bills & Utilities': '#ef4444',
  Shopping: '#ec4899',
  Health: '#14b8a6',
  Entertainment: '#8b5cf6',
  Other: '#64748b',
};

export function paiseToRupees(paise = 0) {
  return Number(paise || 0) / 100;
}

export function rupeesToPaise(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num * 100);
}

export function formatMoney(paise = 0, currency = 'INR') {
  const amount = paiseToRupees(paise);
  const symbol = currency === 'USD' ? '$' : currency === 'EUR' ? '€' : '₹';
  const absFormatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount));
  return `${amount < 0 ? '-' : ''}${symbol}${absFormatted}`;
}

export function formatDateShort(dateInput) {
  if (!dateInput) return '';
  return new Date(dateInput).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function toInputDate(dateInput = new Date()) {
  const d = new Date(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function shiftDateByPeriod(dateStr, period, direction) {
  const d = new Date(`${dateStr}T12:00:00`);
  if (period === 'daily') d.setDate(d.getDate() + direction);
  else if (period === 'weekly') d.setDate(d.getDate() + 7 * direction);
  else if (period === 'monthly') d.setMonth(d.getMonth() + direction);
  else if (period === 'yearly') d.setFullYear(d.getFullYear() + direction);
  return toInputDate(d);
}

export function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';
}

