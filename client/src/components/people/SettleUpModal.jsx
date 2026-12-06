import { useEffect, useState } from 'react';
import Modal from '../common/Modal';
import { peopleApi, getErrorMessage } from '../../api/client';
import { formatMoney, paiseToRupees, rupeesToPaise, toInputDate } from '../../utils/currency';

export default function SettleUpModal({
  open,
  onClose,
  person,
  pendingPaise = 0,
  initialSettlement = null,
  onSettled,
}) {
  const isEditing = Boolean(initialSettlement);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [settledAt, setSettledAt] = useState(toInputDate());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialSettlement) {
      setAmount(String(paiseToRupees(initialSettlement.amountPaise)));
      setPaymentMethod(initialSettlement.paymentMethod || 'UPI');
      setSettledAt(toInputDate(initialSettlement.settledAt));
      setNotes(initialSettlement.notes || '');
    } else {
      setAmount(pendingPaise > 0 ? String(paiseToRupees(pendingPaise)) : '');
      setPaymentMethod('UPI');
      setSettledAt(toInputDate());
      setNotes('');
    }
  }, [open, pendingPaise, initialSettlement]);

  if (!person) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const amountPaise = rupeesToPaise(amount);
    if (amountPaise <= 0) {
      setError('Enter a valid amount greater than ₹0');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        amountPaise,
        paymentMethod,
        settledAt: `${settledAt}T12:00:00`,
        notes: notes.trim(),
      };
      if (isEditing) {
        await peopleApi.updateSettlement(initialSettlement._id, payload);
      } else {
        await peopleApi.settle(person._id, payload);
      }
      onSettled?.();
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save payment'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? `Edit Payment — ${person.name}` : `Record Payment from ${person.name}`}
      subtitle={`Current pending balance: ${formatMoney(Math.max(0, pendingPaise))}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-slate-700">Amount Received (₹)</label>
            {!isEditing && pendingPaise > 0 && (
              <button
                type="button"
                onClick={() => setAmount(String(paiseToRupees(pendingPaise)))}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
              >
                Full pending ({formatMoney(pendingPaise)})
              </button>
            )}
          </div>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Method</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            >
              <option value="UPI">UPI</option>
              <option value="CASH">Cash</option>
              <option value="BANK">Bank Transfer</option>
              <option value="OTHER">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
            <input
              type="date"
              required
              value={settledAt}
              onChange={(e) => setSettledAt(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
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
            placeholder="e.g., GPay transfer"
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
            {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Confirm Payment'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
