import { useEffect, useMemo, useState } from 'react';
import { Link2 } from 'lucide-react';
import Modal from '../common/Modal';
import { peopleApi, roomsApi, getErrorMessage } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export default function PersonFormModal({ open, onClose, initialPerson = null, onSaved }) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [rooms, setRooms] = useState([]);
  // Encoded as "<roomId>::<userId>" or ""
  const [linkedValue, setLinkedValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const roommateOptions = useMemo(() => {
    const opts = [];
    for (const r of rooms) {
      for (const m of r.members || []) {
        if (String(m.userId) === String(user?.id)) continue;
        opts.push({
          value: `${r._id}::${m.userId}`,
          label: `${m.name} — ${r.name}`,
        });
      }
    }
    return opts;
  }, [rooms, user]);

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialPerson) {
      setName(initialPerson.name || '');
      setPhone(initialPerson.phone || '');
      setNotes(initialPerson.notes || '');
      setLinkedValue(
        initialPerson.linkedRoomId && initialPerson.linkedUserId
          ? `${initialPerson.linkedRoomId}::${initialPerson.linkedUserId}`
          : ''
      );
    } else {
      setName('');
      setPhone('');
      setNotes('');
      setLinkedValue('');
    }

    roomsApi
      .list()
      .then((d) => setRooms(d.rooms || []))
      .catch(() => setRooms([]));
  }, [open, initialPerson]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const [linkedRoomId, linkedUserId] = linkedValue ? linkedValue.split('::') : [null, null];
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        notes: notes.trim(),
        linkedRoomId: linkedRoomId || null,
        linkedUserId: linkedUserId || null,
      };
      if (initialPerson) {
        await peopleApi.update(initialPerson._id, payload);
      } else {
        await peopleApi.create(payload);
      }
      onSaved?.();
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to save person'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialPerson ? 'Edit Person' : 'Add Person'}
      subtitle="Add roommates, friends, or family members you split bills with"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
            {error}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Nickname / Display Name
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Suru, Ravi, Sam"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>

        {/* Link to Shared Roommate */}
        {roommateOptions.length > 0 && (
          <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3.5 space-y-1.5">
            <label className="text-xs font-bold text-indigo-900 flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 text-indigo-600" />
              Link to a Roommate Account (optional)
            </label>
            <select
              value={linkedValue}
              onChange={(e) => setLinkedValue(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-indigo-200 text-sm bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              <option value="">Not linked to any room member</option>
              {roommateOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-indigo-700 leading-snug">
              Example: If you saved them as <strong>&ldquo;Suru&rdquo;</strong> here and their room
              account is <strong>&ldquo;Sooraj&rdquo;</strong>, linking syncs all past &amp; future
              splits with Suru directly into the room!
            </p>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Phone / UPI Handle <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g., 9876543210"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Notes <span className="text-slate-400 font-normal">(optional)</span>
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Room 204, Vegetarian"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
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
            {saving ? 'Saving...' : initialPerson ? 'Save Changes' : 'Add Person'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
