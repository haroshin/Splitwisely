import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import Modal from '../common/Modal';
import { roomsApi, getErrorMessage } from '../../api/client';

export default function RoomSettingsModal({ open, onClose, room, onSaved, onDeleted }) {
  const [name, setName] = useState('');
  const [roomType, setRoomType] = useState('FLAT');
  const [description, setDescription] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !room) return;
    setError('');
    setName(room.name || '');
    setRoomType(room.roomType || 'FLAT');
    setDescription(room.description || '');
    setNewPasscode('');
  }, [open, room]);

  if (!room) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (newPasscode.trim() && newPasscode.trim().length < 4) {
      setError('New passcode must be at least 4 characters');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        roomType,
        description: description.trim(),
        ...(newPasscode.trim() ? { passcode: newPasscode.trim() } : {}),
      };
      await roomsApi.update(room._id, payload);
      onSaved?.();
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to update room'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (
      !window.confirm(
        `Permanently delete "${room.name}" and ALL shared bills, splits, and settlements inside it?`
      )
    ) {
      return;
    }
    try {
      await roomsApi.remove(room._id);
      onClose?.();
      onDeleted?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to delete room'));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Room Settings"
      subtitle={`Room Code: ${room.inviteCode}`}
    >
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
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Type</label>
          <select
            value={roomType}
            onChange={(e) => setRoomType(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          >
            <option value="HOSTEL">Hostel Room</option>
            <option value="FLAT">Flat / Apartment</option>
            <option value="VILLA">Villa / House</option>
            <option value="TRIP">Group Trip</option>
            <option value="OTHER">Other Group</option>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Description</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Reset Passcode / PIN{' '}
            <span className="text-slate-400 font-normal">(leave blank to keep current)</span>
          </label>
          <input
            type="text"
            value={newPasscode}
            onChange={(e) => setNewPasscode(e.target.value)}
            placeholder="New passcode (min 4 chars)"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={handleDelete}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete Room
          </button>

          <div className="flex flex-col-reverse sm:flex-row gap-2">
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
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

