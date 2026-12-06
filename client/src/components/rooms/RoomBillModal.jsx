import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import Modal from '../common/Modal';
import { roomsApi, getErrorMessage } from '../../api/client';
import {
  EXPENSE_CATEGORIES,
  formatMoney,
  rupeesToPaise,
  toInputDate,
} from '../../utils/currency';
import { useAuth } from '../../context/AuthContext';

export default function RoomBillModal({
  open,
  onClose,
  room,
  initialBill = null,
  onSaved,
}) {
  const { user } = useAuth();
  const isEditing = Boolean(initialBill);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Vegetables & Meat');
  const [paidByUserId, setPaidByUserId] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(toInputDate());
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState([
    { name: '', amount: '' },
    { name: '', amount: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !room) return;
    setError('');
    if (initialBill) {
      setTitle(initialBill.title || '');
      setCategory(initialBill.category || 'Groceries');
      setPaidByUserId(initialBill.paidByUserId || user?.id || room.members?.[0]?.userId || '');
      setPurchaseDate(toInputDate(initialBill.purchaseDate));
      setNotes(initialBill.notes || '');
    } else {
      setTitle('');
      setCategory('Vegetables & Meat');
      setPaidByUserId(user?.id || room.members?.[0]?.userId || '');
      setPurchaseDate(toInputDate());
      setNotes('');
      setItems([
        { name: '', amount: '' },
        { name: '', amount: '' },
      ]);
    }
  }, [open, room, initialBill, user]);

  if (!room) return null;

  const updateItem = (idx, field, val) => {
    setItems((prev) => prev.map((row, i) => (i === idx ? { ...row, [field]: val } : row)));
  };
  const addRow = () => setItems((prev) => [...prev, { name: '', amount: '' }]);
  const removeRow = (idx) =>
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));

  const totalPaise = items.reduce((sum, row) => sum + rupeesToPaise(row.amount), 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (isEditing) {
      setSaving(true);
      try {
        const data = await roomsApi.updateBill(room._id, initialBill._id, {
          title: title.trim(),
          category,
          paidByUserId,
          purchaseDate: `${purchaseDate}T12:00:00`,
          notes: notes.trim(),
        });
        onSaved?.(data.bill);
        onClose?.();
      } catch (err) {
        setError(getErrorMessage(err, 'Failed to update room bill'));
      } finally {
        setSaving(false);
      }
      return;
    }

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
      const data = await roomsApi.createBill(room._id, {
        title: title.trim(),
        category,
        paidByUserId,
        purchaseDate: `${purchaseDate}T12:00:00`,
        notes: notes.trim(),
        items: validItems,
      });
      onSaved?.(data.bill);
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create room bill'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Room Bill' : `New Shared Bill — ${room.name}`}
      subtitle={
        isEditing
          ? 'Update title, payer, category, date, or notes'
          : 'Pick who paid and add items — split partially as roommates use them'
      }
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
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
            placeholder="e.g., Weekly Groceries, Meat & Veggies, Water Cans"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Who Paid?</label>
            <select
              value={paidByUserId}
              onChange={(e) => setPaidByUserId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              {(room.members || []).map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name} {m.userId === user?.id ? '(You)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
            <input
              type="date"
              required
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
          </div>
        </div>

        {!isEditing && (
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-slate-700">Bill Items</label>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add item
              </button>
            </div>

            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {items.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={row.name}
                    onChange={(e) => updateItem(idx, 'name', e.target.value)}
                    placeholder={`Item ${idx + 1} (e.g. Mango)`}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                  <div className="relative w-24 sm:w-32 shrink-0">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">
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
                      className="w-full pl-6 pr-2 py-2 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    disabled={items.length <= 1}
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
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
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Notes <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Store or notes..."
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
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
            disabled={saving}
            className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Save Room Bill'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

