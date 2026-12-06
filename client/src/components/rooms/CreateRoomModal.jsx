import { useEffect, useState } from 'react';
import { Copy, Check, KeyRound, ArrowRight } from 'lucide-react';
import Modal from '../common/Modal';
import { roomsApi, getErrorMessage } from '../../api/client';

const ROOM_TYPES = [
  { id: 'HOSTEL', label: 'Hostel Room' },
  { id: 'FLAT', label: 'Flat / Apartment' },
  { id: 'VILLA', label: 'Villa / House' },
  { id: 'TRIP', label: 'Group Trip' },
  { id: 'OTHER', label: 'Other Group' },
];

export default function CreateRoomModal({ open, onClose, onCreated }) {
  const [name, setName] = useState('');
  const [roomType, setRoomType] = useState('FLAT');
  const [passcode, setPasscode] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [createdRoom, setCreatedRoom] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setName('');
    setRoomType('FLAT');
    setPasscode('');
    setDescription('');
    setCreatedRoom(null);
    setCopied(false);
  }, [open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (passcode.trim().length < 4) {
      setError('Passcode / PIN must be at least 4 characters');
      return;
    }

    setSaving(true);
    try {
      const data = await roomsApi.create({
        name: name.trim(),
        roomType,
        passcode: passcode.trim(),
        description: description.trim(),
      });
      setCreatedRoom({ ...data.room, plainPasscode: passcode.trim() });
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to create room'));
    } finally {
      setSaving(false);
    }
  };

  const handleCopyInvite = async () => {
    if (!createdRoom) return;
    const text = `Join my Splitwisely Room "${createdRoom.name}"!\nApp: ${window.location.origin}/rooms\nRoom Code: ${createdRoom.inviteCode}\nPasscode: ${createdRoom.plainPasscode}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      alert(text);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (createdRoom) onCreated?.(createdRoom);
        onClose?.();
      }}
      title={createdRoom ? 'Room Created!' : 'Create a Shared Room'}
      subtitle={
        createdRoom
          ? 'Share these credentials with your roommates so they can join'
          : 'For your hostel room, flat, or villa — everyone sees shared bills & who owes whom'
      }
    >
      {createdRoom ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800">Room Name</span>
              <span className="text-sm font-extrabold text-emerald-950">{createdRoom.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800">Room Code</span>
              <span className="font-mono text-base font-extrabold tracking-wider text-emerald-700 bg-white px-3 py-1 rounded-lg border border-emerald-200">
                {createdRoom.inviteCode}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800">Passcode / PIN</span>
              <span className="font-mono text-sm font-bold text-slate-800 bg-white px-3 py-1 rounded-lg border border-emerald-200">
                {createdRoom.plainPasscode}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyInvite}
            className="w-full py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" /> Copied Invite Details!
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-slate-500" /> Copy Invite for WhatsApp
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              onCreated?.(createdRoom);
              onClose?.();
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
          >
            Open Room <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Room Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Room 204 Hostel, Villa 4B, Flat 302"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              >
                {ROOM_TYPES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Join Passcode / PIN
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  minLength={4}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="e.g., 2040 or villa4b"
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Description <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Monthly groceries & shared kitchen"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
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
              {saving ? 'Creating...' : 'Create Room'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

