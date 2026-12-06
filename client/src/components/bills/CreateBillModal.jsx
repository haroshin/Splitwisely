import { useEffect, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Camera,
  ImageUp,
  ClipboardPaste,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import Modal from '../common/Modal';
import { billsApi, getErrorMessage } from '../../api/client';
import {
  EXPENSE_CATEGORIES,
  formatMoney,
  rupeesToPaise,
  toInputDate,
} from '../../utils/currency';
import { scanReceiptImage } from '../../utils/receiptScanner';
import { parseReceiptText } from '../../utils/receiptParser';

export default function CreateBillModal({ open, onClose, onCreated }) {
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Vegetables & Meat');
  const [purchaseDate, setPurchaseDate] = useState(toInputDate());
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([
    { name: '', amount: '' },
    { name: '', amount: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // OCR / Scanner state
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ status: '', progress: 0 });
  const [scanNotice, setScanNotice] = useState('');
  const [rawOcrText, setRawOcrText] = useState('');
  const [showRawText, setShowRawText] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');

  // Paste text (from Google Lens / WhatsApp) state
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setTitle('');
    setCategory('Vegetables & Meat');
    setPurchaseDate(toInputDate());
    setNotes('');
    setItems([
      { name: '', amount: '' },
      { name: '', amount: '' },
    ]);
    setScanning(false);
    setScanProgress({ status: '', progress: 0 });
    setScanNotice('');
    setRawOcrText('');
    setShowRawText(false);
    setPasteMode(false);
    setPasteText('');
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return '';
    });
  }, [open]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const applyParsedResult = (parsed, rawText = '') => {
    setRawOcrText(rawText);
    if (parsed.title && !title.trim()) {
      setTitle(parsed.title);
    }
    if (parsed.category) {
      setCategory(parsed.category);
    }
    if (parsed.purchaseDate) {
      setPurchaseDate(parsed.purchaseDate);
    }

    if (parsed.items.length > 0) {
      setItems(parsed.items);
      const engineLabel =
        parsed.engine === 'groq'
          ? 'via Groq AI Vision'
          : parsed.engine === 'gemini'
            ? `via Gemini AI (${parsed.model || 'Flash'})`
            : parsed.engine === 'ocr'
              ? 'via on-device OCR'
              : 'from pasted text';
      setScanNotice(
        `Extracted ${parsed.items.length} ${parsed.items.length === 1 ? 'item' : 'items'} ${engineLabel} — review or edit below before saving.`
      );
      setError(parsed.geminiError ? `Note: AI Vision skipped (${parsed.geminiError})` : '');
    } else {
      setScanNotice('');
      setError(
        parsed.geminiError
          ? `AI Vision error: ${parsed.geminiError}. On-device OCR also couldn't detect clear item prices.`
          : 'Could not detect clear item + price lines. Try a brighter close-up photo, or copy the text with Google Lens and tap "Paste Text".'
      );
      if (rawText) setShowRawText(true);
    }
  };

  const handleImageSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow selecting the same file again
    if (!file) return;

    setError('');
    setScanNotice('');
    setPasteMode(false);
    setScanning(true);
    setScanProgress({ status: 'Preparing image...', progress: 5 });

    const url = URL.createObjectURL(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });

    try {
      const result = await scanReceiptImage(file, setScanProgress);
      applyParsedResult(result, result.rawText);
    } catch (err) {
      setError(err?.message || 'Failed to scan receipt photo');
    } finally {
      setScanning(false);
    }
  };

  const handleExtractPastedText = () => {
    if (!pasteText.trim()) return;
    setError('');
    const parsed = parseReceiptText(pasteText);
    applyParsedResult(parsed, pasteText);
    if (parsed.items.length > 0) {
      setPasteMode(false);
    }
  };

  const updateItem = (idx, field, val) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
  };

  const addRow = () => setItems((prev) => [...prev, { name: '', amount: '' }]);

  const removeRow = (idx) => {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const totalPaise = items.reduce((sum, row) => sum + rupeesToPaise(row.amount), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const validItems = items
      .map((row) => ({
        name: row.name.trim(),
        totalAmountPaise: rupeesToPaise(row.amount),
      }))
      .filter((row) => row.name && row.totalAmountPaise > 0);

    if (validItems.length === 0) {
      setError('Add at least one item with a name and valid amount');
      return;
    }

    setSaving(true);
    try {
      const data = await billsApi.create({
        title: title.trim() || 'Scanned Bill',
        category,
        purchaseDate: `${purchaseDate}T12:00:00`,
        notes: notes.trim(),
        items: validItems,
      });
      onCreated?.(data.bill);
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create bill'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New Itemized Bill"
      subtitle="Scan a bill photo, upload a screenshot, or type items manually"
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Hidden file inputs for mobile camera & gallery */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleImageSelected}
          className="hidden"
        />
        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageSelected}
          className="hidden"
        />

        {/* Quick Bill Scanner Card */}
        <div className="rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50/70 border border-emerald-200/80 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              Auto-Fill from Bill Photo or Google Lens
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white text-emerald-700 border border-emerald-200">
              AI Vision + OCR
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={scanning}
              onClick={() => cameraInputRef.current?.click()}
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl bg-white hover:bg-emerald-50 active:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold shadow-2xs disabled:opacity-50 cursor-pointer"
            >
              <Camera className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Take Photo</span>
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => galleryInputRef.current?.click()}
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl bg-white hover:bg-emerald-50 active:bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold shadow-2xs disabled:opacity-50 cursor-pointer"
            >
              <ImageUp className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Upload Bill</span>
            </button>
            <button
              type="button"
              disabled={scanning}
              onClick={() => setPasteMode((v) => !v)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-bold shadow-2xs disabled:opacity-50 cursor-pointer ${
                pasteMode
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-white hover:bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <ClipboardPaste
                className={`w-4 h-4 shrink-0 ${pasteMode ? 'text-white' : 'text-emerald-600'}`}
              />
              <span>Paste Text</span>
            </button>
          </div>

          {/* Live OCR Progress */}
          {scanning && (
            <div className="bg-white rounded-xl border border-emerald-200 p-3 flex items-center gap-3">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Bill preview"
                  className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-800 mb-1.5">
                  <span className="inline-flex items-center gap-1.5 truncate">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    {scanProgress.status || 'Scanning bill...'}
                  </span>
                  <span>{scanProgress.progress}%</span>
                </div>
                <div className="h-2 rounded-full bg-emerald-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 transition-all duration-200"
                    style={{ width: `${Math.max(8, scanProgress.progress)}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Paste Google Lens / WhatsApp Text Drawer */}
          {pasteMode && !scanning && (
            <div className="bg-white rounded-xl border border-emerald-200 p-3 space-y-2">
              <p className="text-[11px] text-slate-600">
                Copy bill text from <strong>Google Lens</strong> or a grocery app and paste below:
              </p>
              <textarea
                rows={4}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={'Mango 100\nChicken 200\nTomato 30'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPasteMode(false)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={handleExtractPastedText}
                  disabled={!pasteText.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                >
                  Extract Items
                </button>
              </div>
            </div>
          )}

          {/* Scan Result Notice + Raw Text Toggle */}
          {scanNotice && !scanning && (
            <div className="bg-white rounded-xl border border-emerald-200 px-3 py-2 text-xs text-emerald-800 font-semibold flex items-center justify-between gap-2">
              <span>{scanNotice}</span>
              {rawOcrText && (
                <button
                  type="button"
                  onClick={() => setShowRawText((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-500 hover:text-slate-800 shrink-0 cursor-pointer"
                >
                  Raw text
                  {showRawText ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          )}

          {showRawText && rawOcrText && (
            <pre className="bg-slate-900 text-slate-200 text-[11px] font-mono p-3 rounded-xl max-h-36 overflow-y-auto whitespace-pre-wrap break-words">
              {rawOcrText}
            </pre>
          )}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Bill Title</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Today's Vegetables & Meat, Blinkit Order"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Purchase Date</label>
            <input
              type="date"
              required
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-slate-700">
              Bill Items{' '}
              <span className="text-slate-400 font-normal">
                (e.g., Mango 100, Chicken 200, Tomato 30)
              </span>
            </label>
            <button
              type="button"
              onClick={addRow}
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add item
            </button>
          </div>

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {items.map((row, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) => updateItem(idx, 'name', e.target.value)}
                  placeholder={`Item ${idx + 1} (e.g. Mango)`}
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                />
                <div className="relative w-24 sm:w-32 shrink-0">
                  <span className="absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
                    ₹
                  </span>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    value={row.amount}
                    onChange={(e) => updateItem(idx, 'amount', e.target.value)}
                    placeholder="0"
                    className="w-full pl-6 sm:pl-7 pr-2 sm:pr-3 py-2 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  disabled={items.length <= 1}
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                  aria-label="Remove item"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="mt-3 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-100 flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800">Total Bill Amount</span>
            <span className="text-base font-extrabold text-emerald-700">
              {formatMoney(totalPaise)}
            </span>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Notes <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Shop name or notes..."
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || scanning}
            className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            {saving ? 'Creating...' : 'Save to Active Bills'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
