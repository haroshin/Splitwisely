import { useEffect, useState } from 'react';
import Modal from '../common/Modal';
import { roomsApi, getErrorMessage } from '../../api/client';
import { paiseToRupees, rupeesToPaise, toInputDate } from '../../utils/currency';

export default function RoomSettleModal({
  open,
  onClose,
  room,
  preset = null, // { fromUserId, toUserId, amountPaise }
  initialSettlement = null,
  onSettled,
}) {
  const isEditing = Boolean(initialSettlement);
  const members = room?.members || [];

  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [settledAt, setSettledAt] = useState(toInputDate());
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !room) return;
    setError('');
    if (initialSettlement) {
      setFromUserId(String(initialSettlement.fromUserId));
      setToUserId(String(initialSettlement.toUserId));
      setAmount(String(paiseToRupees(initialSettlement.amountPaise)));
      setPaymentMethod(initialSettlement.paymentMethod || 'UPI');
      setSettledAt(toInputDate(initialSettlement.settledAt));
      setNotes(initialSettlement.notes || '');
    } else if (preset) {
      setFromUserId(String(preset.fromUserId));
      setToUserId(String(preset.toUserId));
      setAmount(preset.amountPaise ? String(paiseToRupees(preset.amountPaise)) : '');
      setPaymentMethod('UPI');
      setSettledAt(toInputDate());
      setNotes('');
    } else {
      setFromUserId(members[0]?.userId ? String(members[0].userId) : '');
      setToUserId(members[1]?.userId ? String(members[1].userId) : '');
      setAmount('');
      setPaymentMethod('UPI');
      setSettledAt(toInputDate());
      setNotes('');
    }
  }, [open, room, preset, initialSettlement]);

  if (!room) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!fromUserId || !toUserId || fromUserId === toUserId) {
      setError('Choose two different roommates for payer and receiver');
      return;
    }
    const amountPaise = rupeesToPaise(amount);
    if (amountPaise <= 0) {
      setError('Enter an amount greater than ₹0');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        fromUserId,
        toUserId,
        amountPaise,
        paymentMethod,
        settledAt: `${settledAt}T12:00:00`,
        notes: notes.trim(),
      };
      if (isEditing) {
        await roomsApi.updateSettlement(room._id, initialSettlement._id, payload);
      } else {
        await roomsApi.createSettlement(room._id, payload);
      }
      onSettled?.();
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to record room settlement'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Room Settlement' : 'Record Room Payment'}
      subtitle="Updates everyone's room balances immediately"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Who Paid?</label>
            <select
              value={fromUserId}
              onChange={(e) => setFromUserId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
            >
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Paid To Whom?</label>
            <select
              value={toUserId}
              onChange={(e) => setToUserId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
            >
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (₹)</label>
          <input
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-bold"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Method</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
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
              className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm"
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
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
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
            className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Confirm Settlement'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

