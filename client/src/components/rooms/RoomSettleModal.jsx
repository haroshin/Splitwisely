import { useEffect, useState } from 'react';
import Modal from '../common/Modal';
import { roomsApi, getErrorMessage } from '../../api/client';
import { paiseToRupees, rupeesToPaise, toInputDate } from '../../utils/currency';
import { useAuth } from '../../context/AuthContext';

export default function RoomSettleModal({
  open,
  onClose,
  room,
  preset = null, // { fromUserId, toUserId, amountPaise }
  initialSettlement = null,
  onSettled,
}) {
  const { user } = useAuth();
  const isEditing = Boolean(initialSettlement);
  const otherMembers = (room?.members || []).filter(
    (m) => String(m.userId) !== String(user?.id)
  );

  const [fromUserId, setFromUserId] = useState('');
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
      setAmount(String(paiseToRupees(initialSettlement.amountPaise)));
      setPaymentMethod(initialSettlement.paymentMethod || 'UPI');
      setSettledAt(toInputDate(initialSettlement.settledAt));
      setNotes(initialSettlement.notes || '');
    } else if (preset) {
      setFromUserId(String(preset.fromUserId));
      setAmount(preset.amountPaise ? String(paiseToRupees(preset.amountPaise)) : '');
      setPaymentMethod('UPI');
      setSettledAt(toInputDate());
      setNotes('');
    } else {
      setFromUserId(otherMembers[0]?.userId ? String(otherMembers[0].userId) : '');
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
    if (!fromUserId) {
      setError('Select the roommate who paid you');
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
        toUserId: String(user.id),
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
      setError(getErrorMessage(err, 'Failed to confirm payment'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Received Payment' : 'Confirm Payment Received'}
      subtitle="Only the person receiving the money can mark a payment as done"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Who Paid You?
            </label>
            {otherMembers.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No other roommates in this room yet.</p>
            ) : (
              <select
                value={fromUserId}
                onChange={(e) => setFromUserId(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold bg-white"
              >
                {otherMembers.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Received By
            </label>
            <div className="w-full px-3 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm font-bold">
              {user?.name} (You)
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Amount Received (₹)
          </label>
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
            placeholder="e.g., Received via GPay"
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
            disabled={saving || otherMembers.length === 0}
            className="w-full sm:w-auto px-5 py-2.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-semibold shadow-sm cursor-pointer"
          >
            {saving ? 'Saving...' : isEditing ? 'Save Changes' : 'Confirm Received'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
