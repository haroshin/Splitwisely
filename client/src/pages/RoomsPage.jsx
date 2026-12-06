import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Plus,
  LogIn,
  Users,
  ArrowRight,
  Copy,
  Check,
  ShoppingBasket,
} from 'lucide-react';
import { roomsApi, getErrorMessage } from '../api/client';
import { formatMoney } from '../utils/currency';
import CreateRoomModal from '../components/rooms/CreateRoomModal';
import JoinRoomModal from '../components/rooms/JoinRoomModal';

const TYPE_LABELS = {
  HOSTEL: 'Hostel',
  FLAT: 'Flat',
  VILLA: 'Villa',
  TRIP: 'Trip',
  OTHER: 'Group',
};

export default function RoomsPage() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(null);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await roomsApi.list();
      setRooms(data.rooms || []);
    } catch (err) {
      setError(getErrorMessage(err, 'Failed to load rooms'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRooms();
  }, [loadRooms]);

  const copyCode = async (room) => {
    try {
      await navigator.clipboard.writeText(room.inviteCode);
      setCopiedId(room._id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {}
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Shared Rooms
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Create or join a hostel, flat, or villa room so everyone sees shared bills & who owes whom.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2">
          <button
            type="button"
            onClick={() => setJoinOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs sm:text-sm font-semibold shadow-xs cursor-pointer"
          >
            <LogIn className="w-4 h-4 text-emerald-600" />
            Join Room
          </button>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Create Room
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-14 text-center text-sm text-slate-400">Loading your rooms...</div>
      ) : rooms.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 py-14 px-6 text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
            <Building2 className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">No shared rooms yet</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Create a room for your hostel, flat, or villa with a Room Code & Passcode, or join an
            existing room shared by your roommates.
          </p>
          <div className="mt-5 flex items-center justify-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setJoinOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-emerald-600" /> Join with Code
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Create a Room
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {rooms.map((room) => {
            const bal = room.myNetBalancePaise || 0;
            return (
              <div
                key={room._id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md hover:border-slate-300 transition-all flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          to={`/rooms/${room._id}`}
                          className="text-base font-extrabold text-slate-900 hover:text-emerald-700 truncate"
                        >
                          {room.name}
                        </Link>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                          {TYPE_LABELS[room.roomType] || room.roomType}
                        </span>
                        {room.myRole === 'ADMIN' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                            Admin
                          </span>
                        )}
                      </div>
                      {room.description && (
                        <p className="text-xs text-slate-500 mt-1 truncate">{room.description}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => copyCode(room)}
                      title="Copy room invite code"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      {copiedId === room._id ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400" />
                      )}
                      {room.inviteCode}
                    </button>
                  </div>

                  {/* Balance & Stats */}
                  <div className="mt-4 grid grid-cols-3 gap-2 bg-slate-50 rounded-xl p-3 border border-slate-100 text-center">
                    <div>
                      <span className="text-[10px] font-semibold text-slate-400 block">Members</span>
                      <span className="text-xs font-extrabold text-slate-800 inline-flex items-center gap-1 mt-0.5">
                        <Users className="w-3.5 h-3.5 text-indigo-500" /> {room.memberCount}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold text-slate-400 block">
                        Active Bills
                      </span>
                      <span className="text-xs font-extrabold text-amber-700 inline-flex items-center gap-1 mt-0.5">
                        <ShoppingBasket className="w-3.5 h-3.5" /> {room.openBillsCount}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-semibold text-slate-400 block">
                        Your Balance
                      </span>
                      <span
                        className={`text-xs font-extrabold block mt-0.5 ${
                          bal > 0
                            ? 'text-emerald-700'
                            : bal < 0
                              ? 'text-rose-600'
                              : 'text-slate-500'
                        }`}
                      >
                        {bal > 0
                          ? `+${formatMoney(bal)}`
                          : bal < 0
                            ? `-${formatMoney(-bal)}`
                            : 'Settled'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">
                    {room.pendingTransfersCount === 0
                      ? 'All settled up'
                      : `${room.pendingTransfersCount} pending ${room.pendingTransfersCount === 1 ? 'transfer' : 'transfers'}`}
                  </span>
                  <Link
                    to={`/rooms/${room._id}`}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold"
                  >
                    Open Room <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <CreateRoomModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(room) => {
          loadRooms();
          if (room?._id) navigate(`/rooms/${room._id}`);
        }}
      />

      <JoinRoomModal
        open={joinOpen}
        onClose={() => setJoinOpen(false)}
        onJoined={(room) => {
          loadRooms();
          if (room?._id) navigate(`/rooms/${room._id}`);
        }}
      />
    </div>
  );
}

